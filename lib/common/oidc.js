/**
 * Client OIDC minimal, cote serveur (chantier 4 option C — PLAN-SOCLE-SUITE-OSM.md).
 *
 * Sert a un outil client (ex. OSM-BDC) pour deleguer l'authentification a
 * OSM-ANNUAIRE (fournisseur OIDC) : construit l'URL d'autorisation avec PKCE,
 * echange le code contre un id_token, verifie sa signature (JWKS) et ses claims.
 *
 * Le role N'EST JAMAIS un claim de ce jeton : l'id_token n'etablit QUE
 * l'identite (sub/preferred_username/name). Une fois l'identite verifiee,
 * l'appelant resout son propre role EXACTEMENT comme avant ce chantier (lecture
 * directe de l'annuaire partage, meme fonction utilisateurAnnuaire() locale a
 * chaque outil) — cf. common/sso.js : le role ne doit jamais voyager entre
 * outils, ni dans un cookie partage, ni dans un jeton. Ici, il ne voyage
 * simplement pas du tout : OIDC ne remplace que la verification du mot de
 * passe, jamais la resolution des droits.
 *
 * Pas de dependance nouvelle (conventions §3) : signature/verification RS256
 * par le module crypto natif de Node, et fetch natif (Node >= 18) pour les
 * appels serveur a serveur vers l'emetteur.
 *
 * common/ — copie de référence, voir CLAUDE.md pour la règle de recopie.
 */

'use strict';

const crypto = require('crypto');

function base64url(buf) {
  return Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function base64urlDecode(str) {
  let s = String(str || '').replace(/-/g, '+').replace(/_/g, '/');
  while (s.length % 4) s += '=';
  return Buffer.from(s, 'base64');
}

/**
 * @param {object} opts
 * @param {string} opts.issuer      URL de base du fournisseur OIDC (OSM-ANNUAIRE)
 * @param {string} opts.clientId    Identifiant de ce client (ex. 'osm-bdc')
 * @param {string} opts.redirectUri URL de callback de ce client, enregistree cote fournisseur
 */
function buildOidcClient({ issuer, clientId, redirectUri }) {
  // Decouverte et JWKS mis en cache en memoire : un outil interne redemarre
  // bien plus souvent que la cle du fournisseur ne tourne (voir OIDC_KEYS_FILE
  // cote OSM-ANNUAIRE, persistee entre redemarrages pour la meme raison).
  let discovery = null;
  let jwks = null;

  async function loadDiscovery() {
    if (discovery) return discovery;
    const res = await fetch(issuer + '/.well-known/openid-configuration');
    if (!res.ok) throw new Error('Découverte OIDC indisponible.');
    discovery = await res.json();
    return discovery;
  }

  async function loadJwks(force) {
    if (jwks && !force) return jwks;
    const d = await loadDiscovery();
    const res = await fetch(d.jwks_uri);
    if (!res.ok) throw new Error('JWKS indisponible.');
    jwks = await res.json();
    return jwks;
  }

  /** Couple verifier/challenge PKCE (S256), un par tentative de connexion. */
  function newPkce() {
    const verifier = base64url(crypto.randomBytes(32));
    const challenge = base64url(crypto.createHash('sha256').update(verifier).digest());
    return { verifier, challenge };
  }

  async function buildAuthorizeUrl({ state, nonce, codeChallenge }) {
    const d = await loadDiscovery();
    const url = new URL(d.authorization_endpoint);
    url.searchParams.set('response_type', 'code');
    url.searchParams.set('client_id', clientId);
    url.searchParams.set('redirect_uri', redirectUri);
    url.searchParams.set('scope', 'openid');
    url.searchParams.set('state', state);
    url.searchParams.set('nonce', nonce);
    url.searchParams.set('code_challenge', codeChallenge);
    url.searchParams.set('code_challenge_method', 'S256');
    return url.toString();
  }

  async function exchangeCode({ code, codeVerifier }) {
    const d = await loadDiscovery();
    const res = await fetch(d.token_endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        grant_type: 'authorization_code', code, redirect_uri: redirectUri,
        client_id: clientId, code_verifier: codeVerifier
      })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error_description || data.error || 'Échange du code refusé.');
    return data.id_token;
  }

  /** Verifie la signature RS256 (JWKS) et les claims minimaux d'un id_token. */
  async function verifyIdToken(token, expectedNonce) {
    const parts = String(token || '').split('.');
    if (parts.length !== 3) throw new Error('Jeton malformé.');
    const [h, p, s] = parts;
    const header = JSON.parse(base64urlDecode(h).toString('utf8'));
    const payload = JSON.parse(base64urlDecode(p).toString('utf8'));
    let set = await loadJwks();
    let jwk = set.keys.find((k) => k.kid === header.kid);
    if (!jwk) jwk = (await loadJwks(true)).keys.find((k) => k.kid === header.kid); // rotation eventuelle
    if (!jwk) throw new Error('Clé de vérification introuvable.');
    const publicKey = crypto.createPublicKey({ key: jwk, format: 'jwk' });
    const ok = crypto.verify('RSA-SHA256', Buffer.from(h + '.' + p), publicKey, base64urlDecode(s));
    if (!ok) throw new Error('Signature invalide.');
    const now = Math.floor(Date.now() / 1000);
    if (payload.iss !== issuer) throw new Error('Émetteur inattendu.');
    if (payload.aud !== clientId) throw new Error('Destinataire inattendu.');
    if (!payload.exp || payload.exp < now) throw new Error('Jeton expiré.');
    if (expectedNonce && payload.nonce !== expectedNonce) throw new Error('Nonce invalide (rejeu possible).');
    return payload;
  }

  return { newPkce, buildAuthorizeUrl, exchangeCode, verifyIdToken };
}

module.exports = { buildOidcClient };
