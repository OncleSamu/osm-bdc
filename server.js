// OSM-BDC - Base de connaissance de la suite OSM (v2)
// Serveur Express : authentification, sessions persistantes, CSRF, articles
// (editeur riche ou Markdown), bibliotheque documentaire, arborescence de
// categories avec controle d'acces par groupes, audit log, export/import JSON.
// Conventions de la suite : aucune dependance native, pas de build, francais
// accentue dans toutes les chaines visibles, cles techniques sans accent.

'use strict';

const express = require('express');
const session = require('express-session');
const { marked } = require('marked');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

// Logique commune a la suite (chantier 1) : voir CLAUDE.md pour la regle de
// recopie (sync-common.sh). Ne pas modifier ces fichiers ici, remonter tout
// changement dans /srv/osm_suite/common/ puis resynchroniser.
const { verifyPassword, MIN_LENGTH: PASSWORD_MIN } = require('./lib/common/auth');
const { FileSessionStore } = require('./lib/common/session');
const { tokenFor: csrfTokenFor, csrfProtection, safeEqual: csrfSafeEqual } = require('./lib/common/csrf');
const { LoginLimiter } = require('./lib/common/ratelimit');
const { readJSON, writeJSON } = require('./lib/common/atomic');
const { hardeningHeaders, DEFAULT_CSP } = require('./lib/common/http');
const { buildSanitizer } = require('./lib/common/sanitize');
const { buildBackupManager } = require('./lib/common/backup');
const { exportHeaders } = require('./lib/common/exchange');
const { buildSsoResolver } = require('./lib/common/sso');
const { buildOidcClient } = require('./lib/common/oidc');
const { requireToolEnabled } = require('./lib/common/toolgate');

const PORT = parseInt(process.env.PORT || '3005', 10);
const DATA_DIR = path.resolve(process.env.OSM_DATA_DIR || path.join(__dirname, 'data'));
const APP_TITLE = process.env.APP_TITLE || 'OSM-BDC';
const TRUST_PROXY = process.env.TRUST_PROXY === '1';
const SECURE_COOKIE = process.env.COOKIE_SECURE === '1' || TRUST_PROXY;

// Chantier 4 option B (SSO-lite, PLAN-SOCLE-SUITE-OSM.md) : desactive par
// defaut, aucun changement de comportement tant que COOKIE_DOMAIN n'est pas
// defini. OSM_SESSIONS_DIR permet de pointer le store de sessions sur un
// repertoire partage entre plusieurs outils independamment de COOKIE_DOMAIN
// (utile pour verifier le partage inter-port sur un meme hote, gratuit sans
// aucun attribut de cookie).
const COOKIE_DOMAIN = process.env.COOKIE_DOMAIN || '';
const SSO_SESSIONS_DIR = process.env.OSM_SESSIONS_DIR
  ? path.resolve(process.env.OSM_SESSIONS_DIR)
  : null;

// Chantier 4 option C (OIDC, PLAN-SOCLE-SUITE-OSM.md) : desactive par defaut,
// comme COOKIE_DOMAIN ci-dessus. OSM-BDC est le seul outil pilote de ce
// chantier ; OIDC_ISSUER absent => authentification locale par mot de passe
// contre l'annuaire, inchangee. OIDC_ISSUER defini => OSM-ANNUAIRE devient le
// seul point de verification du mot de passe ; OSM-BDC continue de resoudre
// SON PROPRE role localement (utilisateurAnnuaire ci-dessous, inchange) —
// l'id_token ne porte jamais de role, voir lib/common/oidc.js.
const OIDC_ISSUER = process.env.OIDC_ISSUER || '';
const OIDC_CLIENT_ID = process.env.OIDC_CLIENT_ID || 'osm-bdc';
const OIDC_REDIRECT_URI = process.env.OIDC_REDIRECT_URI
  || ('http://localhost:' + PORT + '/oidc/callback');
const oidcClient = OIDC_ISSUER
  ? buildOidcClient({ issuer: OIDC_ISSUER, clientId: OIDC_CLIENT_ID, redirectUri: OIDC_REDIRECT_URI })
  : null;

const FILES = {
  state: path.join(DATA_DIR, 'bdc.json'),
  users: path.join(DATA_DIR, 'users.json'),
  groups: path.join(DATA_DIR, 'groups.json'),
  history: path.join(DATA_DIR, 'history.json')
};
const ATTACH_DIR = path.join(DATA_DIR, 'attachments');
const DOC_DIR = path.join(DATA_DIR, 'documents');
const SESSION_DIR = path.join(DATA_DIR, 'sessions');
const REVISION_DIR = path.join(DATA_DIR, 'revisions');
const BACKUP_DIR = path.join(DATA_DIR, 'backups');

const MAX_ATTACH_SIZE = 5 * 1024 * 1024;   // pieces jointes d'article : 5 Mo (comme la suite)
const MAX_DOC_SIZE = 20 * 1024 * 1024;     // documents de la bibliotheque : 20 Mo
const HISTORY_MAX = 2000;
// PASSWORD_MIN (common/auth.js) : plus appliquee ici, la creation et la
// modification des comptes se font desormais dans OSM-ANNUAIRE. Reference
// gardee pour le manifeste de conventions.
const REVISIONS_KEEP = 30;                 // versions conservees par article
const BACKUP_KEEP = parseInt(process.env.BACKUP_KEEP || '14', 10);
const BACKUP_INTERVAL_MS = 24 * 60 * 60 * 1000;
const TRASH_RETENTION_DAYS = parseInt(process.env.TRASH_RETENTION_DAYS || '30', 10);
const ARTICLE_STATUS = ['brouillon', 'publie', 'archive'];
const ARTICLE_FORMATS = ['html', 'markdown'];

// ---------------------------------------------------------------------------
// Persistance : fichiers JSON, ecritures atomiques (tmp + rename)
// ---------------------------------------------------------------------------

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(ATTACH_DIR, { recursive: true });
fs.mkdirSync(DOC_DIR, { recursive: true });
fs.mkdirSync(SESSION_DIR, { recursive: true });
fs.mkdirSync(REVISION_DIR, { recursive: true });
fs.mkdirSync(BACKUP_DIR, { recursive: true });

function newId() { return Date.now() + Math.floor(Math.random() * 1000); }

// Modeles de page fournis au premier demarrage : squelettes destines a garder
// une base homogene quand plusieurs personnes redigent (equivalent des modeles
// de page de Confluence). Ils sont modifiables et supprimables.
function defaultTemplates() {
  return [
    {
      id: 1, nom: 'Note',
      description: 'Article court : une information, une explication, une astuce.',
      format: 'markdown',
      contenu: [
        '## En bref', '', 'Résumer en deux phrases ce qu\'il faut retenir.', '',
        '## Détail', '', 'Développer ici.', '',
        '## À retenir', '', '- Point 1', '- Point 2'
      ].join('\n')
    },
    {
      id: 2, nom: 'Procédure',
      description: 'Mode opératoire pas à pas, avec prérequis et points de contrôle.',
      format: 'markdown',
      contenu: [
        '## Objet', '', 'Décrire en une phrase ce que permet cette procédure.', '',
        '## Périmètre et prérequis', '', '- Concerne :', '- Droits nécessaires :',
        '- Outils requis :', '', '## Étapes', '',
        '| Étape | Action | Résultat attendu |', '|---|---|---|',
        '| 1 |  |  |', '| 2 |  |  |', '',
        '## Points de contrôle', '', '- [ ] Vérification 1', '- [ ] Vérification 2', '',
        '## En cas de problème', '', 'Conduite à tenir, personne à prévenir.', '',
        '## Références', '', '- Documents liés :'
      ].join('\n')
    },
    {
      id: 3, nom: 'Compte rendu de réunion',
      description: 'Participants, points abordés, décisions et actions à suivre.',
      format: 'markdown',
      contenu: [
        '## Cadre', '', '- Date :', '- Participants :', '- Objet :', '',
        '## Points abordés', '', '### Point 1', '', 'Éléments présentés et échanges.', '',
        '## Décisions', '', '| Décision | Responsable | Échéance |', '|---|---|---|',
        '|  |  |  |', '',
        '## Actions à suivre', '', '- [ ] Action 1 — responsable — échéance', '',
        '## Prochaine réunion', '', 'Date prévisionnelle :'
      ].join('\n')
    },
    {
      id: 4, nom: 'Fiche de configuration',
      description: 'Paramétrage d\'un service ou d\'un équipement, en vue d\'une reconstruction.',
      format: 'markdown',
      contenu: [
        '## Identification', '', '- Service ou équipement :', '- Version :',
        '- Responsable :', '- Criticité :', '',
        '## Architecture', '', 'Schéma ou description des flux et dépendances.', '',
        '## Paramétrage', '', '```', 'configuration à reporter ici', '```', '',
        '## Comptes et accès', '', 'Ne jamais consigner de mot de passe ici : indiquer où il est stocké.', '',
        '## Sauvegarde et restauration', '', '- Ce qui est sauvegardé :',
        '- Fréquence :', '- Procédure de restauration :', '',
        '## Journalisation et supervision', '', '- Journaux produits :', '- Alertes configurées :'
      ].join('\n')
    },
    {
      id: 5, nom: 'Document de référence (politique, plan)',
      description: 'Document normatif à cycle de vie : politique, plan, charte. Adapté à une PSSI, un PCA ou un PRA.',
      format: 'markdown',
      contenu: [
        '## Objet et portée', '', 'Ce que couvre ce document, et ce qu\'il ne couvre pas.', '',
        '## Documents de référence', '', '- Textes, normes ou documents internes applicables :', '',
        '## Rôles et responsabilités', '',
        '| Rôle | Responsabilité |', '|---|---|', '|  |  |', '',
        '## Contenu', '', '### Chapitre 1', '', 'Règles, exigences ou dispositions.', '',
        '## Mise en oeuvre', '', '- Moyens :', '- Échéances :', '',
        '## Contrôle et mesure', '', 'Comment vérifier que le document est appliqué.', '',
        '## Cycle de vie', '',
        '| Version | Date | Auteur | Nature de la modification | Validé par |',
        '|---|---|---|---|---|', '| 1.0 |  |  | Création |  |', '',
        'Périodicité de revue : à préciser (annuelle par défaut).'
      ].join('\n')
    },
    {
      id: 6, nom: 'Fiche de test ou d\'exercice',
      description: 'Trace d\'un test ou d\'un exercice : scénario, déroulé, écarts constatés, suites.',
      format: 'markdown',
      contenu: [
        '## Cadre du test', '', '- Date :', '- Type (test technique, exercice, simulation) :',
        '- Participants :', '- Objectif :', '',
        '## Scénario', '', 'Situation simulée et hypothèses retenues.', '',
        '## Déroulé', '',
        '| Heure | Événement ou action | Observation |', '|---|---|---|', '|  |  |  |', '',
        '## Résultats', '', '- Objectif atteint : oui / non / partiellement',
        '- Durée constatée :', '- Écart par rapport à la cible :', '',
        '## Écarts et points à corriger', '',
        '| Écart | Gravité | Action corrective | Responsable | Échéance |',
        '|---|---|---|---|---|', '|  |  |  |  |  |', '',
        '## Conclusion', '', 'Ce qui a fonctionné, ce qui doit être revu avant le prochain test.'
      ].join('\n')
    }
  ];
}

let state = readJSON(FILES.state, null);
if (!state) {
  state = {
    meta: { title: APP_TITLE, version: 4, counterArt: 0, counterDoc: 0, counterTpl: 6 },
    // Arborescence de depart volontairement NEUTRE : l'outil est un wiki
    // generaliste, chacun cree ses branches. Les branches sensibles se
    // restreignent ensuite a un groupe (voir controle d'acces).
    categories: [
      { id: newId(), name: 'Procédures', parentId: null, groupIds: [] },
      { id: newId() + 1, name: 'Documentation', parentId: null, groupIds: [] },
      { id: newId() + 2, name: 'Comptes rendus', parentId: null, groupIds: [] }
    ],
    articles: [],
    documents: [],
    templates: defaultTemplates()
  };
  writeJSON(FILES.state, state);
}

// ---------------------------------------------------------------------------
// Hachage des mots de passe [CONVENTION SUITE S1/S2] : common/auth.js
// (verifyPassword importe en tete de fichier).
// ---------------------------------------------------------------------------
// Comptes : lus depuis l'annuaire partage de la suite (chantier 4 option A).
// OSM-BDC ne stocke plus aucun compte localement ; l'ancien fichier, s'il
// existe encore d'un demarrage anterieur, est archive une fois pour toutes.
// ---------------------------------------------------------------------------
if (fs.existsSync(FILES.users)) {
  fs.renameSync(FILES.users, FILES.users + '.pre-annuaire');
  console.log('[OSM-BDC] Ancien fichier de comptes archive : users.json.pre-annuaire');
}

const ANNUAIRE_FILE = process.env.OSM_ANNUAIRE_FILE
  || path.join(__dirname, '..', 'osm-annuaire', 'data', 'annuaire.json');

function lireAnnuaire() {
  try { return JSON.parse(fs.readFileSync(ANNUAIRE_FILE, 'utf8')); } catch (e) { return { users: [] }; }
}

// Adapte un compte de l'annuaire partage a la forme attendue par le reste du
// fichier (mêmes noms de champs qu'avant le retrofit : username, displayName,
// role, hash), pour ne rien changer a la logique de session/CSRF existante.
function utilisateurAnnuaire(username) {
  const annuaire = lireAnnuaire();
  const u = (annuaire.users || []).find(x => x.username === username);
  if (!u || u.deleted || u.disabled) return null;
  const role = u.roles && u.roles['osm-bdc'];
  if (!role) return null;
  return { username: u.username, displayName: u.displayName, role, hash: u.passwordHash };
}

// Roster en lecture seule : comptes ayant un role pour OSM-BDC.
function rosterAnnuaire() {
  const annuaire = lireAnnuaire();
  return (annuaire.users || [])
    .filter(u => !u.deleted && !u.disabled && u.roles && u.roles['osm-bdc'])
    .map(u => ({ username: u.username, displayName: u.displayName, role: u.roles['osm-bdc'] }));
}

// Etat actif/inactif de l'outil (chantier "OSM-ANNUAIRE gere les autres") :
// echoue ouvert si le fichier est illisible ou sans entree pour osm-bdc.
function estActif() {
  const annuaire = lireAnnuaire();
  if (!annuaire.outils || !annuaire.outils['osm-bdc']) return true;
  return annuaire.outils['osm-bdc'].enabled !== false;
}

// Theme partage (palette, police, arrondi), absent = variables statiques
// d'osm-theme.css inchangees. Valeurs deja resolues cote OSM-ANNUAIRE (couleurs
// hexa, police en pile CSS complete, arrondi en px) : rien a interpreter ici.
function themePartage() {
  const annuaire = lireAnnuaire();
  return annuaire.theme || {};
}

let groups = readJSON(FILES.groups, []);
let history = readJSON(FILES.history, []);

function saveState() { writeJSON(FILES.state, state); }
function saveGroups() { writeJSON(FILES.groups, groups); }
function saveHistory() { writeJSON(FILES.history, history); }

function addHistory(user, action, item, details) {
  history.unshift({
    date: new Date().toISOString(),
    user: user || 'inconnu',
    action,
    itemId: item ? item.id : null,
    ref: item ? item.ref : null,
    titre: item ? (item.titre || item.name) : null,
    details: details || ''
  });
  if (history.length > HISTORY_MAX) history = history.slice(0, HISTORY_MAX);
  saveHistory();
}

// --- Migration v1 -> v2 ------------------------------------------------------
// v1 : meta.counter + meta.categories (chaines) + articles.categorie (chaine),
//      pas de documents, pas de format, historique avec champ articleId.
if (!state.meta.version || state.meta.version < 2) {
  console.log('[OSM-BDC] Migration du modèle v1 vers v2');
  const map = {};
  state.categories = (state.meta.categories || []).map(name => {
    const cat = { id: newId() + Object.keys(map).length, name, parentId: null, groupIds: [] };
    map[name] = cat.id;
    return cat;
  });
  delete state.meta.categories;
  state.meta.counterArt = state.meta.counter || 0;
  delete state.meta.counter;
  state.meta.counterDoc = 0;
  state.documents = [];
  (state.articles || []).forEach(a => {
    if (a.categorie && !map[a.categorie]) {
      const cat = { id: newId() + Object.keys(map).length, name: a.categorie, parentId: null, groupIds: [] };
      map[a.categorie] = cat.id;
      state.categories.push(cat);
    }
    a.categoryId = a.categorie ? map[a.categorie] : null;
    delete a.categorie;
    a.format = 'html';
    a.contenuHtml = a.contenu || '';
  });
  history.forEach(h => {
    if (h.articleId !== undefined) { h.itemId = h.articleId; delete h.articleId; }
  });
  state.meta.version = 2;
  saveState();
  saveHistory();
}

// --- Migration v2 -> v3 : corbeille (soft-delete) ----------------------------
if (state.meta.version < 3) {
  console.log('[OSM-BDC] Migration du modèle v2 vers v3 (corbeille)');
  (state.articles || []).forEach(a => {
    if (a.deleted === undefined) { a.deleted = false; a.deletedAt = null; a.deletedBy = null; }
  });
  (state.documents || []).forEach(d => {
    if (d.deleted === undefined) { d.deleted = false; d.deletedAt = null; d.deletedBy = null; }
  });
  state.meta.version = 3;
  saveState();
}

// --- Migration v3 -> v4 : modeles de page -------------------------------------
if (state.meta.version < 4) {
  console.log('[OSM-BDC] Migration du modèle v3 vers v4 (modèles de page)');
  if (!Array.isArray(state.templates)) state.templates = defaultTemplates();
  state.meta.counterTpl = state.templates.length;
  state.meta.version = 4;
  saveState();
}

// ---------------------------------------------------------------------------
// Assainissement HTML [S9/S19] : common/sanitize.js (liste blanche partagee,
// implementation de reference). INTERNAL_IMG_RE reste propre a OSM-BDC : ce
// sont ses propres chemins de pieces jointes et de documents.
// ---------------------------------------------------------------------------

const INTERNAL_IMG_RE = /^\/api\/(attachments\/[^"'\s]+|documents\/\d+\/file)(\?[\w=&%.-]*)?$/;
const sanitizeHtml = buildSanitizer({ internalImgPattern: INTERNAL_IMG_RE });

function stripHtml(html) {
  return String(html || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
}

// ---------------------------------------------------------------------------
// Liens internes [[ART-0007]] ou [[ART-0007|libelle]]
// ---------------------------------------------------------------------------
// Transformes en <a href="#ART-0007">. Le client remplace ensuite le libelle par
// le TITRE ACTUEL de l'article cible (ou signale un lien mort), ce qui evite de
// figer un titre dans le HTML stocke. La substitution ignore le contenu des
// blocs <pre> et <code> pour ne pas casser les exemples de code.
const INTERNAL_LINK_RE = /\[\[\s*(ART-\d{1,6})\s*(?:\|\s*([^\]]{1,120}?)\s*)?\]\]/gi;

function linkInternalRefs(html) {
  const parts = String(html).split(/(<pre[\s\S]*?<\/pre>|<code[\s\S]*?<\/code>)/gi);
  return parts.map((part, i) => {
    if (i % 2 === 1) return part; // segment de code : laisse tel quel
    return part.replace(INTERNAL_LINK_RE, (m, ref, label) => {
      const r = ref.toUpperCase();
      return '<a href="#' + r + '">' + (label ? label : r) + '</a>';
    });
  }).join('');
}

// References citees par un article (pour les liens entrants).
function refsCitedBy(article) {
  const out = new Set();
  let m;
  const re = new RegExp(INTERNAL_LINK_RE.source, 'gi');
  while ((m = re.exec(String(article.contenu || ''))) !== null) out.add(m[1].toUpperCase());
  return [...out];
}

// Rendu du contenu d'un article : Markdown -> HTML via marked, puis
// assainissement dans tous les cas (le HTML brut inclus dans du Markdown
// passe donc aussi par la liste blanche).
function renderContent(format, source) {
  if (format === 'markdown') {
    let html = '';
    try { html = marked.parse(String(source || '')); } catch (e) { html = ''; }
    return sanitizeHtml(linkInternalRefs(html));
  }
  return sanitizeHtml(linkInternalRefs(source || ''));
}


// ---------------------------------------------------------------------------
// Types de fichiers : ce qui peut etre AFFICHE dans le navigateur, et comment
// ---------------------------------------------------------------------------
// Regle de securite : on ne sert JAMAIS en ligne un type qui peut executer du
// script dans notre origine (html, svg, xml...). Ces fichiers restent
// telechargeables, mais en piece jointe uniquement. Les autres sont servis avec
// un type MIME explicite et l'en-tete nosniff.

const VIEWABLE = {
  '.pdf':  { mime: 'application/pdf', vue: 'pdf' },
  '.png':  { mime: 'image/png', vue: 'image' },
  '.jpg':  { mime: 'image/jpeg', vue: 'image' },
  '.jpeg': { mime: 'image/jpeg', vue: 'image' },
  '.gif':  { mime: 'image/gif', vue: 'image' },
  '.webp': { mime: 'image/webp', vue: 'image' },
  '.avif': { mime: 'image/avif', vue: 'image' },
  '.bmp':  { mime: 'image/bmp', vue: 'image' },
  '.txt':  { mime: 'text/plain; charset=utf-8', vue: 'texte' },
  '.md':   { mime: 'text/plain; charset=utf-8', vue: 'texte' },
  '.csv':  { mime: 'text/plain; charset=utf-8', vue: 'texte' },
  '.log':  { mime: 'text/plain; charset=utf-8', vue: 'texte' },
  '.json': { mime: 'text/plain; charset=utf-8', vue: 'texte' },
  '.conf': { mime: 'text/plain; charset=utf-8', vue: 'texte' },
  '.mp4':  { mime: 'video/mp4', vue: 'video' },
  '.webm': { mime: 'video/webm', vue: 'video' },
  '.mp3':  { mime: 'audio/mpeg', vue: 'audio' },
  '.wav':  { mime: 'audio/wav', vue: 'audio' },
  '.ogg':  { mime: 'audio/ogg', vue: 'audio' }
};

// Types explicitement interdits d'affichage en ligne (risque de script dans
// notre origine) : toujours servis en telechargement, quel que soit le parametre.
const NEVER_INLINE = new Set(['.html', '.htm', '.xhtml', '.svg', '.xml', '.js', '.mhtml', '.xsl']);

function fileKind(name) {
  const ext = path.extname(String(name || '')).toLowerCase();
  if (NEVER_INLINE.has(ext)) return { ext, mime: 'application/octet-stream', vue: 'telechargement', inline: false };
  const v = VIEWABLE[ext];
  if (!v) return { ext, mime: 'application/octet-stream', vue: 'telechargement', inline: false };
  return { ext, mime: v.mime, vue: v.vue, inline: true };
}

// Envoi d'un fichier : en ligne si le type le permet et si le telechargement
// n'est pas explicitement demande.
function sendFile(req, res, fullPath, displayName) {
  const kind = fileKind(displayName);
  const forceDownload = req.query.download === '1' || !kind.inline;
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Type', forceDownload ? 'application/octet-stream' : kind.mime);
  const ascii = String(displayName).replace(/[^\x20-\x7E]/g, '_').replace(/"/g, "'");
  res.setHeader('Content-Disposition',
    (forceDownload ? 'attachment' : 'inline') + '; filename="' + ascii + '"; filename*=UTF-8\'\'' +
    encodeURIComponent(displayName));
  res.sendFile(fullPath, err => { if (err && !res.headersSent) res.status(404).end(); });
}

// ---------------------------------------------------------------------------
// Versions d'articles (journal de modification du contenu)
// ---------------------------------------------------------------------------
// Une version = un instantane du contenu AVANT modification, ecrit dans
// <OSM_DATA_DIR>/revisions/<articleId>.json. Les REVISIONS_KEEP dernieres sont
// conservees. L'audit log (history.json) trace QUI a modifie QUOI ; les
// versions permettent de voir et de restaurer le contenu precedent.

function revisionFile(articleId) {
  return path.join(REVISION_DIR, String(parseInt(articleId, 10)) + '.json');
}

function readRevisions(articleId) {
  return readJSON(revisionFile(articleId), []);
}

function pushRevision(article, by) {
  const list = readRevisions(article.id);
  const rev = (list.length ? list[0].rev : 0) + 1;
  list.unshift({
    rev,
    at: new Date().toISOString(),
    by: by || 'inconnu',
    titre: article.titre,
    format: article.format,
    contenu: article.contenu || '',
    contenuHtml: article.contenuHtml || ''
  });
  writeJSON(revisionFile(article.id), list.slice(0, REVISIONS_KEEP));
  return rev;
}

function deleteRevisions(articleId) {
  try { fs.unlinkSync(revisionFile(articleId)); } catch (e) { /* deja absent */ }
}

// ---------------------------------------------------------------------------
// Sauvegardes periodiques automatiques
// ---------------------------------------------------------------------------
// Un fichier backup-<horodatage>.json par sauvegarde, contenant l'etat complet
// (articles, documents, categories), les groupes, les comptes et l'audit log.
// ATTENTION : les FICHIERS binaires (pieces jointes et documents deposes) ne
// sont pas inclus - ils restent sur disque dans attachments/ et documents/.
// Sauvegarder le repertoire de donnees complet reste donc necessaire.

// common/backup.js (implementation de reference) : rotation par BACKUP_KEEP.
const { backupList, makeBackup, lastBackupAge } = buildBackupManager({
  dir: BACKUP_DIR,
  keep: BACKUP_KEEP,
  getSnapshot: () => ({ state, groups, history })
});

// Purge automatique de la corbeille au-dela de la retention configuree.
function purgeOldTrash() {
  if (!TRASH_RETENTION_DAYS) return 0;
  const limit = Date.now() - TRASH_RETENTION_DAYS * 24 * 60 * 60 * 1000;
  let purged = 0;
  state.articles.filter(a => a.deleted && new Date(a.deletedAt).getTime() < limit)
    .forEach(a => { purgeArticle(a); purged++; });
  state.documents.filter(d => d.deleted && new Date(d.deletedAt).getTime() < limit)
    .forEach(d => { purgeDocument(d); purged++; });
  if (purged) {
    saveState();
    addHistory('systeme', 'purge_auto', null,
      purged + ' element(s) purge(s) apres ' + TRASH_RETENTION_DAYS + ' jours en corbeille');
  }
  return purged;
}

// Destruction definitive (fichiers compris) - utilisee par la purge manuelle et automatique.
function purgeArticle(article) {
  for (const att of article.attachments || []) {
    try { fs.unlinkSync(path.join(ATTACH_DIR, path.basename(att.file))); } catch (e) { /* deja absent */ }
  }
  deleteRevisions(article.id);
  state.articles = state.articles.filter(a => a.id !== article.id);
}

function purgeDocument(doc) {
  try { fs.unlinkSync(path.join(DOC_DIR, path.basename(doc.file))); } catch (e) { /* deja absent */ }
  state.documents = state.documents.filter(d => d.id !== doc.id);
}

// Planification : sauvegarde au demarrage si la derniere date de plus de 24 h,
// puis toutes les 24 h. Purge de corbeille dans la foulee.
function scheduledMaintenance() {
  try {
    purgeOldTrash();
    if (lastBackupAge() >= BACKUP_INTERVAL_MS) {
      const file = makeBackup('automatique');
      console.log('[OSM-BDC] Sauvegarde automatique : ' + file);
    }
  } catch (e) {
    console.warn('[OSM-BDC] Échec de la maintenance périodique : ' + e.message);
  }
}

// ---------------------------------------------------------------------------
// Controle d'acces par categories et groupes
// ---------------------------------------------------------------------------
// Une categorie peut etre restreinte a un ou plusieurs groupes (groupIds).
// Regle : un utilisateur voit une categorie si, pour CHAQUE niveau restreint de
// sa chaine d'ancetres, il appartient a au moins un des groupes autorises.
// Les admins voient tout. Un contenu sans categorie est visible par tous.
// Toute reponse "acces refuse" sur un contenu est un 404 (ne pas reveler
// l'existence d'un contenu restreint).

function catById(id) { return state.categories.find(c => c.id === id); }

function catChain(id) {
  const chain = [];
  let c = catById(id);
  let guard = 0;
  while (c && guard++ < 50) {
    chain.push(c);
    c = c.parentId ? catById(c.parentId) : null;
  }
  return chain;
}

function userGroupIds(username) {
  return groups.filter(g => (g.members || []).includes(username)).map(g => g.id);
}

function canSeeCategory(user, catId) {
  if (!catId) return true;
  if (!catById(catId)) return false;
  if (user.role === 'admin') return true;
  const gids = userGroupIds(user.username);
  for (const c of catChain(catId)) {
    if (Array.isArray(c.groupIds) && c.groupIds.length > 0 &&
        !c.groupIds.some(g => gids.includes(g))) {
      return false;
    }
  }
  return true;
}

function visibleCategories(user) {
  return state.categories.filter(c => canSeeCategory(user, c.id));
}

// ---------------------------------------------------------------------------
// Application Express
// ---------------------------------------------------------------------------

const app = express();
if (TRUST_PROXY) app.set('trust proxy', 1);
app.disable('x-powered-by');

// En-tetes de securite [S12] : common/http.js (implementation de reference).
// Sa CSP par defaut est celle-ci meme (visionneuse PDF interne comprise) :
// aucune option a passer.
app.use(hardeningHeaders());

// Garde d'activation (chantier "OSM-ANNUAIRE gere les autres") : tout au
// debut, avant session/CSRF/fichiers statiques, pour qu'un outil desactive
// ne serve ni page de connexion ni API.
app.use(requireToolEnabled({ nomAffiche: 'OSM-BDC', estActif }));

app.use(express.json({ limit: '30mb' }));
app.use(express.urlencoded({ extended: false }));

if (!process.env.SESSION_SECRET) {
  console.warn('[OSM-BDC] Attention : SESSION_SECRET non défini, un secret aléatoire est généré (les sessions ne survivront pas à un changement de secret).');
}
const sessionSecret = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

app.use(session({
  store: new FileSessionStore({ file: path.join(SSO_SESSIONS_DIR || SESSION_DIR, 'sessions.json'), ttl: 8 * 60 * 60 * 1000 }),
  // Chantier 4 option B : nom de cookie conditionnel a COOKIE_DOMAIN. Les deux
  // litteraux restent presents dans le source, donc le test de convention S13
  // (qui cherche le nom attendu dans le texte du fichier) reste vert dans les
  // deux cas, sans modification du script partage.
  name: COOKIE_DOMAIN ? 'osm.sso.sid' : 'osm.bdc.sid',
  secret: sessionSecret,
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    sameSite: 'lax',
    secure: SECURE_COOKIE,
    maxAge: 8 * 60 * 60 * 1000,
    ...(COOKIE_DOMAIN ? { domain: COOKIE_DOMAIN } : {})
  }
}));

// --- Anti-bruteforce [S6] : common/ratelimit.js (5 echecs -> 15 min, par defaut) ---

const loginLimiter = new LoginLimiter();

function clientIp(req) { return req.ip || req.socket.remoteAddress || 'inconnu'; }

// --- Middlewares ------------------------------------------------------------

// Chantier 4 option B : si la session porte une identite posee par un login
// fait sur un autre outil (cookie/store/secret partages), resout localement
// le role OSM-BDC de ce compte avant requireAuth. Inerte quand COOKIE_DOMAIN
// n'est pas defini (req.session.identity n'est alors jamais consulte que par
// ce meme outil, qui l'a lui-meme pose a son propre login).
app.use(buildSsoResolver({ toolSlug: 'osm-bdc', utilisateurAnnuaire }));

function requireAuth(req, res, next) {
  if (req.session && req.session.user) return next();
  if ((req.originalUrl || req.path).startsWith('/api/')) {
    return res.status(401).json({ error: 'Non authentifié' });
  }
  // Chantier 4 option C : quand OIDC est actif, le point d'entree non
  // authentifie est /oidc/login (demarre le round-trip vers OSM-ANNUAIRE),
  // pas le formulaire de mot de passe local, retire dans ce mode.
  return res.redirect(oidcClient ? '/oidc/login' : '/login.html');
}

function requireRole(...roles) {
  return (req, res, next) => {
    if (req.session && req.session.user && roles.includes(req.session.user.role)) return next();
    return res.status(403).json({ error: 'Accès refusé' });
  };
}

const requireWrite = requireRole('admin', 'redacteur');
const requireAdmin = requireRole('admin');

// checkCsrf [S3] : common/csrf.js (csrfProtection importe en tete de fichier).

// --- Pages ------------------------------------------------------------------

app.get(['/', '/index.html'], requireAuth, (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});
app.use(express.static(path.join(__dirname, 'public'), { index: false }));

// --- Authentification -------------------------------------------------------

app.post('/login', (req, res) => {
  // Chantier 4 option C : un seul mecanisme d'authentification actif a la
  // fois. OIDC actif => authentification locale par mot de passe retiree,
  // meme forme de reponse que les autres routes retirees par un chantier
  // anterieur (creation de compte locale, chantier 4 option A).
  if (oidcClient) return res.status(404).json({ error: 'Authentification locale désactivée (OIDC actif).' });
  const ip = clientIp(req);
  if (loginLimiter.isLocked(ip)) {
    return res.status(429).json({ error: 'Trop de tentatives. Compte verrouillé 15 minutes.' });
  }
  const { username, password } = req.body || {};
  const user = utilisateurAnnuaire(String(username || ''));
  const ok = user && verifyPassword(password, user.hash);
  if (!ok) {
    loginLimiter.registerFailure(ip);
    return res.status(401).json({ error: 'Identifiants invalides' });
  }
  loginLimiter.clear(ip);
  req.session.regenerate(err => {
    if (err) return res.status(500).json({ error: 'Erreur de session' });
    req.session.user = { username: user.username, displayName: user.displayName, role: user.role };
    // Chantier 4 option B : identite partageable entre outils, et miroir
    // range dans l'espace de noms de cet outil (voir common/sso.js) —
    // n'a d'effet observable qu'avec COOKIE_DOMAIN defini.
    req.session.identity = { username: user.username };
    req.session.rolesByTool = { 'osm-bdc': req.session.user };
    // signal non bloquant : le compte utilise encore le mot de passe livre par defaut
    req.session.defaultPassword = (password === 'ChangeMoi123!');
    csrfTokenFor(req.session);
    res.json({ ok: true });
  });
});

// --- OIDC (chantier 4 option C, actif seulement si OIDC_ISSUER est defini) ----
// Le role reste resolu ICI, localement, comme pour le mot de passe local ci-dessus
// (meme utilisateurAnnuaire()) : OIDC ne remplace que la verification du mot de
// passe, jamais la resolution des droits (voir lib/common/oidc.js et common/sso.js
// pour la meme regle appliquee au cookie de session partage).
if (oidcClient) {
  app.get('/oidc/login', async (req, res) => {
    try {
      const { verifier, challenge } = oidcClient.newPkce();
      const state = crypto.randomBytes(16).toString('hex');
      const nonce = crypto.randomBytes(16).toString('hex');
      req.session.oidcPending = { state, nonce, verifier };
      const url = await oidcClient.buildAuthorizeUrl({ state, nonce, codeChallenge: challenge });
      res.redirect(url);
    } catch (e) {
      res.status(502).send('Fournisseur OIDC injoignable.');
    }
  });

  app.get('/oidc/callback', async (req, res) => {
    const pending = req.session.oidcPending;
    delete req.session.oidcPending;
    const { code, state, error } = req.query || {};
    if (error) return res.status(401).send('Connexion refusée par le fournisseur OIDC.');
    if (!pending || !code || !state || state !== pending.state) {
      return res.status(400).send('Requête de connexion invalide ou expirée.');
    }
    try {
      const idToken = await oidcClient.exchangeCode({ code: String(code), codeVerifier: pending.verifier });
      const claims = await oidcClient.verifyIdToken(idToken, pending.nonce);
      const user = utilisateurAnnuaire(String(claims.preferred_username || claims.sub || ''));
      if (!user) return res.status(403).send('Ce compte n’a pas d’accès à OSM-BDC.');
      req.session.regenerate((err) => {
        if (err) return res.status(500).send('Erreur de session.');
        req.session.user = { username: user.username, displayName: user.displayName, role: user.role };
        req.session.identity = { username: user.username };
        req.session.rolesByTool = { 'osm-bdc': req.session.user };
        req.session.defaultPassword = false; // non pertinent : le mot de passe n'est plus verifie ici
        csrfTokenFor(req.session);
        res.redirect('/');
      });
    } catch (e) {
      res.status(401).send('Connexion refusée : ' + e.message);
    }
  });
}

app.get('/logout', (req, res) => {
  // Chantier 4 option B : en mode SSO, ne deconnecter que cet outil (efface
  // sa vue locale, laisse l'identite et les roles des autres outils intacts
  // dans la session partagee) plutot que detruire toute la session, ce qui
  // deconnecterait aussi les autres outils sans que ce soit demande. Hors
  // mode SSO (COOKIE_DOMAIN non defini), comportement inchangé : destruction
  // complete de la session, comme avant ce chantier.
  if (COOKIE_DOMAIN) {
    delete req.session.user;
    // null (pas delete) : marque un logout explicite, distinct de « jamais
    // resolu », pour que resolveSsoIdentity ne ressuscite pas la session sur
    // cet outil des la requete suivante (voir common/sso.js).
    req.session.rolesByTool = req.session.rolesByTool || {};
    req.session.rolesByTool['osm-bdc'] = null;
    return req.session.save(() => res.redirect('/login.html'));
  }
  req.session.destroy(() => res.redirect('/login.html'));
});

app.get('/api/me', requireAuth, (req, res) => {
  res.json({
    ...req.session.user,
    csrf: csrfTokenFor(req.session),
    // signal non bloquant, affiche en bandeau par le client
    defaultPassword: !!req.session.defaultPassword,
    // theme partage (OSM-ANNUAIRE) : cles absentes si non defini, le client
    // garde alors les variables statiques d'osm-theme.css.
    theme: themePartage()
  });
});

// Integration suite OSM (OSM-DASHBOARD, lib/osm-suite.js) : indicateurs agreges,
// jeton dedie (X-OSM-Token), independant des comptes humains. Jeton obligatoire :
// sans SUMMARY_TOKEN configure, l'endpoint refuse toujours (posture de la suite).
// Placee AVANT le middleware requireAuth+csrfProtection ci-dessous : ce n'est
// pas un compte humain qui appelle cette route, mais l'authentification par
// jeton la remplace entierement. Chemin /api/osm-summary et non /api/summary :
// ce dernier existe deja plus bas (page "Sommaire" du client, authentifiee par
// session) -- deux routes different a ete prefere a renommer une fonctionnalite
// existante.
const SUMMARY_TOKEN = process.env.SUMMARY_TOKEN || '';
app.get('/api/osm-summary', (req, res) => {
  if (!SUMMARY_TOKEN || !csrfSafeEqual(req.get('X-OSM-Token'), SUMMARY_TOKEN)) {
    return res.status(401).json({ error: 'Jeton de lecture invalide ou absent.' });
  }
  const articles = state.articles.filter((a) => !a.deleted);
  const documents = state.documents.filter((d) => !d.deleted);
  const brouillons = articles.filter((a) => a.statut === 'brouillon').length;
  res.json({
    status: 'ok',
    metrics: [
      { label: 'Articles', value: articles.length, level: 'info' },
      { label: 'Brouillons', value: brouillons, level: brouillons ? 'warn' : 'ok' },
      { label: 'Documents', value: documents.length, level: 'info' }
    ]
  });
});

app.use('/api', requireAuth, csrfProtection);

// --- Apercu de rendu (aucune ecriture) ----------------------------------------
// Le rendu reste cote serveur, donc l'apercu est EXACTEMENT ce qui sera stocke :
// meme conversion Markdown et meme assainissement qu'a l'enregistrement.
app.post('/api/preview', requireWrite, (req, res) => {
  const body = req.body || {};
  const format = ARTICLE_FORMATS.includes(body.format) ? body.format : 'html';
  const source = String(body.contenu || '').slice(0, 500000);
  res.json({ html: renderContent(format, source) });
});

// --- Recherche plein texte -----------------------------------------------------
// Porte sur le titre, le contenu, les tags et la reference, en respectant le
// controle d'acces par groupes. Renvoie un extrait autour de la correspondance.

function extractSnippet(text, needle, size) {
  const plain = String(text || '');
  const pos = plain.toLowerCase().indexOf(needle);
  if (pos === -1) return plain.slice(0, size);
  const start = Math.max(0, pos - Math.floor(size / 3));
  return (start > 0 ? '...' : '') + plain.slice(start, start + size) +
         (start + size < plain.length ? '...' : '');
}

// Analyse de la requete : "expression exacte", -exclusion, et mots simples.
// Tous les termes requis doivent etre presents (ET), aucun terme exclu ne doit
// apparaitre. Sans operateur, le comportement reste celui d'une recherche simple.
function parseQuery(q) {
  const requis = [];
  const exclus = [];
  const expressions = [];
  const reste = String(q || '')
    .replace(/-"([^"]+)"/g, (m, p) => { exclus.push(p.toLowerCase()); return ' '; })
    .replace(/"([^"]+)"/g, (m, p) => { expressions.push(p.toLowerCase()); requis.push(p.toLowerCase()); return ' '; });
  reste.split(/\s+/).filter(Boolean).forEach(mot => {
    if (mot.startsWith('-') && mot.length > 1) exclus.push(mot.slice(1).toLowerCase());
    else requis.push(mot.toLowerCase());
  });
  return { requis, exclus, expressions, principal: requis[0] || '' };
}

// Descendants d'une categorie, pour filtrer une branche entiere
function categoryBranch(id) {
  const ids = [id];
  const parcours = (pid) => state.categories
    .filter(c => c.parentId === pid)
    .forEach(c => { ids.push(c.id); parcours(c.id); });
  parcours(id);
  return ids;
}

app.get('/api/search', (req, res) => {
  const user = req.session.user;
  const q = String(req.query.q || '').trim();
  const f = {
    categoryId: req.query.categorie ? parseInt(req.query.categorie, 10) : null,
    tag: String(req.query.tag || '').trim().toLowerCase(),
    auteur: String(req.query.auteur || '').trim().toLowerCase(),
    statut: String(req.query.statut || '').trim(),
    format: String(req.query.format || '').trim(),
    jours: req.query.jours ? parseInt(req.query.jours, 10) : null,
    type: String(req.query.type || '').trim()   // articles | documents
  };
  const filtre = !!(f.categoryId || f.tag || f.auteur || f.statut || f.format || f.jours || f.type);
  if (q.length < 2 && !filtre) return res.json({ q, filtres: f, articles: [], documents: [] });

  const termes = parseQuery(q);
  const branche = f.categoryId ? categoryBranch(f.categoryId) : null;
  const limite = f.jours ? Date.now() - f.jours * 24 * 60 * 60 * 1000 : null;

  const correspond = (texte) => {
    const bas = texte.toLowerCase();
    if (termes.exclus.some(x => bas.includes(x))) return false;
    if (!termes.requis.length) return true;
    return termes.requis.every(x => bas.includes(x));
  };

  const articles = (f.type === 'documents' ? [] : state.articles)
    .filter(a => !a.deleted && canSeeCategory(user, a.categoryId))
    .filter(a => !branche || branche.includes(a.categoryId))
    .filter(a => !f.tag || (a.tags || []).some(t => t.toLowerCase() === f.tag))
    .filter(a => !f.statut || a.statut === f.statut)
    .filter(a => !f.format || a.format === f.format)
    .filter(a => !f.auteur || String(a.createdBy || '').toLowerCase().includes(f.auteur) ||
                 String(a.updatedBy || '').toLowerCase().includes(f.auteur))
    .filter(a => !limite || new Date(a.updatedAt).getTime() >= limite)
    .map(a => {
      const texte = stripHtml(a.contenuHtml);
      const champs = [
        { nom: 'titre', valeur: a.titre },
        { nom: 'reference', valeur: a.ref },
        { nom: 'tags', valeur: (a.tags || []).join(' ') },
        { nom: 'contenu', valeur: texte }
      ];
      const global = champs.map(x => x.valeur).join(' \n ');
      if (q.length >= 2 && !correspond(global)) return null;
      const trouve = q.length >= 2
        ? (champs.find(x => correspond(String(x.valeur))) || { nom: 'contenu' })
        : { nom: 'filtre' };
      const bas = texte.toLowerCase();
      const cle = termes.principal;
      let occurrences = 0;
      if (cle) { let i = bas.indexOf(cle); while (i !== -1) { occurrences++; i = bas.indexOf(cle, i + cle.length); } }
      return {
        id: a.id, ref: a.ref, titre: a.titre, categoryId: a.categoryId,
        statut: a.statut, format: a.format, updatedAt: a.updatedAt, updatedBy: a.updatedBy,
        tags: a.tags || [], champ: trouve.nom, occurrences,
        extrait: cle ? extractSnippet(texte, cle, 240) : (a.resume || ''),
        score: (cle && String(a.titre).toLowerCase().includes(cle) ? 100 : 0) + occurrences
      };
    })
    .filter(Boolean)
    .sort((x, y) => y.score - x.score || (y.updatedAt > x.updatedAt ? 1 : -1));

  const documents = (f.type === 'articles' ? [] : state.documents)
    .filter(d => !d.deleted && canSeeCategory(user, d.categoryId))
    .filter(d => !branche || branche.includes(d.categoryId))
    .filter(d => !f.tag || (d.tags || []).some(t => t.toLowerCase() === f.tag))
    .filter(d => !f.auteur || String(d.by || '').toLowerCase().includes(f.auteur))
    .filter(d => !limite || new Date(d.updatedAt || d.at).getTime() >= limite)
    .filter(d => q.length < 2 ||
      correspond([d.name, d.ref, d.description, (d.tags || []).join(' ')].join(' \n ')))
    .map(d => ({
      id: d.id, ref: d.ref, name: d.name, categoryId: d.categoryId,
      size: d.size, description: d.description, vue: fileKind(d.name).vue,
      extrait: termes.principal ? extractSnippet(d.description, termes.principal, 200) : (d.description || '')
    }));

  res.json({ q, filtres: f, termes: { requis: termes.requis, exclus: termes.exclus }, articles, documents });
});

// Valeurs proposees dans les filtres (tags et auteurs reellement presents)
app.get('/api/facets', (req, res) => {
  const user = req.session.user;
  const visibles = state.articles.filter(a => !a.deleted && canSeeCategory(user, a.categoryId));
  const tags = {};
  const auteurs = new Set();
  visibles.forEach(a => {
    (a.tags || []).forEach(t => { tags[t] = (tags[t] || 0) + 1; });
    if (a.createdBy) auteurs.add(a.createdBy);
    if (a.updatedBy) auteurs.add(a.updatedBy);
  });
  state.documents.filter(d => !d.deleted && canSeeCategory(user, d.categoryId))
    .forEach(d => { (d.tags || []).forEach(t => { tags[t] = (tags[t] || 0) + 1; }); });
  res.json({
    tags: Object.entries(tags).map(([nom, total]) => ({ nom, total }))
      .sort((a, b) => b.total - a.total || a.nom.localeCompare(b.nom, 'fr')),
    auteurs: [...auteurs].sort((a, b) => a.localeCompare(b, 'fr'))
  });
});

// --- Categories (arborescence + acces) ---------------------------------------

app.get('/api/categories', (req, res) => {
  const user = req.session.user;
  res.json(visibleCategories(user).map(c => ({
    id: c.id,
    name: c.name,
    parentId: c.parentId,
    restricted: catChain(c.id).some(x => (x.groupIds || []).length > 0),
    groupIds: user.role === 'admin' ? (c.groupIds || []) : undefined
  })));
});

app.post('/api/categories', requireWrite, (req, res) => {
  const { name, parentId, groupIds } = req.body || {};
  const cleanName = String(name || '').trim().slice(0, 100);
  if (!cleanName) return res.status(400).json({ error: 'Nom de catégorie requis' });
  const pid = parentId ? parseInt(parentId, 10) : null;
  if (pid && !canSeeCategory(req.session.user, pid)) {
    return res.status(404).json({ error: 'Catégorie parente introuvable' });
  }
  const cat = { id: newId(), name: cleanName, parentId: pid, groupIds: [] };
  // seuls les admins definissent des restrictions d'acces
  if (req.session.user.role === 'admin' && Array.isArray(groupIds)) {
    cat.groupIds = groupIds.map(Number).filter(g => groups.some(x => x.id === g));
  }
  state.categories.push(cat);
  saveState();
  addHistory(req.session.user.username, 'categorie_creation', null, cleanName);
  res.json(cat);
});

app.put('/api/categories/:id', requireWrite, (req, res) => {
  const id = parseInt(req.params.id, 10);
  const cat = catById(id);
  if (!cat || !canSeeCategory(req.session.user, id)) {
    return res.status(404).json({ error: 'Catégorie introuvable' });
  }
  const { name, parentId, groupIds } = req.body || {};
  if (name !== undefined) {
    const cleanName = String(name).trim().slice(0, 100);
    if (!cleanName) return res.status(400).json({ error: 'Nom de catégorie requis' });
    cat.name = cleanName;
  }
  if (parentId !== undefined) {
    const pid = parentId ? parseInt(parentId, 10) : null;
    if (pid) {
      if (!canSeeCategory(req.session.user, pid)) return res.status(404).json({ error: 'Catégorie parente introuvable' });
      if (pid === cat.id || catChain(pid).some(c => c.id === cat.id)) {
        return res.status(400).json({ error: 'Déplacement impossible : une catégorie ne peut pas être son propre parent' });
      }
    }
    cat.parentId = pid;
  }
  if (groupIds !== undefined && req.session.user.role === 'admin' && Array.isArray(groupIds)) {
    cat.groupIds = groupIds.map(Number).filter(g => groups.some(x => x.id === g));
  }
  saveState();
  addHistory(req.session.user.username, 'categorie_modification', null, cat.name);
  res.json(cat);
});

app.delete('/api/categories/:id', requireAdmin, (req, res) => {
  const id = parseInt(req.params.id, 10);
  const cat = catById(id);
  if (!cat) return res.status(404).json({ error: 'Catégorie introuvable' });
  const hasChildren = state.categories.some(c => c.parentId === id);
  const hasContent = state.articles.some(a => a.categoryId === id) ||
    state.documents.some(d => d.categoryId === id);
  if (hasChildren || hasContent) {
    return res.status(400).json({
      error: 'Catégorie non vide : déplacez d\u2019abord son contenu et ses sous-catégories ' +
             '(les éléments en corbeille comptent aussi, purgez-les si besoin)'
    });
  }
  state.categories = state.categories.filter(c => c.id !== id);
  saveState();
  addHistory(req.session.user.username, 'categorie_suppression', null, cat.name);
  res.json({ ok: true });
});

// --- Reglages d'instance --------------------------------------------------------
// Le titre affiche est propre a l'instance : l'outil est un wiki generaliste,
// il ne doit pas imposer son nom de code a ses utilisateurs.

app.get('/api/settings', (req, res) => {
  res.json({ title: state.meta.title || APP_TITLE });
});

app.put('/api/settings', requireAdmin, (req, res) => {
  const titre = String((req.body || {}).title || '').trim().slice(0, 80);
  if (!titre) return res.status(400).json({ error: 'Titre requis' });
  state.meta.title = titre;
  saveState();
  addHistory(req.session.user.username, 'reglages', null, 'Titre : ' + titre);
  res.json({ title: state.meta.title });
});

// --- Modeles de page ------------------------------------------------------------
// Squelettes d'articles proposes a la creation. Lisibles par tous, gerables par
// les redacteurs (meme logique que les modeles d'actifs d'OSM-ITAM).

app.get('/api/templates', (req, res) => {
  res.json((state.templates || []).map(t => ({
    id: t.id, nom: t.nom, description: t.description, format: t.format, contenu: t.contenu
  })));
});

app.post('/api/templates', requireWrite, (req, res) => {
  const { nom, description, format, contenu } = req.body || {};
  const cleanNom = String(nom || '').trim().slice(0, 120);
  if (!cleanNom) return res.status(400).json({ error: 'Nom du modèle requis' });
  state.meta.counterTpl = (state.meta.counterTpl || 0) + 1;
  const tpl = {
    id: state.meta.counterTpl,
    nom: cleanNom,
    description: String(description || '').slice(0, 300),
    format: ARTICLE_FORMATS.includes(format) ? format : 'markdown',
    contenu: String(contenu || '').slice(0, 200000)
  };
  // le contenu d'un modele HTML est assaini comme celui d'un article
  if (tpl.format === 'html') tpl.contenu = sanitizeHtml(tpl.contenu);
  state.templates = state.templates || [];
  state.templates.push(tpl);
  saveState();
  addHistory(req.session.user.username, 'modele_creation', null, tpl.nom);
  res.json(tpl);
});

app.put('/api/templates/:id', requireWrite, (req, res) => {
  const tpl = (state.templates || []).find(t => t.id === parseInt(req.params.id, 10));
  if (!tpl) return res.status(404).json({ error: 'Modèle introuvable' });
  const { nom, description, format, contenu } = req.body || {};
  if (nom !== undefined) {
    const cleanNom = String(nom).trim().slice(0, 120);
    if (!cleanNom) return res.status(400).json({ error: 'Nom du modèle requis' });
    tpl.nom = cleanNom;
  }
  if (description !== undefined) tpl.description = String(description).slice(0, 300);
  if (format !== undefined && ARTICLE_FORMATS.includes(format)) tpl.format = format;
  if (contenu !== undefined) {
    tpl.contenu = String(contenu).slice(0, 200000);
    if (tpl.format === 'html') tpl.contenu = sanitizeHtml(tpl.contenu);
  }
  saveState();
  addHistory(req.session.user.username, 'modele_modification', null, tpl.nom);
  res.json(tpl);
});

app.delete('/api/templates/:id', requireWrite, (req, res) => {
  const id = parseInt(req.params.id, 10);
  const tpl = (state.templates || []).find(t => t.id === id);
  if (!tpl) return res.status(404).json({ error: 'Modèle introuvable' });
  state.templates = state.templates.filter(t => t.id !== id);
  saveState();
  addHistory(req.session.user.username, 'modele_suppression', null, tpl.nom);
  res.json({ ok: true });
});

// --- Groupes (admin) ----------------------------------------------------------

app.get('/api/groups', requireAdmin, (req, res) => { res.json(groups); });

app.post('/api/groups', requireAdmin, (req, res) => {
  const name = String((req.body || {}).name || '').trim().slice(0, 100);
  if (!name) return res.status(400).json({ error: 'Nom de groupe requis' });
  if (groups.some(g => g.name === name)) return res.status(400).json({ error: 'Nom de groupe déjà utilisé' });
  const group = { id: newId(), name, members: [] };
  groups.push(group);
  saveGroups();
  addHistory(req.session.user.username, 'groupe_creation', null, name);
  res.json(group);
});

app.put('/api/groups/:id', requireAdmin, (req, res) => {
  const group = groups.find(g => g.id === parseInt(req.params.id, 10));
  if (!group) return res.status(404).json({ error: 'Groupe introuvable' });
  const { name, members } = req.body || {};
  if (name !== undefined) {
    const cleanName = String(name).trim().slice(0, 100);
    if (!cleanName) return res.status(400).json({ error: 'Nom de groupe requis' });
    group.name = cleanName;
  }
  if (Array.isArray(members)) {
    const roster = rosterAnnuaire();
    group.members = members.map(String).filter(m => roster.some(u => u.username === m));
  }
  saveGroups();
  addHistory(req.session.user.username, 'groupe_modification', null,
    group.name + ' (' + group.members.length + ' membre(s))');
  res.json(group);
});

app.delete('/api/groups/:id', requireAdmin, (req, res) => {
  const id = parseInt(req.params.id, 10);
  const group = groups.find(g => g.id === id);
  if (!group) return res.status(404).json({ error: 'Groupe introuvable' });
  groups = groups.filter(g => g.id !== id);
  state.categories.forEach(c => { c.groupIds = (c.groupIds || []).filter(g => g !== id); });
  saveGroups();
  saveState();
  addHistory(req.session.user.username, 'groupe_suppression', null, group.name);
  res.json({ ok: true });
});

// --- Articles ---------------------------------------------------------------

function findArticle(req, res, includeDeleted) {
  const id = parseInt(req.params.id, 10);
  const article = state.articles.find(a => a.id === id);
  if (!article || (article.deleted && !includeDeleted) ||
      !canSeeCategory(req.session.user, article.categoryId)) {
    res.status(404).json({ error: 'Article introuvable' });
    return null;
  }
  return article;
}

app.get('/api/articles', (req, res) => {
  const user = req.session.user;
  res.json(state.articles.filter(a => !a.deleted && canSeeCategory(user, a.categoryId)));
});

app.get('/api/articles/:id', (req, res) => {
  const article = findArticle(req, res);
  if (!article) return;
  const user = req.session.user;
  // liens entrants : articles visibles qui citent [[<ref>]]
  const backlinks = state.articles
    .filter(a => !a.deleted && a.id !== article.id && canSeeCategory(user, a.categoryId))
    .filter(a => refsCitedBy(a).includes(article.ref))
    .map(a => ({ id: a.id, ref: a.ref, titre: a.titre }));
  res.json({ ...article, backlinks });
});

// Sommaire general : arborescence complete + contenu de chaque categorie,
// filtre selon les acces. Sert la page "Sommaire" du client. Sans rapport avec
// /api/osm-summary plus haut (integration OSM-DASHBOARD, jeton dedie) : chemin
// distinct choisi expres pour ne pas toucher cette route existante.
app.get('/api/summary', (req, res) => {
  const user = req.session.user;
  const cats = visibleCategories(user);
  const arts = state.articles.filter(a => !a.deleted && canSeeCategory(user, a.categoryId));
  const docs = state.documents.filter(d => !d.deleted && canSeeCategory(user, d.categoryId));
  res.json({
    categories: cats.map(c => ({
      id: c.id, name: c.name, parentId: c.parentId,
      restricted: catChain(c.id).some(x => (x.groupIds || []).length > 0)
    })),
    articles: arts.map(a => ({
      id: a.id, ref: a.ref, titre: a.titre, categoryId: a.categoryId,
      statut: a.statut, format: a.format, epingle: a.epingle,
      updatedAt: a.updatedAt, updatedBy: a.updatedBy, resume: a.resume
    })),
    documents: docs.map(d => ({
      id: d.id, ref: d.ref, name: d.name, categoryId: d.categoryId, size: d.size
    })),
    totals: { articles: arts.length, documents: docs.length, categories: cats.length }
  });
});

// Verifie la categorie demandee dans un corps de requete : true si absente,
// nulle ou visible ; sinon repond 404 (ne pas reveler l'existence d'une
// categorie restreinte) et renvoie false.
function checkBodyCategory(req, res) {
  const raw = (req.body || {}).categoryId;
  if (raw === undefined || raw === null || raw === '') return true;
  const cid = parseInt(raw, 10);
  if (!Number.isFinite(cid) || !canSeeCategory(req.session.user, cid)) {
    res.status(404).json({ error: 'Catégorie introuvable' });
    return false;
  }
  return true;
}

function applyArticleFields(req, article, body, isNew) {
  article.titre = String(body.titre || '').trim().slice(0, 300) || 'Sans titre';
  article.tags = Array.isArray(body.tags)
    ? body.tags.map(t => String(t).trim().slice(0, 50)).filter(Boolean).slice(0, 20)
    : [];
  article.statut = ARTICLE_STATUS.includes(body.statut) ? body.statut : (isNew ? 'brouillon' : article.statut);
  article.epingle = !!body.epingle;
  if (isNew || body.format !== undefined) {
    article.format = ARTICLE_FORMATS.includes(body.format) ? body.format : 'html';
  }
  // contenu : source Markdown brute OU HTML assaini selon le format
  const source = String(body.contenu || '');
  article.contenu = article.format === 'markdown' ? source.slice(0, 500000) : sanitizeHtml(source);
  article.contenuHtml = renderContent(article.format, article.contenu);
  article.resume = stripHtml(article.contenuHtml).slice(0, 200);
  if (body.categoryId !== undefined) {
    const cid = body.categoryId ? parseInt(body.categoryId, 10) : null;
    if (cid === null || canSeeCategory(req.session.user, cid)) article.categoryId = cid;
  }
  if (isNew && article.categoryId === undefined) article.categoryId = null;
  // Date de revue [optionnel] : rappel pose par l'auteur, distinct de la detection
  // automatique par inactivite (aRevoir de /api/maintenance, fondee sur updatedAt).
  if (body.dateRevue !== undefined) {
    const dr = String(body.dateRevue || '').trim();
    article.dateRevue = /^\d{4}-\d{2}-\d{2}$/.test(dr) ? dr : null;
  }
  if (isNew && article.dateRevue === undefined) article.dateRevue = null;
}

app.post('/api/articles', requireWrite, (req, res) => {
  if (!checkBodyCategory(req, res)) return;
  state.meta.counterArt += 1;
  const now = new Date().toISOString();
  const article = {
    id: newId(),
    ref: 'ART-' + String(state.meta.counterArt).padStart(4, '0'),
    createdAt: now,
    createdBy: req.session.user.displayName || req.session.user.username,
    updatedAt: now,
    updatedBy: req.session.user.displayName || req.session.user.username,
    attachments: [],
    deleted: false, deletedAt: null, deletedBy: null
  };
  applyArticleFields(req, article, req.body || {}, true);
  state.articles.push(article);
  saveState();
  addHistory(req.session.user.username, 'creation', article);
  res.json(article);
});

// Import de fichiers Markdown : chaque fichier devient un article.
// Titre = premier titre "# " du fichier, sinon nom du fichier sans extension.
app.post('/api/articles/import-markdown', requireWrite, (req, res) => {
  const body = req.body || {};
  const files = Array.isArray(body.files) ? body.files.slice(0, 50) : null;
  if (!files || !files.length) return res.status(400).json({ error: 'Aucun fichier fourni' });
  const cid = body.categoryId ? parseInt(body.categoryId, 10) : null;
  if (cid && !canSeeCategory(req.session.user, cid)) {
    return res.status(404).json({ error: 'Catégorie introuvable' });
  }
  const created = [];
  for (const f of files) {
    const content = String(f.content || '');
    if (content.length > 500000) continue;
    const m = /^#\s+(.+)$/m.exec(content);
    const titre = (m ? m[1] : String(f.name || 'Sans titre').replace(/\.(md|markdown|txt)$/i, '')).trim().slice(0, 300);
    state.meta.counterArt += 1;
    const now = new Date().toISOString();
    const who = req.session.user.displayName || req.session.user.username;
    const article = {
      id: newId() + created.length,
      ref: 'ART-' + String(state.meta.counterArt).padStart(4, '0'),
      titre, categoryId: cid, tags: [], statut: 'brouillon', epingle: false,
      format: 'markdown', contenu: content,
      contenuHtml: renderContent('markdown', content),
      createdAt: now, createdBy: who, updatedAt: now, updatedBy: who,
      attachments: [], deleted: false, deletedAt: null, deletedBy: null
    };
    article.resume = stripHtml(article.contenuHtml).slice(0, 200);
    state.articles.push(article);
    created.push({ id: article.id, ref: article.ref, titre: article.titre });
    addHistory(req.session.user.username, 'import_markdown', article, String(f.name || ''));
  }
  saveState();
  res.json({ ok: true, created });
});

app.put('/api/articles/:id', requireWrite, (req, res) => {
  const article = findArticle(req, res);
  if (!article) return;
  if (!checkBodyCategory(req, res)) return;
  const before = {
    titre: article.titre, categoryId: article.categoryId, statut: article.statut,
    format: article.format, contenu: article.contenu
  };
  // instantane du contenu AVANT modification (journal de modification)
  const snapshot = { titre: article.titre, format: article.format,
                     contenu: article.contenu, contenuHtml: article.contenuHtml, id: article.id };
  applyArticleFields(req, article, req.body || {}, false);
  article.updatedAt = new Date().toISOString();
  article.updatedBy = req.session.user.displayName || req.session.user.username;
  saveState();
  const changed = [];
  if (before.titre !== article.titre) changed.push('titre');
  if (before.categoryId !== article.categoryId) changed.push('catégorie');
  if (before.statut !== article.statut) changed.push('statut');
  if (before.format !== article.format) changed.push('format');
  const contentChanged = before.contenu !== article.contenu;
  if (contentChanged) changed.push('contenu');
  // une version n'est conservee que si le texte ou le titre a change
  let rev = null;
  if (contentChanged || before.titre !== article.titre) {
    rev = pushRevision(snapshot, req.session.user.displayName || req.session.user.username);
  }
  addHistory(req.session.user.username, 'modification', article,
    (changed.length ? 'Champs : ' + changed.join(', ') : 'Aucun champ suivi') +
    (rev ? ' (version ' + rev + ' archivée)' : ''));
  res.json(article);
});

// --- Version imprimable d'un article ou d'une branche (export PDF par le navigateur) --
// Meme approche que le rapport annuel d'OSM-INCIDENT : on produit une page HTML
// autonome et soignee, l'utilisateur l'imprime en PDF depuis son navigateur.
// Aucune bibliotheque de generation PDF n'est embarquee (pas de dependance lourde
// ni d'etape de build, conformement aux conventions de la suite).

function escHtml(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
function fmtDateFr(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  return d.toLocaleDateString('fr-FR') + ' ' + d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
}
const STATUS_LABELS = { brouillon: 'Brouillon', publie: 'Publié', archive: 'Archivé' };

// Partage entre l'export d'un seul article et l'export d'une branche entiere : memes
// styles de base (typographie, tableaux, images...), la branche ajoute juste sa table
// des matieres et ses bandeaux de chapitre en fin de feuille.
const PRINT_CSS =
  'body{font-family:"Segoe UI",Arial,sans-serif;color:#111;background:#fff;max-width:19cm;' +
    'margin:0 auto;padding:18px;line-height:1.55;font-size:11.5pt}' +
  'header{border-bottom:2px solid #3b82f6;padding-bottom:10px;margin-bottom:18px}' +
  'h1{font-size:20pt;margin:0 0 6px 0}' +
  '.meta{color:#555;font-size:9.5pt}' +
  '.meta span{margin-right:14px}' +
  '.tags span{display:inline-block;border:1px solid #ccc;border-radius:10px;padding:1px 8px;' +
    'margin:2px 4px 2px 0;font-size:9pt;color:#333}' +
  'h2{font-size:15pt;margin:18px 0 6px 0;border-bottom:1px solid #ddd;padding-bottom:3px}' +
  'h3{font-size:13pt;margin:14px 0 4px 0}h4{font-size:11.5pt;margin:12px 0 4px 0}' +
  'img{max-width:100%;height:auto;border:1px solid #ddd;border-radius:4px}' +
  'table{border-collapse:collapse;margin:10px 0;width:100%}' +
  'th,td{border:1px solid #bbb;padding:5px 9px;text-align:left;font-size:10.5pt}' +
  'th{background:#f1f5f9}' +
  'pre{background:#f6f8fa;border:1px solid #ddd;border-radius:4px;padding:8px 10px;' +
    'white-space:pre-wrap;font-size:9.5pt}' +
  'code{background:#f6f8fa;padding:1px 4px;border-radius:3px;font-size:9.5pt}' +
  'blockquote{border-left:3px solid #3b82f6;margin:10px 0;padding:2px 12px;color:#444}' +
  'a{color:#1d4ed8}' +
  'footer{margin-top:26px;border-top:1px solid #ddd;padding-top:8px;color:#666;font-size:9pt}' +
  '.toc{margin:18px 0;padding:14px 18px;background:#f8fafc;border:1px solid #ddd;border-radius:6px}' +
  '.toc h2{margin-top:0;border:none}.toc ul{margin:6px 0 0 0;padding-left:20px}' +
  '.toc a{color:#1d4ed8;text-decoration:none}' +
  '.chapitre{font-size:16pt;margin:26px 0 10px 0;padding:6px 10px;background:#eff6ff;' +
    'border-left:4px solid #3b82f6;border-bottom:none}' +
  '.article-bloc{page-break-before:always}.article-bloc:first-of-type{page-break-before:auto}' +
  '@media print{body{padding:0}a{text-decoration:none}' +
    'h1,h2,h3,h4{page-break-after:avoid}img,table,pre,blockquote{page-break-inside:avoid}' +
    '.chapitre{page-break-before:auto}}';

function articleHeaderHtml(article, chemin) {
  return '<header><h1>' + escHtml(article.titre) + '</h1><div class="meta">' +
    '<span>' + escHtml(article.ref) + '</span>' +
    (chemin ? '<span>' + escHtml(chemin) + '</span>' : '') +
    '<span>' + escHtml(STATUS_LABELS[article.statut] || article.statut) + '</span>' +
    '<span>Version du ' + escHtml(fmtDateFr(article.updatedAt)) + '</span>' +
    '<span>Par ' + escHtml(article.updatedBy) + '</span></div>' +
    ((article.tags || []).length
      ? '<div class="tags">' + article.tags.map(t => '<span>' + escHtml(t) + '</span>').join('') + '</div>'
      : '') +
  '</header>';
}

function printableHtml(article, chemin, options) {
  const opt = options || {};
  return '<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8">' +
    '<title>' + escHtml(article.ref + ' - ' + article.titre) + '</title>' +
    '<style>' + PRINT_CSS + '</style></head><body>' +
    articleHeaderHtml(article, chemin) +
    (article.contenuHtml || '<p><i>Article vide.</i></p>') +
    '<footer>Document issu de ' + escHtml(state.meta.title || APP_TITLE) + ', base de connaissance interne. ' +
      'Créé le ' + escHtml(fmtDateFr(article.createdAt)) + ' par ' + escHtml(article.createdBy) + '. ' +
      'Édité le ' + escHtml(fmtDateFr(new Date().toISOString())) + '.</footer>' +
    (opt.autoPrint ? '<script>window.addEventListener("load",function(){setTimeout(window.print,300)});</scr' + 'ipt>' : '') +
    '</body></html>';
}

app.get('/api/articles/:id/print', (req, res) => {
  const article = findArticle(req, res);
  if (!article) return;
  const chemin = catChain(article.categoryId).map(c => c.name).reverse().join(' > ');
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Content-Security-Policy', DEFAULT_CSP);
  res.send(printableHtml(article, chemin, { autoPrint: req.query.print !== '0' }));
});

// Sous-arbre d'une categorie (elle-meme comprise) : meme logique que descendantIds()
// cote client (public/index.html), jamais partagee avec le serveur jusqu'ici.
function catDescendantIds(id) {
  const ids = [id];
  const walk = (pid) => {
    state.categories.filter(c => c.parentId === pid).forEach(c => { ids.push(c.id); walk(c.id); });
  };
  walk(id);
  return ids;
}

function branchPrintableHtml(categorie, chemin, articles, options) {
  const opt = options || {};
  const parArticle = articles.map(a => ({ a, chemin: catChain(a.categoryId).map(c => c.name).reverse().join(' > ') }));
  let toc = '', corps = '', dernierChemin = null;
  parArticle.forEach(({ a, chemin: c }) => {
    toc += '<li><a href="#art-' + a.id + '">' + escHtml(a.titre) + '</a> — ' + escHtml(c) + '</li>';
    if (c !== dernierChemin) { corps += '<h2 class="chapitre">' + escHtml(c) + '</h2>'; dernierChemin = c; }
    corps += '<div class="article-bloc" id="art-' + a.id + '">' +
      articleHeaderHtml(a, c) +
      (a.contenuHtml || '<p><i>Article vide.</i></p>') +
      '</div>';
  });
  return '<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8">' +
    '<title>' + escHtml(categorie.name) + ' — export</title>' +
    '<style>' + PRINT_CSS + '</style></head><body>' +
    '<header><h1>Export de la catégorie « ' + escHtml(categorie.name) + ' »</h1><div class="meta">' +
      (chemin ? '<span>' + escHtml(chemin) + '</span>' : '') +
      '<span>' + articles.length + ' article(s)</span>' +
      '<span>Exporté le ' + escHtml(fmtDateFr(new Date().toISOString())) + '</span></div></header>' +
    (articles.length
      ? '<div class="toc"><h2>Table des matières</h2><ul>' + toc + '</ul></div>' + corps
      : '<p><i>Aucun article dans cette branche.</i></p>') +
    '<footer>Document issu de ' + escHtml(state.meta.title || APP_TITLE) + ', base de connaissance interne.</footer>' +
    (opt.autoPrint ? '<script>window.addEventListener("load",function(){setTimeout(window.print,300)});</scr' + 'ipt>' : '') +
    '</body></html>';
}

app.get('/api/categories/:id/export-pdf', (req, res) => {
  const id = parseInt(req.params.id, 10);
  const categorie = catById(id);
  const user = req.session.user;
  if (!categorie || !canSeeCategory(user, id)) return res.status(404).json({ error: 'Catégorie introuvable' });
  const ids = new Set(catDescendantIds(id));
  const articles = state.articles
    .filter(a => !a.deleted && a.categoryId && ids.has(a.categoryId) && canSeeCategory(user, a.categoryId))
    .sort((a, b) => {
      const ca = catChain(a.categoryId).map(c => c.name).reverse().join(' > ');
      const cb = catChain(b.categoryId).map(c => c.name).reverse().join(' > ');
      return (ca + a.titre).localeCompare(cb + b.titre, 'fr');
    });
  const chemin = catChain(id).map(c => c.name).reverse().join(' > ');
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Content-Security-Policy', DEFAULT_CSP);
  res.send(branchPrintableHtml(categorie, chemin, articles, { autoPrint: req.query.print !== '0' }));
});

// --- Versions d'un article (journal de modification du contenu) ---------------

app.get('/api/articles/:id/revisions', (req, res) => {
  const article = findArticle(req, res);
  if (!article) return;
  // metadonnees seulement : la liste reste legere
  res.json(readRevisions(article.id).map(r => ({
    rev: r.rev, at: r.at, by: r.by, titre: r.titre, format: r.format,
    taille: (r.contenu || '').length
  })));
});

app.get('/api/articles/:id/revisions/:rev', (req, res) => {
  const article = findArticle(req, res);
  if (!article) return;
  const rev = readRevisions(article.id).find(r => r.rev === parseInt(req.params.rev, 10));
  if (!rev) return res.status(404).json({ error: 'Version introuvable' });
  res.json(rev);
});

app.post('/api/articles/:id/revisions/:rev/restore', requireWrite, (req, res) => {
  const article = findArticle(req, res);
  if (!article) return;
  const rev = readRevisions(article.id).find(r => r.rev === parseInt(req.params.rev, 10));
  if (!rev) return res.status(404).json({ error: 'Version introuvable' });
  const who = req.session.user.displayName || req.session.user.username;
  // la version courante est elle-meme archivee avant d'etre remplacee
  pushRevision({ id: article.id, titre: article.titre, format: article.format,
                 contenu: article.contenu, contenuHtml: article.contenuHtml }, who);
  article.titre = rev.titre;
  article.format = rev.format;
  article.contenu = rev.contenu;
  article.contenuHtml = renderContent(rev.format, rev.contenu);
  article.resume = stripHtml(article.contenuHtml).slice(0, 200);
  article.updatedAt = new Date().toISOString();
  article.updatedBy = who;
  saveState();
  addHistory(req.session.user.username, 'restauration_version', article, 'Version ' + rev.rev);
  res.json(article);
});

// Suppression = mise en CORBEILLE (soft-delete). Rien n'est detruit ici :
// la destruction definitive passe par la purge (voir plus bas).
app.delete('/api/articles/:id', requireAdmin, (req, res) => {
  const article = findArticle(req, res);
  if (!article) return;
  article.deleted = true;
  article.deletedAt = new Date().toISOString();
  article.deletedBy = req.session.user.displayName || req.session.user.username;
  saveState();
  addHistory(req.session.user.username, 'mise_corbeille', article);
  res.json({ ok: true, corbeille: true });
});

// --- Pieces jointes d'article -------------------------------------------------

app.post('/api/articles/:id/attachments', requireWrite, (req, res) => {
  const article = findArticle(req, res);
  if (!article) return;
  const { name, dataBase64 } = req.body || {};
  if (!name || !dataBase64) return res.status(400).json({ error: 'Nom et contenu requis' });
  let buffer;
  try {
    buffer = Buffer.from(String(dataBase64).replace(/^data:[^;]*;base64,/, ''), 'base64');
  } catch (e) { return res.status(400).json({ error: 'Contenu invalide' }); }
  if (buffer.length === 0) return res.status(400).json({ error: 'Fichier vide' });
  if (buffer.length > MAX_ATTACH_SIZE) return res.status(400).json({ error: 'Fichier trop volumineux (5 Mo maximum)' });
  const safeName = String(name).replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120);
  const file = article.id + '-' + Date.now() + '-' + safeName;
  fs.writeFileSync(path.join(ATTACH_DIR, file), buffer);
  const att = {
    file, name: String(name).slice(0, 200), size: buffer.length,
    by: req.session.user.displayName || req.session.user.username,
    at: new Date().toISOString()
  };
  article.attachments = article.attachments || [];
  article.attachments.push(att);
  saveState();
  addHistory(req.session.user.username, 'piece_jointe', article, att.name);
  res.json(att);
});

app.get('/api/attachments/:file', (req, res) => {
  const file = path.basename(req.params.file); // anti-traversal
  const article = state.articles.find(a => (a.attachments || []).some(x => x.file === file));
  // controle d'acces : la piece jointe suit la categorie de son article
  if (!article || article.deleted || !canSeeCategory(req.session.user, article.categoryId)) {
    return res.status(404).json({ error: 'Pièce jointe introuvable' });
  }
  const full = path.join(ATTACH_DIR, file);
  if (!fs.existsSync(full)) return res.status(404).json({ error: 'Pièce jointe introuvable' });
  const meta = (article.attachments || []).find(x => x.file === file);
  sendFile(req, res, full, meta ? meta.name : file);
});

app.delete('/api/articles/:id/attachments/:file', requireWrite, (req, res) => {
  const article = findArticle(req, res);
  if (!article) return;
  const file = path.basename(req.params.file);
  const idx = (article.attachments || []).findIndex(a => a.file === file);
  if (idx === -1) return res.status(404).json({ error: 'Pièce jointe introuvable' });
  const [att] = article.attachments.splice(idx, 1);
  try { fs.unlinkSync(path.join(ATTACH_DIR, file)); } catch (e) { /* deja absent */ }
  saveState();
  addHistory(req.session.user.username, 'retrait_piece_jointe', article, att.name);
  res.json({ ok: true });
});

// Pieces jointes d'un article utilisables comme images dans le contenu.
app.get('/api/articles/:id/images', (req, res) => {
  const article = findArticle(req, res);
  if (!article) return;
  res.json((article.attachments || [])
    .filter(a => fileKind(a.name).vue === 'image')
    .map(a => ({ file: a.file, name: a.name, size: a.size,
                 url: '/api/attachments/' + encodeURIComponent(a.file) })));
});

// --- Bibliotheque documentaire (PDF et autres) --------------------------------

function findDocument(req, res, includeDeleted) {
  const id = parseInt(req.params.id, 10);
  const doc = state.documents.find(d => d.id === id);
  if (!doc || (doc.deleted && !includeDeleted) ||
      !canSeeCategory(req.session.user, doc.categoryId)) {
    res.status(404).json({ error: 'Document introuvable' });
    return null;
  }
  return doc;
}

app.get('/api/documents', (req, res) => {
  const user = req.session.user;
  res.json(state.documents
    .filter(d => !d.deleted && canSeeCategory(user, d.categoryId))
    .map(d => ({ ...d, vue: fileKind(d.name).vue })));
});

app.post('/api/documents', requireWrite, (req, res) => {
  const { name, dataBase64, categoryId, description, tags } = req.body || {};
  if (!name || !dataBase64) return res.status(400).json({ error: 'Nom et contenu requis' });
  const cid = categoryId ? parseInt(categoryId, 10) : null;
  if (cid && !canSeeCategory(req.session.user, cid)) {
    return res.status(404).json({ error: 'Catégorie introuvable' });
  }
  let buffer;
  try {
    buffer = Buffer.from(String(dataBase64).replace(/^data:[^;]*;base64,/, ''), 'base64');
  } catch (e) { return res.status(400).json({ error: 'Contenu invalide' }); }
  if (buffer.length === 0) return res.status(400).json({ error: 'Fichier vide' });
  if (buffer.length > MAX_DOC_SIZE) return res.status(400).json({ error: 'Fichier trop volumineux (20 Mo maximum)' });
  state.meta.counterDoc += 1;
  const id = newId();
  const safeName = String(name).replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120);
  const file = id + '-' + Date.now() + '-' + safeName;
  fs.writeFileSync(path.join(DOC_DIR, file), buffer);
  const doc = {
    id,
    ref: 'DOC-' + String(state.meta.counterDoc).padStart(4, '0'),
    name: String(name).slice(0, 200),
    file,
    size: buffer.length,
    categoryId: cid,
    description: String(description || '').slice(0, 1000),
    tags: Array.isArray(tags) ? tags.map(t => String(t).trim().slice(0, 50)).filter(Boolean).slice(0, 20) : [],
    by: req.session.user.displayName || req.session.user.username,
    at: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    updatedBy: req.session.user.displayName || req.session.user.username,
    deleted: false, deletedAt: null, deletedBy: null
  };
  state.documents.push(doc);
  saveState();
  addHistory(req.session.user.username, 'doc_ajout', doc);
  res.json({ ...doc, vue: fileKind(doc.name).vue });
});

app.get('/api/documents/:id/file', (req, res) => {
  const doc = findDocument(req, res);
  if (!doc) return;
  const full = path.join(DOC_DIR, path.basename(doc.file));
  if (!fs.existsSync(full)) return res.status(404).json({ error: 'Fichier introuvable' });
  sendFile(req, res, full, doc.name);
});

// Fiche d'un document : metadonnees + mode d'affichage conseille au client.
app.get('/api/documents/:id', (req, res) => {
  const doc = findDocument(req, res);
  if (!doc) return;
  const kind = fileKind(doc.name);
  res.json({ ...doc, vue: kind.vue, mime: kind.mime, extension: kind.ext });
});

app.put('/api/documents/:id', requireWrite, (req, res) => {
  const doc = findDocument(req, res);
  if (!doc) return;
  if (!checkBodyCategory(req, res)) return;
  const { name, categoryId, description, tags } = req.body || {};
  const before = { name: doc.name, categoryId: doc.categoryId };
  if (name !== undefined) doc.name = String(name).trim().slice(0, 200) || doc.name;
  if (categoryId !== undefined) {
    const cid = categoryId ? parseInt(categoryId, 10) : null;
    if (cid === null || canSeeCategory(req.session.user, cid)) doc.categoryId = cid;
  }
  if (description !== undefined) doc.description = String(description).slice(0, 1000);
  if (Array.isArray(tags)) doc.tags = tags.map(t => String(t).trim().slice(0, 50)).filter(Boolean).slice(0, 20);
  doc.updatedAt = new Date().toISOString();
  doc.updatedBy = req.session.user.displayName || req.session.user.username;
  saveState();
  const changed = [];
  if (before.name !== doc.name) changed.push('nom');
  if (before.categoryId !== doc.categoryId) changed.push('catégorie');
  addHistory(req.session.user.username, 'doc_modification', doc,
    changed.length ? 'Champs : ' + changed.join(', ') : '');
  res.json(doc);
});

app.delete('/api/documents/:id', requireAdmin, (req, res) => {
  const doc = findDocument(req, res);
  if (!doc) return;
  doc.deleted = true;
  doc.deletedAt = new Date().toISOString();
  doc.deletedBy = req.session.user.displayName || req.session.user.username;
  saveState();
  addHistory(req.session.user.username, 'doc_mise_corbeille', doc);
  res.json({ ok: true, corbeille: true });
});

// --- Corbeille (admin) --------------------------------------------------------

app.get('/api/trash', requireAdmin, (req, res) => {
  res.json({
    retentionDays: TRASH_RETENTION_DAYS,
    articles: state.articles.filter(a => a.deleted).map(a => ({
      id: a.id, ref: a.ref, titre: a.titre, categoryId: a.categoryId,
      deletedAt: a.deletedAt, deletedBy: a.deletedBy,
      attachments: (a.attachments || []).length
    })),
    documents: state.documents.filter(d => d.deleted).map(d => ({
      id: d.id, ref: d.ref, name: d.name, size: d.size, categoryId: d.categoryId,
      deletedAt: d.deletedAt, deletedBy: d.deletedBy
    }))
  });
});

app.post('/api/trash/articles/:id/restore', requireAdmin, (req, res) => {
  const article = findArticle(req, res, true);
  if (!article) return;
  if (!article.deleted) return res.status(400).json({ error: 'Cet article n\u2019est pas dans la corbeille' });
  article.deleted = false;
  article.deletedAt = null;
  article.deletedBy = null;
  saveState();
  addHistory(req.session.user.username, 'restauration', article);
  res.json({ ok: true });
});

app.post('/api/trash/documents/:id/restore', requireAdmin, (req, res) => {
  const doc = findDocument(req, res, true);
  if (!doc) return;
  if (!doc.deleted) return res.status(400).json({ error: 'Ce document n\u2019est pas dans la corbeille' });
  doc.deleted = false;
  doc.deletedAt = null;
  doc.deletedBy = null;
  saveState();
  addHistory(req.session.user.username, 'doc_restauration', doc);
  res.json({ ok: true });
});

// Purge definitive : irreversible, detruit aussi les fichiers et les versions.
app.delete('/api/trash/articles/:id', requireAdmin, (req, res) => {
  const article = findArticle(req, res, true);
  if (!article) return;
  if (!article.deleted) return res.status(400).json({ error: 'Mettez d\u2019abord cet article à la corbeille' });
  purgeArticle(article);
  saveState();
  addHistory(req.session.user.username, 'purge', article);
  res.json({ ok: true });
});

app.delete('/api/trash/documents/:id', requireAdmin, (req, res) => {
  const doc = findDocument(req, res, true);
  if (!doc) return;
  if (!doc.deleted) return res.status(400).json({ error: 'Mettez d\u2019abord ce document à la corbeille' });
  purgeDocument(doc);
  saveState();
  addHistory(req.session.user.username, 'doc_purge', doc);
  res.json({ ok: true });
});

// --- Sauvegardes (admin) -------------------------------------------------------

app.get('/api/backups', requireAdmin, (req, res) => {
  res.json({ keep: BACKUP_KEEP, intervalHours: BACKUP_INTERVAL_MS / 3600000, backups: backupList() });
});

app.post('/api/backups', requireAdmin, (req, res) => {
  const file = makeBackup('manuelle (' + req.session.user.username + ')');
  addHistory(req.session.user.username, 'sauvegarde', null, file);
  res.json({ ok: true, file });
});

app.post('/api/backups/restore', requireAdmin, (req, res) => {
  const file = path.basename(String((req.body || {}).file || '')); // anti-traversal
  if (!/^backup-[\w.-]+\.json$/.test(file)) return res.status(400).json({ error: 'Nom de sauvegarde invalide' });
  const full = path.join(BACKUP_DIR, file);
  if (!fs.existsSync(full)) return res.status(404).json({ error: 'Sauvegarde introuvable' });
  const data = readJSON(full, null);
  if (!data || !data.state || !Array.isArray(data.state.articles)) {
    return res.status(400).json({ error: 'Sauvegarde illisible ou incomplète' });
  }
  // sauvegarde de securite de l'etat courant AVANT d'ecraser
  const safety = makeBackup('avant restauration de ' + file);
  state = data.state;
  saveState();
  if (Array.isArray(data.groups)) { groups = data.groups; saveGroups(); }
  if (Array.isArray(data.history)) { history = data.history.slice(0, HISTORY_MAX); saveHistory(); }
  addHistory(req.session.user.username, 'restauration_sauvegarde', null,
    file + ' (sauvegarde de sécurité : ' + safety + ')');
  res.json({ ok: true, restored: file, safety });
});

// --- Rapport d'entretien de la base ---------------------------------------------
// Ce qui empeche une base de connaissance de pourrir silencieusement : liens
// morts, contenus jamais relus, brouillons oublies, articles que personne ne
// cite, categories vides. Tout est calcule a la volee sur le contenu VISIBLE
// par le demandeur, rien n'est stocke.

app.get('/api/maintenance', requireWrite, (req, res) => {
  const user = req.session.user;
  const jours = Math.max(parseInt(req.query.jours || '365', 10) || 365, 1);
  const seuilRevue = Date.now() - jours * 24 * 60 * 60 * 1000;
  const seuilBrouillon = Date.now() - 30 * 24 * 60 * 60 * 1000;

  const articles = state.articles.filter(a => !a.deleted && canSeeCategory(user, a.categoryId));
  const documents = state.documents.filter(d => !d.deleted && canSeeCategory(user, d.categoryId));
  const refsExistantes = new Set(articles.map(a => a.ref));
  const fiche = (a) => ({ id: a.id, ref: a.ref, titre: a.titre, categoryId: a.categoryId,
                          statut: a.statut, updatedAt: a.updatedAt, updatedBy: a.updatedBy,
                          dateRevue: a.dateRevue || null });

  // liens internes pointant vers une reference inexistante ou inaccessible
  const liensMorts = [];
  const cites = new Set();
  articles.forEach(a => {
    const manquants = [];
    refsCitedBy(a).forEach(ref => {
      if (refsExistantes.has(ref)) cites.add(ref); else manquants.push(ref);
    });
    if (manquants.length) liensMorts.push({ ...fiche(a), cibles: manquants });
  });

  // images jointes jamais inserees dans le contenu (poids inutile)
  const imagesInutilisees = [];
  articles.forEach(a => {
    (a.attachments || []).forEach(att => {
      if (fileKind(att.name).vue !== 'image') return;
      if (!String(a.contenu || '').includes(att.file) && !String(a.contenuHtml || '').includes(att.file)) {
        imagesInutilisees.push({ ...fiche(a), fichier: att.name, taille: att.size });
      }
    });
  });

  const categoriesVides = visibleCategories(user)
    .filter(c => !state.categories.some(x => x.parentId === c.id))
    .filter(c => !articles.some(a => a.categoryId === c.id) && !documents.some(d => d.categoryId === c.id))
    .map(c => ({ id: c.id, name: c.name, parentId: c.parentId }));

  res.json({
    jours,
    totaux: { articles: articles.length, documents: documents.length },
    liensMorts,
    // Date de revue explicite (posee par l'auteur) depassee - distinct de "aRevoir"
    // plus bas, qui detecte l'inactivite par updatedAt, sans intention declaree.
    revueDepassee: articles.filter(a => a.dateRevue && new Date(a.dateRevue).getTime() < Date.now()).map(fiche),
    orphelins: articles.filter(a => a.statut === 'publie' && !a.epingle && !cites.has(a.ref)).map(fiche),
    aRevoir: articles.filter(a => a.statut === 'publie' && new Date(a.updatedAt).getTime() < seuilRevue).map(fiche),
    brouillonsAnciens: articles.filter(a => a.statut === 'brouillon' &&
      new Date(a.updatedAt).getTime() < seuilBrouillon).map(fiche),
    sansCategorie: {
      articles: articles.filter(a => !a.categoryId).map(fiche),
      documents: documents.filter(d => !d.categoryId).map(d => ({ id: d.id, ref: d.ref, name: d.name }))
    },
    sansTag: articles.filter(a => !(a.tags || []).length).map(fiche),
    vides: articles.filter(a => stripHtml(a.contenuHtml).length < 40).map(fiche),
    imagesInutilisees,
    categoriesVides
  });
});

// --- Historique (audit log) ---------------------------------------------------
// Les entrees liees a un contenu invisible pour l'utilisateur sont filtrees.

app.get('/api/history', (req, res) => {
  const user = req.session.user;
  const limit = Math.min(parseInt(req.query.limit || '200', 10) || 200, HISTORY_MAX);
  const itemId = req.query.itemId ? parseInt(req.query.itemId, 10) : null;
  let items = history;
  if (itemId) items = items.filter(h => h.itemId === itemId);
  if (user.role !== 'admin') {
    items = items.filter(h => {
      if (!h.itemId) return true;
      const art = state.articles.find(a => a.id === h.itemId);
      if (art) return canSeeCategory(user, art.categoryId);
      const doc = state.documents.find(d => d.id === h.itemId);
      if (doc) return canSeeCategory(user, doc.categoryId);
      return true; // contenu supprime : limite connue, voir CONTEXTE-PROJET
    });
  }
  res.json(items.slice(0, limit));
});

// --- Export / import JSON complet ---------------------------------------------

app.get('/api/export', requireAdmin, (req, res) => {
  exportHeaders(res, 'osm-bdc');
  res.json({ exportedAt: new Date().toISOString(), state, groups, history });
});

app.post('/api/import', requireAdmin, (req, res) => {
  const body = req.body || {};
  const incoming = body.state;
  if (!incoming || !Array.isArray(incoming.articles) || !incoming.meta) {
    return res.status(400).json({ error: 'Export OSM-BDC attendu ({state:{meta, articles}})' });
  }
  const backup = path.join(DATA_DIR, 'bdc-avant-import-' + Date.now() + '.json');
  writeJSON(backup, state);
  incoming.categories = Array.isArray(incoming.categories) ? incoming.categories : [];
  incoming.documents = Array.isArray(incoming.documents) ? incoming.documents : [];
  incoming.templates = Array.isArray(incoming.templates) ? incoming.templates : defaultTemplates();
  incoming.articles.forEach(a => {
    a.format = ARTICLE_FORMATS.includes(a.format) ? a.format : 'html';
    if (a.format === 'html') a.contenu = sanitizeHtml(a.contenu || '');
    a.contenuHtml = renderContent(a.format, a.contenu);
    a.resume = stripHtml(a.contenuHtml).slice(0, 200);
  });
  incoming.meta.version = 4;
  state = incoming;
  saveState();
  if (Array.isArray(body.groups)) { groups = body.groups; saveGroups(); }
  if (Array.isArray(body.history)) { history = body.history.slice(0, HISTORY_MAX); saveHistory(); }
  addHistory(req.session.user.username, 'import', null,
    incoming.articles.length + ' article(s), ' + incoming.documents.length + ' document(s)');
  res.json({ ok: true, articles: state.articles.length, documents: state.documents.length });
});

// --- Utilisateurs (admin) -----------------------------------------------------
// Gestion des comptes centralisee dans OSM-ANNUAIRE depuis le chantier 4 option
// A : OSM-BDC n'ecrit plus jamais de compte, ce roster est en lecture seule.

app.get('/api/users', requireAdmin, (req, res) => {
  res.json(rosterAnnuaire());
});

// ---------------------------------------------------------------------------

app.listen(PORT, () => {
  console.log('[OSM-BDC] Serveur démarré sur le port ' + PORT);
  console.log('[OSM-BDC] Données : ' + DATA_DIR);
  console.log('[OSM-BDC] Sauvegardes automatiques toutes les 24 h, ' + BACKUP_KEEP + ' conservées');
  console.log('[OSM-BDC] Rétention de la corbeille : ' + TRASH_RETENTION_DAYS + ' jours');
  console.log('[OSM-BDC] Comptes lus depuis l\'annuaire partagé : ' + ANNUAIRE_FILE);
  scheduledMaintenance();
  setInterval(scheduledMaintenance, 60 * 60 * 1000).unref(); // verification horaire
});
