// OSM-BDC - Editeur par blocs, barre Markdown, autocompletion [[ et export Markdown
'use strict';

// --- Export Markdown d'un article (anti-enfermement, brief 3c) ----------------
// Toujours possible de ressortir tout article dans un format ouvert et
// reeditable, meme depose via l'editeur riche : conversion DOM -> Markdown
// (jamais de regex sur du HTML - meme lecon deja retenue par le sanitizer
// serveur, voir htmlToBlocks) a partir du contenu REELLEMENT affiche a l'ecran
// (post-decorateContent : liens internes resolus vers le titre actuel de leur
// cible, comme le lecteur les voit). Purement cote client, aucune route
// serveur : tout est deja dans le navigateur au moment ou l'article est ouvert.

function mdEscape(texte) {
  return String(texte).replace(/([\\`*_\[\]])/g, '\\$1');
}

// Meme convention que INTERNAL_LINK_RE (server.js) : [[ART-0007]] ou
// [[ART-0007|libelle]]. Le format Markdown ne resout ces references qu'a
// l'affichage (contenuHtml) ; l'export du code source doit les resoudre lui
// aussi pour rester lisible hors de l'outil.
const MD_INTERNAL_LINK_RE = /\[\[\s*((?:ART|DOC)-\d{1,6})\s*(?:\|\s*([^\]]{1,120}?)\s*)?\]\]/gi;
function resolveInternalRefsForExport(texte) {
  return String(texte).replace(MD_INTERNAL_LINK_RE, (m, ref, label) => {
    const r = ref.toUpperCase();
    const cible = r.startsWith('DOC-')
      ? DOCUMENTS.find(x => x.ref === r)
      : ARTICLES.find(x => x.ref === r);
    const nom = cible ? (cible.titre || cible.name) : r;
    return '[' + (label || nom) + '](#' + r + ')';
  });
}

// Decalage des titres Markdown d'un niveau (phase 3g, brief 1.0), meme raison
// et meme regle que le rendu serveur (renderContent(), server.js) : le fichier
// exporte ci-dessous commence deja par "# " + le titre de la fiche, un "# "
// tape par l'auteur dans le corps produirait donc un second titre de plus
// haut niveau que celui de l'article lui-meme. Jamais applique dans un bloc de
// code (ligne commencant par "#" a l'interieur d'une cloture ``` : non une
// syntaxe de titre).
function shiftMarkdownHeadings(md) {
  let dansCode = false;
  return String(md).split('\n').map(ligne => {
    if (/^```/.test(ligne)) { dansCode = !dansCode; return ligne; }
    if (dansCode) return ligne;
    return ligne.replace(/^(#{1,6})(\s+)/, (m, dieses, espaces) => '#'.repeat(Math.min(dieses.length + 1, 6)) + espaces);
  }).join('\n');
}

// Mise en forme en ligne : gras/italique/souligne/code/liens/images. Les
// styles de police/couleur (span[style], mini-barre permanente) n'ont pas
// d'equivalent Markdown standard - ignores ici comme le fait deja tout
// convertisseur HTML -> Markdown courant, seul le texte est conserve.
function mdInline(node) {
  let out = '';
  node.childNodes.forEach(child => {
    if (child.nodeType === 3) { out += mdEscape(child.textContent); return; }
    if (child.nodeType !== 1) return;
    const tag = child.tagName.toLowerCase();
    const inner = mdInline(child);
    if (tag === 'strong' || tag === 'b') { out += '**' + inner + '**'; return; }
    if (tag === 'em' || tag === 'i') { out += '*' + inner + '*'; return; }
    if (tag === 'del' || tag === 's') { out += '~~' + inner + '~~'; return; }
    // souligne : aucun equivalent Markdown standard, HTML en ligne conserve
    // tel quel plutot que perdu - lisible par tout lecteur Markdown courant.
    if (tag === 'u') { out += '<u>' + inner + '</u>'; return; }
    if (tag === 'code') { out += '`' + child.textContent + '`'; return; }
    if (tag === 'br') { out += '  \n'; return; }
    if (tag === 'a') {
      const href = child.getAttribute('href') || '';
      out += '[' + (inner || href) + '](' + href + ')';
      return;
    }
    if (tag === 'img') {
      out += '![' + mdEscape(child.getAttribute('alt') || '') + '](' + (child.getAttribute('src') || '') + ')';
      return;
    }
    out += inner; // span et autres balises sans effet Markdown : passe-plat
  });
  return out;
}

// Encadres info/avertissement (memes styles inline que server.js/renderBlockToHtml,
// aucune classe stable ne survit a l'assainissement serveur - voir
// AUDIT-STABILITE-1.0.md pour le meme constat cote historique) : rendus en
// citation Markdown avec un intitule en gras, seule representation lisible
// sans equivalent Markdown natif pour un encadre colore.
function calloutLabelForExport(styleAttr) {
  const s = String(styleAttr || '');
  if (!/border-left/.test(s) || !/background-color/.test(s)) return null;
  return /#f97316/i.test(s) ? 'Avertissement' : 'Information';
}

function mdTable(table) {
  const rangees = [...table.querySelectorAll('tr')].map(tr =>
    [...tr.children].map(c => (mdInline(c).trim() || ' ').replace(/\|/g, '\\|')));
  if (!rangees.length) return '';
  const colonnes = Math.max(...rangees.map(r => r.length));
  rangees.forEach(r => { while (r.length < colonnes) r.push(''); });
  let out = '| ' + rangees[0].join(' | ') + ' |\n';
  out += '| ' + rangees[0].map(() => '---').join(' | ') + ' |\n';
  rangees.slice(1).forEach(r => { out += '| ' + r.join(' | ') + ' |\n'; });
  return out.trim();
}

function mdBlocks(node) {
  const blocs = [];
  node.childNodes.forEach(child => {
    if (child.nodeType === 3) {
      const texte = child.textContent.trim();
      if (texte) blocs.push(mdEscape(texte));
      return;
    }
    if (child.nodeType !== 1) return;
    const tag = child.tagName.toLowerCase();
    if (/^h[1-6]$/.test(tag)) {
      blocs.push('#'.repeat(parseInt(tag[1], 10)) + ' ' + mdInline(child).trim());
      return;
    }
    if (tag === 'p') { const t = mdInline(child).trim(); if (t) blocs.push(t); return; }
    if (tag === 'blockquote') {
      blocs.push(mdBlocks(child).join('\n\n').split('\n').map(l => ('> ' + l).trimEnd()).join('\n'));
      return;
    }
    if (tag === 'pre') {
      const code = child.querySelector('code');
      blocs.push('```\n' + (code || child).textContent.replace(/\n$/, '') + '\n```');
      return;
    }
    if (tag === 'ul' || tag === 'ol') {
      const items = [...child.children].filter(li => li.tagName === 'LI').map((li, i) => {
        if (li.classList && li.classList.contains('task-item')) {
          const cb = li.querySelector('input[type="checkbox"]');
          const txt = li.querySelector('.task-text');
          return '- [' + (cb && cb.checked ? 'x' : ' ') + '] ' + mdInline(txt || li).trim();
        }
        return (tag === 'ul' ? '-' : (i + 1) + '.') + ' ' + mdInline(li).trim();
      });
      blocs.push(items.join('\n'));
      return;
    }
    if (tag === 'details') {
      const sum = child.querySelector('summary');
      const clone = child.cloneNode(true);
      const cloneSum = clone.querySelector('summary');
      if (cloneSum) cloneSum.remove();
      const bodyMd = mdBlocks(clone).join('\n\n').trim();
      blocs.push('<details>\n<summary>' + (sum ? sum.textContent.trim() : 'Détails') + '</summary>\n\n' + bodyMd + '\n\n</details>');
      return;
    }
    if (tag === 'hr') { blocs.push('---'); return; }
    if (tag === 'table') { const t = mdTable(child); if (t) blocs.push(t); return; }
    if (tag === 'figure') {
      const img = child.querySelector('img');
      if (!img) return;
      let ligne = '![' + mdEscape(img.getAttribute('alt') || '') + '](' + (img.getAttribute('src') || '') + ')';
      const legende = child.querySelector('figcaption');
      if (legende && legende.textContent.trim()) ligne += '\n*' + mdEscape(legende.textContent.trim()) + '*';
      blocs.push(ligne);
      return;
    }
    if (tag === 'div') {
      const label = calloutLabelForExport(child.getAttribute('style'));
      if (label) {
        // Chaque ligne prefixee (meme logique que blockquote juste au-dessus) :
        // un <br> a l'interieur de l'encadre ne doit pas produire une ligne qui
        // echappe a la citation Markdown.
        const contenu = '**' + label + ' :** ' + mdInline(child).trim();
        blocs.push(contenu.split('\n').map(l => ('> ' + l).trimEnd()).join('\n'));
        return;
      }
      blocs.push(...mdBlocks(child)); // wrapper generique : transparent
      return;
    }
    const t = mdInline(child).trim();
    if (t) blocs.push(t);
  });
  return blocs;
}

function htmlNodeToMarkdown(root) { return mdBlocks(root).join('\n\n'); }

// --- Conversion entre les deux editeurs (changement de format d'un article) -----
// Meme moteur que l'export Markdown ci-dessus, avec trois differences pour que
// le texte reste editable et fidele dans l'autre editeur :
// - les titres remontent d'un niveau (le rendu Markdown les redescend : "# " -> h2,
//   le "Titre 1" de l'editeur riche) ;
// - les liens [[...]], integrations ![[...]] et cases [ ] / [x] restent tels quels ;
// - un PDF seul sur sa ligne garde son apercu integre (syntaxe ![nom.pdf](url)).
function htmlSourceToMarkdown(html) {
  const racine = document.createElement('div');
  racine.innerHTML = String(html || '');
  racine.querySelectorAll('h2, h3, h4, h5, h6').forEach(h => {
    const n = document.createElement('h' + (parseInt(h.tagName[1], 10) - 1));
    while (h.firstChild) n.appendChild(h.firstChild);
    h.replaceWith(n);
  });
  return htmlNodeToMarkdown(racine)
    .replace(/(!?)\\\[\\\[([\s\S]*?)\\\]\\\]/g, (m, bang, dedans) =>
      bang + '[[' + dedans.replace(/\\([\\`*_\[\]])/g, '$1') + ']]')
    .replace(/^(\s*[-*] )\\\[([ xX])\\\] /gm, '$1[$2] ')
    .replace(/^\[([^\]\n]+)\]\(([^)\s]+)\)$/gm, (m, nom, url) =>
      (/\.pdf$/i.test(nom.replace(/\\/g, '')) || /\.pdf$/i.test(url)) ? '!' + m : m)
    .trim() + '\n';
}

// Sens inverse : le rendu Markdown du serveur (meme moteur qu'a l'enregistrement),
// sans resolution des liens internes, puis decoupe en blocs par BlockEditor.mount.
// Un PDF integre (![nom.pdf](url)) redevient un lien, comme dans l'editeur riche.
async function markdownSourceToHtml(md) {
  const source = String(md || '').replace(/!\[([^\]\n]*)\]\(([^)\s]+)\)/g, (m, nom, url) =>
    (/\.pdf$/i.test(nom) || /\.pdf$/i.test(url)) ? m.slice(1) : m);
  const out = await api('/api/preview', {
    method: 'POST',
    body: JSON.stringify({ format: 'markdown', contenu: source, conversion: true })
  });
  return out.html || '';
}

// Fonction pure (aucun effet de bord) : construit le texte Markdown complet,
// separee du declenchement du telechargement pour rester testable directement.
function buildArticleMarkdown(article) {
  const corps = article.format === 'markdown'
    ? shiftMarkdownHeadings(resolveInternalRefsForExport(article.contenu || ''))
    : htmlNodeToMarkdown(document.getElementById('article-body')).trim();
  return '# ' + String(article.titre || '').trim() + '\n\n' + corps + '\n';
}

function downloadTextFile(filename, contenu) {
  const blob = new Blob([contenu], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function exportArticleMarkdown(article) {
  downloadTextFile((article.ref || 'article') + '.md', buildArticleMarkdown(article));
}

// --- Autocompletion des liens internes [[ ----------------------------------------
// Se declenche a la frappe de "[[" dans l'un ou l'autre editeur. La liste proposee
// vient de ARTICLES et DOCUMENTS, deja filtres selon les acces par le serveur.
let acBox = null;
function acClose() { if (acBox) { acBox.remove(); acBox = null; } }

function acCandidats(requete) {
  const q = foldAccentsClient(requete.trim());
  const tous = [
    ...ARTICLES.map(a => ({ ref: a.ref, titre: a.titre })),
    ...DOCUMENTS.map(d => ({ ref: d.ref, titre: d.name }))
  ];
  const liste = tous
    .filter(x => !q || foldAccentsClient(x.titre).includes(q) || foldAccentsClient(x.ref).includes(q))
    .slice(0, 8);
  // Facon Obsidian : un titre qui n'existe pas encore peut etre lie tout de suite ;
  // le lien s'affiche en "a creer" et un clic cree la page.
  const saisi = requete.trim();
  if (saisi.length >= 2 && !/^(?:ART|DOC)-\d+$/i.test(saisi) && !findByTitle(saisi)) {
    liste.push({ ref: '', titre: saisi, nouvelle: true });
  }
  return liste;
}

// Texte a inserer pour un candidat : [[Titre]] (lisible, suit les renommages),
// sauf si le titre est ambigu (deux pages du meme nom) ou contient des
// caracteres reserves a la syntaxe, auquel cas la reference reste plus sure.
function acLienPour(a) {
  if (a.nouvelle) return '[[' + a.titre.replace(/[[\]|]/g, ' ').trim() + ']]';
  const k = normTitleClient(a.titre);
  const homonymes = ARTICLES.filter(x => normTitleClient(x.titre) === k).length +
    DOCUMENTS.filter(x => normTitleClient(x.name) === k).length;
  if (homonymes > 1 || /[[\]|\n]/.test(a.titre)) return '[[' + a.ref + ']]';
  return '[[' + a.titre + ']]';
}

// x, y : coordonnees ecran (viewport) ou placer le menu ; onPick(article) est appele
// au choix d'un candidat.
function acShow(x, y, requete, onPick) {
  acClose();
  const items = acCandidats(requete);
  if (!items.length) return;
  acBox = document.createElement('div');
  acBox.className = 'ac-box';
  acBox.style.left = Math.round(x) + 'px';
  acBox.style.top = Math.round(y) + 'px';
  acBox.innerHTML = items.map((a, i) =>
    (a.nouvelle
      ? '<div class="ac-item ac-new" data-i="' + i + '"><span class="ac-ref">Nouvelle page</span> ' + esc(a.titre) + '</div>'
      : '<div class="ac-item" data-i="' + i + '"><span class="ac-ref">' + esc(a.ref) + '</span> ' + esc(a.titre) + '</div>')).join('');
  document.body.appendChild(acBox);
  acBox.querySelectorAll('.ac-item').forEach((el, i) => {
    // mousedown (pas click) : se declenche avant que le blur du champ ne ferme le menu
    el.addEventListener('mousedown', (e) => { e.preventDefault(); onPick(items[i]); acClose(); });
  });
}

// Position ecran du curseur dans un textarea (technique du miroir : aucune API native
// ne l'expose). Le miroir reprend la mise en forme du texte, pas les dimensions du
// champ, donc position:fixed hors-ecran suffit ; seul l'ecart entre le marqueur et
// l'origine du miroir est reutilise.
function textareaCaretRect(ta, pos) {
  const style = getComputedStyle(ta);
  const miroir = document.createElement('div');
  ['boxSizing', 'width', 'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft',
    'borderTopWidth', 'borderRightWidth', 'borderBottomWidth', 'borderLeftWidth',
    'fontFamily', 'fontSize', 'fontWeight', 'lineHeight', 'letterSpacing'].forEach(p => {
    miroir.style[p] = style[p];
  });
  miroir.style.position = 'fixed';
  miroir.style.visibility = 'hidden';
  miroir.style.left = '-9999px';
  miroir.style.whiteSpace = 'pre-wrap';
  miroir.style.wordWrap = 'break-word';
  miroir.textContent = ta.value.slice(0, pos);
  const marqueur = document.createElement('span');
  marqueur.textContent = '\u200B';
  miroir.appendChild(marqueur);
  document.body.appendChild(miroir);
  const taRect = ta.getBoundingClientRect();
  const mRect = marqueur.getBoundingClientRect();
  const dRect = miroir.getBoundingClientRect();
  document.body.removeChild(miroir);
  return {
    x: taRect.left + (mRect.left - dRect.left) - ta.scrollLeft,
    y: taRect.top + (mRect.top - dRect.top) - ta.scrollTop + 20
  };
}

const AC_TRIGGER_RE = /\[\[([^[\]\n]{0,60})$/;

function wireLinkAutocomplete(champ, estTextarea) {
  const gerer = () => {
    if (estTextarea) {
      const pos = champ.selectionStart;
      const m = AC_TRIGGER_RE.exec(champ.value.slice(0, pos));
      if (!m) { acClose(); return; }
      const rect = textareaCaretRect(champ, pos);
      acShow(rect.x, rect.y, m[1], (a) => {
        const debut = pos - m[0].length;
        const inserer = acLienPour(a);
        champ.value = champ.value.slice(0, debut) + inserer + champ.value.slice(pos);
        const nouvellePos = debut + inserer.length;
        champ.selectionStart = champ.selectionEnd = nouvellePos;
        champ.focus();
        champ.dispatchEvent(new Event('input'));
      });
    } else {
      const sel = window.getSelection();
      if (!sel.rangeCount) { acClose(); return; }
      const range = sel.getRangeAt(0);
      if (!range.collapsed || range.startContainer.nodeType !== Node.TEXT_NODE) { acClose(); return; }
      const noeud = range.startContainer;
      const offset = range.startOffset;
      const m = AC_TRIGGER_RE.exec(noeud.textContent.slice(0, offset));
      if (!m) { acClose(); return; }
      const rects = range.getClientRects();
      const r = rects.length ? rects[0] : champ.getBoundingClientRect();
      acShow(r.left, r.bottom + 4, m[1], (a) => {
        const debut = offset - m[0].length;
        const inserer = acLienPour(a);
        noeud.textContent = noeud.textContent.slice(0, debut) + inserer + noeud.textContent.slice(offset);
        const nouvelleRange = document.createRange();
        nouvelleRange.setStart(noeud, debut + inserer.length);
        nouvelleRange.collapse(true);
        sel.removeAllRanges();
        sel.addRange(nouvelleRange);
        champ.focus();
      });
    }
  };
  champ.addEventListener('input', gerer);
  champ.addEventListener('keydown', (e) => {
    if (!acBox) return;
    if (e.key === 'Escape') { acClose(); return; }
    if (e.key === 'Enter') {
      const premier = acBox.querySelector('.ac-item');
      if (premier) { e.preventDefault(); premier.dispatchEvent(new MouseEvent('mousedown')); }
    }
  });
  // focusout (et non blur) : evenement delegable qui remonte depuis les blocs
  // imbriques de l'editeur par blocs (chantier 3), contrairement a blur qui ne bulle pas.
  champ.addEventListener('focusout', () => setTimeout(acClose, 150));
}
wireLinkAutocomplete(document.getElementById('f-contenu'), false);
wireLinkAutocomplete(document.getElementById('f-contenu-md'), true);

// --- Editeur par blocs ------------------------------------------------------------
// Remplace document.execCommand (deprecie) pour le format HTML. Chaque bloc est une
// petite zone contenteditable independante ; la mise en forme en ligne (gras/italique/
// souligne/lien) est reconstruite a la main via l'API Selection/Range. Le format
// Markdown n'est pas concerne : #f-contenu-md reste un simple <textarea>.
//
// Choix structurant (voir CONTEXTE-PROJET_OSM-BDC.md) : l'editeur par blocs n'est
// qu'une facon de composer la meme chaine HTML deja stockee et deja assainie cote
// serveur par sanitizeHtml() (lib/common/sanitize.js, inchange). article.contenu reste
// une chaine HTML, article.format reste 'html', aucune migration de schema.

const BLOCK_LABELS = {
  paragraphe: 'Texte', titre1: 'Titre 1', titre2: 'Titre 2', titre3: 'Titre 3',
  'liste-puce': 'Liste à puces', 'liste-num': 'Liste numérotée', taches: 'Liste de tâches',
  citation: 'Citation', code: 'Bloc de code', depliable: 'Section repliable',
  'encadre-info': 'Encadré d’information',
  'encadre-avertissement': 'Encadré d’avertissement', separateur: 'Séparateur',
  image: 'Image ou fichier (PDF…)', tableau: 'Tableau', 'html-brut': 'Contenu existant'
};
// Texte-repere affiche dans un bloc vide : phrase engageante plutot que le seul
// nom du type de bloc (soin visuel, brief 3b). BLOCK_LABELS reste court pour le
// menu / (une commande), ce texte reste reserve au bloc lui-meme.
const BLOCK_PLACEHOLDERS = {
  paragraphe: 'Écrivez, ou tapez / pour insérer un bloc.',
  'liste-puce': 'Élément de liste',
  'liste-num': 'Élément de liste',
  citation: 'Une citation à mettre en avant…',
  code: 'Collez ou tapez du code…',
  'encadre-info': 'Une information à souligner…',
  'encadre-avertissement': 'Un avertissement à ne pas manquer…'
};
// Ordre et sous-ensemble propose par le menu / (les blocs non textuels s'inserent via
// leur propre flux : image -> selecteur de fichier, tableau -> gabarit par defaut).
const SLASH_TYPES = ['paragraphe', 'titre1', 'titre2', 'titre3', 'liste-puce', 'liste-num',
  'taches', 'citation', 'code', 'depliable', 'encadre-info', 'encadre-avertissement',
  'separateur', 'image', 'tableau'];
const TEXT_TYPES = ['paragraphe', 'titre1', 'titre2', 'titre3', 'liste-puce', 'liste-num',
  'citation', 'code', 'encadre-info', 'encadre-avertissement'];
const HEADING_TAG = { titre1: 'h2', titre2: 'h3', titre3: 'h4' };

let blocks = [];
let blockSeq = 0;
function newBlockId() { return 'bloc' + (++blockSeq); }
function newBlock(type, content, data) {
  return { id: newBlockId(), type, content: content || '', data: data || {} };
}
function isTextType(type) { return TEXT_TYPES.includes(type); }

// --- Analyse HTML -> blocs (bascule progressive : rien de reconnu ne casse rien) ----
function calloutKind(styleAttr) {
  const s = String(styleAttr || '');
  if (!/border-left/.test(s) || !/background-color/.test(s)) return null;
  return /#f97316/i.test(s) ? 'encadre-avertissement' : 'encadre-info';
}

// Redimensionnement/placement/legende d'une image (brief 3b) : ces choix sont
// stockes sur le bloc (data.width/data.align/data.caption), pas dans une chaine
// de style opaque - le style CSS final est toujours RECALCULE a partir d'eux
// (imageFigureStyle), jamais conserve tel quel. parseImageStyle fait le chemin
// inverse pour relire un article deja enregistre (versions anterieures a ce
// chantier comprises : elles n'avaient qu'un style brut sur l'<img>).
function parseImageStyle(styleAttr) {
  const s = String(styleAttr || '');
  const wMatch = /width\s*:\s*(\d{1,3})%/.exec(s);
  const width = wMatch ? Math.max(10, Math.min(100, parseInt(wMatch[1], 10))) : 100;
  let align = '';
  if (/float\s*:\s*left/.test(s)) align = 'gauche';
  else if (/float\s*:\s*right/.test(s)) align = 'droite';
  else if (/margin\s*:\s*0\s+auto/.test(s) ||
    (/margin-left\s*:\s*auto/.test(s) && /margin-right\s*:\s*auto/.test(s))) align = 'centre';
  return { width, align };
}

function imageFigureStyle(width, align) {
  const w = 'width:' + (width || 100) + '%';
  if (align === 'gauche') return w + ';float:left;margin:0 16px 8px 0';
  if (align === 'droite') return w + ';float:right;margin:0 0 8px 16px';
  if (align === 'centre') return w + ';margin:0 auto';
  return w;
}

// Un <figure> (deja ecrit par ce chantier) ou un <img> nu/dans un <p> (articles
// anterieurs, ou HTML colle) : les deux retombent sur le meme bloc image.
function imageNodeToBlock(img, figure) {
  const style = figure ? figure.getAttribute('style') : img.getAttribute('style');
  const parsed = parseImageStyle(style);
  const caption = figure ? figure.querySelector('figcaption') : null;
  return newBlock('image', '', {
    src: img.getAttribute('src') || '', alt: img.getAttribute('alt') || '',
    width: parsed.width, align: parsed.align,
    caption: caption ? caption.textContent.trim() : ''
  });
}

const TASK_PREFIX_RE = /^\s*\[([ xX])\]\s*(.*)$/;

function htmlToBlocks(html) {
  const root = document.createElement('div');
  root.innerHTML = String(html || '');
  const out = [];
  [...root.childNodes].forEach(node => {
    if (node.nodeType === 3) {
      const texte = node.textContent.trim();
      if (texte) out.push(newBlock('paragraphe', esc(texte)));
      return;
    }
    if (node.nodeType !== 1) return;
    const tag = node.tagName.toLowerCase();
    if (tag === 'figure') {
      const img = node.querySelector('img');
      if (img) { out.push(imageNodeToBlock(img, node)); return; }
    }
    if (tag === 'p') {
      const seulEnfant = node.childNodes.length === 1 && node.firstElementChild &&
        node.firstElementChild.tagName === 'IMG' ? node.firstElementChild : null;
      if (seulEnfant) { out.push(imageNodeToBlock(seulEnfant, null)); }
      else { out.push(newBlock('paragraphe', node.innerHTML)); }
      return;
    }
    if (tag === 'img') { out.push(imageNodeToBlock(node, null)); return; }
    if (tag === 'h1' || tag === 'h2' || tag === 'h3' || tag === 'h4') {
      const niveau = { h1: 'titre1', h2: 'titre1', h3: 'titre2', h4: 'titre3' }[tag];
      out.push(newBlock(niveau, node.innerHTML)); return;
    }
    if (tag === 'ul' || tag === 'ol') {
      const lis = [...node.children].filter(x => x.tagName === 'LI');
      if (tag === 'ul' && lis.length && lis.every(li => TASK_PREFIX_RE.test(li.textContent))) {
        const items = lis.map(li => {
          const m = TASK_PREFIX_RE.exec(li.textContent);
          return { checked: m[1].toLowerCase() === 'x', text: m[2] };
        });
        out.push(newBlock('taches', '', { items }));
        return;
      }
      const type = tag === 'ul' ? 'liste-puce' : 'liste-num';
      lis.forEach(li => out.push(newBlock(type, li.innerHTML)));
      return;
    }
    if (tag === 'details') {
      const sum = node.querySelector('summary');
      const title = sum ? sum.textContent.trim() : 'Détails';
      const clone = node.cloneNode(true);
      const cloneSum = clone.querySelector('summary');
      if (cloneSum) cloneSum.remove();
      const firstP = clone.children.length === 1 && clone.firstElementChild.tagName === 'P'
        ? clone.firstElementChild.innerHTML
        : clone.innerHTML.trim();
      out.push(newBlock('depliable', '', { title, body: firstP }));
      return;
    }
    if (tag === 'blockquote') { out.push(newBlock('citation', node.innerHTML)); return; }
    if (tag === 'pre') {
      const code = node.querySelector('code');
      out.push(newBlock('code', esc((code || node).textContent)));
      return;
    }
    if (tag === 'hr') { out.push(newBlock('separateur')); return; }
    if (tag === 'table') { out.push(tableNodeToBlock(node)); return; }
    if (tag === 'div') {
      const kind = calloutKind(node.getAttribute('style'));
      if (kind) { out.push(newBlock(kind, node.innerHTML)); return; }
    }
    // rien de reconnu : conserve tel quel, deplacable/supprimable mais pas decompose
    out.push(newBlock('html-brut', '', { html: node.outerHTML }));
  });
  return out;
}

function tableNodeToBlock(table) {
  const thead = table.querySelector('thead');
  const header = !!(thead && thead.rows.length);
  const rows = [];
  if (header) rows.push([...thead.rows[0].cells].map(c => c.innerHTML));
  const corps = table.querySelector('tbody') || table;
  [...corps.rows].forEach(tr => {
    if (header && tr.parentElement === thead) return;
    rows.push([...tr.cells].map(c => c.innerHTML));
  });
  if (!rows.length) rows.push(['', '']);
  return newBlock('tableau', '', { header, rows });
}

// --- Blocs -> HTML (relit le DOM en cours d'edition, source de verite du texte) ----
function blockLiveEl(id) { return document.querySelector('.block[data-id="' + id + '"] .block-content'); }
function blockLiveContent(b) {
  const el = blockLiveEl(b.id);
  return (el ? el.innerHTML : (b.content || '')).replace(/\u200B/g, '');
}

function taskLiveItems(b) {
  const rows = document.querySelectorAll('.block[data-id="' + b.id + '"] .block-task-row');
  if (!rows.length) return (b.data && b.data.items) || [{ checked: false, text: '' }];
  return [...rows].map(row => ({
    checked: !!(row.querySelector('input[type="checkbox"]') || {}).checked,
    text: (row.querySelector('.block-task-text') || {}).textContent || ''
  }));
}

function blocksToHtml(list) {
  let html = '';
  let i = 0;
  while (i < list.length) {
    const b = list[i];
    if (b.type === 'liste-puce' || b.type === 'liste-num') {
      const tag = b.type === 'liste-puce' ? 'ul' : 'ol';
      let items = '';
      while (i < list.length && list[i].type === b.type) { items += '<li>' + blockLiveContent(list[i]) + '</li>'; i++; }
      html += '<' + tag + '>' + items + '</' + tag + '>';
      continue;
    }
    html += renderBlockToHtml(b);
    i++;
  }
  return html;
}

function renderBlockToHtml(b) {
  switch (b.type) {
    case 'paragraphe': return '<p>' + blockLiveContent(b) + '</p>';
    case 'titre1': case 'titre2': case 'titre3':
      return '<' + HEADING_TAG[b.type] + '>' + blockLiveContent(b) + '</' + HEADING_TAG[b.type] + '>';
    case 'citation': return '<blockquote>' + blockLiveContent(b) + '</blockquote>';
    case 'code': {
      const el = blockLiveEl(b.id);
      return '<pre><code>' + esc(el ? el.textContent : b.content) + '</code></pre>';
    }
    case 'taches': {
      const items = taskLiveItems(b);
      return '<ul>' + items.map(it =>
        '<li>' + (it.checked ? '[x] ' : '[ ] ') + esc(it.text || '') + '</li>').join('') + '</ul>';
    }
    case 'depliable': {
      const wrap = document.querySelector('.block[data-id="' + b.id + '"]');
      const titreEl = wrap && wrap.querySelector('.block-depliable-title');
      const corpsEl = wrap && wrap.querySelector('.block-depliable-body');
      const titre = titreEl ? titreEl.textContent.trim() : ((b.data && b.data.title) || 'Détails');
      const corps = corpsEl ? corpsEl.innerHTML : ((b.data && b.data.body) || '');
      return '<details><summary>' + esc(titre || 'Détails') + '</summary><p>' + corps + '</p></details>';
    }
    case 'encadre-info': case 'encadre-avertissement': {
      const couleur = b.type === 'encadre-avertissement' ? '#f97316' : '#3b82f6';
      return '<div style="border-left:3px solid ' + couleur + ';background-color:#0f172a;padding:8px 12px;' +
        'border-radius:4px">' + blockLiveContent(b) + '</div>';
    }
    case 'separateur': return '<hr>';
    case 'image': {
      const legende = String(b.data.caption || '').trim();
      return '<figure style="' + esc(imageFigureStyle(b.data.width, b.data.align)) + '">' +
        '<img src="' + esc(b.data.src) + '" alt="' + esc(b.data.alt || '') + '" style="width:100%;max-width:100%;height:auto">' +
        (legende ? '<figcaption>' + esc(legende) + '</figcaption>' : '') + '</figure>';
    }
    case 'tableau': return tableBlockToHtml(b);
    case 'html-brut': return b.data.html || '';
    default: return '';
  }
}

function tableBlockToHtml(b) {
  const rows = tableLiveRows(b);
  const header = b.data.header;
  let html = '<table style="width:100%">';
  if (header && rows.length) {
    html += '<thead><tr>' + rows[0].map(c => '<th>' + c + '</th>').join('') + '</tr></thead><tbody>';
    rows.slice(1).forEach(r => { html += '<tr>' + r.map(c => '<td>' + c + '</td>').join('') + '</tr>'; });
    html += '</tbody>';
  } else {
    html += '<tbody>' + rows.map(r => '<tr>' + r.map(c => '<td>' + c + '</td>').join('') + '</tr>').join('') + '</tbody>';
  }
  return html + '</table>';
}

// relit les cellules directement dans le DOM (contenteditable par cellule)
function tableLiveRows(b) {
  const bloc = document.querySelector('.block[data-id="' + b.id + '"] table');
  if (!bloc) return b.data.rows;
  return [...bloc.rows].map(tr => [...tr.cells].map(c => c.innerHTML));
}

// --- Rendu -------------------------------------------------------------------------
// Ouverture/fermeture de l'enveloppe commune a tous les blocs (poignee + suppression).
// Deux fonctions plutot qu'une balise fermante recopiee a chaque branche : le controle
// de conventions §10 compte les occurrences de div ouvrante et fermante au fil du
// texte source, pas au rendu ; une div ouvrante isolee dans une fonction partagee et
// fermee par une chaine litterale eparpillee dans cinq branches differentes cree un
// faux desequilibre a la lecture du fichier.
function blockOuterOpen(b, extraClass) {
  return '<div class="block' + (extraClass ? ' ' + extraClass : '') + '" data-id="' + b.id + '" data-type="' + b.type + '">' +
    '<span class="block-handle" title="Glisser pour déplacer">⠿</span>' +
    '<button type="button" class="block-del" data-del="' + b.id + '" title="Supprimer ce bloc">×</button>';
}
function blockOuterClose() { return '</div>'; }

// Redimensionnement en trois tailles nommees (brief 3b : "petite/moyenne/pleine
// largeur", pas un pourcentage libre) et placement en quatre choix, dans le
// meme registre visuel que la barre d'outils permanente (groupes de boutons).
function imgSizeButtons(width) {
  const w = String(width || 100);
  return '<div class="block-btn-group">' + [['25', 'Petite'], ['50', 'Moyenne'], ['100', 'Pleine largeur']]
    .map(([val, label]) => '<button type="button" data-imgsize="' + val + '"' +
      (w === val ? ' class="active"' : '') + '>' + label + '</button>').join('') + '</div>';
}
function imgAlignButtons(align) {
  const a = align || '';
  return '<div class="block-btn-group">' + [['', 'Aucun'], ['gauche', 'Gauche'], ['centre', 'Centre'], ['droite', 'Droite']]
    .map(([val, label]) => '<button type="button" data-imgalign="' + val + '"' +
      (a === val ? ' class="active"' : '') + '>' + label + '</button>').join('') + '</div>';
}

function blockHtml(b) {
  if (b.type === 'image') {
    const largeur = b.data.width || 100;
    const align = b.data.align || '';
    return blockOuterOpen(b, 'block-image') +
      '<div class="block-body">' +
      '<figure class="block-image-figure" style="' + esc(imageFigureStyle(largeur, align)) + '">' +
      '<img src="' + esc(b.data.src) + '" alt="' + esc(b.data.alt || '') + '" style="width:100%;max-width:100%;height:auto">' +
      '<figcaption class="block-image-caption" contenteditable="true" data-placeholder="Légende (optionnel)">' +
      esc(b.data.caption || '') + '</figcaption></figure>' +
      '<div class="block-image-tools">' + imgSizeButtons(largeur) + imgAlignButtons(align) + '</div>' +
      '</div>' + blockOuterClose();
  }
  if (b.type === 'tableau') {
    const rows = b.data.rows || [['', '']];
    const header = b.data.header;
    let table = '<table>';
    rows.forEach((r, ri) => {
      const cell = (header && ri === 0) ? 'th' : 'td';
      table += '<tr>' + r.map(c => '<' + cell + ' contenteditable="true">' + (c || '') + '</' + cell + '>').join('') + '</tr>';
    });
    table += '</table>';
    return blockOuterOpen(b, 'block-table') + '<div class="block-body">' + table +
      '<div class="block-table-tools">' +
      '<button type="button" class="btn secondary small" data-trow="1">+ Ligne</button>' +
      '<button type="button" class="btn secondary small" data-tcol="1">+ Colonne</button>' +
      '<button type="button" class="btn secondary small" data-trowdel="1">− Ligne</button>' +
      '<button type="button" class="btn secondary small" data-tcoldel="1">− Colonne</button>' +
      '<button type="button" class="btn secondary small" data-thead="1">En-tête</button>' +
      '</div></div>' + blockOuterClose();
  }
  if (b.type === 'taches') {
    const items = (b.data && Array.isArray(b.data.items) && b.data.items.length)
      ? b.data.items
      : [{ checked: false, text: '' }];
    const lignes = items.map(it =>
      '<div class="block-task-row' + (it.checked ? ' done' : '') + '">' +
        '<input type="checkbox"' + (it.checked ? ' checked' : '') + '>' +
        '<div class="block-task-text" contenteditable="true" data-placeholder="Tâche à effectuer…">' + esc(it.text || '') + '</div>' +
        '<button type="button" class="block-task-del" title="Retirer cette tâche">×</button>' +
      '</div>').join('');
    return blockOuterOpen(b, 'block-tasks-wrap') + '<div class="block-body"><div class="block-tasks">' + lignes +
      '<button type="button" class="btn secondary small block-task-add" data-task-add="1">+ Tâche</button>' +
      '</div></div>' + blockOuterClose();
  }
  if (b.type === 'depliable') {
    return blockOuterOpen(b, 'block-depliable-wrap') + '<div class="block-body"><div class="block-depliable">' +
      '<div class="block-depliable-title" contenteditable="true" data-placeholder="Titre de la section repliable…">' +
        esc((b.data && b.data.title) || '') + '</div>' +
      '<div class="block-depliable-body" contenteditable="true" data-placeholder="Contenu masqué par défaut…">' +
        ((b.data && b.data.body) || '') + '</div>' +
      '</div></div>' + blockOuterClose();
  }
  if (b.type === 'separateur') {
    return blockOuterOpen(b, 'block-separator') + '<div class="block-body"><hr></div>' + blockOuterClose();
  }
  if (b.type === 'html-brut') {
    return blockOuterOpen(b, 'block-raw') + '<div class="block-body"><div class="muted block-raw-label">' +
      'Contenu existant (non décomposable en blocs)</div><div class="block-raw-preview">' + (b.data.html || '') +
      '</div></div>' + blockOuterClose();
  }
  // blocs textuels generiques
  const cls = { paragraphe: 'bt-paragraphe', titre1: 'bt-titre1', titre2: 'bt-titre2', titre3: 'bt-titre3',
    'liste-puce': 'bt-liste', 'liste-num': 'bt-liste', citation: 'bt-citation', code: 'bt-code',
    'encadre-info': 'bt-encadre bt-encadre-info', 'encadre-avertissement': 'bt-encadre bt-encadre-avertissement' }[b.type] || '';
  const puce = b.type === 'liste-puce' ? '<span class="bt-puce">•</span>' :
    (b.type === 'liste-num' ? '<span class="bt-puce bt-puce-num"></span>' : '');
  // toujours present : l'aide revient des que le bloc est vide a nouveau
  const placeholder =
    ' data-placeholder="' + esc(BLOCK_PLACEHOLDERS[b.type] || BLOCK_LABELS[b.type] || '') + '"';
  return blockOuterOpen(b) + '<div class="block-body' + (puce ? ' block-body-liste' : '') + '">' + puce +
    '<div class="block-content ' + cls + '" contenteditable="true"' + placeholder + '>' + (b.content || '') + '</div></div>' + blockOuterClose();
}

function renderBlockList() {
  const root = document.getElementById('f-contenu');
  if (!blocks.length) blocks = [newBlock('paragraphe', '')];
  root.innerHTML = blocks.map(blockHtml).join('');
  numberListItems();
  wireBlockEvents();
  if (typeof updateWordCount === 'function') updateWordCount();
}

// Recopie dans le modele (blocks[]) le texte actuellement affiche par chaque bloc,
// avant tout rendu qui reconstruit le DOM depuis ce modele : b.content n'est mis a
// jour qu'a la frappe (ecouteur 'input', voir wireBlockEvents) ou par les fonctions
// qui manipulent directement un bloc (scission, fusion, conversion) ; un rendu
// declenche par UN AUTRE bloc (ajout, suppression, glisser-deposer, redimension
// d'image, edition de tableau...) ecraserait sinon le texte non encore synchronise
// des blocs texte ordinaires. exceptId : bloc que l'appelant s'apprete a ecraser
// lui-meme (conversion par /, scission) - ne pas le resynchroniser depuis le DOM.
function syncLiveBlocksIntoModel(exceptId) {
  document.querySelectorAll('#f-contenu .block').forEach(wrapper => {
    const id = wrapper.dataset.id;
    if (id === exceptId) return;
    const b = blocks.find(x => x.id === id);
    if (!b) return;
    if (b.type === 'tableau') { b.data.rows = tableLiveRows(b); return; }
    if (b.type === 'taches') { b.data.items = taskLiveItems(b); return; }
    if (b.type === 'depliable') {
      const t = wrapper.querySelector('.block-depliable-title');
      const c = wrapper.querySelector('.block-depliable-body');
      b.data = { title: t ? t.textContent : (b.data.title || ''), body: c ? c.innerHTML : (b.data.body || '') };
      return;
    }
    const contenu = wrapper.querySelector(':scope > .block-body > .block-content');
    if (contenu) b.content = contenu.innerHTML.replace(/\u200B/g, '');
  });
}

// numerote visuellement les listes numerotees (pure presentation, CSS ne suffit pas
// puisque chaque bloc est independant, pas un vrai <ol>)
function numberListItems() {
  let n = 0;
  document.querySelectorAll('#f-contenu .block').forEach(el => {
    if (el.dataset.type === 'liste-num') {
      n++;
      const puce = el.querySelector('.bt-puce-num');
      if (puce) puce.textContent = n + '.';
    } else { n = 0; }
  });
}

// --- Evenements ----------------------------------------------------------------
let dragSourceId = null;

function blockIndex(id) { return blocks.findIndex(b => b.id === id); }
function insertBlockAfter(ref, nb) { blocks.splice(blockIndex(ref.id) + 1, 0, nb); }

function focusBlockAtOffset(id, offset) {
  const el = blockLiveEl(id);
  if (!el) return;
  el.focus();
  const sel = window.getSelection();
  const range = document.createRange();
  let compte = 0, place = false;
  (function walk(node) {
    if (place) return;
    if (node.nodeType === 3) {
      const len = node.textContent.length;
      if (compte + len >= offset) { range.setStart(node, Math.max(0, offset - compte)); place = true; }
      else compte += len;
    } else {
      for (const enfant of node.childNodes) { walk(enfant); if (place) return; }
    }
  })(el);
  if (!place) { range.selectNodeContents(el); range.collapse(false); }
  else range.collapse(true);
  sel.removeAllRanges();
  sel.addRange(range);
}
function focusBlockStart(id) { focusBlockAtOffset(id, 0); }
function focusBlockEnd(id) { focusBlockAtOffset(id, 1e9); }

function isCaretAtStart(el) {
  const sel = window.getSelection();
  if (!sel.rangeCount || !sel.isCollapsed) return false;
  const range = sel.getRangeAt(0);
  const test = range.cloneRange();
  test.selectNodeContents(el);
  test.setEnd(range.startContainer, range.startOffset);
  return test.toString().length === 0;
}

function isCaretAtEnd(el) {
  const sel = window.getSelection();
  if (!sel.rangeCount || !sel.isCollapsed) return false;
  const range = sel.getRangeAt(0);
  const test = range.cloneRange();
  test.selectNodeContents(el);
  test.setStart(range.endContainer, range.endOffset);
  return test.toString().length === 0;
}

// --- Pile Annuler / Retablir de l'editeur par blocs (Ctrl+Z / Ctrl+Shift+Z) ------
// renderBlockList() reconstruit le DOM a chaque mutation structurelle, ce qui
// efface la pile undo native du navigateur : on maintient donc une pile legere
// d'instantanes du modele blocks (40 etats max).
const BE_UNDO_MAX = 40;
let beUndoStack = [];
let beRedoStack = [];
let beLastTypingPushAt = 0;

function beSerializeState() {
  syncLiveBlocksIntoModel();
  return JSON.stringify(blocks.map(b => ({
    id: b.id, type: b.type, content: b.content, data: b.data ? JSON.parse(JSON.stringify(b.data)) : {}
  })));
}

function beUpdateUndoButtons() {
  const bu = document.getElementById('be-undo');
  const br = document.getElementById('be-redo');
  if (bu) bu.disabled = beUndoStack.length === 0;
  if (br) br.disabled = beRedoStack.length === 0;
}

function beResetHistory() {
  beUndoStack = [];
  beRedoStack = [];
  beLastTypingPushAt = 0;
  beUpdateUndoButtons();
}

function bePushUndo(snapshot) {
  const snap = snapshot !== undefined ? snapshot : beSerializeState();
  if (beUndoStack.length && beUndoStack[beUndoStack.length - 1] === snap) return;
  beUndoStack.push(snap);
  if (beUndoStack.length > BE_UNDO_MAX) beUndoStack.shift();
  beRedoStack = [];
  beUpdateUndoButtons();
}

function beRestoreSnapshot(snap) {
  try {
    blocks = JSON.parse(snap);
    if (!blocks.length) blocks = [newBlock('paragraphe', '')];
  } catch (e) { return; }
  renderBlockList();
  beUpdateUndoButtons();
  const cible = (lastFocusedBlockId && blocks.find(x => x.id === lastFocusedBlockId && isTextType(x.type)))
    || blocks.find(x => isTextType(x.type));
  if (cible) focusBlockEnd(cible.id);
}

function beUndo() {
  if (!beUndoStack.length) return;
  const courant = beSerializeState();
  beRedoStack.push(courant);
  if (beRedoStack.length > BE_UNDO_MAX) beRedoStack.shift();
  const prev = beUndoStack.pop();
  beRestoreSnapshot(prev);
}

function beRedo() {
  if (!beRedoStack.length) return;
  const courant = beSerializeState();
  beUndoStack.push(courant);
  if (beUndoStack.length > BE_UNDO_MAX) beUndoStack.shift();
  const next = beRedoStack.pop();
  beRestoreSnapshot(next);
}

function nextTypeAfterEnter(type) {
  return (type === 'liste-puce' || type === 'liste-num') ? type : 'paragraphe';
}

function splitBlockAtCaret(b, el) {
  bePushUndo();
  syncLiveBlocksIntoModel(b.id);
  const sel = window.getSelection();
  let contenuApres = '';
  if (sel.rangeCount) {
    const range = sel.getRangeAt(0);
    const after = range.cloneRange();
    after.selectNodeContents(el);
    after.setStart(range.startContainer, range.startOffset);
    const frag = after.extractContents();
    const div = document.createElement('div');
    div.appendChild(frag);
    contenuApres = div.innerHTML;
  }
  b.content = el.innerHTML;
  const nb = newBlock(nextTypeAfterEnter(b.type), contenuApres);
  insertBlockAfter(b, nb);
  renderBlockList();
  focusBlockStart(nb.id);
}

function mergeWithPrevious(b, el) {
  const idx = blockIndex(b.id);
  if (idx <= 0) return;
  const prev = blocks[idx - 1];
  if (!isTextType(prev.type)) {
    if (el.textContent.trim() === '') {
      bePushUndo();
      syncLiveBlocksIntoModel();
      blocks.splice(idx, 1);
      renderBlockList();
      focusBlockEnd(prev.id);
    }
    return;
  }
  bePushUndo();
  const prevEl = blockLiveEl(prev.id);
  const avantLongueur = prevEl.textContent.length;
  // fusion directement dans le DOM (comme la scission le fait par extraction) : la
  // synchronisation ci-dessous relit alors la bonne valeur pour tous les blocs sans
  // ecraser celle-ci avec l'ancien contenu non fusionne de prevEl.
  prevEl.innerHTML = prevEl.innerHTML + el.innerHTML;
  syncLiveBlocksIntoModel();
  blocks.splice(idx, 1);
  renderBlockList();
  focusBlockAtOffset(prev.id, avantLongueur);
}

// --- Menu / -----------------------------------------------------------------------
let slashBox = null;
function closeSlash() { if (slashBox) { slashBox.remove(); slashBox = null; } }

function showSlash(b, el, filtre) {
  closeSlash();
  const q = foldAccentsClient(filtre.trim());
  const items = SLASH_TYPES.filter(t => !q || foldAccentsClient(BLOCK_LABELS[t]).includes(q));
  if (!items.length) return;
  const rect = el.getBoundingClientRect();
  slashBox = document.createElement('div');
  slashBox.className = 'ac-box';
  slashBox.style.left = Math.round(rect.left) + 'px';
  slashBox.style.top = Math.round(rect.bottom + 4) + 'px';
  slashBox.innerHTML = items.map(t => '<div class="ac-item" data-slash-type="' + t + '">' + esc(BLOCK_LABELS[t]) + '</div>').join('');
  document.body.appendChild(slashBox);
  slashBox.querySelectorAll('[data-slash-type]').forEach(it => {
    it.addEventListener('mousedown', (e) => { e.preventDefault(); applySlashChoice(b, it.dataset.slashType); });
  });
}

function applySlashChoice(b, type) {
  closeSlash();
  bePushUndo();
  const liveEl = blockLiveEl(b.id);
  const etaitSlash = liveEl ? liveEl.textContent.startsWith('/') : String(b.content || '').startsWith('/');
  syncLiveBlocksIntoModel(b.id);
  if (type === 'image') {
    b.type = 'paragraphe';
    if (etaitSlash) b.content = '';
    renderBlockList();
    pickAndInsertImage();
    return;
  }
  if (type === 'tableau') {
    b.type = 'tableau';
    b.data = { header: true, rows: [['Colonne 1', 'Colonne 2'], ['', '']] };
    b.content = '';
    renderBlockList();
    return;
  }
  if (type === 'taches') {
    const existant = (!etaitSlash && liveEl) ? liveEl.textContent.trim() : '';
    b.type = 'taches';
    b.data = { items: [{ checked: false, text: existant }] };
    b.content = '';
    renderBlockList();
    const first = document.querySelector('.block[data-id="' + b.id + '"] .block-task-text');
    if (first) first.focus();
    return;
  }
  if (type === 'depliable') {
    const existant = (!etaitSlash && liveEl) ? liveEl.innerHTML : '';
    b.type = 'depliable';
    b.data = { title: 'Détails', body: existant };
    b.content = '';
    renderBlockList();
    const titre = document.querySelector('.block[data-id="' + b.id + '"] .block-depliable-title');
    if (titre) titre.focus();
    return;
  }
  b.type = type;
  if (etaitSlash || type === 'separateur') b.content = '';
  else if (liveEl) b.content = liveEl.innerHTML;
  renderBlockList();
  focusBlockStart(b.id);
}

// Raccourcis Markdown a la volee en debut de paragraphe (# , ## , - , 1. , [] , > , >>> , ::: , ``` , --- ).
const MD_BLOCK_SHORTCUTS = [
  [/^###[\s\u00A0](.*)$/, 'titre3'],
  [/^##[\s\u00A0](.*)$/, 'titre2'],
  [/^#[\s\u00A0](.*)$/, 'titre1'],
  [/^[-*][\s\u00A0](.*)$/, 'liste-puce'],
  [/^1\.[\s\u00A0](.*)$/, 'liste-num'],
  [/^\[\s?\][\s\u00A0](.*)$/, 'taches'],
  [/^>>>[\s\u00A0](.*)$/, 'depliable'],
  [/^>[\s\u00A0](.*)$/, 'citation'],
  [/^:::[\s\u00A0](.*)$/, 'encadre-info'],
  [/^```[\s\u00A0](.*)$/, 'code'],
  [/^---[\s\u00A0]$/, 'separateur']
];

function tryBlockMarkdownShortcut(b, contenu, texte) {
  if (!texte || texte.includes('\n')) return false;
  for (const [re, targetType] of MD_BLOCK_SHORTCUTS) {
    const m = re.exec(texte);
    if (!m) continue;
    const reste = m[1] || '';
    closeSlash();
    bePushUndo();
    syncLiveBlocksIntoModel(b.id);
    if (targetType === 'taches') {
      b.type = 'taches';
      b.data = { items: [{ checked: false, text: reste }] };
      b.content = '';
      renderBlockList();
      const first = document.querySelector('.block[data-id="' + b.id + '"] .block-task-text');
      if (first) first.focus();
      return true;
    }
    if (targetType === 'depliable') {
      b.type = 'depliable';
      b.data = { title: reste || 'Détails', body: '' };
      b.content = '';
      renderBlockList();
      const titre = document.querySelector('.block[data-id="' + b.id + '"] .block-depliable-title');
      if (titre) titre.focus();
      return true;
    }
    if (targetType === 'separateur') {
      b.type = 'separateur';
      b.content = '';
      const suivant = newBlock('paragraphe', '');
      insertBlockAfter(b, suivant);
      renderBlockList();
      focusBlockStart(suivant.id);
      return true;
    }
    b.type = targetType;
    b.content = esc(reste);
    renderBlockList();
    focusBlockEnd(b.id);
    return true;
  }
  return false;
}

// --- Mini-barre de mise en forme en ligne (remplace document.execCommand) ---------
let inlineBar = null, inlineBarTimer = null;
// Barre d'outils permanente (#be-toolbar) : les <select>/<input type=color> ne
// peuvent pas garder le focus dans le bloc (contrairement aux boutons, geres par
// mousedown+preventDefault comme le reste de l'editeur) — on retient donc le dernier
// bloc et la derniere selection de texte pour pouvoir agir apres coup, une fois le
// focus revenu du controle natif.
let lastFocusedBlockId = null;
let lastSelectionRange = null;
function resolveTargetBlock(preferredId) {
  const b = preferredId && blocks.find(x => x.id === preferredId);
  return b || blocks[blocks.length - 1];
}
function closeInlineBar() { if (inlineBar) { inlineBar.remove(); inlineBar = null; } }

// Frontiere d'edition : un bloc de texte (.block-content) ou une cellule de tableau
// (td/th, contenteditable individuellement, voir tableLiveRows) - au-dela, on ne doit
// plus toucher au DOM.
function isEditableBoundary(n) {
  return n.classList.contains('block-content') || n.tagName === 'TD' || n.tagName === 'TH';
}

function ancestorMark(range, tag) {
  let n = range.commonAncestorContainer;
  if (n.nodeType === 3) n = n.parentNode;
  while (n && n.nodeType === 1 && !isEditableBoundary(n)) {
    if (n.tagName && n.tagName.toLowerCase() === tag) return n;
    n = n.parentNode;
  }
  return null;
}

function toggleMark(tag) {
  const sel = window.getSelection();
  if (!sel.rangeCount || sel.isCollapsed) return;
  const range = sel.getRangeAt(0);
  const enveloppe = ancestorMark(range, tag);
  if (enveloppe) {
    const parent = enveloppe.parentNode;
    while (enveloppe.firstChild) parent.insertBefore(enveloppe.firstChild, enveloppe);
    parent.removeChild(enveloppe);
  } else {
    const wrapper = document.createElement(tag);
    try { range.surroundContents(wrapper); }
    catch (e) { const frag = range.extractContents(); wrapper.appendChild(frag); range.insertNode(wrapper); }
  }
  closeInlineBar();
}

function makeLink() {
  const sel = window.getSelection();
  if (!sel.rangeCount || sel.isCollapsed) return;
  const url = prompt('Adresse du lien (https://...) :');
  if (!url) return;
  if (!/^(https?:\/\/|#|\/|mailto:)/i.test(url)) { alert('Adresse invalide : elle doit commencer par https://, / ou #'); return; }
  const range = sel.getRangeAt(0);
  const a = document.createElement('a');
  a.href = url;
  try { range.surroundContents(a); } catch (e) { const f = range.extractContents(); a.appendChild(f); range.insertNode(a); }
  closeInlineBar();
}

// Police/taille/couleurs (barre permanente) : meme patron que toggleMark, mais sur
// une selection qui peut avoir ete perdue par le passage du focus vers un <select>
// ou un <input type=color> — restauree depuis lastSelectionRange avant d'agir.
function applyInlineStyle(cssProp, value) {
  if (!lastSelectionRange) return;
  const sel = window.getSelection();
  sel.removeAllRanges();
  sel.addRange(lastSelectionRange.cloneRange());
  if (sel.isCollapsed) return;
  const range = sel.getRangeAt(0);
  const wrapper = document.createElement('span');
  wrapper.style[cssProp] = value;
  try { range.surroundContents(wrapper); }
  catch (e) { const frag = range.extractContents(); wrapper.appendChild(frag); range.insertNode(wrapper); }
  closeInlineBar();
}

function clearFormatting() {
  if (!lastSelectionRange) return;
  const sel = window.getSelection();
  sel.removeAllRanges();
  sel.addRange(lastSelectionRange.cloneRange());
  if (sel.isCollapsed) return;
  const range = sel.getRangeAt(0);
  const texte = range.toString();
  range.deleteContents();
  range.insertNode(document.createTextNode(texte));
  closeInlineBar();
}

function showInlineBar(rect) {
  closeInlineBar();
  inlineBar = document.createElement('div');
  inlineBar.className = 'inline-bar';
  inlineBar.style.left = Math.round(rect.left + rect.width / 2) + 'px';
  inlineBar.style.top = Math.round(rect.top - 6) + 'px';
  inlineBar.innerHTML =
    '<button type="button" data-mark="strong" title="Gras"><b>G</b></button>' +
    '<button type="button" data-mark="em" title="Italique"><i>I</i></button>' +
    '<button type="button" data-mark="u" title="Souligné"><u>S</u></button>' +
    '<button type="button" data-mark="code" title="Code en ligne">Code</button>' +
    '<button type="button" data-link="1" title="Lien">Lien</button>';
  document.body.appendChild(inlineBar);
  inlineBar.querySelectorAll('[data-mark]').forEach(btn => {
    btn.addEventListener('mousedown', (e) => { e.preventDefault(); toggleMark(btn.dataset.mark); });
  });
  inlineBar.querySelector('[data-link]').addEventListener('mousedown', (e) => { e.preventDefault(); makeLink(); });
}

function maybeShowInlineBar() {
  const sel = window.getSelection();
  if (!sel || sel.isCollapsed || !sel.rangeCount) { closeInlineBar(); return; }
  const range = sel.getRangeAt(0);
  let n = range.commonAncestorContainer;
  if (n.nodeType === 3) n = n.parentNode;
  // .block-content (bloc de texte) ou td/th (cellule de tableau, contenteditable
  // individuellement) : meme mini-barre, meme suivi pour la barre permanente.
  const contenu = n && n.closest ? n.closest('.block-content, td, th') : null;
  const racine = document.getElementById('f-contenu');
  if (!contenu || !racine.contains(contenu)) { closeInlineBar(); return; }
  if (contenu.closest('.block').dataset.type === 'code') { closeInlineBar(); return; }
  const rect = range.getBoundingClientRect();
  if (!rect || (!rect.width && !rect.height)) { closeInlineBar(); return; }
  // Selection valide, dans un bloc de texte ou une cellule de tableau : retenue pour
  // la barre permanente (police/taille/couleurs), utilisable meme apres que le focus
  // l'ait quittee.
  lastSelectionRange = range.cloneRange();
  showInlineBar(rect);
}
document.addEventListener('selectionchange', () => {
  clearTimeout(inlineBarTimer);
  inlineBarTimer = setTimeout(maybeShowInlineBar, 60);
});
document.getElementById('f-contenu').addEventListener('focusin', (e) => {
  const bloc = e.target.closest ? e.target.closest('.block') : null;
  if (bloc) {
    lastFocusedBlockId = bloc.dataset.id;
    const selType = document.getElementById('be-type');
    if (selType && [...selType.options].some(o => o.value === bloc.dataset.type)) {
      selType.value = bloc.dataset.type;
    }
  }
});

// Collage propre (brief 3b) : coller depuis Word ou une page web ne doit jamais
// injecter le HTML source (balises <o:p>, styles mso-*, polices imposees...)
// dans l'editeur. sanitizeHtml() nettoierait bien ce HTML a l'enregistrement,
// mais laisserait la pollution visible pendant toute l'edition, et pourrait
// deverser tout un document colle comme un seul bloc non decompose. Solution
// la plus simple et la plus sure : ne jamais accepter le HTML du
// presse-papiers ici, seulement le texte brut, insere a la main par l'API
// Selection/Range - meme registre que clearFormatting(), jamais
// document.execCommand (dette deliberement soldee par ce chantier, voir
// CONTEXTE-PROJET_OSM-BDC.md). Un bloc de code (blanc pre-wrap) garde ses
// retours a la ligne tels quels ; un bloc de texte ordinaire les traduit en
// <br>, les vrais paragraphes colles de Word/webs restent un seul bloc,
// choix assume plutot que de tenter une decoupe automatique en plusieurs blocs.
function pasteAsPlainText(e) {
  const cible = e.target.closest && e.target.closest('[contenteditable="true"]');
  if (!cible) return;
  const presse = e.clipboardData || window.clipboardData;
  // fichiers colles (capture d'ecran, PDF copie depuis l'explorateur) : laisses
  // a handleFileDrop (app.js), qui les televerse et les insere
  if (presse && presse.files && presse.files.length) return;
  const texte = presse ? presse.getData('text/plain') : '';
  if (!texte) return;
  e.preventDefault();
  const sel = window.getSelection();
  if (!sel.rangeCount) return;
  const estCode = cible.classList.contains('bt-code');
  // adresse web collee sur un texte selectionne : le texte devient un lien
  if (!estCode && !sel.isCollapsed && /^https?:\/\/\S+$/i.test(texte.trim())) {
    bePushUndo();
    const a = document.createElement('a');
    a.href = texte.trim();
    const range = sel.getRangeAt(0);
    try { range.surroundContents(a); } catch (err) { const f = range.extractContents(); a.appendChild(f); range.insertNode(a); }
    cible.dispatchEvent(new Event('input', { bubbles: true }));
    return;
  }
  // texte Markdown de plusieurs lignes colle dans un bloc de texte : converti en
  // vrais blocs (titres, listes, tableaux...), comme Notion
  const bloc = cible.classList.contains('block-content') && cible.closest('.block');
  const b = bloc && blocks.find(x => x.id === bloc.dataset.id);
  if (b && !estCode && isTextType(b.type) && looksLikeMarkdown(texte)) {
    pasteMarkdownAsBlocks(b, texte).catch(() => insertPlainText(cible, texte));
    return;
  }
  insertPlainText(cible, texte);
}

function insertPlainText(cible, texte) {
  bePushUndo();
  const sel = window.getSelection();
  if (!sel.rangeCount) return;
  const range = sel.getRangeAt(0);
  range.deleteContents();
  let dernier;
  if (cible.classList.contains('bt-code')) {
    dernier = document.createTextNode(texte);
    range.insertNode(dernier);
  } else {
    const frag = document.createDocumentFragment();
    texte.split(/\r\n|\r|\n/).forEach((ligne, i) => {
      if (i > 0) frag.appendChild(document.createElement('br'));
      dernier = document.createTextNode(ligne);
      frag.appendChild(dernier);
    });
    range.insertNode(frag);
  }
  const apres = document.createRange();
  apres.setStartAfter(dernier);
  apres.collapse(true);
  sel.removeAllRanges();
  sel.addRange(apres);
  // Meme chemin que la frappe normale : l'ecouteur 'input' deja en place
  // (wireBlockEvents) recopie le contenu dans le modele et gere le menu /.
  cible.dispatchEvent(new Event('input', { bubbles: true }));
}

// Plusieurs lignes, dont au moins une avec une syntaxe Markdown de bloc
// (titre, liste, case, citation, bloc de code, ligne de tableau).
function looksLikeMarkdown(texte) {
  const lignes = String(texte).split(/\r\n|\r|\n/);
  if (lignes.length < 2) return false;
  return lignes.some(l => /^\s{0,3}(#{1,6}\s|[-*+]\s|\d{1,3}[.)]\s|>\s?|```|\|.*\|\s*$)/.test(l));
}

async function pasteMarkdownAsBlocks(b, texte) {
  const nouveaux = htmlToBlocks(await markdownSourceToHtml(texte));
  if (!nouveaux.length) throw new Error('vide');
  bePushUndo();
  syncLiveBlocksIntoModel();
  const idx = blockIndex(b.id);
  const vide = b.type === 'paragraphe' && !blockLiveContent(b).replace(/<[^>]*>/g, '').trim();
  blocks.splice(vide ? idx : idx + 1, vide ? 1 : 0, ...nouveaux);
  renderBlockList();
  const dernier = nouveaux[nouveaux.length - 1];
  if (isTextType(dernier.type)) focusBlockEnd(dernier.id);
}

// --- Markdown en ligne a la frappe (editeur riche) --------------------------------
// **gras**, *italique* ou _italique_, `code` et ~~barre~~ sont mis en forme des que
// le second delimiteur est tape, comme dans Notion. Un espace insecable de largeur
// nulle (\u200B) place le curseur hors de la mise en forme ; il est retire a
// l'enregistrement (blockLiveContent / syncLiveBlocksIntoModel).
const INLINE_MD_RULES = [
  [/\*\*([^*\s](?:[^*]*[^*\s])?)\*\*$/, 'strong'],
  [/~~([^~\s](?:[^~]*[^~\s])?)~~$/, 'del'],
  [/`([^`]+)`$/, 'code'],
  [/(?:^|[^*\w])\*([^*\s](?:[^*]*[^*\s])?)\*$/, 'em'],
  [/(?:^|[^_\w])_([^_\s](?:[^_]*[^_\s])?)_$/, 'em']
];
function tryInlineMarkdown(e) {
  if (e.inputType !== 'insertText' || !e.data || !/[*~`_]$/.test(e.data)) return;
  const contenu = e.target.closest && e.target.closest('.block-content');
  if (!contenu || contenu.classList.contains('bt-code')) return;
  const sel = window.getSelection();
  if (!sel.rangeCount || !sel.isCollapsed) return;
  const noeud = sel.anchorNode;
  if (!noeud || noeud.nodeType !== 3 || !contenu.contains(noeud)) return;
  if (noeud.parentNode.closest && noeud.parentNode.closest('code')) return;
  const offset = sel.anchorOffset;
  const avant = noeud.textContent.slice(0, offset);
  for (const [re, tag] of INLINE_MD_RULES) {
    const m = re.exec(avant);
    if (!m) continue;
    const fin = offset;
    const ouvre = tag === 'strong' || tag === 'del' ? 2 : 1;
    const debut = fin - m[1].length - 2 * ouvre;
    bePushUndo();
    const el = document.createElement(tag);
    el.textContent = m[1];
    const reste = document.createTextNode('\u200B' + noeud.textContent.slice(fin));
    noeud.textContent = noeud.textContent.slice(0, debut);
    noeud.parentNode.insertBefore(reste, noeud.nextSibling);
    noeud.parentNode.insertBefore(el, reste);
    const r = document.createRange();
    r.setStart(reste, 1);
    r.collapse(true);
    sel.removeAllRanges();
    sel.addRange(r);
    const bloc = contenu.closest('.block');
    const b = bloc && blocks.find(x => x.id === bloc.dataset.id);
    if (b) b.content = contenu.innerHTML.replace(/\u200B/g, '');
    return;
  }
}
document.getElementById('f-contenu').addEventListener('input', tryInlineMarkdown);
document.getElementById('f-contenu').addEventListener('paste', pasteAsPlainText);

// Raccourcis Ctrl+B / Ctrl+I / Ctrl+Z / Ctrl+Shift+Z / Ctrl+Y : deleguees sur
// #f-contenu pour couvrir a la fois un bloc de texte et une cellule de tableau
// sans dupliquer l'ecoute.
document.getElementById('f-contenu').addEventListener('keydown', (e) => {
  if (!(e.ctrlKey || e.metaKey)) return;
  const touche = e.key.toLowerCase();
  if (touche === 'z' && !e.shiftKey) {
    if (beUndoStack.length) { e.preventDefault(); beUndo(); }
    return;
  }
  if ((touche === 'z' && e.shiftKey) || touche === 'y') {
    if (beRedoStack.length) { e.preventDefault(); beRedo(); }
    return;
  }
  if (touche !== 'b' && touche !== 'i') return;
  const cible = e.target.closest && e.target.closest('.block-content, td, th');
  if (!cible || (cible.closest('.block') && cible.closest('.block').dataset.type === 'code')) return;
  e.preventDefault();
  bePushUndo();
  toggleMark(touche === 'b' ? 'strong' : 'em');
});

// --- Glisser-deposer (reordonnancement) --------------------------------------------
function wireDrag(wrapper, b) {
  const handle = wrapper.querySelector('.block-handle');
  handle.addEventListener('mousedown', () => { wrapper.draggable = true; });
  wrapper.addEventListener('dragend', () => {
    wrapper.draggable = false;
    wrapper.classList.remove('drag-over', 'dragging');
  });
  wrapper.addEventListener('dragstart', (e) => {
    dragSourceId = b.id;
    if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
    // Retour visuel immediat sur le bloc souleve (brief 3b, deplacement fluide) :
    // classe posee apres le tour d'evenement courant, sinon le navigateur capture
    // l'image fantome de glisser-depose DEJA attenuee au lieu de l'original.
    setTimeout(() => wrapper.classList.add('dragging'), 0);
  });
  wrapper.addEventListener('dragover', (e) => { e.preventDefault(); wrapper.classList.add('drag-over'); });
  wrapper.addEventListener('dragleave', () => wrapper.classList.remove('drag-over'));
  wrapper.addEventListener('drop', (e) => {
    e.preventDefault();
    wrapper.classList.remove('drag-over');
    if (!dragSourceId || dragSourceId === b.id) return;
    const fromIdx = blockIndex(dragSourceId);
    const toIdx = blockIndex(b.id);
    dragSourceId = null;
    if (fromIdx < 0 || toIdx < 0) return;
    bePushUndo();
    syncLiveBlocksIntoModel();
    const [moved] = blocks.splice(fromIdx, 1);
    blocks.splice(blockIndex(b.id) + (fromIdx < toIdx ? 1 : 0), 0, moved);
    renderBlockList();
  });
}

// --- Cablage des blocs rendus -------------------------------------------------------
function wireBlockEvents() {
  document.querySelectorAll('#f-contenu .block').forEach(wrapper => {
    const id = wrapper.dataset.id;
    const b = blocks.find(x => x.id === id);
    if (!b) return;
    wireDrag(wrapper, b);
    wrapper.querySelector('.block-del').addEventListener('click', () => {
      bePushUndo();
      if (blocks.length <= 1) {
        b.type = 'paragraphe'; b.content = ''; b.data = {};
        renderBlockList();
        return;
      }
      syncLiveBlocksIntoModel(b.id);
      const idx = blockIndex(b.id);
      blocks.splice(idx, 1);
      renderBlockList();
      const voisin = blocks[Math.max(0, idx - 1)];
      if (voisin && isTextType(voisin.type)) focusBlockEnd(voisin.id);
    });

    const contenu = wrapper.querySelector(':scope > .block-body > .block-content');
    if (contenu) {
      contenu.addEventListener('input', () => {
        const now = Date.now();
        if (now - beLastTypingPushAt > 900) {
          // Capture l'etat juste avant cette rafale de frappe (b.content porte
          // encore la valeur precedente).
          const snapAvant = JSON.stringify(blocks.map(x => ({
            id: x.id, type: x.type, content: x.content,
            data: x.data ? JSON.parse(JSON.stringify(x.data)) : {}
          })));
          bePushUndo(snapAvant);
          beLastTypingPushAt = now;
        }
        // un bloc vide par effacement garde souvent un <br> : on le vide vraiment
        // pour que son aide (data-placeholder, :empty) reapparaisse
        if (!contenu.textContent.replace(/\u200B/g, '') && !contenu.querySelector('img, input') && contenu.innerHTML) contenu.innerHTML = '';
        b.content = contenu.innerHTML;   // filet de securite, voir syncLiveBlocksIntoModel()
        const texte = contenu.textContent;
        if (b.type === 'paragraphe' && tryBlockMarkdownShortcut(b, contenu, texte)) return;
        if (texte.startsWith('/')) showSlash(b, contenu, texte.slice(1));
        else closeSlash();
        if (typeof updateWordCount === 'function') updateWordCount();
      });
      contenu.addEventListener('keydown', (e) => {
        // priorite au menu d'autocompletion [[ (chantier 2, acBox global) s'il est ouvert :
        // sinon Entree/Echap seraient traites deux fois (ici et dans wireLinkAutocomplete,
        // qui ecoute en delegation sur #f-contenu) et desynchroniseraient l'un des deux.
        if (typeof acBox !== 'undefined' && acBox) return;
        if (slashBox && (e.key === 'Escape')) { closeSlash(); return; }
        if (slashBox && e.key === 'Enter') {
          e.preventDefault();
          const premier = slashBox.querySelector('[data-slash-type]');
          if (premier) applySlashChoice(b, premier.dataset.slashType);
          return;
        }
        if (e.key === 'Enter' && !e.shiftKey && b.type !== 'code') {
          if (isTextType(b.type) && (b.type === 'liste-puce' || b.type === 'liste-num') && contenu.textContent.trim() === '') {
            e.preventDefault();
            bePushUndo();
            syncLiveBlocksIntoModel(b.id);
            b.type = 'paragraphe';
            renderBlockList();
            focusBlockStart(b.id);
            return;
          }
          e.preventDefault();
          splitBlockAtCaret(b, contenu);
        } else if (e.key === 'Backspace' && isCaretAtStart(contenu)) {
          e.preventDefault();
          mergeWithPrevious(b, contenu);
        } else if (e.key === 'ArrowUp' && isCaretAtStart(contenu)) {
          const idx = blockIndex(b.id);
          const prev = blocks[idx - 1];
          if (prev && isTextType(prev.type)) { e.preventDefault(); focusBlockEnd(prev.id); }
        } else if (e.key === 'ArrowDown' && isCaretAtEnd(contenu)) {
          const idx = blockIndex(b.id);
          const suivant = blocks[idx + 1];
          if (suivant && isTextType(suivant.type)) { e.preventDefault(); focusBlockStart(suivant.id); }
        }
      });
    }

    if (b.type === 'taches') {
      const syncTasks = () => {
        b.data.items = taskLiveItems(b);
        if (typeof updateWordCount === 'function') updateWordCount();
      };
      wrapper.querySelectorAll('.block-task-row').forEach((row, idx) => {
        const cb = row.querySelector('input[type="checkbox"]');
        const txt = row.querySelector('.block-task-text');
        const del = row.querySelector('.block-task-del');
        if (cb) cb.addEventListener('change', () => {
          bePushUndo();
          row.classList.toggle('done', cb.checked);
          syncTasks();
        });
        if (txt) {
          txt.addEventListener('input', syncTasks);
          txt.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              bePushUndo();
              syncLiveBlocksIntoModel();
              b.data.items = taskLiveItems(b);
              b.data.items.splice(idx + 1, 0, { checked: false, text: '' });
              renderBlockList();
              const rows = document.querySelectorAll('.block[data-id="' + b.id + '"] .block-task-text');
              if (rows[idx + 1]) rows[idx + 1].focus();
            } else if (e.key === 'Backspace' && txt.textContent === '' && b.data.items.length > 1) {
              e.preventDefault();
              bePushUndo();
              syncLiveBlocksIntoModel();
              b.data.items = taskLiveItems(b);
              b.data.items.splice(idx, 1);
              renderBlockList();
              const rows = document.querySelectorAll('.block[data-id="' + b.id + '"] .block-task-text');
              if (rows[Math.max(0, idx - 1)]) rows[Math.max(0, idx - 1)].focus();
            }
          });
        }
        if (del) del.addEventListener('click', () => {
          bePushUndo();
          syncLiveBlocksIntoModel();
          b.data.items = taskLiveItems(b);
          if (b.data.items.length > 1) b.data.items.splice(idx, 1);
          else b.data.items = [{ checked: false, text: '' }];
          renderBlockList();
        });
      });
      const addBtn = wrapper.querySelector('[data-task-add]');
      if (addBtn) addBtn.addEventListener('click', () => {
        bePushUndo();
        syncLiveBlocksIntoModel();
        b.data.items = taskLiveItems(b);
        b.data.items.push({ checked: false, text: '' });
        renderBlockList();
        const rows = document.querySelectorAll('.block[data-id="' + b.id + '"] .block-task-text');
        if (rows.length) rows[rows.length - 1].focus();
      });
    }

    if (b.type === 'depliable') {
      const titreEl = wrapper.querySelector('.block-depliable-title');
      const corpsEl = wrapper.querySelector('.block-depliable-body');
      const syncDep = () => {
        if (titreEl) b.data.title = titreEl.textContent;
        if (corpsEl) b.data.body = corpsEl.innerHTML;
        if (typeof updateWordCount === 'function') updateWordCount();
      };
      if (titreEl) {
        titreEl.addEventListener('input', syncDep);
        titreEl.addEventListener('keydown', (e) => {
          if (e.key === 'Enter') { e.preventDefault(); if (corpsEl) corpsEl.focus(); }
        });
      }
      if (corpsEl) corpsEl.addEventListener('input', syncDep);
    }

    if (b.type === 'image') {
      wrapper.querySelectorAll('[data-imgsize]').forEach(btn => {
        btn.addEventListener('click', () => {
          bePushUndo();
          syncLiveBlocksIntoModel();
          b.data.width = parseInt(btn.dataset.imgsize, 10);
          renderBlockList();
        });
      });
      wrapper.querySelectorAll('[data-imgalign]').forEach(btn => {
        btn.addEventListener('click', () => {
          bePushUndo();
          syncLiveBlocksIntoModel();
          b.data.align = btn.dataset.imgalign;
          renderBlockList();
        });
      });
      // Legende : texte simple, jamais de renderBlockList() a la frappe (memes
      // raisons que les blocs de texte ordinaires - detruirait le focus/curseur).
      const legende = wrapper.querySelector('.block-image-caption');
      if (legende) {
        legende.addEventListener('input', () => { b.data.caption = legende.textContent; });
        legende.addEventListener('keydown', (e) => { if (e.key === 'Enter') e.preventDefault(); });
      }
    }

    if (b.type === 'tableau') {
      const syncRows = () => { syncLiveBlocksIntoModel(b.id); b.data.rows = tableLiveRows(b); };
      wrapper.querySelector('[data-trow]').addEventListener('click', () => {
        bePushUndo();
        syncRows();
        const cols = (b.data.rows[0] || ['']).length;
        b.data.rows.push(new Array(cols).fill(''));
        renderBlockList();
      });
      wrapper.querySelector('[data-tcol]').addEventListener('click', () => {
        bePushUndo();
        syncRows();
        b.data.rows.forEach(r => r.push(''));
        renderBlockList();
      });
      wrapper.querySelector('[data-trowdel]').addEventListener('click', () => {
        bePushUndo();
        syncRows();
        if (b.data.rows.length > 1) b.data.rows.pop();
        renderBlockList();
      });
      wrapper.querySelector('[data-tcoldel]').addEventListener('click', () => {
        bePushUndo();
        syncRows();
        if ((b.data.rows[0] || []).length > 1) b.data.rows.forEach(r => r.pop());
        renderBlockList();
      });
      wrapper.querySelector('[data-thead]').addEventListener('click', () => {
        bePushUndo();
        syncRows();
        b.data.header = !b.data.header;
        renderBlockList();
      });
    }
  });
}

// --- API publique --------------------------------------------------------------
function currentFocusedBlockId() {
  const actif = document.activeElement;
  const bloc = actif && actif.closest ? actif.closest('.block') : null;
  return bloc ? bloc.dataset.id : null;
}

var BlockEditor = {
  mount(html) {
    closeSlash(); closeInlineBar();
    blocks = htmlToBlocks(html);
    if (!blocks.length) blocks = [newBlock('paragraphe', '')];
    beResetHistory();
    renderBlockList();
  },
  getHtml() { return blocksToHtml(blocks); },
  isEmpty() {
    if (blocks.length !== 1) return false;
    const b = blocks[0];
    if (!isTextType(b.type)) return false;
    return !blockLiveContent(b).replace(/<[^>]*>/g, '').trim();
  },
  focus() { if (blocks[0]) focusBlockStart(blocks[0].id); },
  undo() { beUndo(); },
  redo() { beRedo(); },
  // Fichier non image (PDF, bureautique...) : un paragraphe ne contenant que le
  // lien. A la lecture, un PDF seul sur sa ligne s'affiche avec son apercu
  // integre (decoratePdfEmbeds, app.js) ; tout autre fichier reste un lien.
  insertFileBlock(url, name) {
    bePushUndo();
    syncLiveBlocksIntoModel();
    const lien = '<a href="' + esc(url) + '">' + esc(name || 'Fichier') + '</a>';
    const nb = newBlock('paragraphe', lien);
    const idFocus = currentFocusedBlockId();
    const ref = idFocus && blocks.find(x => x.id === idFocus);
    if (ref && isTextType(ref.type) && !blockLiveContent(ref).replace(/<[^>]*>/g, '').trim() && ref.type === 'paragraphe') {
      ref.content = lien;
    } else if (ref) insertBlockAfter(ref, nb); else blocks.push(nb);
    renderBlockList();
  },
  insertImageBlock(url, name) {
    bePushUndo();
    syncLiveBlocksIntoModel();
    const nb = newBlock('image', '', { src: url, alt: name || '', width: 100, align: '', caption: '' });
    const idFocus = currentFocusedBlockId();
    const ref = idFocus && blocks.find(x => x.id === idFocus);
    if (ref) insertBlockAfter(ref, nb); else blocks.push(nb);
    renderBlockList();
  }
};
document.getElementById('btn-be-add-end').addEventListener('click', () => {
  bePushUndo();
  syncLiveBlocksIntoModel();
  const nb = newBlock('paragraphe', '');
  blocks.push(nb);
  renderBlockList();
  focusBlockStart(nb.id);
});

// --- Barre d'outils permanente de l'editeur HTML (#be-toolbar) ----------------
// Boutons simples : mousedown + preventDefault, comme le menu / et la mini-barre
// flottante, pour que le focus ne quitte jamais le bloc en cours d'edition.
document.getElementById('be-undo').addEventListener('mousedown', (e) => { e.preventDefault(); beUndo(); });
document.getElementById('be-redo').addEventListener('mousedown', (e) => { e.preventDefault(); beRedo(); });
document.getElementById('be-bold').addEventListener('mousedown', (e) => { e.preventDefault(); bePushUndo(); toggleMark('strong'); });
document.getElementById('be-italic').addEventListener('mousedown', (e) => { e.preventDefault(); bePushUndo(); toggleMark('em'); });
document.getElementById('be-underline').addEventListener('mousedown', (e) => { e.preventDefault(); bePushUndo(); toggleMark('u'); });
document.getElementById('be-code').addEventListener('mousedown', (e) => { e.preventDefault(); bePushUndo(); toggleMark('code'); });
document.getElementById('be-link').addEventListener('mousedown', (e) => { e.preventDefault(); bePushUndo(); makeLink(); });
document.getElementById('be-clear').addEventListener('mousedown', (e) => { e.preventDefault(); bePushUndo(); clearFormatting(); });
document.getElementById('be-insert-image').addEventListener('mousedown', (e) => {
  e.preventDefault();
  applySlashChoice(resolveTargetBlock(currentFocusedBlockId()), 'image');
});
document.getElementById('be-insert-table').addEventListener('mousedown', (e) => {
  e.preventDefault();
  applySlashChoice(resolveTargetBlock(currentFocusedBlockId()), 'tableau');
});
document.getElementById('be-insert-sep').addEventListener('mousedown', (e) => {
  e.preventDefault();
  applySlashChoice(resolveTargetBlock(currentFocusedBlockId()), 'separateur');
});

// <select>/<input type=color> : le focus quitte forcement le bloc pour ces controles
// natifs (impossible d'y faire preventDefault sur mousedown sans casser leur propre
// ouverture) — on agit au 'change', en s'appuyant sur lastFocusedBlockId /
// lastSelectionRange retenus plus haut.
document.getElementById('be-type').addEventListener('change', function () {
  applySlashChoice(resolveTargetBlock(lastFocusedBlockId), this.value);
});
document.getElementById('be-font').addEventListener('change', function () {
  if (this.value) applyInlineStyle('fontFamily', this.value);
  this.value = '';
});
document.getElementById('be-size').addEventListener('change', function () {
  if (this.value) applyInlineStyle('fontSize', this.value);
  this.value = '';
});
document.getElementById('be-color').addEventListener('change', function () { applyInlineStyle('color', this.value); });
document.getElementById('be-highlight').addEventListener('change', function () { applyInlineStyle('backgroundColor', this.value); });

// --- Import Markdown ----------------------------------------------------------
// Les images et PDF selectionnes en meme temps que les .md sont envoyes avec
// eux : le serveur les rattache aux articles qui les citent et corrige les
// liens (ex. un dossier exporte d'Obsidian, de Joplin ou de GitHub).
document.getElementById('md-files').addEventListener('change', (e) => {
  const files = Array.from(e.target.files || []);
  e.target.value = '';
  if (files.length) importMarkdownFiles(files);
});

async function importMarkdownFiles(files) {
  const mds = files.filter(f => /\.(md|markdown|txt)$/i.test(f.name));
  const autres = files.filter(f => !mds.includes(f));
  if (!mds.length) { alert('Sélectionnez au moins un fichier Markdown (.md), avec ses images ou PDF si besoin.'); return; }
  const tropGros = autres.filter(f => f.size > 5 * 1024 * 1024);
  const assetsOk = autres.filter(f => f.size <= 5 * 1024 * 1024);
  const total = assetsOk.reduce((n, f) => n + f.size, 0);
  if (total > 20 * 1024 * 1024) {
    alert('Trop de fichiers joints en une fois (20 Mo maximum au total) : importez en plusieurs fois.');
    return;
  }
  try {
    const payload = {
      categoryId: typeof currentFilter.catId === 'number' ? currentFilter.catId : null,
      files: await Promise.all(mds.map(f => f.text().then(content => ({ name: f.name, content })))),
      assets: await Promise.all(assetsOk.map(f => readFileAsDataURL(f).then(dataBase64 => ({ name: f.name, dataBase64 }))))
    };
    const out = await api('/api/articles/import-markdown', { method: 'POST', body: JSON.stringify(payload) });
    const nbFichiers = out.created.reduce((n, c) => n + (c.fichiers || 0), 0);
    let msg = out.created.length + ' article(s) créé(s) en brouillon' +
      (payload.categoryId ? ' dans « ' + catPath(payload.categoryId) + ' »' : '') + '.';
    if (nbFichiers) msg += '\n' + nbFichiers + ' image(s) ou fichier(s) rattaché(s) aux articles.';
    if ((out.fichiersNonCites || []).length) {
      msg += '\nNon cités dans les articles, donc non importés : ' + out.fichiersNonCites.join(', ') + '.';
    }
    const ignores = tropGros.map(f => f.name).concat(out.fichiersIgnores || []);
    if (ignores.length) msg += '\nIgnorés (plus de 5 Mo) : ' + ignores.join(', ') + '.';
    alert(msg);
    await loadAll();
  } catch (err) { alert(err.message); }
}

// Choix d'un article cible pour un lien interne : la reference suffit, le libelle
// affiche est resolu a l'affichage (donc toujours a jour). Seul appelant restant :
// le bouton "Lien interne" de la barre Markdown ci-dessous ; en HTML, l'autocompletion
// des [[ (chantier 2) couvre le meme besoin sans prompt().
function promptInternalRef() {
  const liste = ARTICLES.slice()
    .sort((a, b) => a.ref.localeCompare(b.ref))
    .map(a => a.ref + ' - ' + a.titre).join('\n');
  const saisie = prompt('Référence de l’article à lier (par exemple ART-0007) :\n\n' + liste, 'ART-');
  if (!saisie) return null;
  const m = /(ART-\d{1,6})/i.exec(saisie);
  if (!m) { alert('Référence invalide : le format attendu est ART-0007'); return null; }
  const ref = m[1].toUpperCase();
  if (!ARTICLES.some(a => a.ref === ref)) {
    if (!confirm(ref + ' ne correspond à aucun article accessible. Insérer quand même le lien ?')) return null;
  }
  return ref;
}

// --- Barre d'outils Markdown --------------------------------------------------------
// Insere la syntaxe autour de la selection (ou un exemple si rien n'est selectionne).
function mdInsert(avant, apres, exemple, pleineLigne) {
  const zone = document.getElementById('f-contenu-md');
  const debut = zone.selectionStart;
  const fin = zone.selectionEnd;
  const selection = zone.value.slice(debut, fin) || exemple || '';
  let texte = avant + selection + (apres || '');
  let insereA = debut;
  if (pleineLigne) {
    // remonter au debut de la ligne courante
    const debutLigne = zone.value.lastIndexOf('\n', debut - 1) + 1;
    insereA = debutLigne;
    const ligne = zone.value.slice(debutLigne, fin);
    texte = avant + (selection || ligne || exemple || '');
    zone.value = zone.value.slice(0, debutLigne) + texte + zone.value.slice(fin);
  } else {
    zone.value = zone.value.slice(0, debut) + texte + zone.value.slice(fin);
  }
  const positionFinale = insereA + texte.length;
  zone.focus();
  zone.selectionStart = zone.selectionEnd = positionFinale;
  schedulePreview();
}

function mdBlock(texte) {
  const zone = document.getElementById('f-contenu-md');
  const pos = zone.selectionStart;
  const avant = zone.value.slice(0, pos);
  const prefixe = (avant && !avant.endsWith('\n\n')) ? (avant.endsWith('\n') ? '\n' : '\n\n') : '';
  zone.value = avant + prefixe + texte + '\n' + zone.value.slice(pos);
  zone.focus();
  zone.selectionStart = zone.selectionEnd = pos + prefixe.length + texte.length + 1;
  schedulePreview();
}

document.getElementById('md-toolbar').addEventListener('click', (e) => {
  const btn = e.target.closest('button');
  if (!btn || !btn.dataset.md) return;
  e.preventDefault();
  switch (btn.dataset.md) {
    case 'titre1': mdInsert('# ', '', 'Titre', true); break;
    case 'titre2': mdInsert('## ', '', 'Section', true); break;
    case 'titre3': mdInsert('### ', '', 'Sous-section', true); break;
    case 'gras': mdInsert('**', '**', 'texte en gras'); break;
    case 'italique': mdInsert('*', '*', 'texte en italique'); break;
    case 'barre': mdInsert('~~', '~~', 'texte barré'); break;
    case 'codeligne': mdInsert('`', '`', 'commande'); break;
    case 'liste': mdBlock('- Premier élément\n- Deuxième élément'); break;
    case 'listenum': mdBlock('1. Première étape\n2. Deuxième étape'); break;
    case 'taches': mdBlock('- [ ] À faire\n- [x] Fait'); break;
    case 'citation': mdInsert('> ', '', 'Citation', true); break;
    case 'bloccode': mdBlock('```bash\ncommande à exécuter\n```'); break;
    case 'depliable': mdBlock('<details>\n<summary>Titre de la section</summary>\n\nContenu masqué ici.\n\n</details>'); break;
    case 'separateur': mdBlock('---'); break;
    case 'lien': {
      const url = prompt('Adresse du lien (https://...) :', 'https://');
      if (url) mdInsert('[', '](' + url + ')', 'texte du lien');
      break;
    }
    case 'lieninterne': {
      const ref = promptInternalRef();
      if (ref) mdInsert('[[' + ref + ']]', '', '');
      break;
    }
    case 'tableau': {
      const saisie = prompt('Taille du tableau, au format colonnes x lignes :', '3x3');
      if (!saisie) break;
      const m = /^(\d{1,2})\s*[x*]\s*(\d{1,2})$/i.exec(saisie.trim());
      if (!m) { alert('Format attendu : 3x4 (3 colonnes, 4 lignes)'); break; }
      const cols = Math.min(Math.max(parseInt(m[1], 10), 1), 12);
      const lignes = Math.min(Math.max(parseInt(m[2], 10), 1), 50);
      const entete = '| ' + Array.from({ length: cols }, (_, i) => 'Colonne ' + (i + 1)).join(' | ') + ' |';
      const sep = '|' + ' --- |'.repeat(cols);
      const corps = Array.from({ length: Math.max(lignes - 1, 1) },
        () => '|' + '   |'.repeat(cols)).join('\n');
      mdBlock(entete + '\n' + sep + '\n' + corps);
      break;
    }
  }
});

// Aide Markdown : mémo repliable
document.getElementById('btn-md-help').addEventListener('click', () => {
  const aide = document.getElementById('md-help');
  aide.style.display = aide.style.display === 'none' ? '' : 'none';
});
document.getElementById('btn-md-help-close').addEventListener('click', () => {
  document.getElementById('md-help').style.display = 'none';
});

// --- Confort d'ecriture de l'editeur Markdown (facon Obsidian) -------------------
// Le <textarea> reste un simple champ texte ; ces aides ne font qu'inserer de la
// syntaxe Markdown standard :
// - Ctrl+B / Ctrl+I : gras / italique autour de la selection ;
// - Entree dans une liste (puces, numeros, taches) ou une citation : la ligne
//   suivante reprend le meme debut ; Entree sur un element vide sort de la liste ;
// - Tab / Maj+Tab : indente / desindente les lignes selectionnees (listes imbriquees) ;
// - taper * _ ` ~ ( [ ou " sur une selection l'entoure au lieu de la remplacer ;
// - coller une adresse web sur une selection en fait un lien [texte](adresse).
// Chaque modification passe par mdEdit(), qui garde l'annulation native (Ctrl+Z)
// du navigateur quand il la propose (insertText), sinon setRangeText.
function mdEdit(zone, debut, fin, texte, selDebut, selFin) {
  zone.focus();
  zone.setSelectionRange(debut, fin);
  let ok = false;
  try { ok = document.execCommand && document.execCommand('insertText', false, texte); } catch (e) { ok = false; }
  if (!ok || zone.value.slice(debut, debut + texte.length) !== texte) {
    zone.setRangeText(texte, debut, fin, 'end');
  }
  const a = selDebut === undefined ? debut + texte.length : selDebut;
  zone.setSelectionRange(a, selFin === undefined ? a : selFin);
  zone.dispatchEvent(new Event('input', { bubbles: true }));
}

function mdWrapSelection(zone, avant, apres) {
  const d = zone.selectionStart, f = zone.selectionEnd;
  const sel = zone.value.slice(d, f);
  // deja entoure : on retire (meme comportement que le bouton Gras de l'editeur riche)
  if (sel && zone.value.slice(d - avant.length, d) === avant && zone.value.slice(f, f + apres.length) === apres) {
    mdEdit(zone, d - avant.length, f + apres.length, sel, d - avant.length, f - avant.length);
    return;
  }
  mdEdit(zone, d, f, avant + sel + apres, d + avant.length, d + avant.length + sel.length);
}

// Vrai si la position est a l'interieur d'un bloc de code ``` (aucune aide de liste la-dedans)
function mdInsideCodeFence(texte, pos) {
  const avant = texte.slice(0, pos).split('\n');
  avant.pop();
  return avant.filter(l => /^\s*```/.test(l)).length % 2 === 1;
}

const MD_LIST_LINE_RE = /^(\s*)(?:([-*+])|(\d{1,9})([.)]))(\s+)(\[[ xX]\]\s+)?/;
const MD_QUOTE_LINE_RE = /^(\s*(?:>\s?)+)/;

function mdContinueLine(zone) {
  const pos = zone.selectionStart;
  if (pos !== zone.selectionEnd || mdInsideCodeFence(zone.value, pos)) return false;
  const debutLigne = zone.value.lastIndexOf('\n', pos - 1) + 1;
  const ligne = zone.value.slice(debutLigne, pos);
  let m = MD_LIST_LINE_RE.exec(ligne);
  let prefixe = null;
  if (m) {
    const [tout, indent, puce, num, delim, espace, tache] = m;
    if (ligne.slice(tout.length).trim() === '' && zone.value.slice(pos).split('\n')[0].trim() === '') {
      // element vide : on sort de la liste (ou on remonte d'un niveau si imbrique)
      if (indent.length) {
        const retire = Math.min(indent.length, 4);
        mdEdit(zone, debutLigne, debutLigne + retire, '', pos - retire);
      } else {
        mdEdit(zone, debutLigne, pos, '');
      }
      return true;
    }
    prefixe = indent + (puce || (parseInt(num, 10) + 1) + delim) + espace + (tache ? '[ ] ' : '');
  } else if ((m = MD_QUOTE_LINE_RE.exec(ligne))) {
    if (ligne.slice(m[1].length).trim() === '') { mdEdit(zone, debutLigne, pos, ''); return true; }
    prefixe = m[1].endsWith(' ') ? m[1] : m[1] + ' ';
  }
  if (prefixe === null) return false;
  mdEdit(zone, pos, pos, '\n' + prefixe);
  if (m && m[3]) mdRenumberFrom(zone, pos + 1);
  return true;
}

// Apres l'ajout d'un element numerote, decale les numeros des elements suivants
// de la meme liste (meme indentation), comme Obsidian.
function mdRenumberFrom(zone, posLigne) {
  const texte = zone.value;
  const lignes = texte.slice(posLigne).split('\n');
  const premier = MD_LIST_LINE_RE.exec(lignes[0]);
  if (!premier || !premier[3]) return;
  let attendu = parseInt(premier[3], 10) + 1;
  let offset = posLigne + lignes[0].length + 1;
  const modifs = [];
  for (let i = 1; i < lignes.length; i++) {
    const m = MD_LIST_LINE_RE.exec(lignes[i]);
    if (!m) {
      if (/^\s+\S/.test(lignes[i])) { offset += lignes[i].length + 1; continue; } // contenu imbrique
      break;
    }
    if (m[1].length > premier[1].length) { offset += lignes[i].length + 1; continue; }
    if (m[1].length < premier[1].length || !m[3]) break;
    if (parseInt(m[3], 10) !== attendu) modifs.push([offset + m[1].length, m[3].length, String(attendu)]);
    attendu++;
    offset += lignes[i].length + 1;
  }
  if (!modifs.length) return;
  const curseur = zone.selectionStart;
  let nouveau = texte, decalage = 0;
  modifs.forEach(([o, l, n]) => {
    nouveau = nouveau.slice(0, o + decalage) + n + nouveau.slice(o + decalage + l);
    decalage += n.length - l;
  });
  const debut = modifs[0][0];
  const fin = modifs[modifs.length - 1][0] + modifs[modifs.length - 1][1];
  mdEdit(zone, debut, fin, nouveau.slice(debut, fin + decalage), curseur);
}

function mdIndentLines(zone, retirer) {
  const d = zone.selectionStart, f = zone.selectionEnd;
  const debut = zone.value.lastIndexOf('\n', d - 1) + 1;
  let fin = zone.value.indexOf('\n', f > d && zone.value[f - 1] === '\n' ? f - 1 : f);
  if (fin === -1) fin = zone.value.length;
  const lignes = zone.value.slice(debut, fin).split('\n');
  let premierDelta = 0, total = 0;
  const nouvelles = lignes.map((l, i) => {
    let delta;
    if (retirer) {
      const n = Math.min(4, (/^ */.exec(l) || [''])[0].length) || (l.startsWith('\t') ? 1 : 0);
      delta = -n;
      l = l.slice(n);
    } else { delta = 4; l = '    ' + l; }
    if (i === 0) premierDelta = delta;
    total += delta;
    return l;
  });
  const selDebut = Math.max(debut, d + premierDelta);
  mdEdit(zone, debut, fin, nouvelles.join('\n'), selDebut, d === f ? selDebut : f + total);
}

const MD_WRAP_KEYS = { '*': '*', '_': '_', '`': '`', '~': '~', '(': ')', '[': ']', '"': '"' };

(function wireMarkdownEditing() {
  const zone = document.getElementById('f-contenu-md');
  if (!zone) return;
  zone.addEventListener('keydown', (e) => {
    if (e.defaultPrevented || e.isComposing || (typeof acBox !== 'undefined' && acBox)) return;
    const ctrl = e.ctrlKey || e.metaKey;
    const touche = e.key.toLowerCase();
    if (ctrl && !e.altKey && !e.shiftKey && (touche === 'b' || touche === 'i')) {
      e.preventDefault();
      if (touche === 'b') mdWrapSelection(zone, '**', '**');
      else mdWrapSelection(zone, '*', '*');
      return;
    }
    if (ctrl || e.altKey) return;
    if (e.key === 'Enter' && !e.shiftKey) {
      if (mdContinueLine(zone)) e.preventDefault();
      return;
    }
    if (e.key === 'Tab') {
      const d = zone.selectionStart, f = zone.selectionEnd;
      const debutLigne = zone.value.lastIndexOf('\n', d - 1) + 1;
      const ligne = zone.value.slice(debutLigne, zone.value.indexOf('\n', d) === -1 ? undefined : zone.value.indexOf('\n', d));
      const multi = zone.value.slice(d, f).includes('\n');
      if (e.shiftKey || multi || MD_LIST_LINE_RE.test(ligne) || MD_QUOTE_LINE_RE.test(ligne)) {
        e.preventDefault();
        mdIndentLines(zone, e.shiftKey);
      } else if (mdInsideCodeFence(zone.value, d)) {
        e.preventDefault();
        mdEdit(zone, d, f, '    ');
      }
      // ailleurs, Tab garde son role habituel (passer au champ suivant)
      return;
    }
    const fermant = MD_WRAP_KEYS[e.key];
    if (fermant && zone.selectionStart !== zone.selectionEnd) {
      e.preventDefault();
      mdWrapSelection(zone, e.key, fermant);
    }
  });
  zone.addEventListener('paste', (e) => {
    const presse = e.clipboardData;
    if (!presse || (presse.files && presse.files.length)) return;
    const texte = (presse.getData('text/plain') || '').trim();
    if (zone.selectionStart === zone.selectionEnd || !/^https?:\/\/\S+$/i.test(texte)) return;
    e.preventDefault();
    const d = zone.selectionStart, f = zone.selectionEnd;
    const sel = zone.value.slice(d, f);
    mdEdit(zone, d, f, '[' + sel + '](' + texte + ')');
  });
})();
