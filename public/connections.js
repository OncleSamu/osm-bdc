// OSM-BDC - Voisinage d'une page : mini-graphe local et mentions non liees.
//
// Sous chaque article, a cote de « Cite par » :
//  - un mini-graphe local (la page au centre, les pages qu'elle cite et celles
//    qui la citent autour, et les liens entre ces voisines), facon Obsidian ;
//    un clic sur un noeud ouvre la page ;
//  - les « mentions non liees » : les pages qui ecrivent le titre de celle-ci en
//    toutes lettres sans en faire un lien. Le bouton « Lier » transforme la
//    premiere mention en [[Titre]] (enregistre avec verrouillage optimiste) ;
//    s'il ne peut pas le faire proprement (titre ecrit differemment dans le
//    source, mention dans un tableau Markdown...), il ouvre la page en edition.
//
// Tout est calcule cote client a partir de ARTICLES / DOCUMENTS, deja filtres par
// le serveur selon les acces : aucune route ajoutee, rien de visible en plus.
// Charge AVANT app.js (fonctions appelees seulement depuis renderView()).

'use strict';

const CONNECTIONS_MAX_NODES = 14;

// References citees par un article, d'apres son HTML rendu (memes formes que
// graph.js : href="#ART-xxxx", "#DOC-xxxx" ou "#page/<titre>").
function connLinksOf(article) {
  const out = new Set();
  const re = /href="#((?:ART|DOC)-\d{1,6}|page\/[^"]+)"/gi;
  const html = String(article.contenuHtml || '');
  let m;
  while ((m = re.exec(html)) !== null) {
    if (/^page\//i.test(m[1])) {
      let titre = m[1].slice(5);
      try { titre = decodeURIComponent(titre.replace(/&amp;/g, '&')); } catch (e) { /* titre brut */ }
      const t = findByTitle(titre);
      if (t) out.add(t.item.ref);
    } else {
      out.add(m[1].toUpperCase());
    }
  }
  return out;
}

function connItemByRef(ref) {
  if (ref.startsWith('DOC-')) {
    const d = DOCUMENTS.find(x => x.ref === ref);
    return d ? { type: 'doc', id: d.id, ref, titre: d.name } : null;
  }
  const a = ARTICLES.find(x => x.ref === ref);
  return a ? { type: 'art', id: a.id, ref, titre: a.titre } : null;
}

// Texte brut d'un HTML rendu, sans le contenu des liens (une mention dans un lien
// est deja un lien) ni des blocs de code.
function connPlainText(html) {
  return String(html || '')
    .replace(/<(pre|code|a)\b[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#0*39;/g, "'")
    .replace(/\s+/g, ' ');
}

// Pliage caractere par caractere (sans accents, sans casse) qui garde les
// positions : indispensable pour retrouver le passage exact dans le texte.
function connFoldChars(s) {
  return Array.from(String(s), c => (foldAccentsClient(c)[0] || c)).join('');
}
const CONN_WORD = /[\p{L}\p{N}_]/u;

// Positions des occurrences du titre (mot entier) dans un texte, en code points.
function connFindAll(texte, titre, limite) {
  const src = Array.from(texte);
  const hay = connFoldChars(texte);
  const hayArr = Array.from(hay);
  const needle = connFoldChars(titre.trim());
  const needleLen = Array.from(needle).length;
  const out = [];
  if (needleLen < 3) return out;
  let from = 0;
  const joined = hayArr.join('');
  // indexOf sur la chaine jointe : on travaille en code points en reconvertissant
  while (out.length < (limite || 50)) {
    const pos = joined.indexOf(needle, from);
    if (pos < 0) break;
    const cp = Array.from(joined.slice(0, pos)).length;
    const avant = src[cp - 1];
    const apres = src[cp + needleLen];
    if ((!avant || !CONN_WORD.test(avant)) && (!apres || !CONN_WORD.test(apres))) out.push(cp);
    from = pos + needle.length;
  }
  return out;
}

function connUnlinkedMentions(article) {
  const titre = String(article.titre || '').trim();
  if (Array.from(titre).length < 3) return [];
  const out = [];
  ARTICLES.forEach(a => {
    if (a.id === article.id || a.statut === 'archive') return;
    if (connLinksOf(a).has(article.ref)) return;
    const texte = connPlainText(a.contenuHtml);
    const pos = connFindAll(texte, titre, 20);
    if (!pos.length) return;
    const src = Array.from(texte);
    const n = Array.from(titre).length;
    const p = pos[0];
    const debut = Math.max(0, p - 50);
    const fin = Math.min(src.length, p + n + 50);
    out.push({
      id: a.id, ref: a.ref, titre: a.titre, nombre: pos.length,
      avant: (debut > 0 ? '…' : '') + src.slice(debut, p).join(''),
      trouve: src.slice(p, p + n).join(''),
      apres: src.slice(p + n, fin).join('') + (fin < src.length ? '…' : '')
    });
  });
  return out.sort((x, y) => y.nombre - x.nombre || x.titre.localeCompare(y.titre, 'fr'));
}

// --- Mini-graphe local --------------------------------------------------------------
function connLocalGraph(article) {
  const sortants = connLinksOf(article);
  sortants.delete(article.ref);
  const entrants = new Set(ARTICLES.filter(a => a.id !== article.id && connLinksOf(a).has(article.ref)).map(a => a.ref));
  const refs = [...new Set([...sortants, ...entrants])].map(connItemByRef).filter(Boolean);
  // les plus connectees d'abord (citees ET citantes), puis par titre
  refs.sort((x, y) => {
    const sx = (sortants.has(x.ref) ? 1 : 0) + (entrants.has(x.ref) ? 1 : 0);
    const sy = (sortants.has(y.ref) ? 1 : 0) + (entrants.has(y.ref) ? 1 : 0);
    return sy - sx || x.titre.localeCompare(y.titre, 'fr');
  });
  const voisins = refs.slice(0, CONNECTIONS_MAX_NODES);
  // liens entre voisines (articles seulement : un document ne cite rien)
  const entreVoisins = [];
  const index = new Map(voisins.map((v, i) => [v.ref, i]));
  voisins.forEach((v, i) => {
    if (v.type !== 'art') return;
    const a = ARTICLES.find(x => x.id === v.id);
    connLinksOf(a).forEach(r => {
      const j = index.get(r);
      if (j !== undefined && j !== i) entreVoisins.push([Math.min(i, j), Math.max(i, j)]);
    });
  });
  const uniques = [...new Set(entreVoisins.map(p => p.join('-')))].map(s => s.split('-').map(Number));
  return { voisins, sortants, entrants, entreVoisins: uniques, masques: refs.length - voisins.length };
}

function connLabel(t) { return t.length > 22 ? t.slice(0, 21) + '…' : t; }

function connGraphSvg(article, g) {
  // ellipse resserree : les libelles places a gauche et a droite des noeuds
  // lateraux doivent tenir dans le cadre (coupes en navigateur sinon)
  const W = 460, H = 260, cx = W / 2, cy = H / 2;
  const n = g.voisins.length;
  const rx = 100, ry = 90;
  const pos = g.voisins.map((v, i) => {
    const ang = -Math.PI / 2 + (2 * Math.PI * i) / n;
    return { x: cx + rx * Math.cos(ang), y: cy + ry * Math.sin(ang) };
  });
  let svg = '<svg class="local-graph" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Voisinage de la page">';
  g.entreVoisins.forEach(([i, j]) => {
    svg += '<line class="lg-edge lg-edge-side" x1="' + pos[i].x.toFixed(1) + '" y1="' + pos[i].y.toFixed(1) +
      '" x2="' + pos[j].x.toFixed(1) + '" y2="' + pos[j].y.toFixed(1) + '"/>';
  });
  g.voisins.forEach((v, i) => {
    const out = g.sortants.has(v.ref), inn = g.entrants.has(v.ref);
    const cls = out && inn ? 'lg-edge-both' : (out ? 'lg-edge-out' : 'lg-edge-in');
    svg += '<line class="lg-edge ' + cls + '" x1="' + cx + '" y1="' + cy + '" x2="' + pos[i].x.toFixed(1) +
      '" y2="' + pos[i].y.toFixed(1) + '"/>';
  });
  g.voisins.forEach((v, i) => {
    const p = pos[i];
    const sens = g.sortants.has(v.ref) && g.entrants.has(v.ref) ? 'cite et est citée'
      : (g.sortants.has(v.ref) ? 'citée par cette page' : 'cite cette page');
    const anchor = p.x < cx - 20 ? 'end' : (p.x > cx + 20 ? 'start' : 'middle');
    const dx = anchor === 'end' ? -9 : (anchor === 'start' ? 9 : 0);
    const dy = anchor === 'middle' ? (p.y < cy ? -10 : 18) : 4;
    svg += '<g class="lg-node lg-' + v.type + '" data-lg-type="' + v.type + '" data-lg-id="' + v.id + '" tabindex="0" role="link">' +
      '<title>' + esc(v.ref + ' - ' + v.titre + ' (' + sens + ')') + '</title>' +
      '<circle cx="' + p.x.toFixed(1) + '" cy="' + p.y.toFixed(1) + '" r="6"/>' +
      '<text x="' + (p.x + dx).toFixed(1) + '" y="' + (p.y + dy).toFixed(1) + '" text-anchor="' + anchor + '">' +
      esc(connLabel(v.titre)) + '</text></g>';
  });
  svg += '<g class="lg-node lg-self"><circle cx="' + cx + '" cy="' + cy + '" r="9"/>' +
    '<text x="' + cx + '" y="' + (cy + 24) + '" text-anchor="middle">' + esc(connLabel(article.titre)) + '</text></g>';
  return svg + '</svg>';
}

function renderConnections(article) {
  const box = document.getElementById('article-connections');
  if (!box) return;
  const g = connLocalGraph(article);
  const mentions = connUnlinkedMentions(article);
  let html = '';
  if (g.voisins.length) {
    html += '<div class="conn-block conn-graph"><h2>Voisinage</h2>' + connGraphSvg(article, g) +
      '<div class="lg-legend muted"><span class="lg-key lg-key-out"></span> citée par cette page ' +
      '<span class="lg-key lg-key-in"></span> cite cette page ' +
      '<span class="lg-key lg-key-both"></span> les deux' +
      (g.masques > 0 ? ' · ' + g.masques + ' autre(s) non affichée(s)' : '') +
      ' · <a href="#" id="lg-open-full">Graphe complet</a></div></div>';
  }
  if (mentions.length) {
    html += '<div class="conn-block conn-mentions"><h2>Mentions non liées (' + mentions.length + ')</h2>' +
      '<div class="muted conn-sub">Ces pages écrivent « ' + esc(article.titre) + ' » sans faire de lien.</div>' +
      mentions.map(m =>
        '<div class="mention-row">' +
          '<div class="mention-main"><a href="#" data-goart="' + m.id + '" class="mention-title">' + esc(m.titre) + '</a>' +
          (m.nombre > 1 ? ' <span class="muted">(' + m.nombre + ' mentions)</span>' : '') +
          '<div class="mention-snippet">' + esc(m.avant) + '<mark>' + esc(m.trouve) + '</mark>' + esc(m.apres) + '</div></div>' +
          (canWrite() ? '<button type="button" class="btn secondary small" data-mention-link="' + m.id + '" ' +
            'title="Transformer la première mention en lien [[' + esc(article.titre) + ']]">Lier</button>' : '') +
        '</div>').join('') + '</div>';
  }
  box.innerHTML = html;
  box.style.display = html ? '' : 'none';
  box.querySelectorAll('.lg-node[data-lg-id]').forEach(n => {
    const ouvrir = () => {
      const id = parseInt(n.dataset.lgId, 10);
      if (n.dataset.lgType === 'doc') openDocument(id); else openArticle(id);
    };
    n.addEventListener('click', ouvrir);
    n.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); ouvrir(); } });
  });
  box.querySelectorAll('[data-goart]').forEach(a => {
    a.addEventListener('click', (e) => { e.preventDefault(); openArticle(parseInt(a.dataset.goart, 10)); });
  });
  box.querySelectorAll('[data-mention-link]').forEach(b => {
    b.addEventListener('click', () => connLinkMention(parseInt(b.dataset.mentionLink, 10), article));
  });
  const full = document.getElementById('lg-open-full');
  if (full) full.addEventListener('click', (e) => {
    e.preventDefault();
    goToTab('graphe');
    const champ = document.getElementById('graph-search');
    if (champ) { champ.value = article.titre; champ.dispatchEvent(new Event('input', { bubbles: true })); }
  });
}

// --- « Lier » : premiere mention -> [[Titre]] dans le source --------------------------
// Zones du source ou une mention ne doit pas etre transformee : liens existants,
// balises HTML, liens Markdown, code, lignes de tableau Markdown (le "|" d'un
// libelle casserait la colonne).
function connForbiddenRanges(source, format) {
  const res = [/\[\[[^\]]*\]\]/g, /<a\b[\s\S]*?<\/a>/gi, /<(pre|code)\b[\s\S]*?<\/\1>/gi, /<[^>]*>/g];
  if (format === 'markdown') {
    res.push(/```[\s\S]*?```/g, /`[^`\n]*`/g, /!?\[[^\]\n]*\]\([^)\n]*\)/g, /^\s*\|.*$/gm, /^#{1,6}\s.*$/gm);
  }
  const out = [];
  res.forEach(re => {
    let m;
    while ((m = re.exec(source)) !== null) {
      out.push([m.index, m.index + m[0].length]);
      if (m[0].length === 0) re.lastIndex++;
    }
  });
  return out;
}

function connLinkInSource(source, format, titre) {
  const interdits = connForbiddenRanges(source, format);
  // positions en unites UTF-16 : on cherche directement dans la chaine pliee
  // caractere par caractere (meme longueur pour les caracteres latins usuels)
  const plie = connFoldChars(source);
  const aiguille = connFoldChars(titre);
  if (plie.length !== source.length || aiguille.length !== titre.length) return null;
  let from = 0;
  while (true) {
    const pos = plie.indexOf(aiguille, from);
    if (pos < 0) return null;
    from = pos + aiguille.length;
    const fin = pos + aiguille.length;
    const avant = source[pos - 1], apres = source[fin];
    if ((avant && CONN_WORD.test(avant)) || (apres && CONN_WORD.test(apres))) continue;
    if (interdits.some(([d, f]) => pos < f && fin > d)) continue;
    const trouve = source.slice(pos, fin);
    // ecrit autrement (casse, accents) : le texte d'origine devient le libelle
    const lien = trouve === titre ? '[[' + titre + ']]' : '[[' + titre + '|' + trouve + ']]';
    return source.slice(0, pos) + lien + source.slice(fin);
  }
}

function escHtmlClient(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

async function connLinkMention(sourceId, cible) {
  if (!canWrite()) return;
  try {
    const src = await api('/api/articles/' + sourceId);
    if (/[[\]|]/.test(cible.titre)) throw new Error('titre');
    const titreSource = src.format === 'markdown' ? cible.titre : escHtmlClient(cible.titre);
    let nouveau = connLinkInSource(String(src.contenu || ''), src.format, titreSource);
    if (nouveau && src.format !== 'markdown') {
      // en HTML le titre a ete cherche sous sa forme echappee : le lien porte le vrai titre
      nouveau = nouveau.replace('[[' + titreSource, '[[' + cible.titre);
    }
    if (!nouveau) throw new Error('introuvable');
    await api('/api/articles/' + sourceId, { method: 'PUT', body: JSON.stringify({
      contenu: nouveau, expectedUpdatedAt: src.updatedAt
    }) });
    await loadAll();
    notify('Mention liée dans « ' + src.titre + ' ».');
  } catch (e) {
    if (e && e.status === 409) { alert(e.message); return; }
    if (confirm('La mention n’a pas pu être liée automatiquement (elle est écrite différemment dans le texte source). ' +
                'Ouvrir « ' + (ARTICLES.find(a => a.id === sourceId) || {}).titre + ' » en modification pour la lier à la main ?')) {
      const a = ARTICLES.find(x => x.id === sourceId);
      if (a && leaveEditIfNeeded()) startArticleEdit(a);
    }
  }
}
