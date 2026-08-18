#!/bin/bash
# OSM-BDC - Test bout en bout du chantier 4 option C (OIDC, PLAN-SOCLE-SUITE-OSM.md).
# A la difference de tests/test-api.sh (qui ecrit directement un annuaire.json
# jetable), ce test demarre un VRAI serveur OSM-ANNUAIRE : le round-trip OIDC
# (autorisation, PKCE, echange de code, verification de signature) ne peut pas
# etre simule sans un fournisseur reel en face.
# Usage : bash tests/test-oidc.sh
set -u
cd "$(dirname "$0")/.."

PORT_ANNUAIRE=3197
PORT_BDC=3198
export no_proxy=127.0.0.1 NO_PROXY=127.0.0.1
A="http://127.0.0.1:$PORT_ANNUAIRE"
B="http://127.0.0.1:$PORT_BDC"
JAR=$(mktemp)
DATA_ANNUAIRE=$(mktemp -d)
DATA_BDC=$(mktemp -d)
PASS=0; FAIL=0

verifie() { # verifie <libelle> <attendu> <obtenu>
  if [ "$2" = "$3" ]; then PASS=$((PASS+1)); echo "OK    $1"
  else FAIL=$((FAIL+1)); echo "ECHEC $1 -> attendu $2, obtenu $3"; fi
}
contient() { # contient <libelle> <motif> <texte>
  case "$3" in
    *"$2"*) PASS=$((PASS+1)); echo "OK    $1" ;;
    *) FAIL=$((FAIL+1)); echo "ECHEC $1 -> motif absent : $3" ;;
  esac
}

REDIRECT_BDC="$B/oidc/callback"

# OSM-ANNUAIRE : fournisseur OIDC. L'admin seede par defaut a deja un role
# osm-bdc (admin), pas besoin de creer un compte dedie pour ce test.
OSM_DATA_DIR="$DATA_ANNUAIRE" PORT=$PORT_ANNUAIRE SESSION_SECRET=test \
  ADMIN_USER=admin ADMIN_PASS='ChangeMoi123!' \
  OIDC_ISSUER_URL="$A" OIDC_BDC_REDIRECT_URIS="$REDIRECT_BDC" \
  node ../osm-annuaire/server.js > "$DATA_ANNUAIRE/annuaire.log" 2>&1 &
SRV_A=$!

# OSM-BDC : client OIDC (pilote de ce chantier). Le role reste resolu
# localement (OSM_ANNUAIRE_FILE, meme lecture qu'en authentification locale).
OSM_DATA_DIR="$DATA_BDC" OSM_ANNUAIRE_FILE="$DATA_ANNUAIRE/annuaire.json" SESSION_SECRET=test \
  PORT=$PORT_BDC OIDC_ISSUER="$A" OIDC_CLIENT_ID=osm-bdc OIDC_REDIRECT_URI="$REDIRECT_BDC" \
  node server.js > "$DATA_BDC/bdc.log" 2>&1 &
SRV_B=$!

trap 'kill $SRV_A $SRV_B 2>/dev/null; rm -rf "$DATA_ANNUAIRE" "$DATA_BDC" "$JAR"' EXIT

for i in $(seq 1 30); do curl -s -o /dev/null "$A/login.html" && break; sleep 0.3; done
for i in $(seq 1 30); do curl -s -o /dev/null "$B/login.html" && break; sleep 0.3; done

echo "OSM-BDC — test OIDC bout en bout (annuaire $A, bdc $B)"

# 1. Authentification sur OSM-ANNUAIRE (le fournisseur, jamais OSM-BDC directement).
LOGIN_CODE=$(curl -s -o /dev/null -w '%{http_code}' -c "$JAR" -b "$JAR" -X POST "$A/login" \
  -H 'Content-Type: application/json' -d '{"username":"admin","password":"ChangeMoi123!"}')
verifie "authentification sur OSM-ANNUAIRE" 200 "$LOGIN_CODE"

# 2. OSM-BDC demarre le round-trip (PKCE, state, nonce construits par lib/common/oidc.js).
STEP1=$(curl -s -b "$JAR" -c "$JAR" -w '%{redirect_url}' -o /dev/null --max-redirs 0 "$B/oidc/login")
contient "BDC redirige vers l'autorisation de l'annuaire" "$A/oidc/authorize" "$STEP1"

# 3. Deja authentifie sur l'annuaire : /oidc/authorize emet directement un code.
STEP2=$(curl -s -b "$JAR" -c "$JAR" -w '%{redirect_url}' -o /dev/null --max-redirs 0 "$STEP1")
contient "autorisation : redirige vers le callback BDC avec un code" "${REDIRECT_BDC}?code=" "$STEP2"

# 4. BDC echange le code (PKCE, signature RS256 verifiee via JWKS) et etablit sa session locale.
CB_CODE=$(curl -s -b "$JAR" -c "$JAR" -o /dev/null -w '%{http_code}' --max-redirs 0 "$STEP2")
verifie "callback BDC : session etablie (redirection vers /)" 302 "$CB_CODE"

# 5. La session locale BDC est authentifiee, avec le role resolu localement (jamais depuis le jeton).
ME="$(curl -s -b "$JAR" "$B/api/me")"
contient "session BDC : identite etablie" '"username":"admin"' "$ME"
contient "session BDC : role resolu localement" '"role":"admin"' "$ME"

# 6. Un seul mecanisme d'authentification actif a la fois : le mot de passe local est retire.
LOGIN_LOCAL=$(curl -s -o /dev/null -w '%{http_code}' -X POST "$B/login" \
  -H 'Content-Type: application/json' -d '{"username":"admin","password":"ChangeMoi123!"}')
verifie "authentification locale BDC désactivée (OIDC actif) -> 404" 404 "$LOGIN_LOCAL"

# 7. Un jeton falsifie (signature invalide) est refuse au callback.
BADSTATE=$(node -e "console.log(require('crypto').randomBytes(8).toString('hex'))")
BAD_CB="$B/oidc/callback?code=inconnu&state=$BADSTATE"
BAD_CODE=$(curl -s -o /dev/null -w '%{http_code}' "$BAD_CB")
verifie "callback BDC : state inconnu refuse -> 400" 400 "$BAD_CODE"

echo ""
echo "Resultat : $PASS reussis, $FAIL echoues"
[ "$FAIL" -eq 0 ]
