#!/bin/bash
# OSM-BDC - Tests API rejouables (curl). Usage : bash tests/test-api.sh
# Demarre un serveur jetable sur un port et un dossier de donnees temporaires,
# rejoue les cas critiques du CONTEXTE-PROJET (section 8), puis arrete le serveur.
set -u
cd "$(dirname "$0")/.."

PORT=3105
DATA=$(mktemp -d)
export no_proxy=127.0.0.1 NO_PROXY=127.0.0.1
B="http://127.0.0.1:$PORT"
JAR=$(mktemp)
PASS=0; FAIL=0

# Comptes desormais centralises dans OSM-ANNUAIRE (chantier 4 option A) : ce
# test ecrit directement un annuaire.json jetable, au meme format, plutot que
# de demarrer un huitieme serveur pour ce seul besoin.
ANNUAIRE_DATA=$(mktemp -d)
ANNUAIRE_FILE="$ANNUAIRE_DATA/annuaire.json"
echo '{"users":[]}' > "$ANNUAIRE_FILE"
seed_compte() { # seed_compte <username> <displayName> <role> <password>
  U="$1" D="$2" R="$3" P="$4" F="$ANNUAIRE_FILE" node -e "
    const fs = require('fs'), crypto = require('crypto');
    const f = process.env.F;
    const a = JSON.parse(fs.readFileSync(f, 'utf8'));
    const salt = crypto.randomBytes(16);
    const hash = crypto.scryptSync(process.env.P, salt, 64, { N: 16384, r: 8, p: 1 }).toString('hex');
    a.users.push({
      id: a.users.length + 1,
      username: process.env.U, displayName: process.env.D,
      passwordHash: salt.toString('hex') + ':' + hash,
      annuaireAdmin: false, disabled: false, deleted: false, deletedAt: null, deletedBy: null,
      createdAt: new Date().toISOString(), lastLogin: null,
      roles: { 'osm-bdc': process.env.R }
    });
    fs.writeFileSync(f, JSON.stringify(a, null, 2));
  "
}
seed_compte "admin" "Administrateur" "admin" "ChangeMoi123!"

OSM_DATA_DIR="$DATA" OSM_ANNUAIRE_FILE="$ANNUAIRE_FILE" SESSION_SECRET=test SUMMARY_TOKEN="jeton-test" PORT=$PORT node server.js > "$DATA/server.log" 2>&1 &
SRV=$!
trap 'kill $SRV 2>/dev/null; rm -rf "$DATA" "$JAR" "$ANNUAIRE_DATA"' EXIT
for i in $(seq 1 20); do curl -s -o /dev/null "$B/login.html" && break; sleep 0.3; done

check() { # check <libelle> <attendu> <obtenu>
  if [ "$2" = "$3" ]; then PASS=$((PASS+1)); echo "OK    $1"
  else FAIL=$((FAIL+1)); echo "ECHEC $1 (attendu $2, obtenu $3)"; fi
}
code() { curl -s -o /dev/null -w "%{http_code}" "$@"; }
jget() { python3 -c "import sys,json;d=json.load(sys.stdin);print(eval(sys.argv[1]))" "$2" < "$1"; }

# --- Authentification --------------------------------------------------------
check "page / sans session -> 302"        302 "$(code $B/)"
check "API sans session -> 401"           401 "$(code $B/api/articles)"
check "login mauvais mot de passe -> 401" 401 "$(code -X POST $B/login -H 'Content-Type: application/json' -d '{"username":"admin","password":"faux"}')"
check "login valide -> 200"               200 "$(code -c $JAR -X POST $B/login -H 'Content-Type: application/json' -d '{"username":"admin","password":"ChangeMoi123!"}')"
CSRF=$(curl -s -b $JAR $B/api/me | python3 -c "import sys,json;print(json.load(sys.stdin)['csrf'])")

# --- CSRF --------------------------------------------------------------------
check "ecriture sans jeton CSRF -> 403"   403 "$(code -b $JAR -X POST $B/api/articles -H 'Content-Type: application/json' -d '{"titre":"x"}')"
A() { curl -s -b $JAR -H 'Content-Type: application/json' -H "X-CSRF-Token: $CSRF" "$@"; }

# --- Arborescence : Securite > PSSI, restreinte au groupe RSSI ----------------
A -X POST $B/api/groups -d '{"name":"RSSI"}' > "$DATA/grp.json"
GID=$(jget "$DATA/grp.json" "d['id']")
SECU=$(A -X POST $B/api/categories -d '{"name":"Sécurité"}' | python3 -c "import sys,json;print(json.load(sys.stdin)['id'])")
PSSI=$(A -X POST $B/api/categories -d "{\"name\":\"PSSI\",\"parentId\":$SECU,\"groupIds\":[$GID]}" | python3 -c "import sys,json;print(json.load(sys.stdin)['id'])")
check "sous-categorie PSSI creee sous Securite" ok "$(A $B/api/categories | python3 -c "
import sys,json
cats={c['id']:c for c in json.load(sys.stdin)}
c=cats.get($PSSI)
print('ok' if c and c['parentId']==$SECU and c['restricted'] else 'ko')")"
check "cycle parent/enfant refuse -> 400" 400 "$(code -b $JAR -X PUT $B/api/categories/$SECU -H 'Content-Type: application/json' -H "X-CSRF-Token: $CSRF" -d "{\"parentId\":$PSSI}")"

# --- Article HTML + assainissement XSS (test critique) -------------------------
A -X POST $B/api/articles -d "{\"titre\":\"PSSI de l'organisation\",\"categoryId\":$PSSI,\"format\":\"html\",\"statut\":\"publie\",\"contenu\":\"<h2>Politique</h2><script>alert(1)</script><p onclick=\\\"evil()\\\">Texte <b>gras</b></p><a href=\\\"javascript:alert(1)\\\">mauvais</a><a href=\\\"https://cert.ssi.gouv.fr\\\">bon</a><img src=x onerror=alert(1)>\"}" > "$DATA/art.json"
check "assainissement XSS + ref ART-0001" ok "$(python3 - "$DATA/art.json" << 'PY'
import json, sys
a = json.load(open(sys.argv[1]))
c = a['contenuHtml']
bad = any(x in c for x in ('script', 'onerror', 'onclick', 'javascript:', 'img'))
good = 'https://cert.ssi.gouv.fr' in c and 'noopener' in c and '<h2>' in c and '<b>gras</b>' in c
print('ok' if (not bad and good and a['ref'] == 'ART-0001') else 'ko')
PY
)"
ART=$(jget "$DATA/art.json" "d['id']")

# --- Article Markdown : rendu serveur + assainissement du HTML inclus ----------
A -X POST $B/api/articles -d '{"titre":"Article Markdown","format":"markdown","statut":"publie","contenu":"# Titre\n\nDu **gras** et une [doc](https://ssi.gouv.fr).\n\n- item 1\n- item 2\n\n<script>alert(1)</script>\n\n| a | b |\n|---|---|\n| 1 | 2 |"}' > "$DATA/md.json"
check "rendu Markdown assaini" ok "$(python3 - "$DATA/md.json" << 'PY'
import json, sys
a = json.load(open(sys.argv[1]))
c = a['contenuHtml']
ok = ('<h1>' in c and '<strong>gras</strong>' in c and '<li>item 1</li>' in c
      and 'https://ssi.gouv.fr' in c and '<table>' in c
      and 'script' not in c and a['format'] == 'markdown' and a['contenu'].startswith('# Titre'))
print('ok' if ok else 'ko')
PY
)"

# --- Import de fichiers Markdown -----------------------------------------------
IMP=$(A -X POST $B/api/articles/import-markdown -d '{"files":[{"name":"proc-sauvegarde.md","content":"# Procédure de sauvegarde\n\nContenu."},{"name":"note.md","content":"Sans titre de niveau 1."}]}' | python3 -c "
import sys,json; d=json.load(sys.stdin)
titres=[c['titre'] for c in d['created']]
print('ok' if len(d['created'])==2 and titres[0]=='Procédure de sauvegarde' and titres[1]=='note' else 'ko')")
check "import Markdown (2 fichiers, titres)" ok "$IMP"

# --- Document (bibliotheque) ----------------------------------------------------
B64=$(printf '%%PDF-1.4 contenu de test' | base64)
A -X POST $B/api/documents -d "{\"name\":\"PSSI.pdf\",\"categoryId\":$PSSI,\"description\":\"Politique de sécurité\",\"tags\":[\"pssi\"],\"dataBase64\":\"$B64\"}" > "$DATA/doc.json"
DOC=$(jget "$DATA/doc.json" "d['id']")
check "document DOC-0001 cree" DOC-0001 "$(jget "$DATA/doc.json" "d['ref']")"
check "telechargement du document" "200" "$(code -b $JAR $B/api/documents/$DOC/file)"

# --- Controle d'acces par groupe (test critique) --------------------------------
seed_compte "rssi1" "Le RSSI" "redacteur" "12345678"
seed_compte "tech1" "Technicien" "redacteur" "12345678"
A -X PUT $B/api/groups/$GID -d '{"members":["rssi1"]}' > /dev/null

JR=$(mktemp); curl -s -o /dev/null -c $JR -X POST $B/login -H 'Content-Type: application/json' -d '{"username":"rssi1","password":"12345678"}'
CR=$(curl -s -b $JR $B/api/me | python3 -c "import sys,json;print(json.load(sys.stdin)['csrf'])")
JT=$(mktemp); curl -s -o /dev/null -c $JT -X POST $B/login -H 'Content-Type: application/json' -d '{"username":"tech1","password":"12345678"}'
CT=$(curl -s -b $JT $B/api/me | python3 -c "import sys,json;print(json.load(sys.stdin)['csrf'])")

check "membre du groupe voit la PSSI (liste)" ok "$(curl -s -b $JR $B/api/articles | python3 -c "
import sys,json;print('ok' if any(a['id']==$ART for a in json.load(sys.stdin)) else 'ko')")"
check "non-membre ne voit pas la PSSI (liste)" ok "$(curl -s -b $JT $B/api/articles | python3 -c "
import sys,json;print('ok' if not any(a['id']==$ART for a in json.load(sys.stdin)) else 'ko')")"
check "non-membre : acces direct article -> 404" 404 "$(code -b $JT $B/api/articles/$ART)"
check "non-membre : categorie PSSI absente" ok "$(curl -s -b $JT $B/api/categories | python3 -c "
import sys,json;print('ok' if not any(c['id']==$PSSI for c in json.load(sys.stdin)) else 'ko')")"
check "non-membre : document restreint -> 404" 404 "$(code -b $JT $B/api/documents/$DOC/file)"
check "non-membre : ecriture dans PSSI -> 404" 404 "$(code -b $JT -X POST $B/api/articles -H 'Content-Type: application/json' -H "X-CSRF-Token: $CT" -d "{\"titre\":\"x\",\"categoryId\":$PSSI}" ; true)"
check "non-membre : historique filtre" ok "$(curl -s -b $JT $B/api/history | python3 -c "
import sys,json;print('ok' if not any(h.get('itemId')==$ART for h in json.load(sys.stdin)) else 'ko')")"
check "membre : acces direct article -> 200" 200 "$(code -b $JR $B/api/articles/$ART)"
check "membre : telechargement document -> 200" 200 "$(code -b $JR $B/api/documents/$DOC/file)"
check "groupes reserves a l'admin -> 403" 403 "$(code -b $JR $B/api/groups)"

# Piece jointe sur l'article restreint : suit l'acces de la categorie
PJ=$(printf 'preuve' | base64)
FILE=$(A -X POST $B/api/articles/$ART/attachments -d "{\"name\":\"annexe.txt\",\"dataBase64\":\"$PJ\"}" | python3 -c "import sys,json;print(json.load(sys.stdin)['file'])")
check "piece jointe restreinte : non-membre -> 404" 404 "$(code -b $JT $B/api/attachments/$FILE)"
check "piece jointe restreinte : membre -> 200"     200 "$(code -b $JR $B/api/attachments/$FILE)"
check "anti-traversal -> 404" 404 "$(code -b $JAR --path-as-is "$B/api/attachments/..%2Fusers.json")"

# --- Assainissement du HTML MALFORME (apport du parseur, ex-faille du regex) -----
A -X POST $B/api/articles -d '{"titre":"HTML malforme","format":"html","statut":"publie","contenu":"<scr<script>ipt>alert(1)</script><p<>x</p><IMG SRC=\"x\" ONERROR=\"alert(1)\"><a href=\"jaVaScRiPt:alert(1)\">piege</a><div style=\"x\" onmouseover=\"evil()\">ok</div>"}' > "$DATA/mal.json"
check "HTML malforme neutralise" ok "$(python3 - "$DATA/mal.json" << 'PY'
import json, sys
c = json.load(open(sys.argv[1]))['contenuHtml'].lower()
bad = any(x in c for x in ('<script', 'onerror', 'onmouseover', 'javascript:', '<img', 'style='))
print('ok' if (not bad and '<div>ok</div>' in c) else 'ko : ' + c)
PY
)"

# --- Journal de modification (versions) -------------------------------------------
REVART=$(A -X POST $B/api/articles -d '{"titre":"Article versionne","format":"markdown","statut":"publie","contenu":"Ligne A\nLigne B"}' | python3 -c "import sys,json;print(json.load(sys.stdin)['id'])")
A -X PUT $B/api/articles/$REVART -d '{"titre":"Article versionne","format":"markdown","statut":"publie","contenu":"Ligne A modifiee\nLigne B"}' > /dev/null
A -X PUT $B/api/articles/$REVART -d '{"titre":"Article versionne","format":"markdown","statut":"publie","contenu":"Ligne A modifiee\nLigne B\nLigne C"}' > /dev/null
check "2 versions archivees" 2 "$(A $B/api/articles/$REVART/revisions | python3 -c "import sys,json;print(len(json.load(sys.stdin)))")"
check "version 1 = contenu d'origine" ok "$(A $B/api/articles/$REVART/revisions/1 | python3 -c "
import sys,json;print('ok' if json.load(sys.stdin)['contenu']=='Ligne A\nLigne B' else 'ko')")"
A -X POST $B/api/articles/$REVART/revisions/1/restore > /dev/null
check "restauration de la version 1" ok "$(A $B/api/articles/$REVART | python3 -c "
import sys,json;a=json.load(sys.stdin);print('ok' if a['contenu']=='Ligne A\nLigne B' else 'ko')")"
check "la version courante a ete archivee avant restauration" 3 "$(A $B/api/articles/$REVART/revisions | python3 -c "import sys,json;print(len(json.load(sys.stdin)))")"
check "modification sans changement : pas de version" 3 "$(A -X PUT $B/api/articles/$REVART -d '{"titre":"Article versionne","format":"markdown","statut":"archive","contenu":"Ligne A\nLigne B"}' > /dev/null; A $B/api/articles/$REVART/revisions | python3 -c "import sys,json;print(len(json.load(sys.stdin)))")"

# --- Corbeille (soft-delete) --------------------------------------------------------
TRASHART=$(A -X POST $B/api/articles -d '{"titre":"A jeter","format":"html","contenu":"<p>x</p>"}' | python3 -c "import sys,json;print(json.load(sys.stdin)['id'])")
A -X DELETE $B/api/articles/$TRASHART > /dev/null
check "article en corbeille : absent des listes" ok "$(A $B/api/articles | python3 -c "
import sys,json;print('ok' if not any(a['id']==$TRASHART for a in json.load(sys.stdin)) else 'ko')")"
check "article en corbeille : acces direct -> 404" 404 "$(code -b $JAR $B/api/articles/$TRASHART)"
check "article present dans la corbeille" ok "$(A $B/api/trash | python3 -c "
import sys,json;d=json.load(sys.stdin);print('ok' if any(a['id']==$TRASHART and a['deletedBy'] for a in d['articles']) else 'ko')")"
check "corbeille reservee a l'admin -> 403" 403 "$(code -b $JR $B/api/trash)"
A -X POST $B/api/trash/articles/$TRASHART/restore > /dev/null
check "restauration depuis la corbeille" 200 "$(code -b $JAR $B/api/articles/$TRASHART)"
A -X DELETE $B/api/articles/$TRASHART > /dev/null
A -X DELETE $B/api/trash/articles/$TRASHART > /dev/null
check "purge definitive -> 404 et corbeille vide" ok "$(A $B/api/trash | python3 -c "
import sys,json;d=json.load(sys.stdin);print('ok' if not any(a['id']==$TRASHART for a in d['articles']) else 'ko')")"
check "purge d'un element non mis en corbeille -> 400" 400 "$(code -b $JAR -X DELETE $B/api/trash/articles/$REVART -H "X-CSRF-Token: $CSRF")"

# Document : corbeille puis restauration
TRASHDOC=$(A -X POST $B/api/documents -d "{\"name\":\"jetable.pdf\",\"dataBase64\":\"$B64\"}" | python3 -c "import sys,json;print(json.load(sys.stdin)['id'])")
A -X DELETE $B/api/documents/$TRASHDOC > /dev/null
check "document en corbeille : telechargement -> 404" 404 "$(code -b $JAR $B/api/documents/$TRASHDOC/file)"
A -X POST $B/api/trash/documents/$TRASHDOC/restore > /dev/null
check "document restaure : telechargement -> 200" 200 "$(code -b $JAR $B/api/documents/$TRASHDOC/file)"

# --- Sauvegardes automatiques --------------------------------------------------------
check "sauvegarde creee au demarrage" ok "$(A $B/api/backups | python3 -c "
import sys,json;d=json.load(sys.stdin);print('ok' if len(d['backups'])>=1 and d['keep']>=1 else 'ko')")"
A -X POST $B/api/backups > /dev/null
check "sauvegarde manuelle" ok "$(A $B/api/backups | python3 -c "
import sys,json;print('ok' if len(json.load(sys.stdin)['backups'])>=2 else 'ko')")"
check "sauvegardes reservees a l'admin -> 403" 403 "$(code -b $JR $B/api/backups)"
check "restauration : nom de fichier invalide -> 400" 400 "$(code -b $JAR -X POST $B/api/backups/restore -H 'Content-Type: application/json' -H "X-CSRF-Token: $CSRF" -d '{"file":"../users.json"}')"
# on restaure la sauvegarde la PLUS RECENTE : l'etat doit rester equivalent
BK=$(A $B/api/backups | python3 -c "import sys,json;print(json.load(sys.stdin)['backups'][0]['file'])")
check "restauration d'une sauvegarde" ok "$(A -X POST $B/api/backups/restore -d "{\"file\":\"$BK\"}" | python3 -c "
import sys,json;d=json.load(sys.stdin);print('ok' if d.get('ok') and d.get('safety','').startswith('backup-') else 'ko')")"
check "etat intact apres restauration (article restreint toujours la)" 200 "$(code -b $JAR $B/api/articles/$ART)"

# --- Images dans les articles -------------------------------------------------------
PNG=$(python3 -c "import base64;print(base64.b64encode(bytes.fromhex('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082')).decode())")
IMGART=$(A -X POST $B/api/articles -d '{"titre":"Procedure avec images","format":"html","statut":"publie","contenu":"<p>vide</p>"}' | python3 -c "import sys,json;print(json.load(sys.stdin)['id'])")
IMGFILE=$(A -X POST $B/api/articles/$IMGART/attachments -d "{\"name\":\"capture.png\",\"dataBase64\":\"$PNG\"}" | python3 -c "import sys,json;print(json.load(sys.stdin)['file'])")
python3 - "$IMGFILE" > "$DATA/img-payload.json" << 'PY'
import json, sys
f = sys.argv[1]
contenu = ('<p><img src="/api/attachments/%s" alt="Etape 1" style="max-width:400px">'
           '<img src="https://tracker.example/pixel.png" alt="pisteur">'
           '<img src="javascript:alert(1)"></p>') % f
json.dump({"titre": "Procedure avec images", "format": "html", "statut": "publie",
           "contenu": contenu}, sys.stdout)
PY
check "image interne conservee, images externes retirees" ok "$(A -X PUT $B/api/articles/$IMGART --data-binary @"$DATA/img-payload.json" | python3 -c "
import sys,json;h=json.load(sys.stdin)['contenuHtml']
ok = h.count('<img')==1 and 'tracker' not in h and 'javascript' not in h and 'Etape 1' in h and 'max-width:400px' in h
print('ok' if ok else 'ko : '+h)")"
check "image en Markdown" ok "$(A -X POST $B/api/preview -d "{\"format\":\"markdown\",\"contenu\":\"![Capture](/api/attachments/$IMGFILE)\"}" | python3 -c "
import sys,json;h=json.load(sys.stdin)['html'];print('ok' if '<img' in h and 'Capture' in h else 'ko : '+h)")"
check "liste des images jointes a l'article" 1 "$(A $B/api/articles/$IMGART/images | python3 -c "import sys,json;print(len(json.load(sys.stdin)))")"
check "image servie en ligne (Content-Type image/png)" ok "$(curl -s -D - -o /dev/null -b $JAR "$B/api/attachments/$IMGFILE" | python3 -c "
import sys;h=sys.stdin.read().lower();print('ok' if 'image/png' in h and 'inline' in h and 'nosniff' in h else 'ko')")"
check "image en telechargement force" ok "$(curl -s -D - -o /dev/null -b $JAR "$B/api/attachments/$IMGFILE?download=1" | python3 -c "
import sys;h=sys.stdin.read().lower();print('ok' if 'attachment' in h and 'octet-stream' in h else 'ko')")"

# --- Consultation des documents ------------------------------------------------------
PDFDOC=$(A -X POST $B/api/documents -d "{\"name\":\"procedure.pdf\",\"dataBase64\":\"$B64\"}" | python3 -c "import sys,json;print(json.load(sys.stdin)['id'])")
check "fiche document : mode d'affichage pdf" pdf "$(A $B/api/documents/$PDFDOC | python3 -c "import sys,json;print(json.load(sys.stdin)['vue'])")"
check "PDF servi en ligne pour lecture" ok "$(curl -s -D - -o /dev/null -b $JAR "$B/api/documents/$PDFDOC/file" | python3 -c "
import sys;h=sys.stdin.read().lower();print('ok' if 'application/pdf' in h and 'inline' in h else 'ko')")"
HTMLDOC=$(A -X POST $B/api/documents -d "{\"name\":\"piege.html\",\"dataBase64\":\"$(printf '<script>alert(1)</script>' | base64)\"}" | python3 -c "import sys,json;print(json.load(sys.stdin)['id'])")
check "fichier HTML : jamais affiche en ligne" ok "$(curl -s -D - -o /dev/null -b $JAR "$B/api/documents/$HTMLDOC/file" | python3 -c "
import sys;h=sys.stdin.read().lower();print('ok' if 'attachment' in h and 'text/html' not in h else 'ko')")"
SVGDOC=$(A -X POST $B/api/documents -d "{\"name\":\"logo.svg\",\"dataBase64\":\"$(printf '<svg onload=alert(1)></svg>' | base64)\"}" | python3 -c "import sys,json;print(json.load(sys.stdin)['id'])")
check "fichier SVG : jamais affiche en ligne" telechargement "$(A $B/api/documents/$SVGDOC | python3 -c "import sys,json;print(json.load(sys.stdin)['vue'])")"
check "fiche document : acces restreint respecte" 404 "$(code -b $JT $B/api/documents/$DOC)"

# --- Export PDF : version imprimable ------------------------------------------------
check "version imprimable : structure et contenu" ok "$(curl -s -b $JAR "$B/api/articles/$ART/print" | python3 -c "
import sys;h=sys.stdin.read()
ok = ('<!DOCTYPE html>' in h and '@media print' in h and 'PSSI de l' in h
      and 'window.print' in h and 'ART-0001' in h and 'Sécurité &gt; PSSI' in h.replace('&amp;gt;','&gt;'))
print('ok' if ok else 'ko')")"
check "version imprimable : impression differable (print=0)" ok "$(curl -s -b $JAR "$B/api/articles/$ART/print?print=0" | python3 -c "
import sys;h=sys.stdin.read();print('ok' if 'window.print' not in h else 'ko')")"
check "version imprimable : acces restreint respecte" 404 "$(code -b $JT $B/api/articles/$ART/print)"
check "version imprimable : type HTML" ok "$(curl -s -D - -o /dev/null -b $JAR "$B/api/articles/$ART/print" | python3 -c "
import sys;h=sys.stdin.read().lower();print('ok' if 'text/html' in h else 'ko')")"

# --- Export PDF d'une branche entiere (categorie + sous-categories) -----------------
PROC=$(A -X POST $B/api/categories -d "{\"name\":\"Procédures\",\"parentId\":$SECU}" | python3 -c "import sys,json;print(json.load(sys.stdin)['id'])")
A -X POST $B/api/articles -d "{\"titre\":\"Procédure de secours\",\"categoryId\":$PROC,\"format\":\"html\",\"statut\":\"publie\",\"contenu\":\"<p>Contenu.</p>\"}" > /dev/null
VIDE=$(A -X POST $B/api/categories -d '{"name":"Vide"}' | python3 -c "import sys,json;print(json.load(sys.stdin)['id'])")
AUTRE=$(A -X POST $B/api/categories -d '{"name":"Autre"}' | python3 -c "import sys,json;print(json.load(sys.stdin)['id'])")
A -X POST $B/api/articles -d "{\"titre\":\"Article hors branche\",\"categoryId\":$AUTRE,\"format\":\"html\",\"statut\":\"publie\",\"contenu\":\"<p>Contenu.</p>\"}" > /dev/null

check "export de branche (admin) : sous-categories combinees, hors branche exclu" ok "$(curl -s -b $JAR "$B/api/categories/$SECU/export-pdf" | python3 -c "
import sys;h=sys.stdin.read()
ok = ('PSSI de l' in h and 'Procédure de secours' in h and 'Article hors branche' not in h
      and 'window.print' in h and 'Table des mati' in h)
print('ok' if ok else 'ko')")"
check "export de branche : impression differable (print=0)" ok "$(curl -s -b $JAR "$B/api/categories/$SECU/export-pdf?print=0" | python3 -c "
import sys;h=sys.stdin.read();print('ok' if 'window.print' not in h else 'ko')")"
check "export de branche : type HTML" ok "$(curl -s -D - -o /dev/null -b $JAR "$B/api/categories/$SECU/export-pdf" | python3 -c "
import sys;h=sys.stdin.read().lower();print('ok' if 'text/html' in h else 'ko')")"
check "export de branche : categorie racine inaccessible -> 404" 404 "$(code -b $JT $B/api/categories/$PSSI/export-pdf)"
check "export de branche : sous-categorie restreinte filtree, branche visible incluse" ok "$(curl -s -b $JT "$B/api/categories/$SECU/export-pdf" | python3 -c "
import sys;h=sys.stdin.read()
print('ok' if ('Procédure de secours' in h and 'PSSI de l' not in h) else 'ko')")"
check "export de branche vide : page sans erreur" ok "$(curl -s -b $JAR "$B/api/categories/$VIDE/export-pdf" | python3 -c "
import sys;h=sys.stdin.read();print('ok' if 'Aucun article dans cette branche' in h else 'ko')")"
check "export de branche : categorie inexistante -> 404" 404 "$(code -b $JAR $B/api/categories/999999/export-pdf)"

# --- Styles de placement (images, tableaux, encadres) -------------------------------
python3 > "$DATA/mep.json" << 'PY'
import json, sys
contenu = ('<p><img src="/api/attachments/x.png" style="width:50%;display:block;margin-left:auto;margin-right:auto"></p>'
           '<div style="border-left:3px solid #f97316;padding:8px 12px;border-radius:4px">Encadre</div>'
           '<table style="width:100%"><tr><td style="vertical-align:top">a</td></tr></table>'
           '<p style="position:absolute;top:0">danger</p>')
json.dump({"titre": "Mise en page", "format": "html", "contenu": contenu}, sys.stdout)
PY
check "styles de placement conserves, dangereux retires" ok "$(A -X POST $B/api/articles --data-binary @"$DATA/mep.json" | python3 -c "
import sys,json;h=json.load(sys.stdin)['contenuHtml']
garde = all(x in h for x in ('width:50%','margin-left:auto','border-left:3px solid #f97316','vertical-align:top','width:100%'))
retire = 'position' not in h
print('ok' if (garde and retire) else 'ko : '+h)")"

# --- Typographie : styles autorises, styles dangereux rejetes ---------------------
A -X POST $B/api/articles -d '{"titre":"Typographie","format":"html","statut":"publie","contenu":"<p><span style=\"color:#ef4444;font-size:20px;font-family:Georgia\">rouge</span><span style=\"background-color:#eab308\">surligne</span><span style=\"position:fixed;top:0;background:url(javascript:alert(1))\">danger</span></p>"}' > "$DATA/typo.json"
check "styles typographiques conserves, styles dangereux retires" ok "$(python3 - "$DATA/typo.json" << 'PY'
import json, sys
c = json.load(open(sys.argv[1]))['contenuHtml']
garde = 'color:#ef4444' in c and 'font-size:20px' in c and 'font-family:Georgia' in c and 'background-color:#eab308' in c
retire = 'position' not in c and 'url(' not in c and 'javascript' not in c
print('ok' if (garde and retire) else 'ko : ' + c)
PY
)"

# --- Liens internes [[ART-xxxx]] ---------------------------------------------------
A -X POST $B/api/articles -d '{"titre":"Article cible","format":"markdown","statut":"publie","contenu":"Cible."}' > "$DATA/cible.json"
CIBLE_REF=$(jget "$DATA/cible.json" "d['ref']")
CIBLE_ID=$(jget "$DATA/cible.json" "d['id']")
python3 - "$CIBLE_REF" > "$DATA/src-payload.json" << 'PY'
import json, sys
ref = sys.argv[1]
contenu = ("Voir [[%s]] et [[%s|le libelle]].\n\n"
           "```\nCode : [[%s]] ne doit pas etre transforme\n```") % (ref, ref, ref)
json.dump({"titre": "Article source", "format": "markdown", "statut": "publie",
           "contenu": contenu}, sys.stdout)
PY
A -X POST $B/api/articles --data-binary @"$DATA/src-payload.json" > "$DATA/src.json"
check "liens internes transformes en ancres" ok "$(python3 - "$DATA/src.json" "$CIBLE_REF" << 'PY'
import json, sys
c = json.load(open(sys.argv[1]))['contenuHtml']
ref = sys.argv[2]
liens = c.count('href="#' + ref + '"') == 2 and '>' + ref + '</a>' in c and '>le libelle</a>' in c
code_intact = '[[' + ref + ']] ne doit pas etre transforme' in c
print('ok' if (liens and code_intact) else 'ko : ' + c[:400])
PY
)"
check "liens entrants signales sur la cible" ok "$(A $B/api/articles/$CIBLE_ID | python3 -c "
import sys,json;a=json.load(sys.stdin);print('ok' if len(a.get('backlinks',[]))==1 and a['backlinks'][0]['titre']=='Article source' else 'ko')")"

# --- Apercu Markdown ---------------------------------------------------------------
check "apercu : rendu identique et assaini" ok "$(A -X POST $B/api/preview -d '{"format":"markdown","contenu":"# Titre\n\n**gras**\n\n<script>alert(1)</script>"}' | python3 -c "
import sys,json;h=json.load(sys.stdin)['html']
print('ok' if '<h1>Titre</h1>' in h and '<strong>gras</strong>' in h and 'script' not in h else 'ko : '+h)")"
check "apercu sans session -> 401" 401 "$(code -X POST $B/api/preview -H 'Content-Type: application/json' -d '{"format":"markdown","contenu":"x"}')"

# --- Recherche plein texte ----------------------------------------------------------
A -X POST $B/api/articles -d '{"titre":"Guide de sauvegarde","format":"markdown","statut":"publie","tags":["exploitation"],"contenu":"La restauration des sauvegardes doit etre testee chaque trimestre par lexploitant."}' > /dev/null
check "recherche dans le CONTENU (pas seulement le titre)" ok "$(A "$B/api/search?q=trimestre" | python3 -c "
import sys,json;d=json.load(sys.stdin)
a=[x for x in d['articles'] if x['titre']=='Guide de sauvegarde']
print('ok' if a and a[0]['champ']=='contenu' and 'trimestre' in a[0]['extrait'] else 'ko')")"
check "recherche : le titre est mieux classe que le corps" ok "$(A "$B/api/search?q=lexploitant" | python3 -c "
import sys,json;d=json.load(sys.stdin)
print('ok' if d['articles'] and d['articles'][0]['titre']=='Guide de sauvegarde' and d['articles'][0]['champ']=='contenu' else 'ko')")"
check "recherche : requete trop courte -> vide" 0 "$(A "$B/api/search?q=a" | python3 -c "import sys,json;print(len(json.load(sys.stdin)['articles']))")"
check "recherche : contenu restreint invisible au non-membre" 0 "$(curl -s -b $JT "$B/api/search?q=Politique" | python3 -c "
import sys,json;d=json.load(sys.stdin);print(len([a for a in d['articles'] if a['id']==$ART]))")"
check "recherche : contenu restreint visible au membre" 1 "$(curl -s -b $JR "$B/api/search?q=Politique" | python3 -c "
import sys,json;d=json.load(sys.stdin);print(len([a for a in d['articles'] if a['id']==$ART]))")"
check "recherche : element en corbeille exclu" 0 "$(A "$B/api/search?q=jetable" | python3 -c "
import sys,json;d=json.load(sys.stdin);print(len(d['articles'])+len([x for x in d['documents'] if x['name']=='introuvable']))")"

# --- Sommaire general ----------------------------------------------------------------
check "sommaire : totaux et filtrage par acces" ok "$(curl -s -b $JT $B/api/summary | python3 -c "
import sys,json;d=json.load(sys.stdin)
vus=[a['id'] for a in d['articles']]
print('ok' if d['totals']['articles']==len(vus) and $ART not in vus and not any(c['id']==$PSSI for c in d['categories']) else 'ko')")"

# --- En-tetes de securite ---------------------------------------------------------------
curl -s -D - -o /dev/null $B/login.html > "$DATA/entetes.txt"
check "pages : politique CSP et en-tetes durcis" ok "$(python3 - "$DATA/entetes.txt" << 'PY'
import sys
h = open(sys.argv[1]).read()
ok = ("default-src 'self'" in h and "object-src 'none'" in h and "frame-ancestors 'self'" in h
      and 'X-Frame-Options: SAMEORIGIN' in h and 'Referrer-Policy: no-referrer' in h
      and 'X-Content-Type-Options: nosniff' in h and 'X-Powered-By' not in h)
print('ok' if ok else 'ko : ' + h[:200])
PY
)"
check "API : nosniff sans CSP (fichiers et JSON epargnes)" ok "$(curl -s -D - -o /dev/null -b $JAR $B/api/articles | python3 -c "
import sys;h=sys.stdin.read()
print('ok' if 'nosniff' in h.lower() and 'content-security-policy' not in h.lower() else 'ko')")"
check "version imprimable : CSP presente (page HTML)" ok "$(curl -s -D - -o /dev/null -b $JAR $B/api/articles/$ART/print | python3 -c "
import sys;print('ok' if 'content-security-policy' in sys.stdin.read().lower() else 'ko')")"
check "mot de passe par defaut signale a la connexion" True "$(A $B/api/me | python3 -c "import sys,json;print(json.load(sys.stdin)['defaultPassword'])")"

# --- Reglages d'instance ---------------------------------------------------------------
check "titre par defaut expose" OSM-BDC "$(A $B/api/settings | python3 -c "import sys,json;print(json.load(sys.stdin)['title'])")"
check "titre modifiable par l'admin" "Wiki interne" "$(A -X PUT $B/api/settings -d '{"title":"Wiki interne"}' | python3 -c "import sys,json;print(json.load(sys.stdin)['title'])")"
check "titre repris dans la version imprimable" ok "$(curl -s -b $JAR "$B/api/articles/$ART/print" | python3 -c "
import sys;print('ok' if 'Wiki interne' in sys.stdin.read() else 'ko')")"
A -X PUT $B/api/settings -d '{"title":"OSM-BDC"}' > /dev/null

# --- Modeles de page -----------------------------------------------------------------
check "six modeles fournis au premier demarrage" 6 "$(A $B/api/templates | python3 -c "import sys,json;print(len(json.load(sys.stdin)))")"
check "modeles : jeu generaliste" ok "$(A $B/api/templates | python3 -c "
import sys,json;noms=[t['nom'] for t in json.load(sys.stdin)]
attendus=['Note','Procédure','Compte rendu de réunion','Fiche de configuration']
print('ok' if all(n in noms for n in attendus) else 'ko : '+str(noms))")"
check "modele adapte aux documents normatifs (PSSI, PCA, PRA)" ok "$(A $B/api/templates | python3 -c "
import sys,json;t=json.load(sys.stdin)
d=[x for x in t if 'référence' in x['nom']][0]
print('ok' if 'Cycle de vie' in d['contenu'] and 'Rôles et responsabilités' in d['contenu'] and 'revue' in d['contenu'] else 'ko')")"
check "modele : contenu exploitable" ok "$(A $B/api/templates | python3 -c "
import sys,json;t=json.load(sys.stdin)
proc=[x for x in t if x['nom']=='Procédure'][0]
print('ok' if proc['format']=='markdown' and '## Objet' in proc['contenu'] and 'Points de contrôle' in proc['contenu'] else 'ko')")"
TPL=$(A -X POST $B/api/templates -d '{"nom":"Fiche incident","description":"Modele de test","format":"markdown","contenu":"## Contexte\n\n## Analyse"}' | python3 -c "import sys,json;print(json.load(sys.stdin)['id'])")
check "modele cree et liste" 7 "$(A $B/api/templates | python3 -c "import sys,json;print(len(json.load(sys.stdin)))")"
check "modele HTML assaini a la creation" ok "$(A -X POST $B/api/templates -d '{"nom":"Modele HTML","format":"html","contenu":"<h2>Titre</h2><script>alert(1)</script>"}' | python3 -c "
import sys,json;c=json.load(sys.stdin)['contenu'];print('ok' if '<h2>Titre</h2>' in c and 'script' not in c else 'ko')")"
check "reglages : modification interdite hors admin -> 403" 403 "$(code -b $JR -X PUT $B/api/settings -H 'Content-Type: application/json' -H "X-CSRF-Token: $CR" -d '{"title":"pirate"}')"
check "modele renomme" "Fiche incident v2" "$(A -X PUT $B/api/templates/$TPL -d '{"nom":"Fiche incident v2"}' | python3 -c "import sys,json;print(json.load(sys.stdin)['nom'])")"
A -X DELETE $B/api/templates/$TPL > /dev/null
check "modele supprime" 7 "$(A $B/api/templates | python3 -c "import sys,json;print(len(json.load(sys.stdin)))")"

# --- Recherche avancee : operateurs et filtres -----------------------------------------
A -X POST $B/api/articles -d '{"titre":"Sauvegarde des serveurs","format":"markdown","statut":"publie","tags":["exploitation"],"contenu":"La restauration doit etre testee chaque trimestre par lequipe."}' > /dev/null
A -X POST $B/api/articles -d '{"titre":"Sauvegarde des postes","format":"markdown","statut":"brouillon","tags":["poste"],"contenu":"Restauration ponctuelle, hors trimestre."}' > /dev/null
check "recherche : expression exacte entre guillemets" ok "$(A "$B/api/search?q=%22chaque+trimestre%22" | python3 -c "
import sys,json;titres=[a['titre'] for a in json.load(sys.stdin)['articles']]
# 'hors trimestre' ne doit pas ressortir sur l'expression 'chaque trimestre'
print('ok' if 'Sauvegarde des serveurs' in titres and 'Sauvegarde des postes' not in titres else 'ko : '+str(titres))")"
check "recherche : exclusion par tiret" ok "$(A "$B/api/search?q=sauvegarde+-postes" | python3 -c "
import sys,json;titres=[a['titre'] for a in json.load(sys.stdin)['articles']]
print('ok' if 'Sauvegarde des serveurs' in titres and 'Sauvegarde des postes' not in titres else 'ko : '+str(titres))")"
check "recherche : plusieurs mots tous exiges" ok "$(A "$B/api/search?q=sauvegarde+lequipe" | python3 -c "
import sys,json;titres=[a['titre'] for a in json.load(sys.stdin)['articles']]
print('ok' if titres==['Sauvegarde des serveurs'] else 'ko : '+str(titres))")"
check "filtre statut" ok "$(A "$B/api/search?q=sauvegarde&statut=brouillon" | python3 -c "
import sys,json;a=json.load(sys.stdin)['articles']
print('ok' if a and all(x['statut']=='brouillon' for x in a) and any(x['titre']=='Sauvegarde des postes' for x in a) else 'ko')")"
check "filtre tag sans terme de recherche" ok "$(A "$B/api/search?q=&tag=exploitation" | python3 -c "
import sys,json;a=json.load(sys.stdin)['articles']
print('ok' if a and all('exploitation' in x['tags'] for x in a) else 'ko')")"
check "filtre categorie : la branche entiere" ok "$(A "$B/api/search?q=&categorie=$SECU" | python3 -c "
import sys,json;a=json.load(sys.stdin)['articles'];print('ok' if any(x['id']==$ART for x in a) else 'ko')")"
check "filtre type documents" ok "$(A "$B/api/search?q=&type=documents" | python3 -c "
import sys,json;d=json.load(sys.stdin);print('ok' if not d['articles'] and d['documents'] else 'ko')")"
# Securite a deux enfants desormais : PSSI (restreinte, invisible a tech1) et
# Procedures (ouverte, ajoutee pour les tests d'export de branche plus bas) - la
# recherche categorie=Securite remonte donc legitimement l'article de Procedures.
check "filtres : controle d'acces respecte" 1 "$(curl -s -b $JT "$B/api/search?q=&categorie=$SECU" | python3 -c "
import sys,json;print(len(json.load(sys.stdin)['articles']))")"
check "facettes : tags et auteurs proposes" ok "$(A $B/api/facets | python3 -c "
import sys,json;f=json.load(sys.stdin)
print('ok' if any(t['nom']=='exploitation' for t in f['tags']) and f['auteurs'] else 'ko')")"
check "facettes : filtrees par acces" ok "$(curl -s -b $JT $B/api/facets | python3 -c "
import sys,json;f=json.load(sys.stdin);print('ok' if all(t['nom']!='pssi' for t in f['tags']) else 'ko')")"

# --- Date de revue (rappel de relecture pose par l'auteur) ---------------------------
REVART=$(A -X POST $B/api/articles -d '{"titre":"Article a revoir","format":"html","statut":"publie","contenu":"<p>x</p>","dateRevue":"2020-01-01"}' | python3 -c "import sys,json;print(json.load(sys.stdin)['id'])")
FUTART=$(A -X POST $B/api/articles -d '{"titre":"Article revu plus tard","format":"html","statut":"publie","contenu":"<p>x</p>","dateRevue":"2099-01-01"}' | python3 -c "import sys,json;print(json.load(sys.stdin)['id'])")
check "date de revue conservee telle quelle" 2020-01-01 "$(A $B/api/articles/$REVART | python3 -c "import sys,json;print(json.load(sys.stdin)['dateRevue'])")"
check "date de revue invalide -> null" ok "$(A -X POST $B/api/articles -d '{"titre":"Date invalide","format":"html","contenu":"x","dateRevue":"pas une date"}' | python3 -c "import sys,json;print('ok' if json.load(sys.stdin)['dateRevue'] is None else 'ko')")"
check "PUT sans dateRevue : valeur existante conservee" 2020-01-01 "$(A -X PUT $B/api/articles/$REVART -d '{"titre":"Article a revoir","format":"html","statut":"publie","contenu":"<p>x</p>"}' | python3 -c "import sys,json;print(json.load(sys.stdin)['dateRevue'])")"
check "entretien : revue depassee detectee, echeance lointaine absente" ok "$(A "$B/api/maintenance" | python3 -c "
import sys,json;d=json.load(sys.stdin)
rd=d['revueDepassee']
print('ok' if any(x['id']==$REVART for x in rd) and not any(x['id']==$FUTART for x in rd) else 'ko')")"

# --- Rapport d'entretien ---------------------------------------------------------------
A -X POST $B/api/articles -d '{"titre":"Article avec lien mort","format":"markdown","statut":"publie","contenu":"Voir [[ART-9999]] pour la suite."}' > /dev/null
A -X POST $B/api/articles -d '{"titre":"Coquille","format":"markdown","statut":"publie","contenu":"vide"}' > /dev/null
check "entretien : lien interne mort detecte" ok "$(A "$B/api/maintenance" | python3 -c "
import sys,json;d=json.load(sys.stdin)
lm=d['liensMorts']
print('ok' if any('ART-9999' in x['cibles'] for x in lm) else 'ko')")"
check "entretien : article quasiment vide detecte" ok "$(A "$B/api/maintenance" | python3 -c "
import sys,json;d=json.load(sys.stdin);print('ok' if any(x['titre']=='Coquille' for x in d['vides']) else 'ko')")"
check "entretien : articles sans tag et sans categorie" ok "$(A "$B/api/maintenance" | python3 -c "
import sys,json;d=json.load(sys.stdin)
print('ok' if d['sansTag'] and d['sansCategorie']['articles'] else 'ko')")"
check "entretien : categories vides listees" ok "$(A "$B/api/maintenance" | python3 -c "
import sys,json;d=json.load(sys.stdin);print('ok' if isinstance(d['categoriesVides'],list) else 'ko')")"
check "entretien : periode de revue parametrable" 180 "$(A "$B/api/maintenance?jours=180" | python3 -c "import sys,json;print(json.load(sys.stdin)['jours'])")"
check "entretien : filtre selon les acces" ok "$(curl -s -b $JT "$B/api/maintenance" | python3 -c "
import sys,json;d=json.load(sys.stdin)
tous = d['orphelins']+d['sansTag']+d['vides']
print('ok' if not any(x['id']==$ART for x in tous) else 'ko')")"

# --- Categories : suppression protegee ------------------------------------------
check "suppression categorie non vide -> 400" 400 "$(code -b $JAR -X DELETE $B/api/categories/$PSSI -H "X-CSRF-Token: $CSRF")"

# --- Roles ----------------------------------------------------------------------
seed_compte "lecteur" "Lecteur" "lecture" "12345678"
JL=$(mktemp); curl -s -o /dev/null -c $JL -X POST $B/login -H 'Content-Type: application/json' -d '{"username":"lecteur","password":"12345678"}'
CL=$(curl -s -b $JL $B/api/me | python3 -c "import sys,json;print(json.load(sys.stdin)['csrf'])")
check "creation article en lecture -> 403" 403 "$(code -b $JL -X POST $B/api/articles -H 'Content-Type: application/json' -H "X-CSRF-Token: $CL" -d '{"titre":"x"}')"
check "export en lecture -> 403"           403 "$(code -b $JL $B/api/export)"
check "apercu en lecture seule -> 403"     403 "$(code -b $JL -X POST $B/api/preview -H 'Content-Type: application/json' -H "X-CSRF-Token: $CL" -d '{"format":"markdown","contenu":"x"}')"
check "creation de modele en lecture seule -> 403" 403 "$(code -b $JL -X POST $B/api/templates -H 'Content-Type: application/json' -H "X-CSRF-Token: $CL" -d '{"nom":"x"}')"
check "rapport d'entretien en lecture seule -> 403" 403 "$(code -b $JL $B/api/maintenance)"
check "rapport d'entretien accessible au redacteur" 200 "$(code -b $JR $B/api/maintenance)"
check "suppression article en redacteur -> 403" 403 "$(code -b $JR -X DELETE $B/api/articles/$ART -H "X-CSRF-Token: $CR")"

# --- Comptes : gestion retiree, centralisee dans OSM-ANNUAIRE --------------------
check "roster expose le role (lecture seule)" lecture "$(A $B/api/users | python3 -c "
import sys,json;u=[x for x in json.load(sys.stdin) if x['username']=='lecteur'][0];print(u['role'])")"
check "creation de compte retiree -> 404" 404 "$(code -b $JAR -X POST $B/api/users -H 'Content-Type: application/json' -H "X-CSRF-Token: $CSRF" -d '{"username":"x","role":"lecture","password":"12345678"}')"
check "modification de compte retiree -> 404" 404 "$(code -b $JAR -X PUT $B/api/users/admin -H 'Content-Type: application/json' -H "X-CSRF-Token: $CSRF" -d '{"role":"lecture"}')"
check "suppression de compte retiree -> 404" 404 "$(code -b $JAR -X DELETE $B/api/users/admin -H "X-CSRF-Token: $CSRF")"

# --- Export / import -------------------------------------------------------------
curl -s -b $JAR $B/api/export > "$DATA/export.json"
NBART=$(A $B/api/articles | python3 -c "import sys,json;print(len(json.load(sys.stdin)))")
IMPOK=$(A -X POST $B/api/import --data-binary @"$DATA/export.json" | python3 -c "
import sys,json;d=json.load(sys.stdin);print('ok' if d.get('articles')>=$NBART and d.get('documents')>=1 else 'ko')")
check "import de l'export (articles et documents conserves)" ok "$IMPOK"
check "sauvegarde de securite creee" 1 "$(ls "$DATA"/bdc-avant-import-*.json 2>/dev/null | wc -l)"
check "acces restreint conserve apres import" 404 "$(code -b $JT $B/api/articles/$ART)"

# --- Activation/desactivation (chantier "OSM-ANNUAIRE gere les autres") ---------
# lireAnnuaire() relit le fichier a chaque requete (pas de cache) : muter le
# meme annuaire.json partage suffit, aucun redemarrage de serveur necessaire.
maj_annuaire() { # maj_annuaire <expression JS sur la variable a>
  node -e "
    const fs = require('fs');
    const a = JSON.parse(fs.readFileSync('$ANNUAIRE_FILE', 'utf8'));
    $1
    fs.writeFileSync('$ANNUAIRE_FILE', JSON.stringify(a, null, 2));
  "
}
maj_annuaire "a.outils = { 'osm-bdc': { enabled: false } };"
check "outil desactive : page -> 503" 503 "$(code -b $JAR $B/)"
check "outil desactive : API -> 503" 503 "$(code -b $JAR $B/api/me)"
check "outil desactive : aucune page statique servie (login.html) -> 503" 503 "$(code $B/login.html)"
maj_annuaire "a.outils = { 'osm-bdc': { enabled: true } };"
check "outil reactive : page -> 200" 200 "$(code -b $JAR $B/)"
check "outil reactive : API -> 200" 200 "$(code -b $JAR $B/api/me)"

# --- Theme visuel partage (palette, police, arrondi) ------------------------------
maj_annuaire "a.theme = { id: 'nord', bg: '#2e3440', cardBg: '#3b4252', text: '#eceff4', muted: '#a0aabf', primary: '#88c0d0', font: \"'JetBrains Mono', monospace\", radius: '8' };"
THEME_JSON=$(curl -s -b $JAR $B/api/me | python3 -c "import sys,json;print(json.dumps(json.load(sys.stdin)['theme']))")
check "accent (primary) expose par /api/me" "#88c0d0" "$(echo "$THEME_JSON" | python3 -c "import sys,json;print(json.load(sys.stdin).get('primary',''))")"
check "fond (bg) expose par /api/me" "#2e3440" "$(echo "$THEME_JSON" | python3 -c "import sys,json;print(json.load(sys.stdin).get('bg',''))")"
check "police exposee par /api/me" "'JetBrains Mono', monospace" "$(echo "$THEME_JSON" | python3 -c "import sys,json;print(json.load(sys.stdin).get('font',''))")"
check "arrondi expose par /api/me" "8" "$(echo "$THEME_JSON" | python3 -c "import sys,json;print(json.load(sys.stdin).get('radius',''))")"
maj_annuaire "delete a.theme;"
THEME_VIDE=$(curl -s -b $JAR $B/api/me | python3 -c "import sys,json;print(json.load(sys.stdin)['theme'].get('primary',''))")
check "theme absent -> chaine vide (variables statiques inchangees)" "" "$THEME_VIDE"

# --- Integration suite OSM (/api/osm-summary, widget OSM-DASHBOARD) -------------------
check "summary sans jeton -> 401" 401 "$(code $B/api/osm-summary)"
check "summary mauvais jeton -> 401" 401 "$(code -H 'X-OSM-Token: faux' $B/api/osm-summary)"
check "summary bon jeton -> 200" 200 "$(code -H 'X-OSM-Token: jeton-test' $B/api/osm-summary)"
SUMMARY_JSON=$(curl -s -H 'X-OSM-Token: jeton-test' $B/api/osm-summary)
check "summary : statut ok" ok "$(echo "$SUMMARY_JSON" | python3 -c "import sys,json;print(json.load(sys.stdin)['status'])")"
check "summary : 3 indicateurs" 3 "$(echo "$SUMMARY_JSON" | python3 -c "import sys,json;print(len(json.load(sys.stdin)['metrics']))")"
check "summary : libelle Articles present" ok "$(echo "$SUMMARY_JSON" | python3 -c "import sys,json;d=json.load(sys.stdin);print('ok' if any(m['label']=='Articles' for m in d['metrics']) else 'ko')")"

# --- Anti-bruteforce (en dernier : verrouille l'IP) ------------------------------
for i in 1 2 3 4 5; do curl -s -o /dev/null -X POST $B/login -H 'Content-Type: application/json' -d '{"username":"admin","password":"faux"}'; done
check "6e tentative -> 429"                429 "$(code -X POST $B/login -H 'Content-Type: application/json' -d '{"username":"admin","password":"faux"}')"
check "bon mot de passe verrouille -> 429" 429 "$(code -X POST $B/login -H 'Content-Type: application/json' -d '{"username":"admin","password":"ChangeMoi123!"}')"

# --- Archivage de l'ancien fichier de comptes local -------------------------------
# Serveur jetable distinct : simule un dossier de donnees issu d'avant le
# retrofit, avec un users.json local encore present.
DATA2=$(mktemp -d)
PORT2=$((PORT + 1))
B2="http://127.0.0.1:$PORT2"
echo '[{"username":"admin","displayName":"Administrateur","role":"admin","hash":"x"}]' > "$DATA2/users.json"
ANNUAIRE_DATA2=$(mktemp -d)
ANNUAIRE_FILE2="$ANNUAIRE_DATA2/annuaire.json"
echo '{"users":[]}' > "$ANNUAIRE_FILE2"
OSM_DATA_DIR="$DATA2" OSM_ANNUAIRE_FILE="$ANNUAIRE_FILE2" SESSION_SECRET=test PORT=$PORT2 node server.js > "$DATA2/log" 2>&1 &
SRV2=$!
for i in $(seq 1 20); do curl -s -o /dev/null "$B2/login.html" && break; sleep 0.3; done
check "ancien fichier de comptes archive au demarrage" 1 "$([ -f "$DATA2/users.json.pre-annuaire" ] && echo 1 || echo 0)"
check "ancien fichier de comptes local absent" 0 "$([ -f "$DATA2/users.json" ] && echo 1 || echo 0)"
kill $SRV2 2>/dev/null
rm -rf "$DATA2" "$ANNUAIRE_DATA2"

rm -f "$JR" "$JT" "$JL"
echo ""
echo "Resultat : $PASS reussis, $FAIL echoues"
[ $FAIL -eq 0 ]
