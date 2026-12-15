// OSM-BDC - Arborescence de la barre laterale.
//
// Un seul arbre pour tout l'outil : les categories ET leur contenu (articles,
// documents), visible depuis le Sommaire comme depuis les pages. Il remplace
// l'ancienne liste de categories seule et le second arbre du Sommaire, qui
// montraient deux vues differentes de la meme chose.
//
// La gestion se fait dans l'arbre lui-meme : creer une categorie ou une
// sous-categorie (saisie en ligne), renommer (double-clic ou F2), deplacer par
// glisser-deposer (articles, documents ET categories), menu contextuel (clic
// droit ou bouton "Plus d'actions"). La page ouverte est surlignee et sa branche
// depliee automatiquement.
//
// Aucune route serveur ajoutee : tout passe par les routes existantes
// (PUT/POST/DELETE /api/categories, PUT /api/articles/:id, PUT /api/documents/:id),
// qui appliquent deja le controle d'acces et refusent les cycles de categories.
//
// Charge AVANT app.js : les globales d'app.js (ARTICLES, CATEGORIES, api(),
// esc()...) ne sont utilisees qu'a l'appel, jamais au chargement.

'use strict';

// --- Etat ----------------------------------------------------------------------
const TREE_OPEN_KEY = 'osm-bdc.tree.open';
let treeOpen = null;          // Set des cles de branches ouvertes (id de categorie ou '__none__')
let treeFilterText = '';      // filtre de saisie au-dessus de l'arbre
let treeDrag = null;          // { type: 'cat'|'art'|'doc', id }
let treeRename = null;        // { type, id } : ligne en cours de renommage
let treeCreate = null;        // { parentId } : saisie d'une nouvelle categorie (null = racine)
let treeMoveCtx = null;       // { type, id } : fenetre "Deplacer vers..."
let treeScrollToActive = false;

function treeLoadOpen() {
  if (treeOpen) return;
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(TREE_OPEN_KEY) || 'null'); } catch (e) { saved = null; }
  if (Array.isArray(saved)) {
    treeOpen = new Set(saved.map(k => (k === '__none__' ? k : Number(k))));
  } else {
    // Premier passage : seules les categories racines sont depliees, pour voir
    // d'un coup d'oeil le premier niveau sans derouler toute la base.
    treeOpen = new Set(childrenOf(null).map(c => c.id));
  }
}
function treeSaveOpen() {
  try { localStorage.setItem(TREE_OPEN_KEY, JSON.stringify([...treeOpen])); } catch (e) { /* stockage indisponible */ }
}
function treeIsOpen(key) { treeLoadOpen(); return treeOpen.has(key); }
function treeSetOpen(key, open) {
  treeLoadOpen();
  if (open) treeOpen.add(key); else treeOpen.delete(key);
  treeSaveOpen();
}

// Compatibilite : nom historique utilise par les tests et le reste du code.
function toggleBranch(id) { treeSetOpen(id, !treeIsOpen(id)); renderSidebar(); }

// --- Icones (SVG trace en currentColor, conventions §2.1 : pas d'emoji) -------
function chevronSvg() {
  return '<svg class="tree-chevron" width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">' +
    '<path d="M3 2l4 3-4 3" fill="none" stroke="currentColor" stroke-width="1.6" ' +
    'stroke-linecap="round" stroke-linejoin="round"/></svg>';
}
const TREE_ICONS = {
  folder: '<path d="M1.5 4.5a1 1 0 0 1 1-1h3.2l1.3 1.5h6.5a1 1 0 0 1 1 1v6.5a1 1 0 0 1-1 1h-11a1 1 0 0 1-1-1z"/>',
  page: '<path d="M4 1.5h5.5L13 5v9.5H4z"/><path d="M9.5 1.5V5H13"/><path d="M6 8h5M6 10.5h5"/>',
  doc: '<path d="M4 1.5h5.5L13 5v9.5H4z"/><path d="M9.5 1.5V5H13"/><path d="M6.5 11.5l1.5-3 1.5 3M7 10.5h2"/>',
  all: '<rect x="2" y="2" width="5" height="5" rx="1"/><rect x="9" y="2" width="5" height="5" rx="1"/>' +
       '<rect x="2" y="9" width="5" height="5" rx="1"/><rect x="9" y="9" width="5" height="5" rx="1"/>',
  pin: '<path d="M6 1.5h4l-.5 4 2.5 2.5H4l2.5-2.5z"/><path d="M8 8v6"/>',
  none: '<rect x="2" y="3" width="12" height="10" rx="1.5" stroke-dasharray="2 1.6"/>',
  plus: '<path d="M8 3v10M3 8h10"/>',
  more: '<circle cx="3.5" cy="8" r="1"/><circle cx="8" cy="8" r="1"/><circle cx="12.5" cy="8" r="1"/>',
  newfolder: '<path d="M1.5 4.5a1 1 0 0 1 1-1h3.2l1.3 1.5h6.5a1 1 0 0 1 1 1v6.5a1 1 0 0 1-1 1h-11a1 1 0 0 1-1-1z"/><path d="M8 7.5v4M6 9.5h4"/>',
  collapse: '<path d="M4 6l4-3 4 3M4 13l4-3 4 3"/>'
};
function treeIcon(name, cls) {
  return '<svg class="tree-icon ' + (cls || '') + '" width="15" height="15" viewBox="0 0 16 16" fill="none" ' +
    'stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    TREE_ICONS[name] + '</svg>';
}

// --- Donnees -------------------------------------------------------------------
function treeArticlesIn(catId) {
  return ARTICLES.filter(a => (a.categoryId || null) === catId)
    .sort((a, b) => (b.epingle ? 1 : 0) - (a.epingle ? 1 : 0) || a.titre.localeCompare(b.titre, 'fr'));
}
function treeDocsIn(catId) {
  return DOCUMENTS.filter(d => (d.categoryId || null) === catId)
    .sort((a, b) => a.name.localeCompare(b.name, 'fr'));
}
function treeLabelOf(type, id) {
  if (type === 'cat') { const c = catById(id); return c ? c.name : ''; }
  if (type === 'art') { const a = ARTICLES.find(x => x.id === id); return a ? a.titre : ''; }
  const d = DOCUMENTS.find(x => x.id === id); return d ? d.name : '';
}
function treeParentOf(type, id) {
  if (type === 'cat') { const c = catById(id); return c ? (c.parentId || null) : null; }
  if (type === 'art') { const a = ARTICLES.find(x => x.id === id); return a ? (a.categoryId || null) : null; }
  const d = DOCUMENTS.find(x => x.id === id); return d ? (d.categoryId || null) : null;
}

// Filtre : correspondance sans accents ni casse, sur le nom ou le titre.
function treeMatches(text) {
  if (!treeFilterText) return true;
  return foldAccentsClient(text).includes(foldAccentsClient(treeFilterText));
}
// Une branche est montree si son nom, ou quelque chose en dessous, correspond.
function treeBranchHasMatch(catId) {
  const c = catById(catId);
  if (c && treeMatches(c.name)) return true;
  if (treeArticlesIn(catId).some(a => treeMatches(a.titre))) return true;
  if (treeDocsIn(catId).some(d => treeMatches(d.name))) return true;
  return childrenOf(catId).some(k => treeBranchHasMatch(k.id));
}

// --- Rendu ---------------------------------------------------------------------
function treeIndent(depth) { return 'padding-left:' + (6 + depth * 16) + 'px'; }

function treeShortcutHtml(key, pinned, icon, label, count) {
  const pageOuverte = currentArticleId != null || currentDocId != null;
  const active = !pageOuverte && treeOnContentTab() && (pinned === currentFilter.pinned) && (
    (key === '__all__' && currentFilter.catId === undefined) ||
    (key === '__none__' && currentFilter.catId === null));
  return '<div class="cat-item tree-row tree-shortcut' + (active ? ' active' : '') + '" data-cat="' + key +
    '" data-pinned="' + (pinned ? '1' : '') + '" role="treeitem" tabindex="-1" style="' + treeIndent(0) + '">' +
    '<span class="branch-spacer"></span>' + treeIcon(icon) +
    '<span class="cat-label">' + esc(label) + '</span><span class="count">' + count + '</span></div>';
}

function treeOnContentTab() {
  const t = document.getElementById('tab-contenu');
  return !!t && t.style.display !== 'none';
}

function treeLabelHtml(type, id, label) {
  if (treeRename && treeRename.type === type && treeRename.id === id) {
    return '<input type="text" class="tree-rename-input" maxlength="' + (type === 'cat' ? 100 : 300) +
      '" value="' + esc(label) + '" aria-label="Nouveau nom">';
  }
  return '<span class="cat-label" title="' + esc(label) + '">' + esc(label) + '</span>';
}

function treeActionsHtml(type, id) {
  if (!canWrite()) return '';
  return '<span class="tree-actions">' +
    (type === 'cat'
      ? '<button type="button" class="tree-act" data-tree-add="' + id + '" title="Nouvel article dans cette catégorie">' + treeIcon('plus') + '</button>'
      : '') +
    '<button type="button" class="tree-act" data-tree-more="1" title="Plus d’actions (ou clic droit)">' + treeIcon('more') + '</button>' +
    '</span>';
}

function treeCatRowHtml(cat, depth, forcedOpen) {
  const open = forcedOpen || treeIsOpen(cat.id);
  const hasKids = childrenOf(cat.id).length > 0 || treeArticlesIn(cat.id).length > 0 ||
    treeDocsIn(cat.id).length > 0 || (treeCreate && treeCreate.parentId === cat.id);
  const pageOuverte = currentArticleId != null || currentDocId != null;
  const active = !pageOuverte && treeOnContentTab() && !currentFilter.pinned && currentFilter.catId === cat.id;
  const chevron = hasKids
    ? '<button type="button" class="branch-toggle' + (open ? ' is-open' : '') + '" data-branch="' + cat.id +
      '" title="' + (open ? 'Replier' : 'Déplier') + '" tabindex="-1">' + chevronSvg() + '</button>'
    : '<span class="branch-spacer"></span>';
  return '<div class="cat-item tree-row tree-cat' + (active ? ' active' : '') + '" data-cat="' + cat.id +
    '" data-tree-type="cat" data-tree-id="' + cat.id + '" role="treeitem" tabindex="-1"' +
    (hasKids ? ' aria-expanded="' + (open ? 'true' : 'false') + '"' : '') +
    (canWrite() ? ' draggable="true"' : '') + ' style="' + treeIndent(depth) + '">' +
    chevron + treeIcon('folder', 'tree-icon-folder') + treeLabelHtml('cat', cat.id, cat.name) +
    (cat.restricted ? ' <span class="lock-mark" title="Accès restreint à certains groupes">[R]</span>' : '') +
    treeActionsHtml('cat', cat.id) + '<span class="count">' + countFor(cat.id) + '</span></div>';
}

function treeLeafHtml(type, item, depth) {
  const isArt = type === 'art';
  const id = item.id;
  const label = isArt ? item.titre : item.name;
  const active = isArt ? currentArticleId === id : currentDocId === id;
  const cls = ['tree-row', 'tree-leaf', isArt ? 'tree-art' : 'tree-doc'];
  if (active) cls.push('active');
  if (isArt && item.statut === 'brouillon') cls.push('is-draft');
  if (isArt && item.statut === 'archive') cls.push('is-archived');
  const etat = isArt && item.statut !== 'publie' ? ' (' + (STATUS_LABELS[item.statut] || item.statut) + ')' : '';
  return '<div class="' + cls.join(' ') + '" data-tree-type="' + type + '" data-tree-id="' + id + '" ' +
    (isArt ? 'data-tree-art="' + id + '"' : 'data-tree-doc="' + id + '"') +
    ' role="treeitem" tabindex="-1"' + (active ? ' aria-current="page"' : '') +
    (canWrite() ? ' draggable="true"' : '') + ' style="' + treeIndent(depth) + '"' +
    ' title="' + esc(item.ref + ' - ' + label + etat) + '">' +
    '<span class="branch-spacer"></span>' + treeIcon(isArt ? 'page' : 'doc', isArt ? '' : 'tree-icon-doc') +
    treeLabelHtml(type, id, label) +
    (isArt && item.epingle ? '<span class="tree-pin" title="Épinglé">' + treeIcon('pin') + '</span>' : '') +
    treeActionsHtml(type, id) + '</div>';
}

function treeCreateRowHtml(depth) {
  return '<div class="tree-row tree-create" style="' + treeIndent(depth) + '">' +
    '<span class="branch-spacer"></span>' + treeIcon('folder', 'tree-icon-folder') +
    '<input type="text" class="tree-create-input" maxlength="100" placeholder="Nom de la catégorie, puis Entrée" ' +
    'aria-label="Nom de la nouvelle catégorie"></div>';
}

// Contenu d'une branche (sous-categories puis articles puis documents).
// parentMatched : le nom d'un ancetre correspond au filtre, on montre alors tout.
function treeBranchHtml(catId, depth, parentMatched) {
  let html = '';
  const filtering = !!treeFilterText;
  if (treeCreate && treeCreate.parentId === catId) html += treeCreateRowHtml(depth);
  childrenOf(catId).forEach(c => {
    const selfMatch = filtering && treeMatches(c.name);
    if (filtering && !parentMatched && !treeBranchHasMatch(c.id)) return;
    const forced = filtering || (treeCreate && treeCreate.parentId === c.id);
    html += treeCatRowHtml(c, depth, forced);
    if (forced || treeIsOpen(c.id)) html += treeBranchHtml(c.id, depth + 1, parentMatched || selfMatch);
  });
  if (catId === null) return html; // la racine ne porte pas de contenu : voir "Sans categorie"
  treeArticlesIn(catId).forEach(a => {
    if (filtering && !parentMatched && !treeMatches(a.titre)) return;
    html += treeLeafHtml('art', a, depth);
  });
  treeDocsIn(catId).forEach(d => {
    if (filtering && !parentMatched && !treeMatches(d.name)) return;
    html += treeLeafHtml('doc', d, depth);
  });
  return html;
}

function treeNoneHtml() {
  const arts = treeArticlesIn(null).filter(a => treeMatches(a.titre));
  const docs = treeDocsIn(null).filter(d => treeMatches(d.name));
  const total = ARTICLES.filter(a => !a.categoryId).length + DOCUMENTS.filter(d => !d.categoryId).length;
  if (!total || (treeFilterText && !arts.length && !docs.length)) return '';
  const open = !!treeFilterText || treeIsOpen('__none__');
  const pageOuverte = currentArticleId != null || currentDocId != null;
  const active = !pageOuverte && treeOnContentTab() && !currentFilter.pinned && currentFilter.catId === null;
  let html = '<div class="cat-item tree-row tree-cat tree-none' + (active ? ' active' : '') +
    '" data-cat="__none__" role="treeitem" tabindex="-1" aria-expanded="' + (open ? 'true' : 'false') +
    '" style="' + treeIndent(0) + '">' +
    '<button type="button" class="branch-toggle' + (open ? ' is-open' : '') + '" data-branch="__none__" title="' +
    (open ? 'Replier' : 'Déplier') + '" tabindex="-1">' + chevronSvg() + '</button>' +
    treeIcon('none') + '<span class="cat-label">Sans catégorie</span><span class="count">' + total + '</span></div>';
  if (open) {
    arts.forEach(a => { html += treeLeafHtml('art', a, 1); });
    docs.forEach(d => { html += treeLeafHtml('doc', d, 1); });
  }
  return html;
}

function renderSidebar() {
  const box = document.getElementById('cat-list');
  if (!box) return;
  treeLoadOpen();
  const pinnedCount = ARTICLES.filter(a => a.epingle).length;
  let html = '<div class="tree-shortcuts">' +
    treeShortcutHtml('__all__', false, 'all', 'Tout le contenu', ARTICLES.length + DOCUMENTS.length) +
    (pinnedCount ? treeShortcutHtml('__all__', true, 'pin', 'Articles épinglés', pinnedCount) : '') +
    '</div>';
  const corps = treeBranchHtml(null, 0, false) + treeNoneHtml();
  html += corps || ('<div class="muted tree-empty">' +
    (treeFilterText ? 'Rien ne correspond à « ' + esc(treeFilterText) + ' ».'
      : 'Aucune catégorie pour le moment.' + (canWrite() ? ' Créez-en une avec le bouton ci-dessus.' : '')) +
    '</div>');
  // Zone racine en fin d'arbre : en tete, son apparition au debut d'un
  // glisser-deposer decalait toutes les lignes sous le pointeur (vu en navigateur).
  html += '<div class="tree-root-drop" data-tree-root="1">Déposer ici pour placer à la racine</div>';
  box.innerHTML = html;

  document.getElementById('tree-head-actions').innerHTML =
    (canWrite() ? '<button type="button" class="tree-act" id="tree-new-root" title="Nouvelle catégorie à la racine">' +
      treeIcon('newfolder') + '</button>' : '') +
    '<button type="button" class="tree-act" id="tree-collapse-all" title="Tout replier">' + treeIcon('collapse') + '</button>';
  document.getElementById('cat-actions').innerHTML = '';
  // Les filtres statut/type ne concernent que la liste de l'onglet Articles et documents
  const filtres = document.getElementById('sidebar-filters');
  if (filtres) filtres.style.display = treeOnContentTab() ? '' : 'none';

  const input = box.querySelector('.tree-rename-input, .tree-create-input');
  if (input) {
    input.focus();
    if (input.classList.contains('tree-rename-input')) input.select();
  }
  if (treeScrollToActive) {
    treeScrollToActive = false;
    const act = box.querySelector('.tree-leaf.active');
    if (act && act.scrollIntoView) act.scrollIntoView({ block: 'nearest' });
  }
  renderSidebarTags();
}

// Deplie la branche d'un contenu ouvert et le surligne.
function treeReveal(type, id) {
  treeLoadOpen();
  let cid = treeParentOf(type, id);
  if (cid === null) treeOpen.add('__none__');
  let garde = 0;
  while (cid != null && garde++ < 50) {
    treeOpen.add(cid);
    const c = catById(cid);
    cid = c ? (c.parentId || null) : null;
  }
  treeSaveOpen();
  treeScrollToActive = true;
  renderSidebar();
}

// --- Actions -------------------------------------------------------------------
function treeOpenItem(type, id) {
  if (type === 'cat') { selectCategory(String(id)); return; }
  if (!leaveEditIfNeeded()) return;
  goToTab('contenu');
  if (type === 'art') openArticle(id); else openDocument(id);
}

function treeStartRename(type, id) {
  if (!canWrite()) return;
  if (type === 'art' && editingArticleId === id &&
      document.getElementById('edit-panel').style.display !== 'none') {
    notify('Cet article est en cours de modification : changez son titre dans le formulaire.');
    return;
  }
  treeCreate = null;
  treeRename = { type, id };
  renderSidebar();
}

async function treeCommitRename(value) {
  const ctx = treeRename;
  treeRename = null;
  if (!ctx) return;
  const nom = String(value || '').trim();
  const avant = treeLabelOf(ctx.type, ctx.id);
  if (!nom || nom === avant) { renderSidebar(); return; }
  try {
    if (ctx.type === 'cat') {
      await api('/api/categories/' + ctx.id, { method: 'PUT', body: JSON.stringify({ name: nom }) });
    } else if (ctx.type === 'art') {
      const r = await api('/api/articles/' + ctx.id, { method: 'PUT', body: JSON.stringify({ titre: nom }) });
      if (r && r.liensMisAJour) notify(r.liensMisAJour + ' lien(s) [[' + nom + ']] mis à jour dans les autres pages.');
    } else {
      await api('/api/documents/' + ctx.id, { method: 'PUT', body: JSON.stringify({ name: nom }) });
    }
    await loadAll();
    notify('Renommé en « ' + nom + ' ».');
  } catch (e) { alert(e.message); renderSidebar(); }
}

function treeStartCreate(parentId) {
  if (!canWrite()) return;
  treeRename = null;
  treeCreate = { parentId: parentId == null ? null : parentId };
  if (parentId != null) treeSetOpen(parentId, true);
  renderSidebar();
}

async function treeCommitCreate(value) {
  const ctx = treeCreate;
  treeCreate = null;
  if (!ctx) return;
  const nom = String(value || '').trim();
  if (!nom) { renderSidebar(); return; }
  try {
    const cat = await api('/api/categories', { method: 'POST', body: JSON.stringify({ name: nom, parentId: ctx.parentId }) });
    if (cat && cat.id) treeSetOpen(cat.id, true);
    await loadAll();
    notify('Catégorie « ' + nom + ' » créée.');
  } catch (e) { alert(e.message); renderSidebar(); }
}

// Avertit si un deplacement fait entrer un contenu dans une branche restreinte
// (ou l'en fait sortir) : l'acces change pour d'autres personnes.
function treeAccessWarning(type, id, targetCatId) {
  const cible = targetCatId != null ? catById(targetCatId) : null;
  const apres = !!(cible && cible.restricted);
  let avant;
  if (type === 'cat') {
    const c = catById(id);
    const parent = c && c.parentId ? catById(c.parentId) : null;
    const propre = !!(c && c.restricted && !(parent && parent.restricted));
    avant = !!(c && c.restricted);
    if (propre) return null; // restriction posee sur la categorie elle-meme : elle la garde
  } else {
    const src = treeParentOf(type, id);
    const c = src != null ? catById(src) : null;
    avant = !!(c && c.restricted);
  }
  if (avant === apres) return null;
  return apres
    ? 'La destination est à accès restreint : ce contenu ne sera plus visible que par les groupes autorisés. Continuer ?'
    : 'La destination n’est pas restreinte : ce contenu deviendra visible par tous les comptes. Continuer ?';
}

async function treeMove(type, id, targetCatId) {
  if (!canWrite()) return;
  const cible = targetCatId == null ? null : targetCatId;
  if (treeParentOf(type, id) === cible) return;
  if (type === 'cat' && cible != null && descendantIds(id).includes(cible)) {
    alert('Déplacement impossible : une catégorie ne peut pas aller dans l’une de ses propres sous-catégories.');
    return;
  }
  const avert = treeAccessWarning(type, id, cible);
  if (avert && !confirm(avert)) return;
  try {
    if (type === 'cat') {
      await api('/api/categories/' + id, { method: 'PUT', body: JSON.stringify({ parentId: cible }) });
    } else if (type === 'art') {
      await api('/api/articles/' + id, { method: 'PUT', body: JSON.stringify({ categoryId: cible }) });
    } else {
      await api('/api/documents/' + id, { method: 'PUT', body: JSON.stringify({ categoryId: cible }) });
    }
    if (cible != null) treeSetOpen(cible, true); else if (type !== 'cat') treeSetOpen('__none__', true);
    await loadAll();
    const dest = cible != null ? '« ' + catById(cible).name + ' »' : (type === 'cat' ? 'la racine' : 'Sans catégorie');
    notify('« ' + treeLabelOf(type, id) + ' » déplacé vers ' + dest + '.');
  } catch (e) { alert(e.message); }
}

function treeOpenMoveDialog(type, id) {
  treeMoveCtx = { type, id };
  const actuel = treeParentOf(type, id);
  document.getElementById('tree-move-title').textContent = 'Déplacer « ' + treeLabelOf(type, id) + ' »';
  document.getElementById('tree-move-target').innerHTML =
    '<option value="">' + (type === 'cat' ? '(Racine)' : '(Sans catégorie)') + '</option>' +
    categorySelectOptions(actuel, false, type === 'cat' ? id : null);
  document.getElementById('modal-tree-move').classList.add('open');
  document.getElementById('tree-move-target').focus();
}

// --- Menu contextuel --------------------------------------------------------------
function treeMenuItems(type, id) {
  const items = [];
  const w = canWrite();
  if (type === 'cat') {
    const cat = catById(id);
    if (!cat) return items;
    items.push({ label: 'Afficher le contenu', run: () => selectCategory(String(id)) });
    if (w) {
      items.push('-');
      items.push({ label: 'Nouvel article ici', run: () => { if (!leaveEditIfNeeded()) return; goToTab('contenu'); startArticleEdit(null, { categoryId: id }); } });
      items.push({ label: 'Ajouter un document ici', run: () => {
        if (!leaveEditIfNeeded()) return;
        goToTab('contenu');
        currentFilter.catId = id; currentFilter.pinned = false;
        startDocEdit(null);
      } });
      items.push({ label: 'Nouvelle sous-catégorie', run: () => treeStartCreate(id) });
      items.push('-');
      items.push({ label: 'Renommer', hint: 'F2', run: () => treeStartRename('cat', id) });
      items.push({ label: 'Déplacer vers…', run: () => treeOpenMoveDialog('cat', id) });
      if (cat.parentId) items.push({ label: 'Remonter à la racine', run: () => treeMove('cat', id, null) });
      items.push({ label: isAdmin() ? 'Propriétés et accès…' : 'Propriétés…', run: () => openCatProps(id) });
    }
    items.push({ label: 'Exporter la branche en PDF', run: () => window.open('/api/categories/' + id + '/export-pdf', '_blank') });
    if (isAdmin()) {
      items.push('-');
      const vide = !childrenOf(id).length && countFor(id) === 0;
      items.push({ label: 'Supprimer', danger: true, disabled: !vide,
        hint: vide ? '' : 'non vide', run: () => deleteCat(id) });
    }
    return items;
  }
  const isArt = type === 'art';
  const item = isArt ? ARTICLES.find(a => a.id === id) : DOCUMENTS.find(d => d.id === id);
  if (!item) return items;
  items.push({ label: 'Ouvrir', run: () => treeOpenItem(type, id) });
  items.push({ label: 'Ouvrir à côté', hint: 'Maj+clic', run: () => openSidePane(type, id) });
  items.push({ label: 'Ouvrir dans un nouvel onglet', run: () => window.open(location.pathname + '#' + item.ref, '_blank') });
  items.push({ label: 'Copier le lien interne [[' + item.ref + ']]',
    run: () => copyToClipboard('[[' + item.ref + ']]', 'Lien interne copié.') });
  if (w) {
    items.push('-');
    if (isArt) {
      items.push({ label: 'Modifier', run: () => {
        if (!leaveEditIfNeeded()) return;
        goToTab('contenu');
        const a = ARTICLES.find(x => x.id === id);
        if (a) startArticleEdit(a);
      } });
    }
    items.push({ label: 'Renommer', hint: 'F2', run: () => treeStartRename(type, id) });
    items.push({ label: 'Déplacer vers…', run: () => treeOpenMoveDialog(type, id) });
    if (isArt) items.push({ label: 'Mettre à la corbeille', danger: true, run: () => deleteArticle(item) });
    else if (isAdmin()) items.push({ label: 'Mettre à la corbeille', danger: true, run: () => deleteDoc(id) });
  }
  return items;
}

function treeCloseMenu() {
  const m = document.getElementById('tree-menu');
  if (m) { m.style.display = 'none'; m.innerHTML = ''; }
}

function treeOpenMenu(type, id, x, y) {
  const items = treeMenuItems(type, id);
  if (!items.length) return;
  const m = document.getElementById('tree-menu');
  m.innerHTML = items.map((it, i) => it === '-'
    ? '<div class="tree-menu-sep" role="separator"></div>'
    : '<button type="button" role="menuitem" class="tree-menu-item' + (it.danger ? ' danger' : '') + '" data-menu-i="' + i + '"' +
      (it.disabled ? ' disabled' : '') + '><span>' + esc(it.label) + '</span>' +
      (it.hint ? '<span class="tree-menu-hint">' + esc(it.hint) + '</span>' : '') + '</button>').join('');
  m.style.display = 'block';
  const w = m.offsetWidth || 230;
  const h = m.offsetHeight || 300;
  m.style.left = Math.max(8, Math.min(x, window.innerWidth - w - 8)) + 'px';
  m.style.top = Math.max(8, Math.min(y, window.innerHeight - h - 8)) + 'px';
  m.querySelectorAll('[data-menu-i]').forEach(b => {
    b.addEventListener('click', () => {
      const it = items[parseInt(b.dataset.menuI, 10)];
      treeCloseMenu();
      if (it && !it.disabled) it.run();
    });
  });
  const premier = m.querySelector('.tree-menu-item:not([disabled])');
  if (premier) premier.focus();
}

// --- Evenements (delegation sur le conteneur, rendu a chaque renderSidebar) ----
(function wireTree() {
  const box = document.getElementById('cat-list');
  if (!box) return;

  function rowOf(el) { return el && el.closest ? el.closest('.tree-row') : null; }
  function ctxOf(row) {
    if (!row || !row.dataset.treeType) return null;
    return { type: row.dataset.treeType, id: parseInt(row.dataset.treeId, 10) };
  }

  box.addEventListener('click', (e) => {
    if (e.target.closest('input')) return;
    const toggle = e.target.closest('.branch-toggle');
    if (toggle) {
      e.stopPropagation();
      const k = toggle.dataset.branch;
      toggleBranch(k === '__none__' ? k : parseInt(k, 10));
      return;
    }
    const add = e.target.closest('[data-tree-add]');
    if (add) {
      e.stopPropagation();
      if (!leaveEditIfNeeded()) return;
      goToTab('contenu');
      startArticleEdit(null, { categoryId: parseInt(add.dataset.treeAdd, 10) });
      return;
    }
    const more = e.target.closest('[data-tree-more]');
    const row = rowOf(e.target);
    if (!row) return;
    if (more) {
      e.stopPropagation();
      const ctx = ctxOf(row);
      const r = more.getBoundingClientRect();
      if (ctx) treeOpenMenu(ctx.type, ctx.id, r.left, r.bottom + 4);
      return;
    }
    if (row.classList.contains('tree-shortcut') || row.classList.contains('tree-none')) {
      if (row.classList.contains('tree-none') && !treeIsOpen('__none__')) treeSetOpen('__none__', true);
      selectCategory(row.dataset.cat, row.dataset.pinned === '1');
      return;
    }
    const ctx = ctxOf(row);
    if (!ctx) return;
    if (ctx.type === 'cat') {
      // un clic sur une categorie l'affiche ET la deplie (Notion) ; le chevron seul
      // replie sans changer de vue.
      treeSetOpen(ctx.id, true);
      selectCategory(String(ctx.id));
      return;
    }
    if (e.shiftKey) { openSidePane(ctx.type, ctx.id); return; }
    treeOpenItem(ctx.type, ctx.id);
  });

  box.addEventListener('dblclick', (e) => {
    if (e.target.closest('input, button')) return;
    const ctx = ctxOf(rowOf(e.target));
    if (ctx) { e.preventDefault(); treeStartRename(ctx.type, ctx.id); }
  });

  box.addEventListener('contextmenu', (e) => {
    const ctx = ctxOf(rowOf(e.target));
    if (!ctx || e.target.closest('input')) return;
    e.preventDefault();
    treeOpenMenu(ctx.type, ctx.id, e.clientX, e.clientY);
  });

  // Saisie en ligne : renommage et creation
  box.addEventListener('keydown', (e) => {
    const input = e.target.closest('.tree-rename-input, .tree-create-input');
    if (!input) return;
    e.stopPropagation();
    const creation = input.classList.contains('tree-create-input');
    if (e.key === 'Enter') {
      e.preventDefault();
      input.dataset.done = '1';
      if (creation) treeCommitCreate(input.value); else treeCommitRename(input.value);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      input.dataset.done = '1';
      treeRename = null; treeCreate = null;
      renderSidebar();
    }
  });
  box.addEventListener('focusout', (e) => {
    const input = e.target.closest && e.target.closest('.tree-rename-input, .tree-create-input');
    if (!input || input.dataset.done) return;
    input.dataset.done = '1';
    if (input.classList.contains('tree-create-input')) treeCommitCreate(input.value);
    else treeCommitRename(input.value);
  });

  // Clavier sur les lignes : fleches pour circuler, Entree pour ouvrir,
  // F2 pour renommer, Menu ou Maj+F10 pour le menu contextuel.
  box.addEventListener('keydown', (e) => {
    if (e.target.closest('input')) return;
    const row = rowOf(e.target);
    if (!row) return;
    const rows = [...box.querySelectorAll('.tree-row[tabindex]')];
    const i = rows.indexOf(row);
    const ctx = ctxOf(row);
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const next = rows[i + (e.key === 'ArrowDown' ? 1 : -1)];
      if (next) next.focus();
    } else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      const t = row.querySelector('.branch-toggle');
      if (!t) return;
      e.preventDefault();
      const k = t.dataset.branch === '__none__' ? '__none__' : parseInt(t.dataset.branch, 10);
      const ouvrir = e.key === 'ArrowRight';
      if (treeIsOpen(k) !== ouvrir) {
        toggleBranch(k);
        const again = box.querySelector('.tree-row[data-cat="' + t.dataset.branch + '"]');
        if (again) again.focus();
      }
    } else if (e.key === 'Enter') {
      e.preventDefault();
      row.click();
    } else if (e.key === 'F2' && ctx) {
      e.preventDefault();
      treeStartRename(ctx.type, ctx.id);
    } else if ((e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey)) && ctx) {
      e.preventDefault();
      const r = row.getBoundingClientRect();
      treeOpenMenu(ctx.type, ctx.id, r.left + 24, r.bottom);
    }
  });

  // Glisser-deposer : articles, documents et categories de l'arbre, ainsi que
  // les lignes d'article de la liste (dragArticleId, app.js).
  box.addEventListener('dragstart', (e) => {
    const ctx = ctxOf(rowOf(e.target));
    if (!ctx || !canWrite()) return;
    treeDrag = ctx;
    box.classList.add('is-dragging');
    if (ctx.type === 'cat') box.classList.add('is-dragging-cat');
    if (e.dataTransfer) {
      e.dataTransfer.effectAllowed = 'move';
      try { e.dataTransfer.setData('text/plain', treeLabelOf(ctx.type, ctx.id)); } catch (err) { /* jsdom */ }
    }
  });
  box.addEventListener('dragend', () => {
    treeDrag = null;
    box.classList.remove('is-dragging', 'is-dragging-cat');
    box.querySelectorAll('.drag-over').forEach(x => x.classList.remove('drag-over'));
  });

  // Cible : une categorie (ou "Sans categorie", ou la zone racine). Deposer sur un
  // article ou un document le range a cote de lui, dans la meme categorie.
  function dropTargetOf(el) {
    if (el.closest('[data-tree-root]')) return { el: el.closest('[data-tree-root]'), catId: null };
    const row = rowOf(el);
    if (!row || row.classList.contains('tree-shortcut')) return null;
    if (row.dataset.cat === '__none__') return { el: row, catId: null };
    const ctx = ctxOf(row);
    if (!ctx) return null;
    if (ctx.type === 'cat') return { el: row, catId: ctx.id };
    return { el: row, catId: treeParentOf(ctx.type, ctx.id) };
  }
  function dragged() {
    if (treeDrag) return treeDrag;
    if (typeof dragArticleId === 'number') return { type: 'art', id: dragArticleId };
    return null;
  }
  box.addEventListener('dragover', (e) => {
    const src = dragged();
    const t = dropTargetOf(e.target);
    if (!src || !t) return;
    if (src.type === 'cat' && t.el.dataset.cat === '__none__') return; // une categorie va a la racine, pas en "Sans categorie"
    if (src.type === 'cat' && t.catId != null && descendantIds(src.id).includes(t.catId)) return;
    e.preventDefault();
    box.querySelectorAll('.drag-over').forEach(x => { if (x !== t.el) x.classList.remove('drag-over'); });
    t.el.classList.add('drag-over');
  });
  box.addEventListener('dragleave', (e) => {
    const t = dropTargetOf(e.target);
    if (t && !t.el.contains(e.relatedTarget)) t.el.classList.remove('drag-over');
  });
  box.addEventListener('drop', (e) => {
    const src = dragged();
    const t = dropTargetOf(e.target);
    box.querySelectorAll('.drag-over').forEach(x => x.classList.remove('drag-over'));
    box.classList.remove('is-dragging', 'is-dragging-cat');
    if (!src || !t) return;
    e.preventDefault();
    treeDrag = null;
    treeMove(src.type, src.id, t.catId);
  });

  // En-tete : nouvelle categorie racine, tout replier, filtre
  document.getElementById('tree-head-actions').addEventListener('click', (e) => {
    if (e.target.closest('#tree-new-root')) treeStartCreate(null);
    if (e.target.closest('#tree-collapse-all')) {
      treeLoadOpen();
      treeOpen.clear();
      treeSaveOpen();
      renderSidebar();
    }
  });
  const filtre = document.getElementById('tree-filter');
  filtre.addEventListener('input', () => { treeFilterText = filtre.value.trim(); renderSidebar(); });
  filtre.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { filtre.value = ''; treeFilterText = ''; renderSidebar(); filtre.blur(); }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      const premier = box.querySelector('.tree-leaf, .tree-cat');
      if (premier) premier.focus();
    }
  });

  // Fenetre "Deplacer vers..."
  document.getElementById('btn-tree-move-cancel').addEventListener('click', () => {
    treeMoveCtx = null;
    document.getElementById('modal-tree-move').classList.remove('open');
  });
  document.getElementById('btn-tree-move-ok').addEventListener('click', () => {
    const ctx = treeMoveCtx;
    treeMoveCtx = null;
    document.getElementById('modal-tree-move').classList.remove('open');
    if (!ctx) return;
    const v = document.getElementById('tree-move-target').value;
    treeMove(ctx.type, ctx.id, v ? parseInt(v, 10) : null);
  });

  // Fermeture du menu contextuel
  document.addEventListener('click', (e) => {
    if (!e.target.closest || !e.target.closest('#tree-menu')) treeCloseMenu();
  });
  document.addEventListener('keydown', (e) => {
    const m = document.getElementById('tree-menu');
    if (!m || m.style.display === 'none') return;
    if (e.key === 'Escape') { e.preventDefault(); treeCloseMenu(); return; }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const items = [...m.querySelectorAll('.tree-menu-item:not([disabled])')];
      const i = items.indexOf(document.activeElement);
      const n = items[(i + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length];
      if (n) n.focus();
    }
  });
  window.addEventListener('resize', treeCloseMenu);
  window.addEventListener('scroll', treeCloseMenu, true);
})();
