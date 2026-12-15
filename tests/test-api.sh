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

# --- CSP strict (script-src 'self' sans unsafe-inline) et scripts statiques --
check "CSP /login.html sans unsafe-inline dans script-src" ok "$(curl -s -D - -o /dev/null $B/login.html | python3 -c "
import sys
csp = next((l.split(':',1)[1].strip() for l in sys.stdin if l.lower().startswith('content-security-policy:')), '')
parts = {p.strip().split()[0]: p.strip() for p in csp.split(';') if p.strip()}
ss = parts.get('script-src', '')
print('ok' if (ss == \"script-src 'self'\" and 'unsafe-inline' not in ss) else ss)")"
check "CSP / sans unsafe-inline dans script-src" ok "$(curl -s -D - -o /dev/null -b $JAR $B/ | python3 -c "
import sys
csp = next((l.split(':',1)[1].strip() for l in sys.stdin if l.lower().startswith('content-security-policy:')), '')
parts = {p.strip().split()[0]: p.strip() for p in csp.split(';') if p.strip()}
ss = parts.get('script-src', '')
print('ok' if (ss == \"script-src 'self'\" and 'unsafe-inline' not in ss) else ss)")"
check "scripts clients externalises servis -> 200" ok "$(
  ok=ok
  for f in /login.js /graph.js /editor.js /app.js; do
    [ "$(code "$B$f")" = "200" ] || ok="ko:$f"
  done
  echo "$ok"
)"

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
# <h2> et non <h1> (phase 3g) : la page a deja son propre <h1> (titre de la
# fiche), les titres Markdown sont decales d'un niveau au rendu pour ne
# jamais le doubler - le "# Titre" tape par l'auteur reste inchange dans
# a['contenu'], seul contenuHtml est decale.
ok = ('<h2>' in c and '<strong>gras</strong>' in c and '<li>item 1</li>' in c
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

# --- Fuite corrigee : historique d'un element purge et restreint (AUDIT-STABILITE-1.0.md 2.1) --
# Avant correction, le titre d'un element purge redevenait visible de tous des qu'il
# n'etait plus retrouvable dans state (limite documentee dans le code lui-meme).
PURGEART=$(A -X POST $B/api/articles -d "{\"titre\":\"Fuite a colmater\",\"format\":\"html\",\"statut\":\"publie\",\"categoryId\":$PSSI,\"contenu\":\"<p>x</p>\"}" | python3 -c "import sys,json;print(json.load(sys.stdin)['id'])")
A -X DELETE $B/api/articles/$PURGEART > /dev/null
A -X DELETE $B/api/trash/articles/$PURGEART > /dev/null
check "non-membre : titre d'un ARTICLE purge absent de l'historique" ok "$(curl -s -b $JT $B/api/history | python3 -c "
import sys,json;print('ok' if not any(h.get('titre')=='Fuite a colmater' for h in json.load(sys.stdin)) else 'ko')")"
check "membre du groupe : titre d'un article purge toujours visible" ok "$(curl -s -b $JR $B/api/history | python3 -c "
import sys,json;print('ok' if any(h.get('titre')=='Fuite a colmater' for h in json.load(sys.stdin)) else 'ko')")"
check "admin : titre d'un article purge toujours visible" ok "$(A $B/api/history | python3 -c "
import sys,json;print('ok' if any(h.get('titre')=='Fuite a colmater' for h in json.load(sys.stdin)) else 'ko')")"

PURGEDOC=$(A -X POST $B/api/documents -d "{\"name\":\"fuite.pdf\",\"categoryId\":$PSSI,\"dataBase64\":\"$B64\"}" | python3 -c "import sys,json;print(json.load(sys.stdin)['id'])")
A -X DELETE $B/api/documents/$PURGEDOC > /dev/null
A -X DELETE $B/api/trash/documents/$PURGEDOC > /dev/null
check "non-membre : nom d'un DOCUMENT purge absent de l'historique" ok "$(curl -s -b $JT $B/api/history | python3 -c "
import sys,json;print('ok' if not any(h.get('titre')=='fuite.pdf' for h in json.load(sys.stdin)) else 'ko')")"
check "membre du groupe : nom d'un document purge toujours visible" ok "$(curl -s -b $JR $B/api/history | python3 -c "
import sys,json;print('ok' if any(h.get('titre')=='fuite.pdf' for h in json.load(sys.stdin)) else 'ko')")"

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

# --- Cycle complet sauvegarde/restauration, binaires compris (AUDIT-STABILITE-1.0.md 1.1) --
# Reproduit le bug reel confirme : une restauration ne doit plus jamais laisser
# une piece jointe ou un document introuvable sur disque.
DOCFILE=$(jget "$DATA/doc.json" "d['file']")
FULLBK=$(A -X POST $B/api/backups | python3 -c "import sys,json;print(json.load(sys.stdin)['file'])")
check "sauvegarde complete : entree marquee avec fichiers" ok "$(A $B/api/backups | python3 -c "
import sys,json;d=json.load(sys.stdin)
b=[x for x in d['backups'] if x['file']=='$FULLBK'][0]
print('ok' if b['avecFichiers'] else 'ko')")"
check "sauvegarde complete : pieces jointes copiees sur disque" ok \
  "$([ -f "$DATA/backups/${FULLBK%.json}-fichiers/attachments/$FILE" ] && [ -f "$DATA/backups/${FULLBK%.json}-fichiers/documents/$DOCFILE" ] && echo ok || echo ko)"
# Perte simulee : le repertoire de donnees (binaires) disparait completement,
# le serveur reste demarre (etat toujours en memoire, comme lors de l'incident reel).
rm -rf "$DATA/attachments" "$DATA/documents"
check "apres perte du dossier de donnees : piece jointe -> 404" 404 "$(code -b $JAR $B/api/attachments/$FILE)"
check "apres perte du dossier de donnees : document -> 404"     404 "$(code -b $JAR $B/api/documents/$DOC/file)"
RESTRESP=$(A -X POST $B/api/backups/restore -d "{\"file\":\"$FULLBK\"}")
check "restauration : binaires signales comme restaures" ok "$(echo "$RESTRESP" | python3 -c "
import sys,json;d=json.load(sys.stdin);print('ok' if d.get('ok') and d.get('filesRestored') else 'ko')")"
check "apres restauration : piece jointe retrouvee -> 200" 200 "$(code -b $JAR $B/api/attachments/$FILE)"
check "apres restauration : document retrouve -> 200"     200 "$(code -b $JAR $B/api/documents/$DOC/file)"
check "apres restauration : contenu de la piece jointe intact" preuve \
  "$(curl -s -b $JAR $B/api/attachments/$FILE)"
check "apres restauration : contenu du document intact" ok "$(curl -s -b $JAR $B/api/documents/$DOC/file | python3 -c "
import sys;c=sys.stdin.read();print('ok' if c.startswith('%PDF-1.4') else 'ko')")"

# --- Couverture ciblee phase 5 (AUDIT-STABILITE-1.0.md 1.1, scenario 2) : restaurer
# une sauvegarde plus ANCIENNE que l'etat courant ne doit jamais detruire de fichier
# depose depuis - seulement le rendre provisoirement invisible depuis l'application
# (l'etat restaure ne le reference plus), recuperable via la sauvegarde de securite
# automatique prise juste avant la restauration (copyDirInto est non destructive). ---
OLDBK=$(A -X POST $B/api/backups | python3 -c "import sys,json;print(json.load(sys.stdin)['file'])")
NEWFILE=$(A -X POST $B/api/articles/$ART/attachments -d "{\"name\":\"apres-sauvegarde.txt\",\"dataBase64\":\"$PJ\"}" | python3 -c "import sys,json;print(json.load(sys.stdin)['file'])")
check "avant restauration : piece jointe deposee apres la sauvegarde -> 200" 200 "$(code -b $JAR $B/api/attachments/$NEWFILE)"
RESTORE_OLD=$(A -X POST $B/api/backups/restore -d "{\"file\":\"$OLDBK\"}")
SAFETY_OLD=$(echo "$RESTORE_OLD" | python3 -c "import sys,json;print(json.load(sys.stdin)['safety'])")
check "restauration d'une sauvegarde plus ancienne : fichier depose depuis toujours present sur disque" ok \
  "$([ -f "$DATA/attachments/$NEWFILE" ] && echo ok || echo ko)"
check "... mais devenu invisible depuis l'application (etat restaure ne le referencant plus)" 404 \
  "$(code -b $JAR $B/api/attachments/$NEWFILE)"
check "... recuperable via la sauvegarde de securite automatique prise juste avant" ok \
  "$([ -f "$DATA/backups/${SAFETY_OLD%.json}-fichiers/attachments/$NEWFILE" ] && echo ok || echo ko)"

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

# --- Liens par titre [[Nom de la page]] (facon Obsidian) -----------------------------
CIBLE_TITRE=$(jget "$DATA/cible.json" "d['titre']")
python3 - "$CIBLE_TITRE" > "$DATA/wiki-payload.json" << 'PY'
import json, sys
t = sys.argv[1]
json.dump({"titre": "Page wiki", "format": "markdown", "statut": "publie",
           "contenu": "Voir [[%s]], [[%s|autre libelle]] et [[Page a creer]]." % (t.upper(), t)}, sys.stdout)
PY
A -X POST $B/api/articles --data-binary @"$DATA/wiki-payload.json" > "$DATA/wiki.json"
WIKI_ID=$(jget "$DATA/wiki.json" "d['id']")
check "lien par titre : rendu en ancre #page/" ok "$(python3 - "$DATA/wiki.json" << 'PY'
import json, sys
c = json.load(open(sys.argv[1]))['contenuHtml']
print('ok' if c.count('href="#page/') == 3 and '>autre libelle</a>' in c else 'ko : ' + c[:400])
PY
)"
check "lien par titre : compte dans les liens entrants (casse ignoree)" ok "$(A $B/api/articles/$CIBLE_ID | python3 -c "
import sys,json;a=json.load(sys.stdin);print('ok' if any(b['titre']=='Page wiki' for b in a.get('backlinks',[])) else 'ko')")"
check "lien par titre vers une page absente : signale en lien mort" ok "$(A "$B/api/maintenance" | python3 -c "
import sys,json;lm=json.load(sys.stdin)['liensMorts'];print('ok' if any('Page a creer' in x['cibles'] for x in lm) else 'ko')")"
A -X PUT $B/api/articles/$CIBLE_ID -d '{"titre":"Cible renommée"}' > "$DATA/renomme.json"
check "renommage : liens [[titre]] mis a jour ailleurs" 2 "$(jget "$DATA/renomme.json" "d.get('liensMisAJour', 0)")"
check "renommage : contenu de la page qui cite reecrit" ok "$(A $B/api/articles/$WIKI_ID | python3 -c "
import sys,json;a=json.load(sys.stdin);print('ok' if '[[Cible renommée]]' in a['contenu'] and '[[Cible renommée|autre libelle]]' in a['contenu'] and '[[Page a creer]]' in a['contenu'] else 'ko : ' + a['contenu'])")"
A -X PUT $B/api/articles/$CIBLE_ID -d "{\"titre\":\"$CIBLE_TITRE\"}" > /dev/null
A -X DELETE $B/api/articles/$WIKI_ID > /dev/null

# --- Procedures : responsable et executions tracees ----------------------------------
A -X POST $B/api/articles -d '{"titre":"Procédure test","format":"markdown","statut":"publie","responsable":"Équipe <b>réseau</b>","contenu":"- [ ] Un\n- [ ] Deux"}' > "$DATA/proc.json"
PROC_ID=$(jget "$DATA/proc.json" "d['id']")
check "responsable enregistre (chevrons retires)" "Équipe bréseau/b" "$(jget "$DATA/proc.json" "d['responsable']")"
check "execution sans etape refusee -> 400" 400 "$(code -b $JAR -H 'Content-Type: application/json' -H "X-CSRF-Token: $CSRF" -X POST $B/api/articles/$PROC_ID/executions -d '{"etapes":[]}')"
A -X POST $B/api/articles/$PROC_ID/executions -d '{"etapes":["Un","Deux"]}' > "$DATA/exec.json"
EXEC_ID=$(jget "$DATA/exec.json" "d['id']")
check "execution demarree avec ses etapes" "2 en_cours" "$(jget "$DATA/exec.json" "str(d['total'])+' '+d['statut']")"
check "seconde execution simultanee refusee -> 409" 409 "$(code -b $JAR -H 'Content-Type: application/json' -H "X-CSRF-Token: $CSRF" -X POST $B/api/articles/$PROC_ID/executions -d '{"etapes":["X"]}')"
A -X PUT $B/api/articles/$PROC_ID/executions/$EXEC_ID/etapes/0 -d '{"fait":true,"note":"ok <script>"}' > "$DATA/exec1.json"
check "etape cochee : qui, quand, note assainie" "1 Administrateur ok script" "$(jget "$DATA/exec1.json" "str(d['faites'])+' '+d['etapes'][0]['par']+' '+d['etapes'][0]['note']")"
A -X POST $B/api/articles/$PROC_ID/executions/$EXEC_ID/cloture -d '{"statut":"terminee"}' > "$DATA/exec2.json"
check "execution close : statut et date de fin" "terminee True" "$(jget "$DATA/exec2.json" "d['statut']+' '+str(bool(d['finishedAt']))")"
check "execution close : plus modifiable -> 409" 409 "$(code -b $JAR -H 'Content-Type: application/json' -H "X-CSRF-Token: $CSRF" -X PUT $B/api/articles/$PROC_ID/executions/$EXEC_ID/etapes/1 -d '{"fait":true}')"
check "historique des executions" 1 "$(A $B/api/articles/$PROC_ID/executions | python3 -c "import sys,json;print(len(json.load(sys.stdin)))")"
A -X DELETE $B/api/articles/$PROC_ID > /dev/null

# --- Proprietes libres ----------------------------------------------------------------
A -X POST $B/api/articles -d '{"titre":"Fiche serveur","format":"markdown","statut":"publie","contenu":"x","proprietes":{"Système":"Debian <12>","Vide":"","__proto__":"x","Criticité":"Haute"}}' > "$DATA/props.json"
check "proprietes : enregistrees, assainies, vides et cles reservees ignorees" "Criticité=Haute|Système=Debian 12" "$(jget "$DATA/props.json" "'|'.join(sorted(k+'='+v for k,v in d['proprietes'].items()))")"
PROPS_ID=$(jget "$DATA/props.json" "d['id']")
A -X PUT $B/api/articles/$PROPS_ID -d '{"titre":"Fiche serveur 2"}' > "$DATA/props2.json"
check "proprietes : conservees lors d'une mise a jour partielle" 2 "$(jget "$DATA/props2.json" "len(d['proprietes'])")"
A -X DELETE $B/api/articles/$PROPS_ID > /dev/null

# --- Apercu Markdown ---------------------------------------------------------------
check "apercu : rendu identique et assaini" ok "$(A -X POST $B/api/preview -d '{"format":"markdown","contenu":"# Titre\n\n**gras**\n\n<script>alert(1)</script>"}' | python3 -c "
import sys,json;h=json.load(sys.stdin)['html']
# <h2> et non <h1> (phase 3g) : voir le commentaire de meme raison plus haut
# ('rendu Markdown assaini').
print('ok' if '<h2>Titre</h2>' in h and '<strong>gras</strong>' in h and 'script' not in h else 'ko : '+h)")"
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

# --- Recherche plein texte dans les PDF deposes (extraction a l'import, brief 3a) ------
# PDF reel (genere hors ligne via LibreOffice, texte "procedure de gestion des acces
# privilegies" ; pdf-parse@1.1.4, seule bibliotheque JS pure sans dependance native
# trouvee - voir server.js et CONTEXTE-PROJET_OSM-BDC.md).
PDFB64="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ZGY6UkRGIHhtbG5zOnJkZj0iaHR0cDovL3d3dy53My5vcmcvMTk5OS8wMi8yMi1yZGYtc3ludGF4LW5zIyI+CiAgPHJkZjpEZXNjcmlwdGlvbiByZGY6YWJvdXQ9IiIgeG1sbnM6cGRmPSJodHRwOi8vbnMuYWRvYmUuY29tL3BkZi8xLjMvIj4KICAgPHBkZjpQcm9kdWNlcj5MaWJyZU9mZmljZSAyNi4yLjQuMiAoWDg2XzY0KTwvcGRmOlByb2R1Y2VyPgogICA8cGRmOlBERlZlcnNpb24+MS43PC9wZGY6UERGVmVyc2lvbj4KICA8L3JkZjpEZXNjcmlwdGlvbj4KICA8cmRmOkRlc2NyaXB0aW9uIHJkZjphYm91dD0iIiB4bWxuczp4bXA9Imh0dHA6Ly9ucy5hZG9iZS5jb20veGFwLzEuMC8iPgogICA8eG1wOkNyZWF0ZURhdGU+MjAyNi0wOS0wM1QyMjozMjowNCswMjowMDwveG1wOkNyZWF0ZURhdGU+CiAgIDx4bXA6TW9kaWZ5RGF0ZT4yMDI2LTA5LTAzVDIyOjMyOjA0KzAyOjAwPC94bXA6TW9kaWZ5RGF0ZT4KICAgPHhtcDpNZXRhZGF0YURhdGU+MjAyNi0wOS0wM1QyMjozMjowNCswMjowMDwveG1wOk1ldGFkYXRhRGF0ZT4KICA8L3JkZjpEZXNjcmlwdGlvbj4KIDwvcmRmOlJERj4KPC94OnhtcG1ldGE+CiAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgCiAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgCiAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgCiAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgCiAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgCiAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgCiAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgCiAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgCiAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgCiAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgCiAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgCiAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgCiAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgCiAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgCiAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgCiAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgCiAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgCiAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgCiAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgCiAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgCiAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgCjw/eHBhY2tldCBlbmQ9InciPz4KCmVuZHN0cmVhbQplbmRvYmoKCjUgMCBvYmoKPDwvVHlwZS9TdHJ1Y3RFbGVtL1MvVGV4dCMyMGJvZHkKL1AgNCAwIFIKL1BnIDEgMCBSCi9BIDw8L08vTGF5b3V0L1BsYWNlbWVudC9CbG9jawo+PgovS1swIF0KPj4KZW5kb2JqCgo0IDAgb2JqCjw8L1R5cGUvU3RydWN0RWxlbS9TL0RvY3VtZW50Ci9QIDE1IDAgUgovUGcgMSAwIFIKL0tbNSAwIFIgIF0KPj4KZW5kb2JqCgoxNSAwIG9iago8PC9UeXBlL1N0cnVjdFRyZWVSb290Ci9QYXJlbnRUcmVlIDE2IDAgUi9Sb2xlTWFwPDwvVGV4dCMyMGJvZHkvUAo+PgovS1s0IDAgUiAgXQo+PgplbmRvYmoKCjE2IDAgb2JqCjw8L051bXNbCjAgWyA1IDAgUiBdCl0+PgplbmRvYmoKCjYgMCBvYmoKPDwvVHlwZS9QYWdlcwovUmVzb3VyY2VzIDEzIDAgUgovS2lkc1sgMSAwIFIgXQovQ291bnQgMT4+CmVuZG9iagoKMTcgMCBvYmoKPDwvVHlwZS9DYXRhbG9nL1BhZ2VzIDYgMCBSCi9QYWdlTW9kZS9Vc2VPdXRsaW5lcwovU3RydWN0VHJlZVJvb3QgMTUgMCBSCi9MYW5nKGZyLUZSKQovTWFya0luZm88PC9NYXJrZWQgdHJ1ZT4+Ci9NZXRhZGF0YSAxNCAwIFI+PgplbmRvYmoKCjE4IDAgb2JqCjw8L1Byb2R1Y2VyPEZFRkYwMDRDMDA2OTAwNjIwMDcyMDA2NTAwNEYwMDY2MDA2NjAwNjkwMDYzMDA2NTAwMjAwMDMyMDAzNjAwMkUwMDMyMDAyRTAwMzQwMDJFMDAzMjAwMjAwMDI4MDA1ODAwMzgwMDM2MDA1RjAwMzYwMDM0MDAyOT4vQ3JlYXRpb25EYXRlKEQ6MjAyNjA5MDMyMjMyMDQrMDInMDAnKT4+CmVuZG9iagoKeHJlZgowIDE5CjAwMDAwMDAwMDAgNjU1MzUgZiAKMDAwMDAwNzc5OCAwMDAwMCBuIAowMDAwMDAwMDE5IDAwMDAwIG4gCjAwMDAwMDAyOTkgMDAwMDAgbiAKMDAwMDAxMzA0MyAwMDAwMCBuIAowMDAwMDEyOTMxIDAwMDAwIG4gCjAwMDAwMTMyNjcgMDAwMDAgbiAKMDAwMDAwMDMxOSAwMDAwMCBuIAowMDAwMDA2OTA3IDAwMDAwIG4gCjAwMDAwMDY5MjggMDAwMDAgbiAKMDAwMDAwNzEyMyAwMDAwMCBuIAowMDAwMDA3NDg3IDAwMDAwIG4gCjAwMDAwMDc3MTEgMDAwMDAgbiAKMDAwMDAwNzc0NCAwMDAwMCBuIAowMDAwMDA3OTQ3IDAwMDAwIG4gCjAwMDAwMTMxMjQgMDAwMDAgbiAKMDAwMDAxMzIyNSAwMDAwMCBuIAowMDAwMDEzMzQxIDAwMDAwIG4gCjAwMDAwMTM0ODkgMDAwMDAgbiAKdHJhaWxlcgo8PC9TaXplIDE5L1Jvb3QgMTcgMCBSCi9JbmZvIDE4IDAgUgovSUQgWyA8NThGREU3QzQ3MzEzODFCRTUzRjNCOUJENUI1NEVEQUY+Cjw1OEZERTdDNDczMTM4MUJFNTNGM0I5QkQ1QjU0RURBRj4gXQovRG9jQ2hlY2tzdW0gLzk3QzEwQ0JERTdBRDc0ODFBRTkyRDAyM0IzREIwOTg0Cj4+CnN0YXJ0eHJlZgoxMzY4MAolJUVPRgo="
PDFRESP=$(A -X POST $B/api/documents -d "{\"name\":\"document-technique.pdf\",\"categoryId\":$PSSI,\"dataBase64\":\"$PDFB64\"}")
check "extraction de texte reussie a l'import (PDF reel)" True "$(echo "$PDFRESP" | python3 -c "import sys,json;print(json.load(sys.stdin)['texteExtrait'])")"
PDFDOC=$(echo "$PDFRESP" | python3 -c "import sys,json;print(json.load(sys.stdin)['id'])")
check "recherche dans le TEXTE du PDF (pas seulement son nom)" ok "$(A "$B/api/search?q=privilegies" | python3 -c "
import sys,json;d=json.load(sys.stdin)
doc=[x for x in d['documents'] if x['id']==$PDFDOC]
print('ok' if doc and doc[0]['champ']=='contenu' and 'privilegies' in doc[0]['extrait'] else 'ko')")"
check "recherche dans un PDF restreint : invisible au non-membre" 0 "$(curl -s -b $JT "$B/api/search?q=privilegies" | python3 -c "
import sys,json;d=json.load(sys.stdin);print(len([x for x in d['documents'] if x['id']==$PDFDOC]))")"
check "recherche dans un PDF restreint : visible au membre" 1 "$(curl -s -b $JR "$B/api/search?q=privilegies" | python3 -c "
import sys,json;d=json.load(sys.stdin);print(len([x for x in d['documents'] if x['id']==$PDFDOC]))")"
# PDF illisible (fixture $B64 existante : entete %PDF-1.4 mais pas un vrai PDF) : le
# depot reste accepte, l'extraction echoue sans bloquer - AUDIT-STABILITE-1.0.md, meme
# esprit que la tolerance de panne deja appliquee aux sauvegardes/restaurations.
FAKEPDF=$(A -X POST $B/api/documents -d "{\"name\":\"illisible.pdf\",\"dataBase64\":\"$B64\"}")
check "PDF illisible : depot quand meme accepte" ok "$(echo "$FAKEPDF" | python3 -c "import sys,json;d=json.load(sys.stdin);print('ok' if d.get('id') else 'ko')")"
check "PDF illisible : extraction non marquee reussie" False "$(echo "$FAKEPDF" | python3 -c "import sys,json;print(json.load(sys.stdin)['texteExtrait'])")"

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

# --- Commentaires (activables, brief 3d) ------------------------------------------
check "commentaires desactives par defaut" False "$(A $B/api/settings | python3 -c "import sys,json;print(json.load(sys.stdin)['commentsEnabled'])")"
check "commentaires desactives : lecture -> 404" 404 "$(code -b $JAR $B/api/articles/$ART/comments)"
check "commentaires desactives : ecriture -> 404" 404 "$(code -b $JAR -X POST $B/api/articles/$ART/comments -H 'Content-Type: application/json' -H "X-CSRF-Token: $CSRF" -d '{"texte":"x"}')"

A -X PUT $B/api/settings -d '{"title":"OSM-BDC","commentsEnabled":true}' > /dev/null
check "commentaires actives par l'admin" True "$(A $B/api/settings | python3 -c "import sys,json;print(json.load(sys.stdin)['commentsEnabled'])")"

# Lecteur d'astreinte (brief) : un compte en lecture seule doit pouvoir commenter
# un article auquel il a acces (ici $REVART, non restreint - $ART, restreint au
# groupe RSSI, sert plus bas a verifier l'heritage du controle d'acces).
COM1=$(curl -s -b $JL -H 'Content-Type: application/json' -H "X-CSRF-Token: $CL" -X POST "$B/api/articles/$REVART/comments" -d '{"texte":"Procedure perimee, a revoir <script>alert(1)</script>"}')
check "lecture seule : commentaire accepte" ok "$(echo "$COM1" | python3 -c "import sys,json;d=json.load(sys.stdin);print('ok' if d.get('id') else 'ko')")"
check "commentaire assaini : chevrons retires" ok "$(echo "$COM1" | python3 -c "
import sys,json;d=json.load(sys.stdin);print('ok' if '<' not in d['texte'] and '>' not in d['texte'] else 'ko')")"
COM1ID=$(echo "$COM1" | python3 -c "import sys,json;print(json.load(sys.stdin)['id'])")

check "commentaire herite du controle d'acces : non-membre -> 404" 404 "$(code -b $JT $B/api/articles/$ART/comments)"
COM2=$(curl -s -b $JR -H 'Content-Type: application/json' -H "X-CSRF-Token: $CR" -X POST "$B/api/articles/$ART/comments" -d '{"texte":"Second commentaire, sur un article restreint"}')
check "membre : commentaire sur un article restreint accepte" ok "$(echo "$COM2" | python3 -c "import sys,json;d=json.load(sys.stdin);print('ok' if d.get('id') else 'ko')")"
check "non-membre : ecriture d'un commentaire sur un article restreint -> 404" 404 "$(code -b $JT -X POST $B/api/articles/$ART/comments -H 'Content-Type: application/json' -H "X-CSRF-Token: $CT" -d '{"texte":"x"}')"
COM2ID=$(echo "$COM2" | python3 -c "import sys,json;print(json.load(sys.stdin)['id'])")

check "suppression par un autre compte non admin -> 403" 403 "$(code -b $JR -X DELETE "$B/api/articles/$REVART/comments/$COM1ID" -H "X-CSRF-Token: $CR")"
check "suppression par l'auteur -> ok" 200 "$(code -b $JL -X DELETE "$B/api/articles/$REVART/comments/$COM1ID" -H "X-CSRF-Token: $CL")"
check "commentaire retire" 0 "$(A $B/api/articles/$REVART/comments | python3 -c "import sys,json;print(len(json.load(sys.stdin)))")"

# Suppression par un admin, quel que soit l'auteur du commentaire.
check "suppression par un admin (pas l'auteur)" 200 "$(code -b $JAR -X DELETE "$B/api/articles/$ART/comments/$COM2ID" -H "X-CSRF-Token: $CSRF")"

check "historique : ajout et suppression de commentaires traces" ok "$(A $B/api/history | python3 -c "
import sys,json;d=json.load(sys.stdin)
actions=[h['action'] for h in d]
print('ok' if 'commentaire_ajout' in actions and 'commentaire_suppression' in actions else 'ko')")"

A -X PUT $B/api/settings -d '{"title":"OSM-BDC","commentsEnabled":false}' > /dev/null

# --- Favoris et "recemment consultes" personnels (brief 3e) -----------------------
# Distinct d'"epingle" (editorial, global) : purement prive, jamais journalise
# dans l'historique partage (a la difference des commentaires, v8.23) - une
# preference de lecture n'a rien a faire dans un journal que d'autres comptes
# peuvent consulter.
check "prefs par defaut : aucun favori ni recent" ok "$(curl -s -b $JL $B/api/prefs | python3 -c "
import sys,json;d=json.load(sys.stdin);print('ok' if d['favoris']==[] and d['recents']==[] else 'ko')")"

check "favori : type invalide -> 400" 400 "$(code -b $JAR -X PUT $B/api/prefs/favoris/bidule/1 -H "X-CSRF-Token: $CSRF")"
check "favori : contenu inexistant -> 404" 404 "$(code -b $JAR -X PUT $B/api/prefs/favoris/article/999999999 -H "X-CSRF-Token: $CSRF")"
check "favori : article restreint, non-membre -> 404" 404 "$(code -b $JT -X PUT "$B/api/prefs/favoris/article/$ART" -H "X-CSRF-Token: $CT")"

check "favori ajoute (compte en lecture seule)" ok "$(curl -s -b $JL -X PUT "$B/api/prefs/favoris/article/$REVART" -H "X-CSRF-Token: $CL" | python3 -c "
import sys,json;d=json.load(sys.stdin);print('ok' if any(f['type']=='article' and f['id']==$REVART for f in d['favoris']) else 'ko')")"
check "favori idempotent (ajoute deux fois)" 1 "$(curl -s -b $JL -X PUT "$B/api/prefs/favoris/article/$REVART" -H "X-CSRF-Token: $CL" | python3 -c "
import sys,json;d=json.load(sys.stdin);print(len([f for f in d['favoris'] if f['type']=='article' and f['id']==$REVART]))")"
check "favori d'un document (compte membre du groupe restreint)" ok "$(curl -s -b $JR -X PUT "$B/api/prefs/favoris/document/$DOC" -H "X-CSRF-Token: $CR" | python3 -c "
import sys,json;d=json.load(sys.stdin);print('ok' if any(f['type']=='document' and f['id']==$DOC for f in d['favoris']) else 'ko')")"
check "favoris prives : invisibles a un autre compte" ok "$(curl -s -b $JAR $B/api/prefs | python3 -c "
import sys,json;d=json.load(sys.stdin);print('ok' if d['favoris']==[] else 'ko')")"
check "favori retire" 0 "$(curl -s -b $JL -X DELETE "$B/api/prefs/favoris/article/$REVART" -H "X-CSRF-Token: $CL" | python3 -c "
import sys,json;d=json.load(sys.stdin);print(len([f for f in d['favoris'] if f['type']=='article' and f['id']==$REVART]))")"

# Recemment consultes : dedoublonne (une meme page vue plusieurs fois ne
# s'empile pas), et herite lui aussi du controle d'acces.
curl -s -b $JL -X POST "$B/api/prefs/recent" -H 'Content-Type: application/json' -H "X-CSRF-Token: $CL" -d "{\"type\":\"article\",\"id\":$REVART}" > /dev/null
curl -s -b $JL -X POST "$B/api/prefs/recent" -H 'Content-Type: application/json' -H "X-CSRF-Token: $CL" -d "{\"type\":\"article\",\"id\":$REVART}" > /dev/null
check "recent : pas de doublon sur la meme page revisitee" 1 "$(curl -s -b $JL $B/api/prefs | python3 -c "import sys,json;print(len(json.load(sys.stdin)['recents']))")"
check "recent : herite du controle d'acces, non-membre -> 404" 404 "$(code -b $JT -X POST "$B/api/prefs/recent" -H 'Content-Type: application/json' -H "X-CSRF-Token: $CT" -d "{\"type\":\"article\",\"id\":$ART}")"

# Sauvegarde/restauration : les preferences suivent le meme cycle complet que le
# reste (phase 2a, v8.17) - verifie qu'elles n'ont pas ete oubliees par
# l'extension du snapshot de sauvegarde.
PREFSBK=$(A -X POST $B/api/backups | python3 -c "import sys,json;print(json.load(sys.stdin)['file'])")
curl -s -b $JR -X DELETE "$B/api/prefs/favoris/document/$DOC" -H "X-CSRF-Token: $CR" > /dev/null
check "avant restauration : favori document retire" 0 "$(curl -s -b $JR $B/api/prefs | python3 -c "
import sys,json;d=json.load(sys.stdin);print(len([f for f in d['favoris'] if f['type']=='document']))")"
A -X POST $B/api/backups/restore -d "{\"file\":\"$PREFSBK\"}" > /dev/null
check "apres restauration : favori document retrouve" ok "$(curl -s -b $JR $B/api/prefs | python3 -c "
import sys,json;d=json.load(sys.stdin);print('ok' if any(f['type']=='document' and f['id']==$DOC for f in d['favoris']) else 'ko')")"

# --- Comptes : gestion retiree, centralisee dans OSM-ANNUAIRE --------------------
check "roster expose le role (lecture seule)" lecture "$(A $B/api/users | python3 -c "
import sys,json;u=[x for x in json.load(sys.stdin) if x['username']=='lecteur'][0];print(u['role'])")"
check "creation de compte retiree -> 404" 404 "$(code -b $JAR -X POST $B/api/users -H 'Content-Type: application/json' -H "X-CSRF-Token: $CSRF" -d '{"username":"x","role":"lecture","password":"12345678"}')"
check "modification de compte retiree -> 404" 404 "$(code -b $JAR -X PUT $B/api/users/admin -H 'Content-Type: application/json' -H "X-CSRF-Token: $CSRF" -d '{"role":"lecture"}')"
check "suppression de compte retiree -> 404" 404 "$(code -b $JAR -X DELETE $B/api/users/admin -H "X-CSRF-Token: $CSRF")"

# --- Export / import -------------------------------------------------------------
curl -s -b $JAR $B/api/export > "$DATA/export.json"
NBART=$(A $B/api/articles | python3 -c "import sys,json;print(len(json.load(sys.stdin)))")
IMPRESP=$(A -X POST $B/api/import --data-binary @"$DATA/export.json")
IMPOK=$(echo "$IMPRESP" | python3 -c "
import sys,json;d=json.load(sys.stdin);print('ok' if d.get('articles')>=$NBART and d.get('documents')>=1 and d.get('safety','').startswith('backup-') else 'ko')")
check "import de l'export (articles et documents conserves)" ok "$IMPOK"
IMPSAFETY=$(echo "$IMPRESP" | python3 -c "import sys,json;print(json.load(sys.stdin)['safety'])")
check "sauvegarde de securite creee avant import (fichiers compris)" ok \
  "$([ -f "$DATA/backups/$IMPSAFETY" ] && [ -d "$DATA/backups/${IMPSAFETY%.json}-fichiers" ] && echo ok || echo ko)"
check "acces restreint conserve apres import" 404 "$(code -b $JT $B/api/articles/$ART)"

# --- Export / import complet en archive ZIP (fichiers compris) -------------------
check "export ZIP en lecture -> 403" 403 "$(code -b $JL $B/api/export-archive)"
check "export ZIP -> 200" 200 "$(curl -s -b $JAR -o "$DATA/export.zip" -w '%{http_code}' $B/api/export-archive)"
check "export ZIP : archive valide, export JSON et fichiers des documents inclus" ok "$(python3 - "$DATA/export.zip" "$DATA" <<'PY'
import sys, zipfile, os, json
z = zipfile.ZipFile(sys.argv[1])
noms = z.namelist()
ok = z.testzip() is None and 'osm-bdc-export.json' in noms and 'LISEZMOI.txt' in noms
etat = json.loads(z.read('osm-bdc-export.json'))['state']
for d in etat['documents']:
    if os.path.exists(os.path.join(sys.argv[2], 'documents', d['file'])):
        ok = ok and ('documents/' + d['file']) in noms
for a in etat['articles']:
    for att in a.get('attachments') or []:
        if os.path.exists(os.path.join(sys.argv[2], 'attachments', att['file'])):
            ok = ok and ('attachments/' + att['file']) in noms
print('ok' if ok and any(n.startswith('documents/') for n in noms) else 'ko')
PY
)"
# perte des fichiers sur le serveur (nouvelle machine) : l'import ZIP les restaure
DOCFILE=$(A $B/api/documents/$DOC | python3 -c "import sys,json;print(json.load(sys.stdin)['file'])")
mv "$DATA/documents/$DOCFILE" "$DATA/doc-retire.bin"
check "document absent du disque -> 404" 404 "$(code -b $JAR $B/api/documents/$DOC/file)"
ZIPRESP=$(curl -s -b $JAR -X POST -H 'Content-Type: application/zip' -H "X-CSRF-Token: $CSRF" --data-binary @"$DATA/export.zip" $B/api/import-archive)
check "import ZIP : fichiers restaures, aucun manquant" ok "$(echo "$ZIPRESP" | python3 -c "
import sys,json;d=json.load(sys.stdin);print('ok' if d.get('ok') and d.get('fichiers',0)>=1 and d.get('manquants')==0 and d.get('safety','').startswith('backup-') else 'ko : '+str(d))")"
check "import ZIP : document de nouveau servi a l'identique" ok "$(curl -s -b $JAR $B/api/documents/$DOC/file | cmp -s - "$DATA/doc-retire.bin" && echo ok || echo ko)"
check "import ZIP en lecture -> 403" 403 "$(code -b $JL -X POST -H 'Content-Type: application/zip' --data-binary @"$DATA/export.zip" $B/api/import-archive)"
echo "pas une archive" > "$DATA/faux.zip"
check "import ZIP : fichier qui n'est pas une archive -> 400" 400 "$(code -b $JAR -X POST -H 'Content-Type: application/zip' -H "X-CSRF-Token: $CSRF" --data-binary @"$DATA/faux.zip" $B/api/import-archive)"
python3 - "$DATA/export.zip" "$DATA/abime.zip" <<'PY'
import sys
b = bytearray(open(sys.argv[1], 'rb').read())
i = b.find(b'documents/')            # premier fichier de document (en-tete local)
i = b.find(b'%PDF', i) if b.find(b'%PDF', i) > 0 else i + 200
b[i + 20] ^= 0xFF
open(sys.argv[2], 'wb').write(b)
PY
check "import ZIP : archive endommagee refusee entiere -> 400" 400 "$(code -b $JAR -X POST -H 'Content-Type: application/zip' -H "X-CSRF-Token: $CSRF" --data-binary @"$DATA/abime.zip" $B/api/import-archive)"

# --- Import Markdown avec ses images (liens relatifs reecrits) ------------------
PNGB64=$(printf '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082' | python3 -c "import sys,binascii,base64;print(base64.b64encode(binascii.unhexlify(sys.stdin.read().strip())).decode())")
MDIMP=$(A -X POST $B/api/articles/import-markdown -d "{\"files\":[{\"name\":\"note.md\",\"content\":\"# Note avec image\\n\\n![schema](images/Sch%C3%A9ma%20r%C3%A9seau.png)\\n\\n![web](https://exemple.org/x.png)\"}],\"assets\":[{\"name\":\"schéma réseau.png\",\"dataBase64\":\"$PNGB64\"},{\"name\":\"inutile.png\",\"dataBase64\":\"$PNGB64\"}]}")
MDID=$(echo "$MDIMP" | python3 -c "import sys,json;print(json.load(sys.stdin)['created'][0]['id'])")
check "import Markdown : fichier non cite signale" ok "$(echo "$MDIMP" | python3 -c "
import sys,json;d=json.load(sys.stdin);print('ok' if d['fichiersNonCites']==['inutile.png'] and d['created'][0]['fichiers']==1 else 'ko : '+str(d))")"
MDURL=$(A $B/api/articles/$MDID | python3 -c "
import sys,json,re;a=json.load(sys.stdin);m=re.search(r'\]\((/api/attachments/[^)]+)\)',a['contenu']);print(m.group(1) if m and 'https://exemple.org/x.png' in a['contenu'] else 'ko')")
check "import Markdown : lien d'image relatif reecrit vers la piece jointe" ok "$(case "$MDURL" in /api/attachments/*) echo ok;; *) echo "ko $MDURL";; esac)"
check "import Markdown : image importee servie" 200 "$(code -b $JAR $B$MDURL)"

# --- Garantie de migration a l'import (AUDIT-STABILITE-1.0.md 1.4 et 3) ---------------
# Un import v1 (categorie en chaine, pas de version, pas de documents/modeles) doit
# suivre la meme chaine de migration qu'un chargement depuis disque, pas juste etre
# etiquete "v4" sans en avoir la forme.
V1IMPORT='{"state":{"meta":{"categories":["Ancien"]},"articles":[{"id":501,"ref":"ART-0501","titre":"Article v1 importe","categorie":"Ancien","contenu":"<p>Contenu v1</p>"}]}}'
check "import v1 : chaine de migration executee" ok "$(A -X POST $B/api/import -d "$V1IMPORT" | python3 -c "
import sys,json;d=json.load(sys.stdin);print('ok' if d.get('ok') else 'ko')")"
check "import v1 : categorie 'Ancien' recreee (ex meta.categories)" ok "$(A $B/api/categories | python3 -c "
import sys,json;print('ok' if any(c['name']=='Ancien' for c in json.load(sys.stdin)) else 'ko')")"
check "import v1 : article rattache a sa categorie, format et rendu poses" ok "$(A $B/api/articles | python3 -c "
import sys,json
a=[x for x in json.load(sys.stdin) if x['titre']=='Article v1 importe'][0]
print('ok' if a['categoryId'] and a['format']=='html' and 'Contenu v1' in a['contenuHtml'] else 'ko')")"
check "import v1 : modeles de page par defaut recrees (migration v3->v4 executee)" 6 \
  "$(A $B/api/templates | python3 -c "import sys,json;print(len(json.load(sys.stdin)))")"
FUTUREIMPORT='{"state":{"meta":{"version":99},"articles":[]}}'
check "import : schema plus recent que ce serveur -> 400" 400 \
  "$(code -b $JAR -X POST $B/api/import -H 'Content-Type: application/json' -H "X-CSRF-Token: $CSRF" -d "$FUTUREIMPORT")"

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

# --- Ameliorations 1.1.0 ----------------------------------------------------------
# 1. Recherche insensible aux accents (articles et documents)
A -X POST $B/api/articles -d '{"titre":"Procédure de sécurité réseau","format":"markdown","statut":"publie","tags":["réseau"],"contenu":"Vérification périodique des pare-feu."}' > "$DATA/acc_art.json"
ACC_ART_ID=$(jget "$DATA/acc_art.json" "d['id']")
ACC_ART_REF=$(jget "$DATA/acc_art.json" "d['ref']")
check "recherche sans accents : 'securite' trouve 'sécurité'" ok "$(A "$B/api/search?q=securite+reseau" | python3 -c "
import sys,json;titres=[a['titre'] for a in json.load(sys.stdin)['articles']]
print('ok' if 'Procédure de sécurité réseau' in titres else 'ko : '+str(titres))")"
check "recherche sans accents : 'periodique' trouve 'périodique' dans le corps" ok "$(A "$B/api/search?q=periodique" | python3 -c "
import sys,json;d=json.load(sys.stdin)['articles']
print('ok' if any(a['id']==$ACC_ART_ID and 'périodique' in a['extrait'] for a in d) else 'ko')")"

# 2. Remplacement du fichier binaire sur un document existant (meme DOC-xxxx)
UPDOC_JSON=$(A -X POST $B/api/documents -d "{\"name\":\"charte.txt\",\"description\":\"Version initiale\",\"dataBase64\":\"$(printf 'contenu v1 initial' | base64)\"}")
UPDOC_ID=$(echo "$UPDOC_JSON" | python3 -c "import sys,json;print(json.load(sys.stdin)['id'])")
UPDOC_REF=$(echo "$UPDOC_JSON" | python3 -c "import sys,json;print(json.load(sys.stdin)['ref'])")
A -X PUT $B/api/documents/$UPDOC_ID -d "{\"name\":\"charte.pdf\",\"fileName\":\"charte.pdf\",\"dataBase64\":\"$PDFB64\"}" > "$DATA/updoc.json"
check "remplacement document : meme reference DOC conservee" "$UPDOC_REF" "$(jget "$DATA/updoc.json" "d['ref']")"
check "remplacement document : nouveau PDF extrait pour la recherche" ok "$(A "$B/api/search?q=privilegies&type=documents" | python3 -c "
import sys,json;d=json.load(sys.stdin)['documents']
print('ok' if any(x['id']==$UPDOC_ID and x['champ']=='contenu' for x in d) else 'ko')")"

# 3. Liens internes vers documents [[DOC-xxxx]] + resolution dans export PDF
LINKDOC_JSON=$(A -X POST $B/api/articles -d "{\"titre\":\"Article liant un document\",\"format\":\"markdown\",\"statut\":\"publie\",\"contenu\":\"Voir [[$UPDOC_REF]] et [[$ACC_ART_REF]] ainsi que [[DOC-9999]].\"}")
LINKDOC_ID=$(echo "$LINKDOC_JSON" | python3 -c "import sys,json;print(json.load(sys.stdin)['id'])")
check "lien interne [[DOC-xxxx]] transforme en ancre" ok "$(echo "$LINKDOC_JSON" | python3 -c "
import sys,json;h=json.load(sys.stdin)['contenuHtml']
print('ok' if 'href=\"#$UPDOC_REF\"' in h else 'ko : '+h)")"
check "entretien : [[DOC-xxxx]] valide accepte, [[DOC-9999]] signale mort" ok "$(A "$B/api/maintenance" | python3 -c "
import sys,json;lm=json.load(sys.stdin)['liensMorts']
e=[x for x in lm if x['id']==$LINKDOC_ID]
print('ok' if e and 'DOC-9999' in e[0]['cibles'] and '$UPDOC_REF' not in e[0]['cibles'] else 'ko : '+str(e))")"
check "export PDF : titres des liens internes ART et DOC resolus" ok "$(curl -s -b $JAR "$B/api/articles/$LINKDOC_ID/print?print=0" | python3 -c "
import sys;h=sys.stdin.read()
print('ok' if 'Procédure de sécurité réseau' in h and 'charte.pdf' in h else 'ko')")"

# 4. Export PDF de branche : ancres intra-branche reecrites en #art-<id>
BR_CAT=$(A -X POST $B/api/categories -d '{"name":"Branche liens"}' | python3 -c "import sys,json;print(json.load(sys.stdin)['id'])")
A -X PUT $B/api/articles/$ACC_ART_ID -d "{\"categoryId\":$BR_CAT}" > /dev/null
A -X PUT $B/api/articles/$LINKDOC_ID -d "{\"categoryId\":$BR_CAT}" > /dev/null
check "PUT partiel (categoryId seul) : contenu serveur preserve" ok "$(A $B/api/articles/$ACC_ART_ID | python3 -c "
import sys,json;a=json.load(sys.stdin)
print('ok' if a['categoryId']==$BR_CAT and 'pare-feu' in a['contenu'] else 'ko')")"
check "export PDF de branche : lien intra-branche pointe vers #art-<id>" ok "$(curl -s -b $JAR "$B/api/categories/$BR_CAT/export-pdf?print=0" | python3 -c "
import sys;h=sys.stdin.read()
print('ok' if 'href=\"#art-$ACC_ART_ID\"' in h else 'ko')")"

# 5. Verrouillage optimiste (409 Conflict sur expectedUpdatedAt perime)
OLD_TS=$(A $B/api/articles/$ACC_ART_ID | python3 -c "import sys,json;print(json.load(sys.stdin)['updatedAt'])")
sleep 0.05
A -X PUT $B/api/articles/$ACC_ART_ID -d '{"titre":"Procédure de sécurité réseau v2"}' > /dev/null
check "verrouillage optimiste : expectedUpdatedAt perime -> 409" 409 \
  "$(code -b $JAR -X PUT $B/api/articles/$ACC_ART_ID -H 'Content-Type: application/json' -H "X-CSRF-Token: $CSRF" -d "{\"titre\":\"Ecrasement\",\"expectedUpdatedAt\":\"$OLD_TS\"}")"

# 6. Sauvegarde et restauration des versions (revisions/) + rejet schema futur
REV_COUNT_AVANT=$(A $B/api/articles/$ACC_ART_ID/revisions | python3 -c "import sys,json;print(len(json.load(sys.stdin)))")
REVBK=$(A -X POST $B/api/backups | python3 -c "import sys,json;print(json.load(sys.stdin)['file'])")
rm -rf "$DATA/revisions"
check "avant restauration : versions supprimees du disque" 0 "$(A $B/api/articles/$ACC_ART_ID/revisions | python3 -c "import sys,json;print(len(json.load(sys.stdin)))")"
A -X POST $B/api/backups/restore -d "{\"file\":\"$REVBK\"}" > /dev/null
check "apres restauration : versions retrouvees depuis la sauvegarde" "$REV_COUNT_AVANT" "$(A $B/api/articles/$ACC_ART_ID/revisions | python3 -c "import sys,json;print(len(json.load(sys.stdin)))")"
echo '{"createdAt":"2026-01-01T00:00:00Z","state":{"meta":{"version":99},"articles":[]}}' > "$DATA/backups/backup-futur-test.json"
check "restauration sauvegarde schema futur -> 400" 400 \
  "$(code -b $JAR -X POST $B/api/backups/restore -H 'Content-Type: application/json' -H "X-CSRF-Token: $CSRF" -d '{"file":"backup-futur-test.json"}')"
rm -f "$DATA/backups/backup-futur-test.json"

# 7. Historique : noms de categories restreintes et groupes masques aux non-membres
GRP_CONF=$(A -X POST $B/api/groups -d '{"name":"ComiteSecret"}' | python3 -c "import sys,json;print(json.load(sys.stdin)['id'])")
CAT_CONF=$(A -X POST $B/api/categories -d "{\"name\":\"BrancheConfidentielle\",\"groupIds\":[$GRP_CONF]}" | python3 -c "import sys,json;print(json.load(sys.stdin)['id'])")
check "historique : categorie restreinte invisible au non-membre" ok "$(curl -s -b $JT $B/api/history | python3 -c "
import sys,json;d=json.load(sys.stdin)
print('ok' if not any('BrancheConfidentielle' in (h.get('details') or '') for h in d) else 'ko')")"
check "historique : creation de groupe invisible au non-admin" ok "$(curl -s -b $JT $B/api/history | python3 -c "
import sys,json;d=json.load(sys.stdin)
print('ok' if not any('ComiteSecret' in (h.get('details') or '') for h in d) else 'ko')")"
A -X DELETE $B/api/categories/$CAT_CONF > /dev/null
check "historique : suppression de categorie restreinte invisible au non-admin" ok "$(curl -s -b $JT $B/api/history | python3 -c "
import sys,json;d=json.load(sys.stdin)
print('ok' if not any('BrancheConfidentielle' in (h.get('details') or '') for h in d) else 'ko')")"
check "historique : admin voit toujours les evenements groupes et categories" ok "$(A $B/api/history | python3 -c "
import sys,json;d=json.load(sys.stdin)
print('ok' if any('ComiteSecret' in (h.get('details') or '') for h in d) and any('BrancheConfidentielle' in (h.get('details') or '') for h in d) else 'ko')")"

# 8. Date de revue du jour : pas encore classee en revueDepassee (coherence client/serveur)
TODAY_ISO=$(date +"%Y-%m-%d")
TODAY_ART=$(A -X POST $B/api/articles -d "{\"titre\":\"Revue aujourd'hui\",\"format\":\"html\",\"statut\":\"publie\",\"contenu\":\"<p>ok</p>\",\"dateRevue\":\"$TODAY_ISO\"}" | python3 -c "import sys,json;print(json.load(sys.stdin)['id'])")
check "entretien : date de revue du jour non classee depassee" ok "$(A "$B/api/maintenance" | python3 -c "
import sys,json;rd=json.load(sys.stdin)['revueDepassee']
print('ok' if not any(x['id']==$TODAY_ART for x in rd) else 'ko')")"

# --- Ameliorations 1.3.0 : details/summary, taches Markdown, duplication -----
DET_JSON=$(A -X POST $B/api/articles -d '{"titre":"Fiche 1.3","format":"markdown","statut":"publie","contenu":"- [ ] Première tâche\n- [x] Seconde tâche\n\n<details><summary>Voir le détail</summary><p>Contenu</p><script>evil()</script></details>"}')
DET_ID=$(echo "$DET_JSON" | python3 -c "import sys,json;print(json.load(sys.stdin)['id'])")
check "Markdown : cases a cocher conservees en [ ] / [x]" ok "$(echo "$DET_JSON" | python3 -c "
import sys,json;h=json.load(sys.stdin)['contenuHtml']
print('ok' if '[ ] Première tâche' in h and '[x] Seconde tâche' in h else 'ko : '+h)")"
check "assainisseur : details/summary conserves et script retire" ok "$(echo "$DET_JSON" | python3 -c "
import sys,json;h=json.load(sys.stdin)['contenuHtml']
print('ok' if '<details>' in h and '<summary>Voir le détail</summary>' in h and 'script' not in h else 'ko : '+h)")"
DUP_JSON=$(A -X POST $B/api/articles/$DET_ID/duplicate)
check "duplication article : brouillon copie avec nouvelle reference" ok "$(echo "$DUP_JSON" | python3 -c "
import sys,json;d=json.load(sys.stdin)
print('ok' if d.get('titre')=='Copie de Fiche 1.3' and d.get('statut')=='brouillon' and d.get('id')!=$DET_ID and '[ ] Première tâche' in d.get('contenu','') else 'ko : '+str(d))")"
CSRF_JL=$(curl -s -b $JL $B/api/me | python3 -c "import sys,json;print(json.load(sys.stdin)['csrf'])")
check "duplication en lecture seule -> 403" 403 \
  "$(code -b $JL -X POST $B/api/articles/$DET_ID/duplicate -H "X-CSRF-Token: $CSRF_JL")"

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

# --- Garantie de migration : base v4 minimale, ecrite a la main (AUDIT-STABILITE-1.0.md 3) --
# Serveur jetable distinct : un bdc.json v4 ecrit directement (pas produit par le code)
# doit demarrer sans la moindre migration et sans perte de son contenu.
DATA3=$(mktemp -d)
PORT3=$((PORT + 2))
B3="http://127.0.0.1:$PORT3"
cat > "$DATA3/bdc.json" << 'EOF'
{
  "meta": {"title": "OSM-BDC", "version": 4, "counterArt": 1, "counterDoc": 0, "counterTpl": 0},
  "categories": [],
  "articles": [{
    "id": 9001, "ref": "ART-9001", "titre": "Ecrit a la main",
    "format": "markdown", "contenu": "Contenu ecrit a la main",
    "contenuHtml": "<p>Contenu ecrit a la main</p>",
    "categoryId": null, "tags": [], "attachments": [],
    "deleted": false, "deletedAt": null, "deletedBy": null,
    "statut": "publie", "epingle": false,
    "updatedAt": "2026-01-01T00:00:00.000Z", "updatedBy": "test"
  }],
  "documents": [],
  "templates": []
}
EOF
ANNUAIRE_DATA3=$(mktemp -d)
ANNUAIRE_FILE3="$ANNUAIRE_DATA3/annuaire.json"
echo '{"users":[]}' > "$ANNUAIRE_FILE3"
ANNUAIRE_FILE="$ANNUAIRE_FILE3" seed_compte "admin" "Administrateur" "admin" "ChangeMoi123!"
OSM_DATA_DIR="$DATA3" OSM_ANNUAIRE_FILE="$ANNUAIRE_FILE3" SESSION_SECRET=test PORT=$PORT3 node server.js > "$DATA3/log" 2>&1 &
SRV3=$!
for i in $(seq 1 20); do curl -s -o /dev/null "$B3/login.html" && break; sleep 0.3; done
check "base v4 minimale : aucune migration executee au demarrage" 0 "$(grep -c 'Migration du' "$DATA3/log")"
J3=$(mktemp); curl -s -o /dev/null -c $J3 -X POST $B3/login -H 'Content-Type: application/json' -d '{"username":"admin","password":"ChangeMoi123!"}'
check "base v4 minimale : article ecrit a la main retrouve intact" ok "$(curl -s -b $J3 $B3/api/articles | python3 -c "
import sys,json
a=[x for x in json.load(sys.stdin) if x['id']==9001][0]
print('ok' if a['titre']=='Ecrit a la main' and a['contenuHtml']=='<p>Contenu ecrit a la main</p>' else 'ko')")"
kill $SRV3 2>/dev/null
rm -rf "$DATA3" "$ANNUAIRE_DATA3" "$J3"

# --- Garantie de migration : schema plus recent refuse au demarrage --------------------
# Serveur jetable distinct : un bdc.json d'un schema futur (meta.version > SCHEMA_VERSION)
# doit faire refuser le demarrage plutot que d'etre charge et mal interprete.
DATA4=$(mktemp -d)
PORT4=$((PORT + 3))
B4="http://127.0.0.1:$PORT4"
echo '{"meta":{"version":99,"counterArt":0,"counterDoc":0,"counterTpl":0},"categories":[],"articles":[],"documents":[],"templates":[]}' > "$DATA4/bdc.json"
ANNUAIRE_DATA4=$(mktemp -d)
ANNUAIRE_FILE4="$ANNUAIRE_DATA4/annuaire.json"
echo '{"users":[]}' > "$ANNUAIRE_FILE4"
OSM_DATA_DIR="$DATA4" OSM_ANNUAIRE_FILE="$ANNUAIRE_FILE4" SESSION_SECRET=test PORT=$PORT4 node server.js > "$DATA4/log" 2>&1 &
SRV4=$!
for i in $(seq 1 20); do grep -q 'Démarrage refusé' "$DATA4/log" 2>/dev/null && break; sleep 0.3; done
check "schema trop recent : message de refus dans le journal" 1 "$(grep -c 'Démarrage refusé' "$DATA4/log")"
check "schema trop recent : page inaccessible (demarrage refuse)" "000" "$(code $B4/login.html 2>/dev/null)"
kill $SRV4 2>/dev/null
rm -rf "$DATA4" "$ANNUAIRE_DATA4"

# --- Couverture ciblee phase 5 (AUDIT-STABILITE-1.0.md 1.2) : bdc.json present mais
# illisible (JSON invalide - copie interrompue, restauration partielle, edition ratee)
# doit refuser le demarrage, pas repartir en silence sur une base neuve (ce qui
# rendrait attachments/ et documents/ orphelins et invisibles sans le signaler). ------
DATA5=$(mktemp -d)
PORT5=$((PORT + 4))
B5="http://127.0.0.1:$PORT5"
printf '{"meta": tronque au milieu du fichier' > "$DATA5/bdc.json"
ANNUAIRE_DATA5=$(mktemp -d)
ANNUAIRE_FILE5="$ANNUAIRE_DATA5/annuaire.json"
echo '{"users":[]}' > "$ANNUAIRE_FILE5"
OSM_DATA_DIR="$DATA5" OSM_ANNUAIRE_FILE="$ANNUAIRE_FILE5" SESSION_SECRET=test PORT=$PORT5 node server.js > "$DATA5/log" 2>&1 &
SRV5=$!
for i in $(seq 1 20); do grep -q 'Démarrage refusé' "$DATA5/log" 2>/dev/null && break; sleep 0.3; done
check "bdc.json illisible : message de refus dans le journal" 1 "$(grep -c 'Démarrage refusé' "$DATA5/log")"
check "bdc.json illisible : distingue explicitement l'incident d'une premiere installation" 1 \
  "$(grep -c 'est present mais illisible' "$DATA5/log")"
check "bdc.json illisible : page inaccessible (demarrage refuse)" "000" "$(code $B5/login.html 2>/dev/null)"
kill $SRV5 2>/dev/null
rm -rf "$DATA5" "$ANNUAIRE_DATA5"

# --- Couverture ciblee phase 5 (AUDIT-STABILITE-1.0.md 2.1, declencheur automatique) :
# la purge automatique de la corbeille (purgeOldTrash(), au-dela de TRASH_RETENTION_DAYS,
# executee sans aucune action humaine au demarrage et chaque heure) doit continuer a
# proteger le titre des elements restreints dans l'historique, exactement comme la
# purge manuelle deja testee plus haut - et ne purger que ce qui a reellement depasse
# le delai de retention, jamais un element plus recent. ------------------------------
DATA6=$(mktemp -d)
PORT6=$((PORT + 5))
B6="http://127.0.0.1:$PORT6"
DATE_ANCIENNE=$(date -u -d "40 days ago" +"%Y-%m-%dT%H:%M:%S.000Z")
DATE_RECENTE=$(date -u -d "5 days ago" +"%Y-%m-%dT%H:%M:%S.000Z")
cat > "$DATA6/bdc.json" << EOF
{
  "meta": {"title": "OSM-BDC", "version": 4, "counterArt": 2, "counterDoc": 0, "counterTpl": 0},
  "categories": [{"id": 100, "name": "Secret", "parentId": null, "groupIds": [1]}],
  "articles": [
    {
      "id": 200, "ref": "ART-0200", "titre": "Secret ancien",
      "format": "markdown", "contenu": "x", "contenuHtml": "<p>x</p>",
      "categoryId": 100, "tags": [], "attachments": [],
      "deleted": true, "deletedAt": "$DATE_ANCIENNE", "deletedBy": "admin",
      "statut": "publie", "epingle": false,
      "updatedAt": "$DATE_ANCIENNE", "updatedBy": "admin"
    },
    {
      "id": 201, "ref": "ART-0201", "titre": "Secret recent",
      "format": "markdown", "contenu": "x", "contenuHtml": "<p>x</p>",
      "categoryId": 100, "tags": [], "attachments": [],
      "deleted": true, "deletedAt": "$DATE_RECENTE", "deletedBy": "admin",
      "statut": "publie", "epingle": false,
      "updatedAt": "$DATE_RECENTE", "updatedBy": "admin"
    }
  ],
  "documents": [],
  "templates": []
}
EOF
cat > "$DATA6/groups.json" << 'EOF'
[{"id": 1, "name": "RSSI", "members": ["rssi1"]}]
EOF
cat > "$DATA6/history.json" << EOF
[{"date": "$DATE_ANCIENNE", "user": "admin", "action": "creation", "itemId": 200, "ref": "ART-0200", "titre": "Secret ancien", "categoryId": 100, "details": ""}]
EOF
ANNUAIRE_DATA6=$(mktemp -d)
ANNUAIRE_FILE6="$ANNUAIRE_DATA6/annuaire.json"
echo '{"users":[]}' > "$ANNUAIRE_FILE6"
ANNUAIRE_FILE="$ANNUAIRE_FILE6" seed_compte "admin" "Administrateur" "admin" "ChangeMoi123!"
ANNUAIRE_FILE="$ANNUAIRE_FILE6" seed_compte "exterieur" "Exterieur au groupe" "redacteur" "12345678"
OSM_DATA_DIR="$DATA6" OSM_ANNUAIRE_FILE="$ANNUAIRE_FILE6" SESSION_SECRET=test PORT=$PORT6 node server.js > "$DATA6/log" 2>&1 &
SRV6=$!
for i in $(seq 1 20); do curl -s -o /dev/null "$B6/login.html" && break; sleep 0.3; done
sleep 0.5   # scheduledMaintenance() est appelee au demarrage, avant meme d'ecrire son propre journal
check "purge automatique au demarrage : element trop ancien purge de la corbeille" ok \
  "$(curl -s -X POST $B6/login -H 'Content-Type: application/json' -c "$DATA6/j.admin" -d '{"username":"admin","password":"ChangeMoi123!"}' -o /dev/null -w '%{http_code}' | grep -q 200 && \
     curl -s -b "$DATA6/j.admin" $B6/api/trash | python3 -c "import sys,json;d=json.load(sys.stdin);print('ok' if not any(a['id']==200 for a in d.get('articles',[])) else 'ko')")"
check "purge automatique au demarrage : element encore dans le delai de retention conserve" ok \
  "$(curl -s -b "$DATA6/j.admin" $B6/api/trash | python3 -c "import sys,json;d=json.load(sys.stdin);print('ok' if any(a['id']==201 for a in d.get('articles',[])) else 'ko')")"
J6=$(mktemp); curl -s -o /dev/null -c $J6 -X POST $B6/login -H 'Content-Type: application/json' -d '{"username":"exterieur","password":"12345678"}'
check "purge automatique : titre de l'element restreint purge invisible pour un non-membre" ok \
  "$(curl -s -b $J6 $B6/api/history | python3 -c "
import sys,json;d=json.load(sys.stdin)
print('ok' if not any(h.get('titre')=='Secret ancien' for h in d) else 'ko')")"
check "purge automatique : titre toujours visible pour l'admin" ok \
  "$(curl -s -b "$DATA6/j.admin" $B6/api/history | python3 -c "
import sys,json;d=json.load(sys.stdin)
print('ok' if any(h.get('titre')=='Secret ancien' for h in d) else 'ko')")"
kill $SRV6 2>/dev/null
rm -rf "$DATA6" "$ANNUAIRE_DATA6" "$J6"

# --- Mode autonome sans OSM-ANNUAIRE (OSM_STANDALONE=1) -----------------------
DATA7=$(mktemp -d)
PORT7=$((PORT + 6))
B7="http://127.0.0.1:$PORT7"
OSM_DATA_DIR="$DATA7" OSM_STANDALONE=1 SESSION_SECRET=test PORT=$PORT7 node server.js > "$DATA7/log" 2>&1 &
SRV7=$!
for i in $(seq 1 20); do curl -s -o /dev/null "$B7/login.html" && break; sleep 0.3; done
J7=$(mktemp)
check "mode autonome : connexion admin/ChangeMoi123! cree automatiquement -> 200" 200 \
  "$(code -c $J7 -X POST $B7/login -H 'Content-Type: application/json' -d '{"username":"admin","password":"ChangeMoi123!"}')"
ME7=$(curl -s -b $J7 $B7/api/me)
CSRF7=$(echo "$ME7" | python3 -c "import sys,json;print(json.load(sys.stdin)['csrf'])")
check "mode autonome : /api/me expose authMode=standalone et defaultPassword=true" ok "$(echo "$ME7" | python3 -c "
import sys,json;d=json.load(sys.stdin)
print('ok' if d.get('authMode')=='standalone' and d.get('defaultPassword') is True else 'ko : '+str(d))")"
check "mode autonome : changement de mot de passe personnel -> 200 et defaultPassword=false" ok \
  "$(curl -s -b $J7 -X POST $B7/api/me/password -H 'Content-Type: application/json' -H "X-CSRF-Token: $CSRF7" \
    -d '{"currentPassword":"ChangeMoi123!","newPassword":"NouveauPass2026!"}' | python3 -c "
import sys,json;d=json.load(sys.stdin)
print('ok' if d.get('ok') and d.get('defaultPassword') is False else 'ko : '+str(d))")"
check "mode autonome : creation d'un compte redacteur -> 200" 200 \
  "$(code -b $J7 -X POST $B7/api/users -H 'Content-Type: application/json' -H "X-CSRF-Token: $CSRF7" \
    -d '{"username":"alice","displayName":"Alice","role":"redacteur","password":"AlicePass123!"}')"
check "mode autonome : garde-fou S8 (retrogradation du dernier admin refusee -> 400)" 400 \
  "$(code -b $J7 -X PUT $B7/api/users/admin -H 'Content-Type: application/json' -H "X-CSRF-Token: $CSRF7" \
    -d '{"role":"redacteur"}')"
check "mode autonome : connexion avec le nouveau compte redacteur -> 200" 200 \
  "$(code -X POST $B7/login -H 'Content-Type: application/json' -d '{"username":"alice","password":"AlicePass123!"}')"
check "mode autonome : suppression du compte redacteur -> 200" 200 \
  "$(code -b $J7 -X DELETE $B7/api/users/alice -H "X-CSRF-Token: $CSRF7")"
kill $SRV7 2>/dev/null
rm -rf "$DATA7" "$J7"

# --- Secret de session genere et conserve (deploiement simplifie, 1.5) --------
# Sans SESSION_SECRET, le serveur cree DATA/.session-secret (droits 600) et le
# relit au redemarrage : une session ouverte survit donc a un redemarrage.
PORT8=3112; B8="http://127.0.0.1:$PORT8"; DATA8=$(mktemp -d); J8=$(mktemp)
demarre8() {
  env -u SESSION_SECRET OSM_DATA_DIR="$DATA8" OSM_STANDALONE=1 PORT=$PORT8 node server.js >> "$DATA8/log" 2>&1 &
  SRV8=$!
  for i in $(seq 1 20); do curl -s -o /dev/null "$B8/login.html" && break; sleep 0.3; done
}
demarre8
check "secret auto : fichier .session-secret cree" "oui" "$([ -s "$DATA8/.session-secret" ] && echo oui || echo non)"
check "secret auto : droits 600" "600" "$(stat -c %a "$DATA8/.session-secret" 2>/dev/null)"
SECRET8=$(cat "$DATA8/.session-secret" 2>/dev/null)
code -c $J8 -X POST $B8/login -H 'Content-Type: application/json' -d '{"username":"admin","password":"ChangeMoi123!"}' > /dev/null
check "secret auto : session ouverte -> 200" 200 "$(code -b $J8 $B8/api/me)"
sleep 1.5   # ecriture debouncee du store de sessions (1 s)
kill $SRV8 2>/dev/null; wait $SRV8 2>/dev/null
demarre8
check "secret auto : meme secret apres redemarrage" "$SECRET8" "$(cat "$DATA8/.session-secret" 2>/dev/null)"
check "secret auto : session toujours valide apres redemarrage -> 200" 200 "$(code -b $J8 $B8/api/me)"
kill $SRV8 2>/dev/null; wait $SRV8 2>/dev/null
rm -rf "$DATA8" "$J8"

# --- Dossier de donnees non inscriptible : arret avec un message clair --------
DATA9=$(mktemp -d); chmod 555 "$DATA9"
if [ "$(id -u)" != "0" ]; then
  env -u SESSION_SECRET OSM_DATA_DIR="$DATA9/sous" OSM_STANDALONE=1 PORT=3113 timeout 5 node server.js > "$DATA9.log" 2>&1
  check "dossier non inscriptible : arret code 1" 1 "$?"
  check "dossier non inscriptible : message explicite" "oui" "$(grep -q 'accessible en' "$DATA9.log" && echo oui || echo non)"
fi
chmod 755 "$DATA9"; rm -rf "$DATA9" "$DATA9.log"

rm -f "$JR" "$JT" "$JL"
echo ""
echo "Resultat : $PASS reussis, $FAIL echoues"
[ $FAIL -eq 0 ]
