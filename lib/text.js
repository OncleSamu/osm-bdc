// OSM-BDC - Utilitaires texte, recherche, liens internes et formatage
// Module pur (aucun etat global, aucune dependance disque) partage par server.js
// et teste directement par tests/test-unit.js.

'use strict';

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

function todayIsoLocal(now) {
  const d = now instanceof Date ? now : new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return y + '-' + m + '-' + day;
}

function stripHtml(html) {
  return String(html || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
}

// Normalisation insensible a la casse et aux accents (ex. "securite" <-> "Sécurité").
function foldAccents(s) {
  return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

// Plie une chaine sans accents tout en conservant la correspondance exacte des
// indices vers le texte d'origine (pour centrer proprement les extraits).
function foldWithMap(plain) {
  let folded = '';
  const map = [];
  for (let i = 0; i < plain.length; i++) {
    const piece = plain[i].normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    for (let k = 0; k < piece.length; k++) {
      folded += piece[k];
      map.push(i);
    }
  }
  return { folded, map };
}

function extractSnippet(text, needle, size) {
  const plain = String(text || '');
  const cle = foldAccents(needle);
  if (!cle) return plain.slice(0, size);
  const { folded, map } = foldWithMap(plain);
  const fpos = folded.indexOf(cle);
  if (fpos === -1) return plain.slice(0, size);
  const pos = map[fpos] || 0;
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
  const requisFold = requis.map(foldAccents).filter(Boolean);
  const exclusFold = exclus.map(foldAccents).filter(Boolean);
  return {
    requis, exclus, expressions,
    requisFold, exclusFold,
    principal: requisFold[0] || ''
  };
}

// Liens internes [[ART-0007]], [[DOC-0001]] ou [[ART-0007|libelle]].
// La substitution ignore les segments <pre> et <code> pour ne pas casser les
// exemples de code.
const INTERNAL_LINK_RE = /\[\[\s*((?:ART|DOC)-\d{1,6})\s*(?:\|\s*([^\]]{1,120}?)\s*)?\]\]/gi;

// Liens par titre, facon Obsidian : [[Nom de la page]] ou [[Nom de la page|libelle]].
// Tout [[...]] qui n'est pas une reference ART-/DOC- est un lien par titre. Il
// est rendu en <a href="#page/<titre encode>"> : la resolution vers l'article ou
// le document se fait a l'affichage (client) et a la lecture des liens entrants
// (serveur), jamais figee dans contenuHtml, pour qu'une page creee apres coup
// rende le lien valide sans reenregistrer l'article qui la cite.
const WIKI_LINK_RE = /\[\[([^[\]|\n]{1,200}?)(?:\|([^[\]\n]{1,120}?))?\]\]/g;
const REF_ONLY_RE = /^(?:ART|DOC)-\d{1,6}$/i;
// Integration : ![[Nom de la page]], ![[ART-0007]], ![[Nom#Section]] ou
// ![[Nom|legende]]. Rendue en <a href="#embed/<cible encodee>"> ; le client
// remplace ce lien par le contenu integre a l'affichage (embeds.js), toujours a
// jour et filtre par les droits du lecteur.
const EMBED_RE = /!\[\[([^[\]|\n]{1,200}?)(?:\|([^[\]\n]{1,120}?))?\]\]/g;

function decodeEntities(s) {
  return String(s || '')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
    .replace(/&#0*39;|&apos;/g, "'").replace(/&nbsp;|&#160;/g, ' ')
    .replace(/&amp;/g, '&');
}

// Cle de comparaison d'un titre : sans accents, sans casse, espaces reduits.
function normTitle(s) {
  return foldAccents(decodeEntities(s)).replace(/\s+/g, ' ').trim();
}

function linkInternalRefs(html) {
  const parts = String(html).split(/(<pre[\s\S]*?<\/pre>|<code[\s\S]*?<\/code>)/gi);
  return parts.map((part, i) => {
    if (i % 2 === 1) return part; // segment de code : laisse tel quel
    return part
      .replace(EMBED_RE, (m, cible, label) => {
        const c = decodeEntities(cible).trim();
        if (!c) return m;
        return '<a href="#embed/' + encodeURIComponent(c) + '">' + (label ? label.trim() : escHtml(c)) + '</a>';
      })
      .replace(INTERNAL_LINK_RE, (m, ref, label) => {
        const r = ref.toUpperCase();
        return '<a href="#' + r + '">' + (label ? label : r) + '</a>';
      })
      .replace(WIKI_LINK_RE, (m, cible, label) => {
        const titre = decodeEntities(cible).trim();
        if (!titre || REF_ONLY_RE.test(titre)) return m;
        return '<a href="#page/' + encodeURIComponent(titre) + '">' +
          (label ? label.trim() : escHtml(titre)) + '</a>';
      });
  }).join('');
}

function refsCitedBy(article) {
  const out = new Set();
  let m;
  const re = new RegExp(INTERNAL_LINK_RE.source, 'gi');
  while ((m = re.exec(String(article.contenu || ''))) !== null) out.add(m[1].toUpperCase());
  return [...out];
}

// Titres cites par [[Titre]] dans le contenu source, normalises (normTitle).
function titlesCitedBy(article) {
  const out = new Set();
  let m;
  const re = new RegExp(WIKI_LINK_RE.source, 'g');
  while ((m = re.exec(String(article.contenu || ''))) !== null) {
    const titre = decodeEntities(m[1]).trim();
    if (titre && !REF_ONLY_RE.test(titre)) out.add(normTitle(titre));
  }
  return [...out];
}

// Remplace, dans un contenu source, les liens [[ancien titre]] (et
// [[ancien titre|libelle]]) par le nouveau titre. Renvoie { contenu, n }.
// Sert a garder les liens vivants quand une page est renommee, comme Obsidian.
function renameWikiLinks(contenu, ancien, nouveau, format) {
  const cle = normTitle(ancien);
  let n = 0;
  // en HTML, le titre insere doit etre echappe comme le reste du texte
  const remplacement = format === 'markdown' ? nouveau : escHtml(nouveau).replace(/'/g, '&#39;');
  const out = String(contenu || '').replace(new RegExp(WIKI_LINK_RE.source, 'g'), (m, cible, label) => {
    if (normTitle(cible) !== cle) return m;
    n++;
    return '[[' + remplacement + (label !== undefined ? '|' + label : '') + ']]';
  });
  return { contenu: out, n };
}

const COMMENT_MAX_LENGTH = 2000;
// Un commentaire est toujours du texte brut, jamais du HTML : chevrons retires
// a l'ecriture en defense en profondeur (l'affichage echappe via esc()).
function sanitizeCommentText(texte) {
  return String(texte || '').replace(/[<>]/g, '').replace(/\r\n/g, '\n').trim().slice(0, COMMENT_MAX_LENGTH);
}

// Import Markdown avec ses fichiers (images, PDF) : reecrit les liens et images
// Markdown qui pointent vers un fichier LOCAL (chemin relatif, ex. "img/schema.png"
// ou "./schema%20reseau.png") a l'aide de lookup(nomDeFichier) -> URL interne ou
// null. Le nom compare est le dernier segment du chemin, decode, sans tenir
// compte de la casse (un export Obsidian, Notion ou Joplin range souvent les
// images dans un sous-dossier). Les URL absolues, ancres et liens internes
// [[ART-xxxx]] ne sont jamais touches. Les blocs de code non plus.
const MD_LOCAL_REF_RE = /(!?\[[^\]\n]*\]\()\s*(<[^>\n]+>|[^)\s]+)((?:\s+(?:"[^"\n]*"|'[^'\n]*'))?\s*\))/g;
function localRefName(cible) {
  let c = String(cible).trim();
  if (c.startsWith('<') && c.endsWith('>')) c = c.slice(1, -1);
  if (/^([a-z][a-z0-9+.-]*:|\/|#)/i.test(c)) return null; // URL, chemin absolu, ancre
  c = c.split(/[?#]/)[0];
  try { c = decodeURIComponent(c); } catch (e) { /* laisse tel quel */ }
  const nom = c.split(/[\\/]/).pop();
  return nom || null;
}
function rewriteLocalMarkdownRefs(md, lookup) {
  let dansCode = false;
  return String(md || '').split('\n').map(ligne => {
    if (/^\s*(```|~~~)/.test(ligne)) { dansCode = !dansCode; return ligne; }
    if (dansCode) return ligne;
    return ligne.replace(MD_LOCAL_REF_RE, (m, debut, cible, fin) => {
      const nom = localRefName(cible);
      const url = nom ? lookup(nom) : null;
      return url ? debut + url + fin : m;
    });
  }).join('\n');
}

module.exports = {
  localRefName,
  rewriteLocalMarkdownRefs,
  escHtml,
  fmtDateFr,
  todayIsoLocal,
  stripHtml,
  foldAccents,
  foldWithMap,
  extractSnippet,
  parseQuery,
  INTERNAL_LINK_RE,
  WIKI_LINK_RE,
  normTitle,
  linkInternalRefs,
  refsCitedBy,
  titlesCitedBy,
  renameWikiLinks,
  COMMENT_MAX_LENGTH,
  sanitizeCommentText
};
