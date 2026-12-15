// OSM-BDC - Application cliente principale (navigation, vues, recherche, administration)
'use strict';

// --- Etat client ------------------------------------------------------------
let ME = null;
let ARTICLES = [];
let DOCUMENTS = [];
let CATEGORIES = [];
let INSTANCE_SETTINGS = { title: '', commentsEnabled: false };
// Favoris personnels de l'utilisateur courant (brief 3e) : cache client d'un
// tableau {type, id}, rafraichi apres chaque bascule pour que le bouton de la
// fiche ouverte reflete toujours l'etat reel.
let MY_FAVORIS = [];
let MY_RECENTS = [];
let GROUPS = [];
let USERS = [];
let currentFilter = { catId: undefined, pinned: false, status: '', type: '', search: '', tag: '', sort: 'updated' };
let listCompact = false;
try { listCompact = localStorage.getItem('osm-bdc-list-compact') === '1'; } catch (e) {}
// catId : undefined = tout ; null = sans categorie ; nombre = categorie (+ descendantes)
let currentArticleId = null;
let currentDocId = null;
let editingArticleId = null;
let editingArticleUpdatedAt = null;
let editingDocId = null;
let editingCatId = null;
let editingGroupId = null;

// --- Utilitaires ------------------------------------------------------------
function esc(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function foldAccentsClient(s) {
  return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

function notify(message, kind) {
  const stack = document.getElementById('toast-stack');
  if (!stack) return;
  const el = document.createElement('div');
  el.className = 'toast ' + (kind || 'ok');
  el.textContent = String(message || '');
  stack.appendChild(el);
  setTimeout(() => { if (el.parentNode) el.remove(); }, 3500);
}

function copyToClipboard(text, message) {
  const done = () => notify(message || 'Copié dans le presse-papiers.');
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(String(text || '')).then(done).catch(() => {
      try {
        const ta = document.createElement('textarea');
        ta.value = String(text || '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        ta.remove();
        done();
      } catch (e) { notify('Copie impossible.', 'warn'); }
    });
    return;
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = String(text || '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
    done();
  } catch (e) { notify('Copie impossible.', 'warn'); }
}

function fmtDate(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  return d.toLocaleDateString('fr-FR') + ' ' + d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
}

function fmtDateOnly(isoDate) {
  if (!isoDate) return '';
  return new Date(isoDate + 'T00:00:00').toLocaleDateString('fr-FR');
}

// Pastille de date de revue (indicateur de contenu perime), sur le modele des
// pastilles d'echeance d'OSM-INCIDENT : rappel explicite pose par l'auteur, distinct
// de la detection automatique par inactivite du rapport d'entretien (aRevoir).
function revueBadge(dateRevue) {
  if (!dateRevue) return '';
  const jours = Math.ceil((new Date(dateRevue + 'T00:00:00').getTime() - Date.now()) / 86400000);
  const quand = fmtDateOnly(dateRevue);
  if (jours < 0) return '<span class="badge revue-depassee" title="Revue prévue le ' + esc(quand) + '">À revoir</span>';
  if (jours <= 30) return '<span class="badge revue-proche" title="Revue prévue le ' + esc(quand) + '">À revoir bientôt</span>';
  return '<span class="badge revue-planifiee">Revue prévue le ' + esc(quand) + '</span>';
}

function fmtSize(size) {
  if (size > 1024 * 1024) return (size / (1024 * 1024)).toFixed(1) + ' Mo';
  return Math.max(1, Math.round(size / 1024)) + ' Ko';
}

// Estimation grossiere, cote client, a partir du texte du contenu rendu (200 mots/min).
function readingTime(html) {
  const texte = String(html || '').replace(/<[^>]*>/g, ' ');
  const mots = texte.split(/\s+/).filter(Boolean).length;
  if (!mots) return '';
  return Math.max(1, Math.round(mots / 200)) + ' min de lecture';
}

async function api(url, options) {
  options = options || {};
  options.headers = Object.assign({ 'Content-Type': 'application/json' }, options.headers || {});
  if (ME && ME.csrf) options.headers['X-CSRF-Token'] = ME.csrf;
  const res = await fetch(url, options);
  if (res.status === 401) { location.href = '/login.html'; throw new Error('Session expirée'); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || 'Erreur serveur');
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

function canWrite() { return ME && (ME.role === 'admin' || ME.role === 'redacteur'); }
function isAdmin() { return ME && ME.role === 'admin'; }

const STATUS_LABELS = { brouillon: 'Brouillon', publie: 'Publié', archive: 'Archivé' };
const ROLE_LABELS = { admin: 'Administrateur', redacteur: 'Rédacteur', lecture: 'Lecture' };
const FORMAT_LABELS = { html: 'Éditeur riche', markdown: 'Markdown' };
const ACTION_LABELS = {
  creation: 'Création d\u2019article', modification: 'Modification d\u2019article',
  suppression: 'Suppression d\u2019article', import_markdown: 'Import Markdown',
  piece_jointe: 'Pièce jointe', retrait_piece_jointe: 'Retrait de pièce jointe',
  doc_ajout: 'Ajout de document', doc_modification: 'Modification de document',
  doc_suppression: 'Suppression de document',
  categorie_creation: 'Création de catégorie', categorie_modification: 'Modification de catégorie',
  categorie_suppression: 'Suppression de catégorie',
  groupe_creation: 'Création de groupe', groupe_modification: 'Modification de groupe',
  groupe_suppression: 'Suppression de groupe',
  mise_corbeille: 'Mise à la corbeille', restauration: 'Restauration depuis la corbeille',
  purge: 'Purge définitive', doc_mise_corbeille: 'Document mis à la corbeille',
  doc_restauration: 'Document restauré', doc_purge: 'Document purgé',
  purge_auto: 'Purge automatique de la corbeille',
  restauration_version: 'Restauration d\u2019une version',
  sauvegarde: 'Sauvegarde', restauration_sauvegarde: 'Restauration d\u2019une sauvegarde',
  reglages: 'Modification des réglages',
  modele_creation: 'Création d\u2019un modèle', modele_modification: 'Modification d\u2019un modèle',
  modele_suppression: 'Suppression d\u2019un modèle',
  import: 'Import complet',
  compte_creation: 'Création de compte', compte_modification: 'Modification de compte',
  compte_suppression: 'Suppression de compte',
  commentaire_ajout: 'Commentaire ajouté', commentaire_suppression: 'Commentaire supprimé',
  categories: 'Catégories' // anciennes entrees v1
};

// --- Arborescence de categories ----------------------------------------------
function childrenOf(parentId) {
  return CATEGORIES.filter(c => (c.parentId || null) === (parentId || null))
    .sort((a, b) => a.name.localeCompare(b.name, 'fr'));
}

function catById(id) { return CATEGORIES.find(c => c.id === id); }

function catPath(id) {
  const parts = [];
  let c = catById(id);
  let guard = 0;
  while (c && guard++ < 50) { parts.unshift(c.name); c = catById(c.parentId); }
  return parts.join(' > ');
}

function descendantIds(id) {
  const ids = [id];
  const walk = (pid) => childrenOf(pid).forEach(c => { ids.push(c.id); walk(c.id); });
  walk(id);
  return ids;
}

function flatTree(excludeId) {
  const out = [];
  const walk = (parentId, depth) => {
    childrenOf(parentId).forEach(c => {
      if (excludeId && descendantIds(excludeId).includes(c.id)) return;
      out.push({ cat: c, depth });
      walk(c.id, depth + 1);
    });
  };
  walk(null, 0);
  return out;
}

function categorySelectOptions(selectedId, withNone, excludeId) {
  let html = withNone ? '<option value="">(Sans catégorie)</option>' : '';
  flatTree(excludeId).forEach(({ cat, depth }) => {
    html += '<option value="' + cat.id + '"' + (cat.id === selectedId ? ' selected' : '') + '>' +
      esc('\u00a0\u00a0'.repeat(depth) + cat.name) + '</option>';
  });
  return html;
}

// --- Glisser-depose d'un article vers une categorie de la barre laterale -----
// Meme principe que le glisser-depose entre blocs de l'editeur (dragSourceId,
// public/index.html) : source dans renderList(), cible dans renderSidebar().
let dragArticleId = null;
async function moveArticleToCategory(articleId, newCategoryId) {
  const a = ARTICLES.find(x => x.id === articleId);
  if (!a || a.categoryId === newCategoryId) return;
  try {
    await api('/api/articles/' + articleId, { method: 'PUT', body: JSON.stringify({
      categoryId: newCategoryId
    }) });
    await loadAll();
    notify('Article déplacé.');
  } catch (e) { alert(e.message); }
}

function refreshTagsDatalist() {
  const dl = document.getElementById('tags-suggestions');
  if (!dl) return;
  const set = new Set();
  ARTICLES.forEach(a => (a.tags || []).forEach(t => set.add(t)));
  DOCUMENTS.forEach(d => (d.tags || []).forEach(t => set.add(t)));
  dl.innerHTML = [...set].sort((a, b) => a.localeCompare(b, 'fr'))
    .map(t => '<option value="' + esc(t) + '"></option>').join('');
}

// --- Chargement -------------------------------------------------------------
async function loadAll() {
  [ARTICLES, DOCUMENTS, CATEGORIES] = await Promise.all([
    api('/api/articles'), api('/api/documents'), api('/api/categories')
  ]);
  await loadMyFavoris();
  refreshTagsDatalist();
  renderSidebar();
  renderList();
  if (document.getElementById('tab-sommaire').style.display !== 'none') {
    loadSummary().catch(() => { /* le sommaire se rechargera a l'ouverture de l'onglet */ });
  }
  if (currentArticleId) {
    const article = ARTICLES.find(a => a.id === currentArticleId);
    if (article) renderView(article); else closeView();
  }
}

// --- Barre laterale ---------------------------------------------------------
function countFor(catId) {
  const ids = descendantIds(catId);
  return ARTICLES.filter(a => ids.includes(a.categoryId)).length +
    DOCUMENTS.filter(d => ids.includes(d.categoryId)).length;
}

function renderSidebarTags() {
  const box = document.getElementById('sidebar-tags');
  const panel = document.getElementById('sidebar-tags-panel');
  if (!box || !panel) return;
  const counts = new Map();
  const display = new Map();
  const push = (t) => {
    const k = foldAccentsClient(t);
    if (!k) return;
    counts.set(k, (counts.get(k) || 0) + 1);
    if (!display.has(k)) display.set(k, t);
  };
  ARTICLES.forEach(a => (a.tags || []).forEach(push));
  DOCUMENTS.forEach(d => (d.tags || []).forEach(push));
  const sorted = [...counts.entries()].sort((a, b) => (b[1] - a[1]) || display.get(a[0]).localeCompare(display.get(b[0]), 'fr'));
  if (!sorted.length) {
    box.innerHTML = '<span class="muted" style="font-size:0.82rem">Aucun tag.</span>';
    return;
  }
  box.innerHTML = sorted.map(([k, n]) => {
    const nom = display.get(k);
    const active = currentFilter.tag && foldAccentsClient(currentFilter.tag) === k;
    return '<button type="button" class="sidebar-tag-chip' + (active ? ' active' : '') +
      '" data-stag="' + esc(nom) + '">' + esc(nom) + '<span class="tag-count">' + n + '</span></button>';
  }).join('');
  box.querySelectorAll('[data-stag]').forEach(btn => {
    btn.addEventListener('click', () => {
      if (!leaveEditIfNeeded()) return;
      closeView();
      const t = btn.dataset.stag;
      currentFilter.tag = (currentFilter.tag && foldAccentsClient(currentFilter.tag) === foldAccentsClient(t)) ? '' : t;
      renderSidebarTags();
      renderList();
    });
  });
}

async function quickAddSubCategory(parentId) {
  const parent = catById(parentId);
  const nom = prompt('Nom de la sous-catégorie sous « ' + (parent ? parent.name : '') + ' » :');
  if (!nom || !nom.trim()) return;
  try {
    await api('/api/categories', { method: 'POST', body: JSON.stringify({ name: nom.trim(), parentId }) });
    collapsed.delete(parentId);
    await loadAll();
    notify('Sous-catégorie « ' + nom.trim() + ' » créée.');
  } catch (e) { alert(e.message); }
}

function renderSidebar() {
  const noneCount = ARTICLES.filter(a => !a.categoryId).length + DOCUMENTS.filter(d => !d.categoryId).length;
  const pinnedCount = ARTICLES.filter(a => a.epingle).length;
  let html = '';
  html += catItem('__all__', false, 'Tout le contenu', ARTICLES.length + DOCUMENTS.length, 0, false, null, false);
  html += catItem('__all__', true, 'Articles épinglés', pinnedCount, 0, false, null, false);
  flatTree().forEach(({ cat, depth }) => {
    if (isHidden(cat)) return;
    const enfants = childrenOf(cat.id).length > 0;
    html += catItem(String(cat.id), false, cat.name, countFor(cat.id), depth, cat.restricted, cat.id, enfants);
  });
  if (noneCount) html += catItem('__none__', false, 'Sans catégorie', noneCount, 0, false, null, false);
  document.getElementById('cat-list').innerHTML = html;
  document.querySelectorAll('.branch-toggle').forEach(b => {
    b.addEventListener('click', (e) => { e.stopPropagation(); toggleBranch(parseInt(b.dataset.branch, 10)); });
  });
  document.querySelectorAll('[data-cat-new-art]').forEach(b => {
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      if (!leaveEditIfNeeded()) return;
      startArticleEdit(null, { categoryId: parseInt(b.dataset.catNewArt, 10) });
    });
  });
  document.querySelectorAll('[data-cat-new-sub]').forEach(b => {
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      quickAddSubCategory(parseInt(b.dataset.catNewSub, 10));
    });
  });
  document.querySelectorAll('.cat-item').forEach(el => {
    el.addEventListener('click', () => selectCategory(el.dataset.cat, el.dataset.pinned === '1'));
    // Cible du glisser-depose d'un article (voir moveArticleToCategory) : toute
    // categorie reelle, "Sans categorie" comprise ("__all__" et "Articles epingles"
    // ne sont pas des categories, exclues).
    if (el.dataset.cat === '__all__' || el.dataset.pinned === '1') return;
    el.addEventListener('dragover', (e) => { e.preventDefault(); el.classList.add('drag-over'); });
    el.addEventListener('dragleave', () => el.classList.remove('drag-over'));
    el.addEventListener('drop', (e) => {
      e.preventDefault();
      el.classList.remove('drag-over');
      if (dragArticleId == null) return;
      const key = el.dataset.cat;
      moveArticleToCategory(dragArticleId, key === '__none__' ? null : parseInt(key, 10));
    });
  });
  document.getElementById('cat-actions').innerHTML = canWrite()
    ? '<button class="btn secondary small" id="btn-edit-cats">Gérer les catégories</button>' : '';
  const btn = document.getElementById('btn-edit-cats');
  if (btn) btn.addEventListener('click', openCatsModal);
  renderSidebarTags();
}

// Branches repliables : on memorise les categories fermees
const collapsed = new Set();

function toggleBranch(id) {
  if (collapsed.has(id)) collapsed.delete(id); else collapsed.add(id);
  renderSidebar();
}

function isHidden(cat) {
  let c = catById(cat.parentId);
  let garde = 0;
  while (c && garde++ < 50) {
    if (collapsed.has(c.id)) return true;
    c = catById(c.parentId);
  }
  return false;
}

// Selection d'une categorie (ou d'un des deux filtres speciaux __all__/__none__,
// ou des articles epingles) : point d'entree commun a la barre laterale, au fil
// d'Ariane et aux vignettes de sous-categories, pour que les trois affichent
// toujours le meme etat plutot que de risquer de diverger.
function selectCategory(key, pinned) {
  if (!leaveEditIfNeeded()) return;
  closeView();
  currentFilter.catId = key === '__all__' ? undefined : (key === '__none__' ? null : parseInt(key, 10));
  currentFilter.pinned = !!pinned;
  renderSidebar();
  renderList();
}

// Chevron de depliage (dessine, pas un caractere +/- : conventions §2.1, tolere
// car SVG inline au tracé currentColor). Pointe a droite replie, tourne de 90°
// deplie - meme logique visuelle que l'arborescence de dossiers de Notion/Obsidian.
function chevronSvg() {
  return '<svg class="tree-chevron" width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">' +
    '<path d="M3 2l4 3-4 3" fill="none" stroke="currentColor" stroke-width="1.6" ' +
    'stroke-linecap="round" stroke-linejoin="round"/></svg>';
}

function catItem(key, pinned, label, count, depth, restricted, catId, hasChildren) {
  const active = (pinned === currentFilter.pinned) && (
    (key === '__all__' && currentFilter.catId === undefined) ||
    (key === '__none__' && currentFilter.catId === null) ||
    (String(currentFilter.catId) === key));
  const open = catId && !collapsed.has(catId);
  const chevron = hasChildren
    ? '<button class="branch-toggle' + (open ? ' is-open' : '') + '" data-branch="' + catId +
      '" title="' + (open ? 'Replier' : 'Déplier') + '">' + chevronSvg() + '</button>'
    : (catId ? '<span class="branch-spacer"></span>' : '');
  const quick = (catId && canWrite())
    ? '<span class="cat-quick-actions">' +
        '<button type="button" class="cat-quick-btn" data-cat-new-art="' + catId + '" title="Nouvel article dans cette catégorie">+Art</button>' +
        '<button type="button" class="cat-quick-btn" data-cat-new-sub="' + catId + '" title="Nouvelle sous-catégorie">+Cat</button>' +
      '</span>'
    : '';
  return '<div class="cat-item' + (active ? ' active' : '') + '" data-cat="' + key +
    '" data-pinned="' + (pinned ? '1' : '') + '" style="padding-left:' + (8 + depth * 18) + 'px">' +
    chevron + '<span class="cat-label">' + esc(label) +
    (restricted ? ' <span class="lock-mark" title="Accès restreint">[R]</span>' : '') +
    '</span>' + quick + '<span class="count">' + count + '</span></div>';
}

// --- Fil d'Ariane et vignettes de sous-categories (zone de contenu) ----------
// Meme esprit que la barre laterale mais dans la zone principale : hierarchie
// lisible sans devoir revenir dans la colonne de gauche a chaque niveau.
function catChainClient(id) {
  const chain = [];
  let c = catById(id);
  let guard = 0;
  while (c && guard++ < 50) { chain.unshift(c); c = catById(c.parentId); }
  return chain;
}

function breadcrumbHtml() {
  if (currentFilter.pinned) return '<span class="crumb-current">Articles épinglés</span>';
  if (currentFilter.catId === null) return '<span class="crumb-current">Sans catégorie</span>';
  if (currentFilter.catId === undefined) return '<span class="crumb-current">Tout le contenu</span>';
  const chain = catChainClient(currentFilter.catId);
  let html = '<button class="crumb-link" data-crumb="__all__">Tout le contenu</button>';
  chain.forEach((c, i) => {
    const isLast = i === chain.length - 1;
    html += '<span class="crumb-sep">/</span>';
    html += isLast
      ? '<span class="crumb-current">' + esc(c.name) +
        (c.restricted ? ' <span class="lock-mark" title="Accès restreint">[R]</span>' : '') + '</span>'
      : '<button class="crumb-link" data-crumb="' + c.id + '">' + esc(c.name) + '</button>';
  });
  return html;
}

// Sous-categories directes de la categorie affichee, presentees comme des
// vignettes cliquables (equivalent des sous-pages listees par Notion) : une
// deuxieme facon de descendre dans l'arborescence sans repasser par la colonne
// de gauche. Absent si aucun filtre de categorie reel n'est actif.
function subCatTilesHtml() {
  if (currentFilter.pinned || typeof currentFilter.catId !== 'number') return '';
  const kids = childrenOf(currentFilter.catId);
  if (!kids.length) return '';
  return '<div class="subcat-tiles">' + kids.map(c => {
    return '<button class="subcat-tile" data-subcat="' + c.id + '">' +
      '<span class="subcat-name">' + esc(c.name) +
      (c.restricted ? ' <span class="lock-mark" title="Accès restreint">[R]</span>' : '') + '</span>' +
      '<span class="subcat-count">' + countFor(c.id) + '</span></button>';
  }).join('') + '</div>';
}

// --- Liste articles + documents ------------------------------------------------
function inCurrentCat(categoryId) {
  if (currentFilter.catId === undefined) return true;
  if (currentFilter.catId === null) return !categoryId;
  return descendantIds(currentFilter.catId).includes(categoryId);
}

function matchSearch(haystack) {
  const q = foldAccentsClient(currentFilter.search);
  return !q || foldAccentsClient(haystack).includes(q);
}

function matchTagFilter(tags) {
  if (!currentFilter.tag) return true;
  const want = foldAccentsClient(currentFilter.tag);
  return (tags || []).some(t => foldAccentsClient(t) === want);
}

function sortArticles(list) {
  const mode = currentFilter.sort || 'updated';
  const statusOrder = { publie: 0, brouillon: 1, archive: 2 };
  return list.sort((a, b) => {
    if (b.epingle !== a.epingle) return b.epingle - a.epingle;
    if (mode === 'titre') return String(a.titre || '').localeCompare(String(b.titre || ''), 'fr');
    if (mode === 'created') return (b.createdAt || '') > (a.createdAt || '') ? 1 : -1;
    if (mode === 'statut') {
      const ds = (statusOrder[a.statut] ?? 9) - (statusOrder[b.statut] ?? 9);
      return ds || ((b.updatedAt || '') > (a.updatedAt || '') ? 1 : -1);
    }
    return (b.updatedAt || '') > (a.updatedAt || '') ? 1 : -1;
  });
}

function filteredArticles() {
  return sortArticles(ARTICLES.filter(a =>
    (!currentFilter.pinned || a.epingle) &&
    inCurrentCat(a.categoryId) &&
    (!currentFilter.status || a.statut === currentFilter.status) &&
    matchTagFilter(a.tags) &&
    matchSearch(a.titre + ' ' + a.resume + ' ' + (a.tags || []).join(' ') + ' ' + a.ref)
  ));
}

function filteredDocuments() {
  if (currentFilter.pinned) return [];
  const mode = currentFilter.sort || 'updated';
  return DOCUMENTS.filter(d =>
    inCurrentCat(d.categoryId) &&
    matchTagFilter(d.tags) &&
    matchSearch(d.name + ' ' + (d.description || '') + ' ' + (d.tags || []).join(' ') + ' ' + d.ref)
  ).sort((a, b) => {
    if (mode === 'titre') return String(a.name || '').localeCompare(String(b.name || ''), 'fr');
    if (mode === 'created') return (b.at || '') > (a.at || '') ? 1 : -1;
    return (b.updatedAt || b.at || '') > (a.updatedAt || a.at || '') ? 1 : -1;
  });
}

function renderList() {
  const showArticles = currentFilter.type !== 'documents';
  const showDocs = currentFilter.type !== 'articles';
  const articles = showArticles ? filteredArticles() : [];
  const docs = showDocs ? filteredDocuments() : [];
  const tagBadge = currentFilter.tag
    ? ' <span class="tag-pill">#' + esc(currentFilter.tag) +
      '<button type="button" id="btn-clear-tag-filter" title="Retirer ce filtre tag">×</button></span>'
    : '';
  document.getElementById('list-crumbs').innerHTML =
    breadcrumbHtml() + tagBadge + '<span class="crumb-count">' + (articles.length + docs.length) + '</span>';
  document.querySelectorAll('#list-crumbs [data-crumb]').forEach(btn => {
    btn.addEventListener('click', () => selectCategory(btn.dataset.crumb));
  });
  const clrTag = document.getElementById('btn-clear-tag-filter');
  if (clrTag) clrTag.addEventListener('click', () => { currentFilter.tag = ''; renderSidebarTags(); renderList(); });
  document.getElementById('write-actions').style.display = canWrite() ? '' : 'none';
  // Export de branche : uniquement quand un vrai filtre de categorie est actif
  // (pas "Tout le contenu", "Sans categorie" ni "Articles epingles").
  document.getElementById('btn-export-branch').style.display =
    (!currentFilter.pinned && typeof currentFilter.catId === 'number') ? '' : 'none';

  let html = subCatTilesHtml();
  if (showArticles) {
    html += '<h2 style="margin:4px 0 8px 0">Articles (' + articles.length + ')</h2>';
    html += articles.length ? articles.map(articleRow).join('')
      : '<div class="muted" style="margin-bottom:10px">Aucun article ici.</div>';
  }
  if (showDocs) {
    html += '<h2 style="margin:14px 0 8px 0">Documents (' + docs.length + ')</h2>';
    html += docs.length ? docs.map(docRow).join('')
      : '<div class="muted">Aucun document ici.</div>';
  }
  document.getElementById('content-list').innerHTML = html;
  document.querySelectorAll('.subcat-tile').forEach(el => {
    el.addEventListener('click', () => selectCategory(el.dataset.subcat));
  });
  document.querySelectorAll('.article-row[data-art]').forEach(el => {
    el.addEventListener('click', () => openArticle(parseInt(el.dataset.art, 10)));
    el.addEventListener('dragstart', (e) => {
      dragArticleId = parseInt(el.dataset.art, 10);
      if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
    });
    el.addEventListener('dragend', () => { dragArticleId = null; });
  });
  document.querySelectorAll('[data-doc-open]').forEach(btn => {
    btn.addEventListener('click', (e) => { e.stopPropagation(); openDocument(parseInt(btn.dataset.docOpen, 10)); });
  });
  document.querySelectorAll('[data-doc-row]').forEach(row => {
    row.addEventListener('click', (e) => {
      if (e.target.closest('button, a')) return;
      openDocument(parseInt(row.dataset.docRow, 10));
    });
  });
  document.querySelectorAll('[data-doc-edit]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      startDocEdit(DOCUMENTS.find(d => d.id === parseInt(btn.dataset.docEdit, 10)));
    });
  });
  document.querySelectorAll('[data-doc-del]').forEach(btn => {
    btn.addEventListener('click', (e) => { e.stopPropagation(); deleteDoc(parseInt(btn.dataset.docDel, 10)); });
  });
}

function articleRow(a) {
  // Glisser-deposer vers une categorie de la barre laterale : reserve a l'ecriture,
  // comme le reste des actions de modification (voir renderList/renderSidebar).
  return '<div class="article-row content-row' + (a.epingle ? ' pinned' : '') + (listCompact ? ' compact' : '') + '" data-art="' + a.id + '"' +
    (canWrite() ? ' draggable="true"' : '') + '>' +
    '<div class="title">' + esc(a.titre) +
      '<span class="badge ' + esc(a.statut) + '">' + esc(STATUS_LABELS[a.statut] || a.statut) + '</span>' +
      (a.format === 'markdown' ? '<span class="badge format">MD</span>' : '') +
      revueBadge(a.dateRevue) + '</div>' +
    '<div class="meta row-meta">' + esc(a.ref) + (a.categoryId ? ' - ' + esc(catPath(a.categoryId)) : '') +
      ' - modifié le ' + fmtDate(a.updatedAt) + ' par ' + esc(a.updatedBy) + '</div>' +
    ((a.tags || []).length ? '<div class="row-tags">' + a.tags.map(t => '<span class="tag-chip">' + esc(t) + '</span>').join('') + '</div>' : '') +
  '</div>';
}

function docRow(d) {
  const consultable = d.vue && d.vue !== 'telechargement';
  let actions = '<button class="btn primary small" data-doc-open="' + d.id + '">' +
    (consultable ? 'Consulter' : 'Ouvrir la fiche') + '</button>' +
    ' <a class="btn secondary small" style="text-decoration:none" href="/api/documents/' + d.id +
    '/file?download=1">Télécharger</a>';
  if (canWrite()) actions += ' <button class="btn secondary small" data-doc-edit="' + d.id + '">Modifier</button>';
  if (isAdmin()) actions += ' <button class="btn danger small" data-doc-del="' + d.id + '">Supprimer</button>';
  return '<div class="doc-row content-row' + (listCompact ? ' compact' : '') + '" data-doc-row="' + d.id + '">' +
    '<div style="flex:1;min-width:200px"><div class="title">' + esc(d.name) +
      (consultable ? '<span class="badge format">' + esc(d.vue.toUpperCase()) + '</span>' : '') + '</div>' +
    '<div class="meta row-meta">' + esc(d.ref) + ' - ' + fmtSize(d.size) +
      (d.categoryId ? ' - ' + esc(catPath(d.categoryId)) : '') +
      ' - déposé par ' + esc(d.by) + ' le ' + fmtDate(d.at) + '</div>' +
    (d.description ? '<div class="meta row-summary">' + esc(d.description) + '</div>' : '') +
    ((d.tags || []).length ? '<div class="row-tags">' + d.tags.map(t => '<span class="tag-chip">' + esc(t) + '</span>').join('') + '</div>' : '') +
    '</div><div style="white-space:nowrap">' + actions + '</div></div>';
}

// --- Lecture d'un article ----------------------------------------------------
// Fil d'Ariane cliquable : Tout le contenu > Categorie > Sous-categorie
function breadcrumb(catId) {
  const parts = ['<a href="#" data-bcat="">Tout le contenu</a>'];
  const chaine = [];
  let c = catById(catId);
  let garde = 0;
  while (c && garde++ < 50) { chaine.unshift(c); c = catById(c.parentId); }
  chaine.forEach(cat => parts.push('<a href="#" data-bcat="' + cat.id + '">' + esc(cat.name) + '</a>'));
  if (!chaine.length) parts.push('<span class="muted">Sans catégorie</span>');
  return parts.join(' <span class="sep">&gt;</span> ');
}

// Liens entrants : quels articles citent celui-ci
function backlinksHtml(article) {
  if (!article.backlinks || !article.backlinks.length) return '';
  return '<div class="backlinks"><h2>Cité par ' + article.backlinks.length + ' article(s)</h2>' +
    article.backlinks.map(b => '<div class="sum-item"><a href="#" data-goart="' + b.id + '">' +
      esc(b.titre) + '</a> <span class="muted">(' + esc(b.ref) + ')</span></div>').join('') + '</div>';
}

async function openArticle(id) {
  const local = ARTICLES.find(a => a.id === id);
  if (!local) return;
  currentArticleId = id;
  currentDocId = null;
  showPage();
  renderView(local);
  if (location.hash.toUpperCase() !== '#' + local.ref) history.replaceState(null, '', '#' + local.ref);
  // la fiche complete apporte les liens entrants
  try {
    const complet = await api('/api/articles/' + id);
    if (currentArticleId === id) renderView(complet);
  } catch (e) { /* la vue locale reste affichee */ }
}

function closeView() {
  currentArticleId = null;
  currentDocId = null;
  formInitial = null;
  if (/^#(ART|DOC)-/i.test(location.hash)) history.replaceState(null, '', location.pathname);
  showList();
  if (currentFilter.search && currentFilter.search.trim().length >= 2) {
    document.getElementById('search-results').style.display = '';
    document.getElementById('content-list').style.display = 'none';
  }
}

function getReaderPrefs() {
  try {
    const p = JSON.parse(localStorage.getItem('osm-bdc-reader-prefs') || '{}');
    return { size: p.size || 'normal', wide: !!p.wide };
  } catch (e) { return { size: 'normal', wide: false }; }
}
function saveReaderPrefs(p) {
  try { localStorage.setItem('osm-bdc-reader-prefs', JSON.stringify(p)); } catch (e) {}
}
function applyReaderPrefs(viewEl) {
  if (!viewEl) return;
  const p = getReaderPrefs();
  viewEl.classList.toggle('reader-compact', p.size === 'compact');
  viewEl.classList.toggle('reader-confort', p.size === 'confort');
  viewEl.classList.toggle('reader-wide', !!p.wide);
}

async function duplicateArticle(article) {
  try {
    const copie = await api('/api/articles/' + article.id + '/duplicate', { method: 'POST' });
    await loadAll();
    notify('Article dupliqué (' + copie.ref + ').');
    startArticleEdit(copie);
  } catch (e) { alert(e.message); }
}

function renderView(article) {
  const view = document.getElementById('article-view');
  view.style.display = '';
  const rp = getReaderPrefs();

  let primaryActions = '';
  if (canWrite()) primaryActions += '<button class="btn primary small" id="btn-edit-article">Modifier</button>';
  primaryActions += favoriButtonHtml('article', article.id);

  let menuItems =
    '<button type="button" id="btn-copy-ref">Copier la référence [[' + esc(article.ref) + ']]</button>';
  if (canWrite()) {
    menuItems +=
      '<button type="button" id="btn-duplicate-article">Dupliquer l’article</button>' +
      '<button type="button" id="btn-attach">Ajouter une pièce jointe</button>' +
      '<button type="button" id="btn-as-template">Enregistrer comme modèle</button>';
  }
  menuItems +=
    '<div class="action-menu-sep"></div>' +
    '<button type="button" id="btn-revisions">Versions de l’article</button>' +
    '<button type="button" id="btn-print">Exporter en PDF</button>' +
    '<button type="button" id="btn-export-md">Exporter en Markdown</button>' +
    '<div class="action-menu-sep"></div>' +
    '<div class="reader-prefs-row"><span>Texte</span><span class="reader-prefs-btns">' +
      '<button type="button" data-rsize="compact"' + (rp.size === 'compact' ? ' class="active"' : '') + '>A−</button>' +
      '<button type="button" data-rsize="normal"' + (rp.size === 'normal' ? ' class="active"' : '') + '>A</button>' +
      '<button type="button" data-rsize="confort"' + (rp.size === 'confort' ? ' class="active"' : '') + '>A+</button>' +
    '</span></div>' +
    '<div class="reader-prefs-row"><span>Largeur</span><span class="reader-prefs-btns">' +
      '<button type="button" data-rwide="0"' + (!rp.wide ? ' class="active"' : '') + '>Centré</button>' +
      '<button type="button" data-rwide="1"' + (rp.wide ? ' class="active"' : '') + '>Large</button>' +
    '</span></div>';
  if (isAdmin()) {
    menuItems += '<div class="action-menu-sep"></div>' +
      '<button type="button" class="danger-item" id="btn-delete-article">Mettre à la corbeille</button>';
  }

  const actions = '<div class="article-actions-bar">' +
    primaryActions +
    '<details class="action-menu" id="article-action-menu">' +
      '<summary class="btn secondary small">Actions ▾</summary>' +
      '<div class="action-menu-pop">' + menuItems + '</div>' +
    '</details>' +
    '<button class="btn secondary small" id="btn-close-view">Retour à la liste</button>' +
  '</div>';

  const comments = INSTANCE_SETTINGS.commentsEnabled
    ? '<div class="comments-section" id="comments-section">' +
        '<h2>Commentaires</h2>' +
        '<div id="comments-list" class="muted">Chargement…</div>' +
        '<div class="comment-form">' +
          '<textarea id="comment-text" class="comment-input" maxlength="' + 2000 +
            '" placeholder="Ajouter un commentaire…"></textarea>' +
          '<button class="btn primary small" id="btn-comment-send">Publier</button>' +
        '</div>' +
      '</div>'
    : '';
  let attachments = '';
  if ((article.attachments || []).length) {
    attachments = '<h2 style="margin-top:18px">Pièces jointes</h2>' + article.attachments.map(att =>
      '<div style="margin-bottom:6px"><a href="/api/attachments/' + encodeURIComponent(att.file) + '">' +
      esc(att.name) + '</a> <span class="muted">(' + fmtSize(att.size) + ', ' + esc(att.by) + ', ' + fmtDate(att.at) + ')</span>' +
      (canWrite() ? ' <button class="btn danger small" data-att="' + esc(att.file) + '">Retirer</button>' : '') +
      '</div>').join('');
  }
  view.innerHTML =
    '<div class="article-view" id="article-view-inner">' +
      '<div style="display:flex;gap:10px;align-items:flex-start;flex-wrap:wrap">' +
        '<h1 style="flex:1">' + esc(article.titre) +
          '<span class="badge ' + esc(article.statut) + '">' + esc(STATUS_LABELS[article.statut] || article.statut) + '</span>' +
          (article.format === 'markdown' ? '<span class="badge format">MD</span>' : '') +
          revueBadge(article.dateRevue) + '</h1>' +
        actions +
      '</div>' +
      '<div class="breadcrumb">' + breadcrumb(article.categoryId) + '</div>' +
      '<div class="muted" style="margin-bottom:10px">' + esc(article.ref) +
        ' <button type="button" class="copy-ref-btn" data-copy-ref="[[' + esc(article.ref) + ']]" title="Copier le lien interne">Copier [[' + esc(article.ref) + ']]</button>' +
        ' - créé le ' + fmtDate(article.createdAt) + ' par ' + esc(article.createdBy) +
        ' - modifié le ' + fmtDate(article.updatedAt) + ' par ' + esc(article.updatedBy) +
        (readingTime(article.contenuHtml) ? ' - ' + readingTime(article.contenuHtml) : '') +
        ' - <a href="#' + esc(article.ref) + '" class="permalink">lien direct</a></div>' +
      ((article.tags || []).length
        ? '<div style="margin-bottom:10px">' + article.tags.map(t =>
            '<span class="tag-chip tag-chip-link" data-tag="' + esc(t) + '">' + esc(t) + '</span>').join('') + '</div>' : '') +
      '<div class="article-layout">' +
        '<div id="article-toc"></div>' +
        '<div class="article-content" id="article-body">' +
          (article.contenuHtml || '<span class="muted">Article vide.</span>') + '</div>' +
      '</div>' +
      (canWrite() ? '<div class="edit-bottom">' +
        '<button class="btn secondary small" id="btn-edit-bottom">Modifier cet article</button></div>' : '') +
      backlinksHtml(article) +
      attachments +
      comments +
    '</div>';

  const innerView = document.getElementById('article-view-inner');
  applyReaderPrefs(innerView);

  // enrichissement du contenu rendu : liens internes resolus, copier code, taches, sommaire
  const body = document.getElementById('article-body');
  decorateContent(body, article);
  document.getElementById('article-toc').innerHTML = buildToc(body);
  document.querySelectorAll('#article-toc a[data-toc]').forEach(a => {
    a.addEventListener('click', (e) => {
      e.preventDefault();
      const cible = document.getElementById('sec-' + a.dataset.toc);
      if (cible) cible.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  });
  watchTocScroll(body);
  view.querySelectorAll('.breadcrumb a[data-bcat]').forEach(a => {
    a.addEventListener('click', (e) => {
      e.preventDefault();
      currentFilter.catId = a.dataset.bcat ? parseInt(a.dataset.bcat, 10) : undefined;
      currentFilter.pinned = false;
      renderSidebar();
      renderList();
    });
  });
  view.querySelectorAll('[data-goart]').forEach(a => {
    a.addEventListener('click', (e) => { e.preventDefault(); openArticle(parseInt(a.dataset.goart, 10)); });
  });
  view.querySelectorAll('[data-tag]').forEach(chip => {
    chip.addEventListener('click', () => browseTag(chip.dataset.tag).catch(e => alert(e.message)));
  });
  view.querySelectorAll('[data-copy-ref]').forEach(btn => {
    btn.addEventListener('click', () => copyToClipboard(btn.dataset.copyRef, 'Référence copiée : ' + btn.dataset.copyRef));
  });

  const menu = document.getElementById('article-action-menu');
  const closeMenu = () => { if (menu) menu.open = false; };
  document.getElementById('btn-close-view').addEventListener('click', closeView);
  const copyRefBtn = document.getElementById('btn-copy-ref');
  if (copyRefBtn) copyRefBtn.addEventListener('click', () => {
    closeMenu();
    copyToClipboard('[[' + article.ref + ']]', 'Référence copiée : [[' + article.ref + ']]');
  });
  const dupBtn = document.getElementById('btn-duplicate-article');
  if (dupBtn) dupBtn.addEventListener('click', () => { closeMenu(); duplicateArticle(article); });
  const editBtn = document.getElementById('btn-edit-article');
  if (editBtn) editBtn.addEventListener('click', () => startArticleEdit(article));
  const editBas = document.getElementById('btn-edit-bottom');
  if (editBas) editBas.addEventListener('click', () => startArticleEdit(article));
  const delBtn = document.getElementById('btn-delete-article');
  if (delBtn) delBtn.addEventListener('click', () => { closeMenu(); deleteArticle(article); });
  const attachBtn = document.getElementById('btn-attach');
  if (attachBtn) attachBtn.addEventListener('click', () => { closeMenu(); uploadAttachment(article); });
  const tplBtn = document.getElementById('btn-as-template');
  if (tplBtn) tplBtn.addEventListener('click', () => { closeMenu(); saveAsTemplate(article); });
  document.getElementById('btn-revisions').addEventListener('click', () => { closeMenu(); openRevisions(article); });
  document.getElementById('btn-print').addEventListener('click', () => {
    closeMenu();
    window.open('/api/articles/' + article.id + '/print', '_blank', 'noopener');
  });
  document.getElementById('btn-export-md').addEventListener('click', () => { closeMenu(); exportArticleMarkdown(article); });
  view.querySelectorAll('[data-rsize]').forEach(btn => {
    btn.addEventListener('click', () => {
      const p = getReaderPrefs();
      p.size = btn.dataset.rsize;
      saveReaderPrefs(p);
      applyReaderPrefs(innerView);
      view.querySelectorAll('[data-rsize]').forEach(b => b.classList.toggle('active', b === btn));
    });
  });
  view.querySelectorAll('[data-rwide]').forEach(btn => {
    btn.addEventListener('click', () => {
      const p = getReaderPrefs();
      p.wide = btn.dataset.rwide === '1';
      saveReaderPrefs(p);
      applyReaderPrefs(innerView);
      view.querySelectorAll('[data-rwide]').forEach(b => b.classList.toggle('active', b === btn));
    });
  });
  view.querySelectorAll('button[data-att]').forEach(btn => {
    btn.addEventListener('click', () => deleteAttachment(article, btn.dataset.att));
  });
  if (INSTANCE_SETTINGS.commentsEnabled) wireComments(article.id);
  wireFavoriButton();
  recordRecent('article', article.id);
}

// --- Commentaires (activables, brief 3d) ---------------------------------------
function commentRowHtml(c) {
  const peutSupprimer = ME && (ME.username === c.username || ME.role === 'admin');
  return '<div class="comment-row" data-comment="' + c.id + '">' +
    '<div class="comment-meta"><strong>' + esc(c.by) + '</strong> — ' + fmtDate(c.at) +
      (peutSupprimer
        ? ' <button type="button" class="comment-del" data-comment-del="' + c.id + '" title="Retirer ce commentaire">×</button>'
        : '') +
    '</div>' +
    '<div class="comment-text">' + esc(c.texte).replace(/\n/g, '<br>') + '</div>' +
  '</div>';
}

async function loadComments(articleId) {
  const box = document.getElementById('comments-list');
  if (!box) return;
  try {
    const liste = await api('/api/articles/' + articleId + '/comments');
    box.innerHTML = liste.length
      ? liste.map(commentRowHtml).join('')
      : '<div class="muted">Aucun commentaire pour le moment.</div>';
    box.querySelectorAll('[data-comment-del]').forEach(btn => {
      btn.addEventListener('click', () => deleteComment(articleId, parseInt(btn.dataset.commentDel, 10)));
    });
  } catch (e) { box.innerHTML = '<div class="muted">Commentaires indisponibles.</div>'; }
}

async function deleteComment(articleId, commentId) {
  if (!confirm('Retirer ce commentaire ? Action irréversible.')) return;
  try {
    await api('/api/articles/' + articleId + '/comments/' + commentId, { method: 'DELETE' });
    await loadComments(articleId);
  } catch (e) { alert(e.message); }
}

function wireComments(articleId) {
  loadComments(articleId);
  const zone = document.getElementById('comment-text');
  document.getElementById('btn-comment-send').addEventListener('click', async () => {
    const texte = zone.value.trim();
    if (!texte) return;
    try {
      await api('/api/articles/' + articleId + '/comments', { method: 'POST', body: JSON.stringify({ texte }) });
      zone.value = '';
      await loadComments(articleId);
    } catch (e) { alert(e.message); }
  });
}

async function deleteArticle(article) {
  if (!confirm('Mettre « ' + article.titre + ' » à la corbeille ? Il sera restaurable depuis l\u2019onglet Corbeille.')) return;
  try {
    await api('/api/articles/' + article.id, { method: 'DELETE' });
    closeView();
    await loadAll();
  } catch (e) { alert(e.message); }
}

function readFileAsDataURL(file) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = () => reject(new Error('Lecture du fichier impossible'));
    r.readAsDataURL(file);
  });
}

function uploadAttachment(article) {
  const input = document.createElement('input');
  input.type = 'file';
  input.addEventListener('change', async () => {
    const file = input.files[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) { alert('Fichier trop volumineux (5 Mo maximum)'); return; }
    try {
      const data = await readFileAsDataURL(file);
      await api('/api/articles/' + article.id + '/attachments', {
        method: 'POST', body: JSON.stringify({ name: file.name, dataBase64: data })
      });
      await loadAll();
    } catch (e) { alert(e.message); }
  });
  input.click();
}

async function deleteAttachment(article, file) {
  if (!confirm('Retirer cette pièce jointe ?')) return;
  try {
    await api('/api/articles/' + article.id + '/attachments/' + encodeURIComponent(file), { method: 'DELETE' });
    await loadAll();
  } catch (e) { alert(e.message); }
}

// --- Edition d'un article -----------------------------------------------------
// Saisie de tags en puces synchronisee avec le champ cache (#f-tags / #d-tags).
const TAG_INPUTS = {};

function renderTagChips(hiddenId) {
  const ctx = TAG_INPUTS[hiddenId];
  if (!ctx) return;
  const tags = String(ctx.hidden.value || '').split(',').map(s => s.trim()).filter(Boolean);
  ctx.chips.innerHTML = tags.map((t, i) =>
    '<span class="tag-pill">' + esc(t) +
      '<button type="button" data-tag-rm="' + i + '" title="Retirer ce tag">×</button>' +
    '</span>').join('');
  ctx.chips.querySelectorAll('[data-tag-rm]').forEach(btn => {
    btn.addEventListener('click', () => {
      const idx = parseInt(btn.dataset.tagRm, 10);
      const next = tags.filter((_, j) => j !== idx);
      ctx.hidden.value = next.join(', ');
      renderTagChips(hiddenId);
    });
  });
}

function addTagsToInput(hiddenId, raw) {
  const ctx = TAG_INPUTS[hiddenId];
  if (!ctx) return;
  const existants = String(ctx.hidden.value || '').split(',').map(s => s.trim()).filter(Boolean);
  const ajouts = String(raw || '').split(',').map(s => s.trim()).filter(Boolean);
  let modifie = false;
  ajouts.forEach(t => {
    if (!existants.some(x => foldAccentsClient(x) === foldAccentsClient(t))) {
      existants.push(t);
      modifie = true;
    }
  });
  if (modifie) {
    ctx.hidden.value = existants.join(', ');
    renderTagChips(hiddenId);
  }
}

function wireTagInput(hiddenId, chipsId, entryId) {
  const hidden = document.getElementById(hiddenId);
  const chips = document.getElementById(chipsId);
  const entry = document.getElementById(entryId);
  if (!hidden || !chips || !entry) return;
  TAG_INPUTS[hiddenId] = { hidden, chips, entry };
  const commit = () => {
    if (!entry.value.trim()) return;
    addTagsToInput(hiddenId, entry.value);
    entry.value = '';
  };
  entry.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      commit();
    } else if (e.key === 'Backspace' && !entry.value) {
      const tags = String(hidden.value || '').split(',').map(s => s.trim()).filter(Boolean);
      if (tags.length) {
        tags.pop();
        hidden.value = tags.join(', ');
        renderTagChips(hiddenId);
      }
    }
  });
  entry.addEventListener('blur', commit);
  entry.addEventListener('change', commit);
}

function setFocusMode(on) {
  document.body.classList.toggle('focus-mode', !!on);
  const btn = document.getElementById('btn-focus-mode');
  if (btn) btn.textContent = on ? 'Quitter le mode Focus' : 'Mode Focus';
  const props = document.getElementById('edit-props');
  if (props && on) props.open = false;
}

function updatePropsSummary() {
  const sum = document.getElementById('edit-props-summary');
  if (!sum) return;
  const catSel = document.getElementById('f-categorie');
  const catTxt = catSel && catSel.selectedOptions[0] ? catSel.selectedOptions[0].textContent.trim() : 'Sans catégorie';
  const fmt = document.getElementById('f-format').value === 'markdown' ? 'Markdown' : 'Éditeur riche';
  const statut = STATUS_LABELS[document.getElementById('f-statut').value] || document.getElementById('f-statut').value;
  const rev = document.getElementById('f-date-revue').value;
  sum.textContent = catTxt + ' · ' + fmt + ' · ' + statut + (rev ? ' · revue ' + fmtDateOnly(rev) : '');
}

function updateWordCount() {
  const el = document.getElementById('edit-word-count');
  if (!el) return;
  const isMd = document.getElementById('f-format').value === 'markdown';
  const brut = isMd
    ? document.getElementById('f-contenu-md').value
    : BlockEditor.getHtml().replace(/<[^>]*>/g, ' ');
  const mots = brut.trim() ? brut.trim().split(/\s+/).length : 0;
  const mins = Math.max(1, Math.round(mots / 200));
  el.textContent = mots ? (mots + ' mot' + (mots > 1 ? 's' : '') + ' · ~' + mins + ' min') : '0 mot';
}

function syncFormatEditors() {
  const md = document.getElementById('f-format').value === 'markdown';
  document.getElementById('editor-html').style.display = md ? 'none' : '';
  document.getElementById('editor-md').style.display = md ? '' : 'none';
  updatePropsSummary();
  updateWordCount();
  if (md) schedulePreview();
}
// Bascule entre editeur riche et Markdown : le contenu deja saisi dans l'autre
// format n'est pas converti automatiquement, l'utilisateur est prevenu.
document.getElementById('f-format').addEventListener('change', () => {
  const format = document.getElementById('f-format').value;
  const aDuHtml = !BlockEditor.isEmpty();
  const aDuMd = document.getElementById('f-contenu-md').value.trim();
  if ((format === 'markdown' && aDuHtml) || (format === 'html' && aDuMd)) {
    alert('Le contenu d\u00e9j\u00e0 saisi dans l\u2019autre format n\u2019est pas converti automatiquement : copiez-le manuellement si besoin.');
  }
  syncFormatEditors();
});

// Empreinte du formulaire, pour detecter les modifications non enregistrees
function formSnapshot() {
  return JSON.stringify([
    document.getElementById('f-titre').value,
    document.getElementById('f-categorie').value,
    document.getElementById('f-format').value,
    document.getElementById('f-statut').value,
    document.getElementById('f-epingle').value,
    document.getElementById('f-tags').value,
    document.getElementById('f-date-revue').value,
    BlockEditor.getHtml(),
    document.getElementById('f-contenu-md').value
  ]);
}
let formInitial = null;

// Sauvegarde automatique du brouillon (localStorage, jamais envoyee au serveur avant
// un Enregistrer explicite) : PUT /api/articles/:id cree une version archivee et une
// entree d'historique a chaque appel qui change le contenu (pushRevision, server.js),
// un appel periodique pendant la frappe transformerait ca en bruit. Un seul
// emplacement global (un seul article editable a la fois dans cette interface).
let autosaveTimer = null;
function loadDraftFor(articleId) {
  try {
    const d = JSON.parse(localStorage.getItem('osm-bdc-draft') || 'null');
    return d && d.articleId === articleId ? d : null;
  } catch (e) { return null; }
}
function clearDraft() {
  try { localStorage.removeItem('osm-bdc-draft'); } catch (e) {}
  const st = document.getElementById('edit-draft-status');
  if (st) st.textContent = '';
}
function autosaveTick() {
  if (formInitial === null) { clearInterval(autosaveTimer); autosaveTimer = null; return; }
  if (formSnapshot() === formInitial) return;
  try {
    const now = Date.now();
    localStorage.setItem('osm-bdc-draft', JSON.stringify({
      articleId: editingArticleId, snapshot: formSnapshot(), at: now
    }));
    const st = document.getElementById('edit-draft-status');
    if (st) st.textContent = 'Brouillon local sauvegardé à ' + new Date(now).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  } catch (e) {}
}

function startArticleEdit(article, opts) {
  const opt = opts || {};
  editingArticleId = article ? article.id : null;
  editingArticleUpdatedAt = article ? (article.updatedAt || null) : null;
  document.getElementById('edit-title').textContent = article ? 'Modifier l\u2019article' : 'Nouvel article';
  const st = document.getElementById('edit-draft-status');
  if (st) st.textContent = '';
  document.getElementById('f-titre').value = article ? article.titre : (opt.initialTitle || '');
  const defaultCat = article ? article.categoryId
    : (opt.categoryId !== undefined ? opt.categoryId
      : (typeof currentFilter.catId === 'number' ? currentFilter.catId : null));
  document.getElementById('f-categorie').innerHTML = categorySelectOptions(defaultCat, true);
  document.getElementById('f-format').value = article ? article.format : 'html';
  document.getElementById('f-statut').value = article ? article.statut : 'brouillon';
  document.getElementById('f-epingle').value = article && article.epingle ? '1' : '';
  document.getElementById('f-tags').value = article ? (article.tags || []).join(', ') : '';
  const tagEntry = document.getElementById('f-tags-entry');
  if (tagEntry) tagEntry.value = '';
  renderTagChips('f-tags');
  document.getElementById('f-date-revue').value = article && article.dateRevue ? article.dateRevue : '';
  if (article && article.format === 'markdown') {
    document.getElementById('f-contenu-md').value = article.contenu || '';
    BlockEditor.mount('');
  } else {
    BlockEditor.mount(article ? (article.contenu || '') : '');
    document.getElementById('f-contenu-md').value = '';
  }
  fillTemplateSelector(!article);
  syncFormatEditors();
  setView('edition');
  formInitial = formSnapshot();
  document.getElementById('f-titre').focus();
  if (document.getElementById('f-format').value === 'markdown') refreshPreview();
  const brouillon = loadDraftFor(editingArticleId);
  if (brouillon && brouillon.snapshot !== formInitial) {
    const quand = new Date(brouillon.at).toLocaleString('fr-FR');
    if (confirm('Un brouillon non enregistré du ' + quand + ' a été trouvé pour cet article. Le restaurer ?')) {
      const [titre, categorieId, format, statut, epingle, tags, dateRevue, contenuHtml, contenuMd] = JSON.parse(brouillon.snapshot);
      document.getElementById('f-titre').value = titre;
      document.getElementById('f-categorie').value = categorieId;
      document.getElementById('f-format').value = format;
      document.getElementById('f-statut').value = statut;
      document.getElementById('f-epingle').value = epingle;
      document.getElementById('f-tags').value = tags;
      renderTagChips('f-tags');
      document.getElementById('f-date-revue').value = dateRevue;
      BlockEditor.mount(contenuHtml);
      document.getElementById('f-contenu-md').value = contenuMd;
      syncFormatEditors();
      // formInitial reste l'etat charge depuis le serveur : le brouillon restaure doit
      // rester detecte comme non enregistre par le beforeunload/leaveEditIfNeeded existants.
    } else {
      clearDraft();
    }
  }
  if (autosaveTimer) clearInterval(autosaveTimer);
  autosaveTimer = setInterval(autosaveTick, 4000);
}

// mode : false = enregistrer et revenir sur la page ; 'stay' = enregistrer en
// restant dans l'editeur (Ctrl+S) ; true = silencieux (avant ajout d'image).
async function saveArticle(mode, forceOverwrite) {
  const tagEntry = document.getElementById('f-tags-entry');
  if (tagEntry && tagEntry.value.trim()) {
    addTagsToInput('f-tags', tagEntry.value);
    tagEntry.value = '';
  }
  const format = document.getElementById('f-format').value;
  const payload = {
    titre: document.getElementById('f-titre').value,
    categoryId: document.getElementById('f-categorie').value || null,
    format,
    statut: document.getElementById('f-statut').value,
    epingle: document.getElementById('f-epingle').value === '1',
    tags: document.getElementById('f-tags').value.split(',').map(s => s.trim()).filter(Boolean),
    dateRevue: document.getElementById('f-date-revue').value || null,
    contenu: format === 'markdown'
      ? document.getElementById('f-contenu-md').value
      : BlockEditor.getHtml()
  };
  if (editingArticleId && editingArticleUpdatedAt && !forceOverwrite) {
    payload.expectedUpdatedAt = editingArticleUpdatedAt;
  }
  if (!payload.titre.trim()) { alert('Le titre est obligatoire'); return null; }
  try {
    let saved;
    if (editingArticleId) {
      saved = await api('/api/articles/' + editingArticleId, { method: 'PUT', body: JSON.stringify(payload) });
    } else {
      saved = await api('/api/articles', { method: 'POST', body: JSON.stringify(payload) });
    }
    editingArticleId = saved.id;
    editingArticleUpdatedAt = saved.updatedAt || null;
    if (!mode) {
      formInitial = formSnapshot();
      clearDraft();
      setFocusMode(false);
      await loadAll();
      openArticle(saved.id);   // retour sur la page de l'article enregistre
    } else {
      formInitial = formSnapshot();
      clearDraft();
      ARTICLES = await api('/api/articles');
      renderSidebar();
      if (mode === 'stay') {
        const heure = new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
        const st = document.getElementById('edit-draft-status');
        if (st) st.textContent = 'Enregistré à ' + heure;
        document.getElementById('edit-title').textContent = 'Modifier l\u2019article';
        document.getElementById('f-template-row').style.display = 'none';
        notify('Article enregistré à ' + heure + '.');
      }
    }
    return saved;
  } catch (e) {
    if (e.status === 409 && !forceOverwrite) {
      if (confirm(e.message + '\n\nEnregistrer quand même votre version (la version serveur restera archivée dans l\u2019historique des versions) ?')) {
        return saveArticle(mode, true);
      }
      return null;
    }
    alert(e.message);
    return null;
  }
}

// --- Documents ------------------------------------------------------------------
let docFileData = null;
let docFileName = null;

function startDocEdit(doc) {
  editingDocId = doc ? doc.id : null;
  docFileData = null;
  docFileName = null;
  document.getElementById('doc-edit-title').textContent = doc ? 'Modifier le document' : 'Ajouter un document';
  document.getElementById('doc-file-row').style.display = '';
  const lbl = document.getElementById('doc-file-label');
  if (lbl) {
    lbl.textContent = doc
      ? 'Remplacer le fichier (optionnel — laisser vide pour conserver le fichier actuel)'
      : 'Fichier (PDF ou autre, 20 Mo maximum)';
  }
  document.getElementById('d-file').value = '';
  document.getElementById('d-name').value = doc ? doc.name : '';
  document.getElementById('d-categorie').innerHTML = categorySelectOptions(
    doc ? doc.categoryId : (typeof currentFilter.catId === 'number' ? currentFilter.catId : null), true);
  document.getElementById('d-description').value = doc ? (doc.description || '') : '';
  document.getElementById('d-tags').value = doc ? (doc.tags || []).join(', ') : '';
  const dTagEntry = document.getElementById('d-tags-entry');
  if (dTagEntry) dTagEntry.value = '';
  renderTagChips('d-tags');
  setView('editionDoc');
  document.getElementById('d-name').focus();
}

document.getElementById('d-file').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  if (!file) { docFileData = null; docFileName = null; return; }
  if (file.size > 20 * 1024 * 1024) { alert('Fichier trop volumineux (20 Mo maximum)'); e.target.value = ''; return; }
  docFileData = await readFileAsDataURL(file);
  docFileName = file.name;
  if (!document.getElementById('d-name').value.trim()) {
    document.getElementById('d-name').value = file.name;
  }
});

async function saveDoc() {
  const payload = {
    name: document.getElementById('d-name').value.trim(),
    categoryId: document.getElementById('d-categorie').value || null,
    description: document.getElementById('d-description').value,
    tags: document.getElementById('d-tags').value.split(',').map(s => s.trim()).filter(Boolean)
  };
  try {
    if (editingDocId) {
      if (docFileData) {
        payload.dataBase64 = docFileData;
        payload.fileName = docFileName || payload.name;
      }
      await api('/api/documents/' + editingDocId, { method: 'PUT', body: JSON.stringify(payload) });
    } else {
      if (!docFileData) { alert('Choisissez un fichier'); return; }
      if (!payload.name) { alert('Le nom est obligatoire'); return; }
      payload.dataBase64 = docFileData;
      const cree = await api('/api/documents', { method: 'POST', body: JSON.stringify(payload) });
      await loadAll();
      openDocument(cree.id);
      return;
    }
    const cible = editingDocId;
    await loadAll();
    if (cible) openDocument(cible); else showList();
  } catch (e) { alert(e.message); }
}

async function deleteDoc(id) {
  const doc = DOCUMENTS.find(d => d.id === id);
  if (!doc || !confirm('Mettre « ' + doc.name + ' » à la corbeille ? Il sera restaurable depuis l\u2019onglet Corbeille.')) return;
  try {
    await api('/api/documents/' + id, { method: 'DELETE' });
    await loadAll();
  } catch (e) { alert(e.message); }
}

// --- Gestion des categories -----------------------------------------------------
async function openCatsModal() {
  if (isAdmin()) { try { GROUPS = await api('/api/groups'); } catch (e) { GROUPS = []; } }
  editingCatId = null;
  renderCatsModal();
  document.getElementById('modal-cats').classList.add('open');
}

function renderCatsModal() {
  document.getElementById('cats-tree').innerHTML = flatTree().map(({ cat, depth }) =>
    '<div class="cat-line" style="padding-left:' + (depth * 16) + 'px">' +
      '<span style="flex:1">' + esc(cat.name) +
      (cat.restricted ? ' <span class="lock-mark">[R]</span>' : '') + '</span>' +
      '<button class="btn secondary small" data-cat-edit="' + cat.id + '">Modifier</button>' +
      (isAdmin() ? ' <button class="btn danger small" data-cat-del="' + cat.id + '">Supprimer</button>' : '') +
    '</div>'
  ).join('') || '<div class="muted">Aucune catégorie.</div>';
  document.querySelectorAll('[data-cat-edit]').forEach(btn => {
    btn.addEventListener('click', () => startCatEdit(parseInt(btn.dataset.catEdit, 10)));
  });
  document.querySelectorAll('[data-cat-del]').forEach(btn => {
    btn.addEventListener('click', () => deleteCat(parseInt(btn.dataset.catDel, 10)));
  });
  fillCatForm();
}

function fillCatForm() {
  const cat = editingCatId ? catById(editingCatId) : null;
  document.getElementById('cat-form-title').textContent = cat ? 'Modifier « ' + cat.name + ' »' : 'Nouvelle catégorie';
  document.getElementById('c-name').value = cat ? cat.name : '';
  document.getElementById('c-parent').innerHTML = '<option value="">(Racine)</option>' +
    categorySelectOptions(cat ? cat.parentId : (typeof currentFilter.catId === 'number' ? currentFilter.catId : null),
      false, cat ? cat.id : null);
  const block = document.getElementById('c-groups-block');
  if (isAdmin()) {
    block.style.display = '';
    document.getElementById('c-groups').innerHTML = GROUPS.length ? GROUPS.map(g =>
      '<label style="display:block;margin-bottom:4px;color:var(--text-color)">' +
      '<input type="checkbox" value="' + g.id + '"' +
      (cat && (cat.groupIds || []).includes(g.id) ? ' checked' : '') + '> ' + esc(g.name) + '</label>'
    ).join('') : '<div class="muted">Aucun groupe défini (onglet Utilisateurs et groupes).</div>';
  } else {
    block.style.display = 'none';
  }
}

function startCatEdit(id) { editingCatId = id; fillCatForm(); }

async function saveCat() {
  const payload = {
    name: document.getElementById('c-name').value,
    parentId: document.getElementById('c-parent').value || null
  };
  if (isAdmin()) {
    payload.groupIds = Array.from(document.querySelectorAll('#c-groups input:checked'))
      .map(i => parseInt(i.value, 10));
  }
  try {
    if (editingCatId) {
      await api('/api/categories/' + editingCatId, { method: 'PUT', body: JSON.stringify(payload) });
    } else {
      await api('/api/categories', { method: 'POST', body: JSON.stringify(payload) });
    }
    CATEGORIES = await api('/api/categories');
    editingCatId = null;
    renderCatsModal();
    renderSidebar();
    renderList();
  } catch (e) { alert(e.message); }
}

async function deleteCat(id) {
  const cat = catById(id);
  if (!cat || !confirm('Supprimer la catégorie « ' + cat.name + ' » ? (possible uniquement si elle est vide)')) return;
  try {
    await api('/api/categories/' + id, { method: 'DELETE' });
    CATEGORIES = await api('/api/categories');
    if (currentFilter.catId === id) currentFilter.catId = undefined;
    editingCatId = null;
    renderCatsModal();
    renderSidebar();
    renderList();
  } catch (e) { alert(e.message); }
}

// --- Historique ---------------------------------------------------------------
async function loadHistory() {
  const items = await api('/api/history?limit=300');
  if (!items.length) {
    document.getElementById('history-table').innerHTML = '<div class="muted">Aucune action enregistrée.</div>';
    return;
  }
  document.getElementById('history-table').innerHTML =
    '<table class="data"><thead><tr><th>Date</th><th>Utilisateur</th><th>Action</th><th>Élément</th><th>Détails</th></tr></thead><tbody>' +
    items.map(h =>
      '<tr><td>' + fmtDate(h.date) + '</td><td>' + esc(h.user) + '</td><td>' +
      esc(ACTION_LABELS[h.action] || h.action) + '</td><td>' +
      (h.titre ? esc((h.ref ? h.ref + ' - ' : '') + h.titre) : '<span class="muted">-</span>') +
      '</td><td>' + esc(h.details || '') + '</td></tr>'
    ).join('') + '</tbody></table>';
}

// --- Utilisateurs et groupes -----------------------------------------------------
function isStandalone() { return !!(ME && ME.authMode === 'standalone'); }
let editingUsername = null;

function openUserModal(user) {
  editingUsername = user ? user.username : null;
  document.getElementById('modal-user-title').textContent = user ? 'Modifier le compte' : 'Nouveau compte';
  const uInput = document.getElementById('u-username');
  uInput.value = user ? user.username : '';
  uInput.disabled = !!user;
  document.getElementById('u-display').value = user ? user.displayName : '';
  document.getElementById('u-role').value = user ? user.role : 'redacteur';
  document.getElementById('u-password').value = '';
  document.getElementById('u-password-label').textContent = user
    ? 'Nouveau mot de passe (laisser vide pour ne pas changer)'
    : 'Mot de passe (8 caractères minimum)';
  document.getElementById('modal-user').classList.add('open');
  (user ? document.getElementById('u-display') : uInput).focus();
}

async function saveUser() {
  const username = document.getElementById('u-username').value.trim();
  const displayName = document.getElementById('u-display').value.trim();
  const role = document.getElementById('u-role').value;
  const password = document.getElementById('u-password').value;
  try {
    if (editingUsername) {
      const payload = { displayName, role };
      if (password) payload.password = password;
      await api('/api/users/' + encodeURIComponent(editingUsername), { method: 'PUT', body: JSON.stringify(payload) });
      notify('Compte mis à jour.');
    } else {
      await api('/api/users', { method: 'POST', body: JSON.stringify({ username, displayName, role, password }) });
      notify('Compte créé.');
    }
    document.getElementById('modal-user').classList.remove('open');
    await loadUsers();
  } catch (e) { alert(e.message); }
}

async function deleteUser(username) {
  if (!confirm('Supprimer définitivement le compte « ' + username + ' » ?')) return;
  try {
    await api('/api/users/' + encodeURIComponent(username), { method: 'DELETE' });
    notify('Compte supprimé.');
    await loadUsers();
  } catch (e) { alert(e.message); }
}

function openPasswordModal() {
  document.getElementById('p-current').value = '';
  document.getElementById('p-new').value = '';
  document.getElementById('p-confirm').value = '';
  document.getElementById('modal-password').classList.add('open');
  document.getElementById('p-current').focus();
}

async function saveOwnPassword() {
  const currentPassword = document.getElementById('p-current').value;
  const newPassword = document.getElementById('p-new').value;
  const confirmPass = document.getElementById('p-confirm').value;
  if (newPassword !== confirmPass) { alert('Les deux nouveaux mots de passe ne correspondent pas'); return; }
  try {
    const out = await api('/api/me/password', { method: 'POST', body: JSON.stringify({ currentPassword, newPassword }) });
    document.getElementById('modal-password').classList.remove('open');
    if (!out.defaultPassword) document.getElementById('default-pass-banner').style.display = 'none';
    notify('Mot de passe mis à jour.');
  } catch (e) { alert(e.message); }
}

async function loadUsers() {
  [USERS, GROUPS] = await Promise.all([api('/api/users'), api('/api/groups')]);
  const autonome = isStandalone();
  document.getElementById('users-table').innerHTML = USERS.length ?
    '<table class="data"><thead><tr><th>Identifiant</th><th>Nom affiché</th><th>Rôle</th><th>Groupes</th>' +
    (autonome ? '<th></th>' : '') + '</tr></thead><tbody>' +
    USERS.map(u =>
      '<tr><td>' + esc(u.username) + '</td><td>' + esc(u.displayName) + '</td>' +
      '<td><span class="badge role">' + esc(ROLE_LABELS[u.role] || u.role) + '</span></td>' +
      '<td>' + esc(GROUPS.filter(g => (g.members || []).includes(u.username)).map(g => g.name).join(', ') || '-') + '</td>' +
      (autonome
        ? '<td style="text-align:right;white-space:nowrap">' +
            '<button class="btn secondary small" data-uedit="' + esc(u.username) + '">Modifier</button> ' +
            (ME && u.username !== ME.username
              ? '<button class="btn danger small" data-udel="' + esc(u.username) + '">Supprimer</button>'
              : '') +
          '</td>'
        : '') +
      '</tr>'
    ).join('') + '</tbody></table>'
    : '<div class="muted">Aucun compte avec un accès à OSM-BDC.</div>';
  if (autonome) {
    document.querySelectorAll('#users-table [data-uedit]').forEach(btn => {
      btn.addEventListener('click', () => openUserModal(USERS.find(u => u.username === btn.dataset.uedit)));
    });
    document.querySelectorAll('#users-table [data-udel]').forEach(btn => {
      btn.addEventListener('click', () => deleteUser(btn.dataset.udel));
    });
  }

  document.getElementById('groups-table').innerHTML = GROUPS.length ?
    '<table class="data"><thead><tr><th>Groupe</th><th>Membres</th><th></th></tr></thead><tbody>' +
    GROUPS.map(g =>
      '<tr><td>' + esc(g.name) + '</td><td>' + esc((g.members || []).join(', ') || '-') + '</td>' +
      '<td style="text-align:right">' +
        '<button class="btn secondary small" data-gedit="' + g.id + '">Modifier</button> ' +
        '<button class="btn danger small" data-gdel="' + g.id + '">Supprimer</button>' +
      '</td></tr>'
    ).join('') + '</tbody></table>'
    : '<div class="muted">Aucun groupe. Créez-en un pour restreindre l\u2019accès à une catégorie.</div>';
  document.querySelectorAll('#groups-table [data-gedit]').forEach(btn => {
    btn.addEventListener('click', () => openGroupModal(GROUPS.find(g => g.id === parseInt(btn.dataset.gedit, 10))));
  });
  document.querySelectorAll('#groups-table [data-gdel]').forEach(btn => {
    btn.addEventListener('click', async () => {
      const g = GROUPS.find(x => x.id === parseInt(btn.dataset.gdel, 10));
      if (!g || !confirm('Supprimer le groupe « ' + g.name + ' » ? Les catégories qui lui étaient réservées redeviendront visibles selon leurs autres groupes.')) return;
      try {
        await api('/api/groups/' + g.id, { method: 'DELETE' });
        await loadUsers();
      } catch (e) { alert(e.message); }
    });
  });
}

function openGroupModal(group) {
  editingGroupId = group ? group.id : null;
  document.getElementById('modal-group-title').textContent = group ? 'Modifier le groupe' : 'Nouveau groupe';
  document.getElementById('g-name').value = group ? group.name : '';
  document.getElementById('g-members').innerHTML = USERS.map(u =>
    '<label style="display:block;margin-bottom:4px;color:var(--text-color)">' +
    '<input type="checkbox" value="' + esc(u.username) + '"' +
    (group && (group.members || []).includes(u.username) ? ' checked' : '') + '> ' +
    esc(u.displayName) + ' (' + esc(u.username) + ')</label>'
  ).join('');
  document.getElementById('modal-group').classList.add('open');
}

async function saveGroup() {
  const payload = {
    name: document.getElementById('g-name').value,
    members: Array.from(document.querySelectorAll('#g-members input:checked')).map(i => i.value)
  };
  try {
    if (editingGroupId) {
      await api('/api/groups/' + editingGroupId, { method: 'PUT', body: JSON.stringify(payload) });
    } else {
      const g = await api('/api/groups', { method: 'POST', body: JSON.stringify(payload) });
      if (payload.members.length) {
        await api('/api/groups/' + g.id, { method: 'PUT', body: JSON.stringify({ members: payload.members }) });
      }
    }
    document.getElementById('modal-group').classList.remove('open');
    await loadUsers();
  } catch (e) { alert(e.message); }
}

// --- Export / import -----------------------------------------------------------
function setupExportImport() {
  if (!isAdmin()) return;
  document.getElementById('btn-export').style.display = '';
  document.getElementById('btn-import').style.display = '';
  document.getElementById('btn-export').addEventListener('click', () => { location.href = '/api/export-archive'; });
  document.getElementById('btn-import').addEventListener('click', () => {
    document.getElementById('import-file').click();
  });
  document.getElementById('import-file').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    try { await importFile(file); } catch (err) { alert('Import impossible : ' + err.message); }
  });
}

// Import d'une archive ZIP complete (fichiers compris) ou d'un ancien export
// JSON (metadonnees seules : les fichiers absents sont signales a la fin).
async function importFile(file) {
  const estZip = /\.zip$/i.test(file.name) || file.type === 'application/zip';
  let out;
  if (estZip) {
    if (!confirm('Remplacer toute la base de connaissance par le contenu de « ' + file.name + ' » ?\n\n' +
      'Articles, catégories, documents, images et PDF seront restaurés depuis l\u2019archive. ' +
      'Une sauvegarde de sécurité complète de l\u2019état actuel est créée avant le remplacement.')) return;
    out = await api('/api/import-archive', {
      method: 'POST', body: file, headers: { 'Content-Type': 'application/zip' }
    });
  } else {
    const data = JSON.parse(await file.text());
    if (!confirm('Remplacer toute la base de connaissance par cet export JSON ?\n\n' +
      'Attention : un export JSON ne contient pas les fichiers (images, PDF, pièces jointes). ' +
      'Préférez une archive ZIP produite par « Exporter tout (ZIP) ». ' +
      'Une sauvegarde de sécurité complète sera créée avant le remplacement.')) return;
    out = await api('/api/import', { method: 'POST', body: JSON.stringify(data) });
  }
  let msg = 'Import effectué : ' + out.articles + ' article(s), ' + out.documents + ' document(s)';
  if (estZip) msg += ', ' + out.fichiers + ' fichier(s) restauré(s)';
  msg += '.';
  if (out.manquants) {
    msg += '\n\n' + out.manquants + ' fichier(s) (images, PDF, pièces jointes) sont référencés mais absents ' +
      'de ce serveur : ils s\u2019afficheront comme introuvables.' +
      (estZip ? '' : ' Importez plutôt une archive ZIP complète.');
  }
  msg += '\n\nSauvegarde de sécurité : ' + out.safety;
  alert(msg);
  closeView();
  await loadAll();
}


// --- Versions d'un article (journal de modification) ----------------------------
let revArticle = null;

async function openRevisions(article) {
  revArticle = article;
  document.getElementById('modal-rev-title').textContent = 'Versions de « ' + article.titre + ' »';
  document.getElementById('rev-detail').innerHTML = '';
  document.getElementById('modal-revisions').classList.add('open');
  try {
    const list = await api('/api/articles/' + article.id + '/revisions');
    document.getElementById('rev-list').innerHTML = list.length
      ? '<table class="data"><thead><tr><th>Version</th><th>Archivée le</th><th>Par</th><th>Titre</th><th>Taille</th><th></th></tr></thead><tbody>' +
        list.map(r =>
          '<tr><td>' + r.rev + '</td><td>' + fmtDate(r.at) + '</td><td>' + esc(r.by) + '</td>' +
          '<td>' + esc(r.titre) + '</td><td>' + r.taille + ' car.</td>' +
          '<td style="text-align:right"><button class="btn secondary small" data-rev="' + r.rev + '">Comparer</button>' +
          (canWrite() ? ' <button class="btn primary small" data-revrestore="' + r.rev + '">Restaurer</button>' : '') +
          '</td></tr>').join('') + '</tbody></table>'
      : '<div class="muted">Aucune version archivée : l\u2019article n\u2019a pas encore été modifié depuis sa création.</div>';
    document.querySelectorAll('#rev-list [data-rev]').forEach(btn => {
      btn.addEventListener('click', () => showRevision(parseInt(btn.dataset.rev, 10)));
    });
    document.querySelectorAll('#rev-list [data-revrestore]').forEach(btn => {
      btn.addEventListener('click', () => restoreRevision(parseInt(btn.dataset.revrestore, 10)));
    });
  } catch (e) { alert(e.message); }
}

// Comparaison ligne a ligne (plus longue sous-sequence commune) entre la version
// archivee et la version actuelle. Purement visuel, cote client.
// On ecarte d'abord le prefixe et le suffixe communs pour eviter une matrice
// O(m*n) inutilement grande sur les longs articles.
function diffLines(oldText, newText) {
  const aFull = String(oldText || '').split('\n');
  const bFull = String(newText || '').split('\n');
  let start = 0;
  while (start < aFull.length && start < bFull.length && aFull[start] === bFull[start]) start++;
  let endA = aFull.length - 1, endB = bFull.length - 1;
  while (endA >= start && endB >= start && aFull[endA] === bFull[endB]) { endA--; endB--; }
  const out = [];
  for (let k = 0; k < start; k++) out.push({ t: '=', l: aFull[k] });
  const a = aFull.slice(start, endA + 1);
  const b = bFull.slice(start, endB + 1);
  const m = a.length, n = b.length;
  if (m * n > 2000000) {
    // garde-fou memoire sur un diff gigantesque : affichage direct avant/apres
    a.forEach(l => out.push({ t: '-', l }));
    b.forEach(l => out.push({ t: '+', l }));
  } else {
    const lcs = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
    for (let i = m - 1; i >= 0; i--) {
      for (let j = n - 1; j >= 0; j--) {
        lcs[i][j] = a[i] === b[j] ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1]);
      }
    }
    let i = 0, j = 0;
    while (i < m && j < n) {
      if (a[i] === b[j]) { out.push({ t: '=', l: a[i] }); i++; j++; }
      else if (lcs[i + 1][j] >= lcs[i][j + 1]) { out.push({ t: '-', l: a[i] }); i++; }
      else { out.push({ t: '+', l: b[j] }); j++; }
    }
    while (i < m) { out.push({ t: '-', l: a[i++] }); }
    while (j < n) { out.push({ t: '+', l: b[j++] }); }
  }
  for (let k = endA + 1; k < aFull.length; k++) out.push({ t: '=', l: aFull[k] });
  return out;
}

async function showRevision(rev) {
  try {
    const data = await api('/api/articles/' + revArticle.id + '/revisions/' + rev);
    const diff = diffLines(data.contenu, revArticle.contenu);
    const changed = diff.filter(d => d.t !== '=').length;
    document.getElementById('rev-detail').innerHTML =
      '<h2>Différences entre la version ' + rev + ' et la version actuelle</h2>' +
      '<div class="muted" style="margin-bottom:8px">' +
        (changed ? changed + ' ligne(s) modifiée(s). Les lignes en rouge ont été retirées, en vert ajoutées.'
                 : 'Contenu identique à la version actuelle.') + '</div>' +
      '<div class="diff-box">' + diff.map(d =>
        '<div class="diff-line ' + (d.t === '-' ? 'del' : d.t === '+' ? 'add' : '') + '">' +
        esc((d.t === '=' ? '\u00a0\u00a0' : d.t + ' ') + d.l) + '</div>').join('') + '</div>';
  } catch (e) { alert(e.message); }
}

async function restoreRevision(rev) {
  if (!confirm('Restaurer la version ' + rev + ' ? La version actuelle sera elle-même archivée.')) return;
  try {
    await api('/api/articles/' + revArticle.id + '/revisions/' + rev + '/restore', { method: 'POST' });
    document.getElementById('modal-revisions').classList.remove('open');
    await loadAll();
    notify('Version ' + rev + ' restaurée.');
  } catch (e) { alert(e.message); }
}

// --- Corbeille --------------------------------------------------------------------
async function loadTrash() {
  const data = await api('/api/trash');
  document.getElementById('trash-info').textContent =
    'Les éléments supprimés sont conservés ' + data.retentionDays +
    ' jours puis purgés automatiquement. La purge manuelle est irréversible.';
  document.getElementById('trash-articles').innerHTML = data.articles.length
    ? '<table class="data"><thead><tr><th>Référence</th><th>Titre</th><th>Catégorie</th><th>Supprimé le</th><th>Par</th><th></th></tr></thead><tbody>' +
      data.articles.map(a =>
        '<tr><td>' + esc(a.ref) + '</td><td>' + esc(a.titre) + '</td>' +
        '<td>' + esc(a.categoryId ? catPath(a.categoryId) : '-') + '</td>' +
        '<td>' + fmtDate(a.deletedAt) + '</td><td>' + esc(a.deletedBy || '') + '</td>' +
        '<td style="text-align:right">' +
        '<button class="btn secondary small" data-trestore="' + a.id + '">Restaurer</button> ' +
        '<button class="btn danger small" data-tpurge="' + a.id + '">Purger</button></td></tr>').join('') +
      '</tbody></table>'
    : '<div class="muted">Aucun article dans la corbeille.</div>';
  document.getElementById('trash-documents').innerHTML = data.documents.length
    ? '<table class="data"><thead><tr><th>Référence</th><th>Nom</th><th>Catégorie</th><th>Supprimé le</th><th>Par</th><th></th></tr></thead><tbody>' +
      data.documents.map(d =>
        '<tr><td>' + esc(d.ref) + '</td><td>' + esc(d.name) + '</td>' +
        '<td>' + esc(d.categoryId ? catPath(d.categoryId) : '-') + '</td>' +
        '<td>' + fmtDate(d.deletedAt) + '</td><td>' + esc(d.deletedBy || '') + '</td>' +
        '<td style="text-align:right">' +
        '<button class="btn secondary small" data-dtrestore="' + d.id + '">Restaurer</button> ' +
        '<button class="btn danger small" data-dtpurge="' + d.id + '">Purger</button></td></tr>').join('') +
      '</tbody></table>'
    : '<div class="muted">Aucun document dans la corbeille.</div>';

  const wire = (sel, fn) => document.querySelectorAll(sel).forEach(b => b.addEventListener('click', () => fn(b)));
  wire('[data-trestore]', b => trashAction('/api/trash/articles/' + b.dataset.trestore + '/restore', 'POST'));
  wire('[data-dtrestore]', b => trashAction('/api/trash/documents/' + b.dataset.dtrestore + '/restore', 'POST'));
  wire('[data-tpurge]', b => {
    if (confirm('Purger définitivement cet article ? Ses pièces jointes et ses versions seront détruites. Action irréversible.')) {
      trashAction('/api/trash/articles/' + b.dataset.tpurge, 'DELETE');
    }
  });
  wire('[data-dtpurge]', b => {
    if (confirm('Purger définitivement ce document ? Le fichier sera détruit. Action irréversible.')) {
      trashAction('/api/trash/documents/' + b.dataset.dtpurge, 'DELETE');
    }
  });
}

async function trashAction(url, method) {
  try {
    await api(url, { method });
    await loadTrash();
    await loadAll();
  } catch (e) { alert(e.message); }
}

// --- Sauvegardes --------------------------------------------------------------------
async function loadBackups() {
  const data = await api('/api/backups');
  document.getElementById('backup-info').textContent =
    'Sauvegarde automatique toutes les ' + data.intervalHours + ' h, ' + data.keep +
    ' conservées. Contenu : articles, documents (métadonnées et fichiers déposés), catégories, ' +
    'groupes, préférences, versions et historique. Une restauration ne supprime jamais un fichier déjà présent ' +
    'sur le disque, elle ne fait qu’y ajouter ou remplacer ceux de la sauvegarde choisie.';
  document.getElementById('backups-table').innerHTML = data.backups.length
    ? '<table class="data"><thead><tr><th>Fichier</th><th>Date</th><th>Taille</th><th>Fichiers déposés</th><th></th></tr></thead><tbody>' +
      data.backups.map(b =>
        '<tr><td>' + esc(b.file) + '</td><td>' + fmtDate(b.at) + '</td><td>' + fmtSize(b.size) + '</td>' +
        '<td>' + (b.avecFichiers ? 'inclus' : 'non inclus (sauvegarde antérieure)') + '</td>' +
        '<td style="text-align:right"><button class="btn danger small" data-restore="' + esc(b.file) +
        '" data-avec-fichiers="' + (b.avecFichiers ? '1' : '0') + '">Restaurer</button></td></tr>'
      ).join('') + '</tbody></table>'
    : '<div class="muted">Aucune sauvegarde pour le moment.</div>';
  document.querySelectorAll('#backups-table [data-restore]').forEach(btn => {
    btn.addEventListener('click', async () => {
      const avertissement = btn.dataset.avecFichiers === '1'
        ? 'Les pi\u00e8ces jointes et documents d\u00e9pos\u00e9s seront restaur\u00e9s avec (rien de pr\u00e9sent sur le disque n\u2019est jamais supprim\u00e9).'
        : 'Cette sauvegarde est ant\u00e9rieure \u00e0 l\u2019inclusion des fichiers d\u00e9pos\u00e9s : seules les m\u00e9tadonn\u00e9es seront restaur\u00e9es, les pi\u00e8ces jointes et documents actuels ne seront pas touch\u00e9s.';
      if (!confirm('Restaurer « ' + btn.dataset.restore + ' » ? L\u2019état actuel sera remplacé (une sauvegarde de sécurité complète est créée avant). ' + avertissement)) return;
      try {
        const out = await api('/api/backups/restore', { method: 'POST', body: JSON.stringify({ file: btn.dataset.restore }) });
        alert('Restauration effectuée. Sauvegarde de sécurité : ' + out.safety +
          (out.filesRestored ? ' (fichiers déposés inclus)' : ' — fichiers déposés non couverts par la sauvegarde restaurée'));
        closeView();
        await loadBackups();
        await loadAll();
      } catch (e) { alert(e.message); }
    });
  });
}



// --- Reglages d'instance --------------------------------------------------------------
async function loadSettings() {
  try {
    const s = await api('/api/settings');
    INSTANCE_SETTINGS = s;
    if (s.title) {
      document.getElementById('app-title').textContent = s.title;
      document.title = s.title + ' - Base de connaissance';
      const champ = document.getElementById('set-title');
      if (champ) champ.value = s.title;
    }
    const caseCom = document.getElementById('set-comments');
    if (caseCom) caseCom.checked = !!s.commentsEnabled;
  } catch (e) { /* le titre par defaut reste affiche */ }
}

// --- Modeles de page ----------------------------------------------------------------
let TEMPLATES = [];

async function loadTemplates() {
  try { TEMPLATES = await api('/api/templates'); } catch (e) { TEMPLATES = []; }
}

function fillTemplateSelector(estNouveau) {
  const ligne = document.getElementById('f-template-row');
  ligne.style.display = (estNouveau && TEMPLATES.length) ? '' : 'none';
  if (!estNouveau || !TEMPLATES.length) return;
  document.getElementById('f-template').innerHTML =
    '<option value="">Page vierge</option>' +
    TEMPLATES.map(t => '<option value="' + t.id + '">' + esc(t.nom) + '</option>').join('');
  document.getElementById('f-template-desc').textContent = '';
}

function applyTemplate(id) {
  const tpl = TEMPLATES.find(t => t.id === id);
  document.getElementById('f-template-desc').textContent = tpl ? tpl.description : '';
  if (!tpl) return;
  const dejaSaisi = !BlockEditor.isEmpty() || document.getElementById('f-contenu-md').value.trim();
  if (dejaSaisi && !confirm('Remplacer le contenu déjà saisi par le modèle « ' + tpl.nom + ' » ?')) return;
  document.getElementById('f-format').value = tpl.format;
  if (tpl.format === 'markdown') {
    document.getElementById('f-contenu-md').value = tpl.contenu;
    BlockEditor.mount('');
  } else {
    BlockEditor.mount(tpl.contenu);
    document.getElementById('f-contenu-md').value = '';
  }
  syncFormatEditors();
  formInitial = formSnapshot();
}

async function saveAsTemplate(article) {
  const nom = prompt('Nom du modèle (il sera proposé à la création d\u2019un article) :', article.titre);
  if (!nom) return;
  const description = prompt('Description courte du modèle (facultatif) :', '') || '';
  try {
    await api('/api/templates', {
      method: 'POST',
      body: JSON.stringify({ nom, description, format: article.format, contenu: article.contenu })
    });
    await loadTemplates();
    alert('Modèle « ' + nom + ' » enregistré. Il apparaît à la création d\u2019un article.');
  } catch (e) { alert(e.message); }
}

async function loadTemplatesTable() {
  await loadTemplates();
  document.getElementById('templates-table').innerHTML = TEMPLATES.length
    ? '<table class="data"><thead><tr><th>Nom</th><th>Description</th><th>Format</th><th>Taille</th><th></th></tr></thead><tbody>' +
      TEMPLATES.map(t =>
        '<tr><td>' + esc(t.nom) + '</td><td class="muted">' + esc(t.description || '-') + '</td>' +
        '<td>' + esc(FORMAT_LABELS[t.format] || t.format) + '</td>' +
        '<td>' + (t.contenu || '').length + ' car.</td>' +
        '<td style="text-align:right">' +
          '<button class="btn secondary small" data-tpl-edit="' + t.id + '">Renommer</button> ' +
          '<button class="btn danger small" data-tpl-del="' + t.id + '">Supprimer</button></td></tr>').join('') +
      '</tbody></table>'
    : '<div class="muted">Aucun modèle.</div>';
  document.querySelectorAll('[data-tpl-edit]').forEach(b => {
    b.addEventListener('click', async () => {
      const t = TEMPLATES.find(x => x.id === parseInt(b.dataset.tplEdit, 10));
      const nom = prompt('Nom du modèle :', t.nom);
      if (!nom) return;
      const description = prompt('Description :', t.description || '') || '';
      try {
        await api('/api/templates/' + t.id, { method: 'PUT', body: JSON.stringify({ nom, description }) });
        await loadTemplatesTable();
      } catch (e) { alert(e.message); }
    });
  });
  document.querySelectorAll('[data-tpl-del]').forEach(b => {
    b.addEventListener('click', async () => {
      const t = TEMPLATES.find(x => x.id === parseInt(b.dataset.tplDel, 10));
      if (!confirm('Supprimer le modèle « ' + t.nom + ' » ? Les articles déjà créés ne sont pas touchés.')) return;
      try {
        await api('/api/templates/' + t.id, { method: 'DELETE' });
        await loadTemplatesTable();
      } catch (e) { alert(e.message); }
    });
  });
}

// --- Recherche avancee ----------------------------------------------------------------
function advFilters() {
  return {
    categorie: document.getElementById('adv-cat').value,
    tag: document.getElementById('adv-tag').value,
    auteur: document.getElementById('adv-auteur').value,
    statut: document.getElementById('adv-statut').value,
    format: document.getElementById('adv-format').value,
    jours: document.getElementById('adv-jours').value,
    type: document.getElementById('adv-type').value
  };
}

function advActifs() {
  return Object.values(advFilters()).some(v => v);
}

async function fillFacets() {
  try {
    const f = await api('/api/facets');
    document.getElementById('adv-cat').innerHTML =
      '<option value="">Toutes</option>' + categorySelectOptions(null, false);
    document.getElementById('adv-tag').innerHTML = '<option value="">Tous</option>' +
      f.tags.map(t => '<option value="' + esc(t.nom) + '">' + esc(t.nom) + ' (' + t.total + ')</option>').join('');
    document.getElementById('adv-auteur').innerHTML = '<option value="">Tous</option>' +
      f.auteurs.map(a => '<option value="' + esc(a) + '">' + esc(a) + '</option>').join('');
  } catch (e) { /* facettes indisponibles : les filtres restent utilisables */ }
}

// Page par tag : parcourt tout le contenu (deja filtre selon les acces cote serveur)
// portant ce tag, en reutilisant le panneau de recherche avancee existant.
async function browseTag(tag) {
  goToTab('contenu');
  showList();   // la recherche avancee vit dans le panneau liste, pas dans la page
  document.getElementById('search').value = '';
  document.getElementById('adv-search').style.display = '';
  await fillFacets();
  document.getElementById('adv-tag').value = tag;
  runSearch('');
}

// --- Recherche plein texte ------------------------------------------------------
// Le filtrage local ne voyait que titre, resume et tags. La recherche serveur
// porte sur le CONTENU complet et renvoie un extrait autour de la correspondance.
// Surlignage multi-termes et insensible aux accents, travaille sur le texte
// brut avant echappement HTML (ne casse jamais une entite &amp; ou &#39;).
function highlight(text, terms) {
  const raw = String(text == null ? '' : text);
  const liste = (Array.isArray(terms) ? terms : [terms])
    .map(t => foldAccentsClient(t).trim())
    .filter(Boolean);
  if (!raw || !liste.length) return esc(raw);
  let folded = '';
  const map = [];
  for (let i = 0; i < raw.length; i++) {
    const piece = raw[i].normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    for (let k = 0; k < piece.length; k++) { folded += piece[k]; map.push(i); }
  }
  const ranges = [];
  liste.forEach(term => {
    let idx = folded.indexOf(term);
    while (idx !== -1) {
      const start = map[idx];
      const end = map[idx + term.length - 1] + 1;
      ranges.push([start, end]);
      idx = folded.indexOf(term, idx + term.length);
    }
  });
  if (!ranges.length) return esc(raw);
  ranges.sort((a, b) => a[0] - b[0] || b[1] - a[1]);
  const merged = [ranges[0]];
  for (let i = 1; i < ranges.length; i++) {
    const prev = merged[merged.length - 1];
    if (ranges[i][0] <= prev[1]) prev[1] = Math.max(prev[1], ranges[i][1]);
    else merged.push(ranges[i]);
  }
  let out = '', cur = 0;
  merged.forEach(([s, e]) => {
    if (s > cur) out += esc(raw.slice(cur, s));
    out += '<mark>' + esc(raw.slice(s, e)) + '</mark>';
    cur = e;
  });
  if (cur < raw.length) out += esc(raw.slice(cur));
  return out;
}

async function runSearch(q) {
  try {
    const params = new URLSearchParams({ q: q || '' });
    Object.entries(advFilters()).forEach(([k, v]) => { if (v) params.set(k, v); });
    const data = await api('/api/search?' + params.toString());
    goToTab('contenu');
    const termesRequis = (data.termes && data.termes.requis && data.termes.requis.length)
      ? data.termes.requis
      : (q ? [q] : []);
    const total = data.articles.length + data.documents.length;
    const critere = q ? 'pour « ' + esc(q) + ' »' : 'selon les filtres';
    let html = '<div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">' +
      '<h2 style="margin:0;flex:1">Résultats ' + critere + ' (' + total + ')</h2>' +
      '<button class="btn secondary small" id="btn-clear-search">Effacer la recherche</button></div>' +
      (data.termes && data.termes.exclus.length
        ? '<div class="muted" style="margin-top:4px">Termes exclus : ' +
          data.termes.exclus.map(esc).join(', ') + '</div>' : '');
    if (!total) {
      html += '<div class="muted" style="margin-top:10px">Aucun contenu ne correspond.</div>';
    }
    if (data.articles.length) {
      html += '<h2 style="margin:14px 0 8px 0">Articles (' + data.articles.length + ')</h2>' +
        data.articles.map(a =>
          '<div class="article-row" data-art="' + a.id + '">' +
            '<div class="title">' + highlight(a.titre, termesRequis) +
              '<span class="badge ' + esc(a.statut) + '">' + esc(STATUS_LABELS[a.statut] || a.statut) + '</span>' +
              (a.format === 'markdown' ? '<span class="badge format">MD</span>' : '') + '</div>' +
            '<div class="meta">' + esc(a.ref) +
              (a.categoryId ? ' - ' + esc(catPath(a.categoryId)) : '') +
              ' - trouvé dans : ' + esc(a.champ) +
              (a.occurrences > 1 ? ' (' + a.occurrences + ' occurrences)' : '') + '</div>' +
            '<div class="search-extract">' + highlight(a.extrait, termesRequis) + '</div>' +
          '</div>').join('');
    }
    if (data.documents.length) {
      html += '<h2 style="margin:14px 0 8px 0">Documents (' + data.documents.length + ')</h2>' +
        data.documents.map(d =>
          '<div class="doc-row"><div style="flex:1;min-width:200px">' +
            '<div class="title">' + highlight(d.name, termesRequis) + '</div>' +
            '<div class="meta">' + esc(d.ref) + ' - ' + fmtSize(d.size) +
              (d.categoryId ? ' - ' + esc(catPath(d.categoryId)) : '') +
              (d.champ === 'contenu' ? ' - trouvé dans le texte du document' : '') + '</div>' +
            (d.extrait ? '<div class="search-extract">' + highlight(d.extrait, termesRequis) + '</div>' : '') +
          '</div><div><button class="btn primary small" data-sres-doc="' + d.id + '">Consulter</button></div></div>').join('');
    }
    showSearchResults(html);
    document.querySelectorAll('#search-results .article-row[data-art]').forEach(el => {
      el.addEventListener('click', () => openArticle(parseInt(el.dataset.art, 10)));
    });
    document.querySelectorAll('#search-results [data-sres-doc]').forEach(el => {
      el.addEventListener('click', () => openDocument(parseInt(el.dataset.sresDoc, 10)));
    });
    const clear = document.getElementById('btn-clear-search');
    if (clear) clear.addEventListener('click', () => {
      document.getElementById('search').value = '';
      currentFilter.search = '';
      showSearchResults(null);
      renderList();
    });
  } catch (e) { alert(e.message); }
}

function showSearchResults(html) {
  const box = document.getElementById('search-results');
  const list = document.getElementById('content-list');
  if (html === null) { box.style.display = 'none'; box.innerHTML = ''; list.style.display = ''; return; }
  box.style.display = '';
  box.innerHTML = html;
  list.style.display = 'none';
}

// --- Apercu Markdown -------------------------------------------------------------
// Le rendu est demande au SERVEUR : l'apercu est donc strictement identique a ce
// qui sera stocke (meme conversion Markdown, meme assainissement).
let previewTimer = null;
let previewVisible = true;

function schedulePreview() {
  if (!previewVisible) return;
  clearTimeout(previewTimer);
  previewTimer = setTimeout(refreshPreview, 400);
}

async function refreshPreview() {
  const body = document.getElementById('md-preview-body');
  const source = document.getElementById('f-contenu-md').value;
  if (!source.trim()) {
    body.innerHTML = '<span class="muted">Commencez à écrire pour voir l\u2019aperçu.</span>';
    return;
  }
  try {
    const out = await api('/api/preview', {
      method: 'POST', body: JSON.stringify({ format: 'markdown', contenu: source })
    });
    body.innerHTML = out.html || '<span class="muted">Aperçu vide.</span>';
    decorateContent(body);
  } catch (e) {
    body.innerHTML = '<span class="muted">Aperçu indisponible : ' + esc(e.message) + '</span>';
  }
}

// --- Liens internes et sommaire d'article ------------------------------------------
// Le serveur produit <a href="#ART-0007"> ou <a href="#DOC-0001">. On remplace
// ici le libelle par le TITRE ACTUEL de la cible (ou on signale un lien mort),
// et on numerote les titres pour construire le sommaire de l'article.
let linkPreviewTimer = null;
function hideLinkPreview() {
  clearTimeout(linkPreviewTimer);
  const card = document.getElementById('link-preview-card');
  if (card) card.style.display = 'none';
}

function showLinkPreview(anchor, ref) {
  const card = document.getElementById('link-preview-card');
  if (!card) return;
  const estDoc = ref.startsWith('DOC-');
  const cible = estDoc ? DOCUMENTS.find(x => x.ref === ref) : ARTICLES.find(x => x.ref === ref);
  if (!cible) return;
  const titre = estDoc ? cible.name : cible.titre;
  const cat = cible.categoryId ? catPath(cible.categoryId) : 'Sans catégorie';
  const extrait = estDoc
    ? (cible.description || fmtSize(cible.size))
    : (cible.resume || 'Aucun extrait.');
  card.innerHTML =
    '<div class="link-preview-head"><span class="ac-ref">' + esc(ref) + '</span>' +
    '<span class="link-preview-title">' + esc(titre) + '</span></div>' +
    '<div class="link-preview-meta">' + esc(cat) + (estDoc ? ' · Document' : ' · ' + esc(STATUS_LABELS[cible.statut] || cible.statut)) + '</div>' +
    '<div class="link-preview-excerpt">' + esc(extrait.slice(0, 180)) + '</div>';
  card.style.display = '';
  const r = anchor.getBoundingClientRect();
  const left = Math.min(Math.max(12, r.left), Math.max(12, window.innerWidth - 360));
  const top = (r.bottom + 140 > window.innerHeight) ? Math.max(12, r.top - 120) : (r.bottom + 8);
  card.style.left = Math.round(left) + 'px';
  card.style.top = Math.round(top) + 'px';
}

async function toggleTaskInArticle(articleId, taskIndex, checked) {
  const art = ARTICLES.find(a => a.id === articleId);
  if (!art) return;
  let count = 0;
  let updated = null;
  if (art.format === 'markdown') {
    updated = String(art.contenu || '').replace(/^(\s*[-*]\s+)\[([ xX])\]/gm, (full, prefix) => {
      if (count++ === taskIndex) return prefix + (checked ? '[x]' : '[ ]');
      return full;
    });
  } else {
    const tmp = document.createElement('div');
    tmp.innerHTML = String(art.contenu || '');
    tmp.querySelectorAll('li').forEach(li => {
      const m = /^(\s*)\[([ xX])\](\s*)/.exec(li.innerHTML);
      if (m) {
        if (count++ === taskIndex) {
          li.innerHTML = m[1] + (checked ? '[x]' : '[ ]') + m[3] + li.innerHTML.slice(m[0].length);
        }
      }
    });
    updated = tmp.innerHTML;
  }
  if (updated === null || updated === art.contenu) return;
  try {
    const saved = await api('/api/articles/' + articleId, {
      method: 'PUT',
      body: JSON.stringify({ contenu: updated, expectedUpdatedAt: art.updatedAt })
    });
    const idx = ARTICLES.findIndex(a => a.id === articleId);
    if (idx !== -1) ARTICLES[idx] = saved;
    notify(checked ? 'Tâche cochée.' : 'Tâche décochée.');
  } catch (e) {
    alert(e.message);
    openArticle(articleId);
  }
}

// Apercu integre des PDF dans un article. Deux ecritures, sans rien changer au
// contenu enregistre ni au filtre HTML du serveur :
// - Markdown ![nom](fichier.pdf) : une "image" qui pointe vers un PDF ;
// - un lien seul sur sa ligne vers un PDF de l'outil (insertion par l'editeur
//   riche, ou [nom](fichier.pdf) en Markdown).
// Seuls les fichiers servis par l'outil lui-meme sont integres (meme regle que
// les images). Un lien au milieu d'une phrase reste un simple lien.
function internalPdfInfo(href) {
  const url = String(href || '');
  let m = /^\/api\/attachments\/([^?#]+)$/.exec(url);
  if (m) {
    let nom = m[1];
    try { nom = decodeURIComponent(nom); } catch (e) { /* tel quel */ }
    return isPdfName(nom) ? { url, nom: nom.replace(/^\d+-\d+-(?:[a-z0-9]{4}-)?/, '') } : null;
  }
  m = /^\/api\/documents\/(\d+)\/file$/.exec(url);
  if (m) {
    const doc = (typeof DOCUMENTS !== 'undefined' ? DOCUMENTS : []).find(d => String(d.id) === m[1]);
    return doc && isPdfName(doc.name) ? { url, nom: doc.name } : null;
  }
  return null;
}

function pdfEmbedEl(info, libelle) {
  const fig = document.createElement('figure');
  fig.className = 'pdf-embed';
  const barre = document.createElement('figcaption');
  barre.className = 'pdf-embed-bar';
  const titre = document.createElement('span');
  titre.className = 'pdf-embed-title';
  titre.textContent = libelle || info.nom;
  const ouvrir = document.createElement('a');
  ouvrir.href = info.url; ouvrir.target = '_blank'; ouvrir.rel = 'noopener';
  ouvrir.className = 'btn secondary small'; ouvrir.textContent = 'Ouvrir';
  const dl = document.createElement('a');
  dl.href = info.url + '?download=1'; dl.className = 'btn secondary small'; dl.textContent = 'Télécharger';
  barre.append(titre, ouvrir, dl);
  const cadre = document.createElement('iframe');
  cadre.className = 'pdf-embed-frame';
  cadre.src = info.url + '#view=FitH';
  cadre.title = libelle || info.nom;
  cadre.setAttribute('loading', 'lazy');
  fig.append(barre, cadre);
  return fig;
}

function decoratePdfEmbeds(root) {
  if (!root || root.closest && root.closest('.block-editor')) return;
  root.querySelectorAll('img[src^="/api/"]').forEach(img => {
    const info = internalPdfInfo(img.getAttribute('src'));
    if (!info) return;
    img.replaceWith(pdfEmbedEl(info, img.getAttribute('alt')));
  });
  root.querySelectorAll('a[href^="/api/"]').forEach(a => {
    const info = internalPdfInfo(a.getAttribute('href'));
    if (!info || a.closest('.pdf-embed')) return;
    const p = a.parentElement;
    if (!p || p.tagName !== 'P' || p.textContent.trim() !== a.textContent.trim()) return;
    p.replaceWith(pdfEmbedEl(info, a.textContent.trim()));
  });
}

function decorateContent(root, articleCtx) {
  decoratePdfEmbeds(root);
  // les images s'ouvrent en taille reelle dans un onglet
  root.querySelectorAll('img[src^="/api/"]').forEach(img => {
    img.classList.add('content-image');
    img.title = img.alt ? img.alt + ' (cliquer pour agrandir)' : 'Cliquer pour agrandir';
    img.addEventListener('click', () => window.open(img.getAttribute('src'), '_blank', 'noopener'));
  });
  // bouton Copier sur chaque bloc de code <pre>
  root.querySelectorAll('pre').forEach(pre => {
    if (pre.querySelector('.code-copy-btn')) return;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'code-copy-btn';
    btn.textContent = 'Copier';
    btn.title = 'Copier ce bloc de code';
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const code = pre.querySelector('code');
      copyToClipboard((code || pre).textContent, 'Bloc de code copié.');
    });
    pre.appendChild(btn);
  });
  // listes de taches [ ] / [x] -> cases a cocher visuelles (et interactives en lecture)
  let taskIdx = 0;
  root.querySelectorAll('li').forEach(li => {
    if (li.classList.contains('task-item')) return;
    const raw = li.innerHTML;
    const m = /^\s*\[([ xX])\]\s*(.*)$/s.exec(raw);
    if (!m) return;
    const idx = taskIdx++;
    const done = m[1].toLowerCase() === 'x';
    if (li.parentElement && li.parentElement.tagName === 'UL') li.parentElement.classList.add('task-list');
    li.classList.add('task-item');
    if (done) li.classList.add('done');
    const editable = !!(articleCtx && canWrite());
    li.innerHTML = '<input type="checkbox"' + (done ? ' checked' : '') + (editable ? '' : ' disabled') + '>' +
      '<span class="task-text">' + m[2] + '</span>';
    if (editable) {
      const cb = li.querySelector('input[type="checkbox"]');
      cb.addEventListener('change', () => {
        li.classList.toggle('done', cb.checked);
        toggleTaskInArticle(articleCtx.id, idx, cb.checked);
      });
    }
  });
  // liens internes [[ART-xxxx]] et [[DOC-xxxx]] + apercu au survol + creation sur lien mort
  root.querySelectorAll('a[href^="#ART-"], a[href^="#DOC-"]').forEach(a => {
    const ref = a.getAttribute('href').slice(1).toUpperCase();
    const estDoc = ref.startsWith('DOC-');
    const cible = estDoc ? DOCUMENTS.find(x => x.ref === ref) : ARTICLES.find(x => x.ref === ref);
    if (cible) {
      const nom = estDoc ? cible.name : cible.titre;
      if (a.textContent.trim().toUpperCase() === ref) a.textContent = nom;
      a.title = ref + ' - ' + nom;
      a.classList.add('internal-link');
      a.addEventListener('mouseenter', () => {
        clearTimeout(linkPreviewTimer);
        linkPreviewTimer = setTimeout(() => showLinkPreview(a, ref), 220);
      });
      a.addEventListener('mouseleave', hideLinkPreview);
      a.addEventListener('click', (e) => {
        hideLinkPreview();
        e.preventDefault();
        if (estDoc) openDocument(cible.id); else openArticle(cible.id);
      });
    } else {
      a.classList.add('internal-link', 'broken');
      a.title = canWrite()
        ? 'Lien mort : ' + ref + ' — cliquer pour créer un article'
        : 'Lien mort : ' + ref + ' est introuvable ou inaccessible';
      a.addEventListener('click', (e) => {
        e.preventDefault();
        if (canWrite() && confirm('La référence ' + ref + ' est introuvable. Créer un nouvel article maintenant ?')) {
          startArticleEdit(null, { initialTitle: a.textContent.trim() !== ref ? a.textContent.trim() : '' });
        }
      });
    }
    a.removeAttribute('target');
  });
}

function buildToc(root) {
  const titres = [...root.querySelectorAll('h1, h2, h3, h4')];
  if (titres.length < 3) return '';
  return '<details class="toc" open><summary>Sommaire de l\u2019article (' + titres.length + ' sections)</summary><ul>' +
    titres.map((t, i) => {
      t.id = 'sec-' + i;
      const niveau = parseInt(t.tagName.slice(1), 10);
      return '<li class="toc-l' + niveau + '"><a href="#sec-' + i + '" data-toc="' + i + '">' +
        esc(t.textContent) + '</a></li>';
    }).join('') + '</ul></details>';
}

// Surligne dans le sommaire d'article la section actuellement a l'ecran. Ignore
// silencieusement si IntersectionObserver est indisponible (environnement de test).
let tocObserver = null;
function watchTocScroll(body) {
  if (tocObserver) { tocObserver.disconnect(); tocObserver = null; }
  if (typeof IntersectionObserver === 'undefined') return;
  const titres = [...body.querySelectorAll('h1, h2, h3, h4')];
  if (!titres.length) return;
  tocObserver = new IntersectionObserver((entrees) => {
    entrees.forEach(entree => {
      const lien = document.querySelector('#article-toc a[data-toc="' + entree.target.id.replace('sec-', '') + '"]');
      if (!lien) return;
      lien.classList.toggle('active', entree.isIntersecting);
    });
  }, { rootMargin: '-15% 0px -70% 0px' });
  titres.forEach(t => tocObserver.observe(t));
}

// --- Sommaire general ---------------------------------------------------------------
// Favoris et "recemment consultes" personnels (brief 3e) : distincts d'"epingle"
// (editorial, global, pose par un redacteur pour tout le monde) - purement
// prives, articles et documents confondus (les deux sont de vraies pages).
// Resolus cote client contre ARTICLES/DOCUMENTS deja charges (loadAll) : une
// entree qui ne s'y trouve plus (purgee, ou categorie devenue inaccessible)
// disparait silencieusement, sans jamais avoir besoin d'etre nettoyee cote
// serveur - la meme discipline qu'ailleurs (rien ne fuit, rien ne casse).
async function loadMyFavoris() {
  try {
    const p = await api('/api/prefs');
    MY_FAVORIS = p.favoris || [];
    MY_RECENTS = p.recents || [];
  } catch (e) { MY_FAVORIS = []; MY_RECENTS = []; }
}
function isFavori(type, id) { return MY_FAVORIS.some(f => f.type === type && f.id === id); }
async function toggleFavori(type, id) {
  try {
    await api('/api/prefs/favoris/' + type + '/' + id, { method: isFavori(type, id) ? 'DELETE' : 'PUT' });
    await loadMyFavoris();
  } catch (e) { alert(e.message); }
}
// "Recemment consultes" : simple enregistrement, jamais bloquant pour la
// consultation elle-meme si la requete echoue (page hors ligne, etc.).
function recordRecent(type, id) {
  MY_RECENTS = [{ type, id }, ...MY_RECENTS.filter(r => !(r.type === type && r.id === id))].slice(0, 15);
  api('/api/prefs/recent', { method: 'POST', body: JSON.stringify({ type, id }) }).catch(() => {});
}
function favoriButtonHtml(type, id) {
  return '<button class="btn secondary small" id="btn-favori" data-fav-type="' + type + '" data-fav-id="' + id + '">' +
    (isFavori(type, id) ? 'Retirer des favoris' : 'Ajouter aux favoris') + '</button>';
}
function wireFavoriButton() {
  const btn = document.getElementById('btn-favori');
  if (!btn) return;
  btn.addEventListener('click', async () => {
    await toggleFavori(btn.dataset.favType, parseInt(btn.dataset.favId, 10));
    btn.textContent = isFavori(btn.dataset.favType, parseInt(btn.dataset.favId, 10))
      ? 'Retirer des favoris' : 'Ajouter aux favoris';
  });
}

function resolvePrefEntry(item) {
  const entite = item.type === 'document' ? DOCUMENTS.find(d => d.id === item.id) : ARTICLES.find(a => a.id === item.id);
  return entite ? { item, entite } : null;
}
function prefItemHtml(x) {
  const isDoc = x.item.type === 'document';
  const titre = isDoc ? x.entite.name : x.entite.titre;
  const attr = isDoc ? 'data-sdoc' : 'data-sart';
  return '<div class="sum-item"><a href="#" ' + attr + '="' + x.entite.id + '">' + esc(titre) + '</a>' +
    (x.entite.categoryId ? '<span class="muted"> - ' + esc(catPath(x.entite.categoryId)) + '</span>' : '') + '</div>';
}

async function loadSummary() {
  const [data, mesPrefs] = await Promise.all([
    api('/api/summary'),
    api('/api/prefs').catch(() => ({ favoris: [], recents: [] }))
  ]);
  document.getElementById('summary-totals').textContent =
    data.totals.articles + ' article(s), ' + data.totals.documents + ' document(s), ' +
    data.totals.categories + ' catégorie(s)';

  const pinned = data.articles.filter(a => a.epingle);
  document.getElementById('summary-pinned').innerHTML = pinned.length
    ? pinned.map(a => '<div class="article-row pinned" data-sart="' + a.id + '">' +
        '<div class="title">' + esc(a.titre) + '</div>' +
        '<div class="meta">' + esc(a.ref) + (a.categoryId ? ' - ' + esc(catPath(a.categoryId)) : '') + '</div>' +
        '</div>').join('')
    : '<div class="muted">Aucun article épinglé. Épinglez vos articles de référence pour les retrouver ici.</div>';

  const favoris = mesPrefs.favoris.map(resolvePrefEntry).filter(Boolean);
  document.getElementById('summary-favoris').innerHTML = favoris.length
    ? favoris.map(prefItemHtml).join('')
    : '<div class="muted">Aucun favori pour le moment. Utilisez le bouton dédié sur une fiche pour l’ajouter ici.</div>';

  const persoRecents = mesPrefs.recents.map(resolvePrefEntry).filter(Boolean);
  document.getElementById('summary-perso-recent').innerHTML = persoRecents.length
    ? persoRecents.map(prefItemHtml).join('')
    : '<div class="muted">Vous n’avez encore rien consulté.</div>';

  // Mes articles : necessite createdBy, absent de /api/summary (allege pour la vue
  // arborescente) mais deja present sur ARTICLES, charge integralement par loadAll().
  const moi = ME && (ME.displayName || ME.username);
  const mine = moi ? ARTICLES.filter(a => a.createdBy === moi).sort((a, b) => (b.updatedAt > a.updatedAt ? 1 : -1)).slice(0, 8) : [];
  document.getElementById('summary-mine').innerHTML = mine.length
    ? mine.map(a => '<div class="article-row" data-sart="' + a.id + '">' +
        '<div class="title">' + esc(a.titre) + '</div>' +
        '<div class="meta">' + esc(a.ref) + (a.categoryId ? ' - ' + esc(catPath(a.categoryId)) : '') + '</div>' +
        '</div>').join('')
    : '<div class="muted">Vous n’avez pas encore rédigé d’article.</div>';

  // arborescence complete avec le contenu de chaque categorie
  const render = (parentId, depth) => {
    return CATEGORIES.filter(c => (c.parentId || null) === (parentId || null))
      .sort((a, b) => a.name.localeCompare(b.name, 'fr'))
      .map(c => {
        const arts = data.articles.filter(a => a.categoryId === c.id);
        const docs = data.documents.filter(d => d.categoryId === c.id);
        const sous = render(c.id, depth + 1);
        return '<div class="sum-cat" style="margin-left:' + (depth * 18) + 'px">' +
          '<div class="sum-cat-head"><a href="#" data-scat="' + c.id + '">' + esc(c.name) + '</a>' +
          (c.restricted ? ' <span class="lock-mark">[R]</span>' : '') +
          '<span class="muted"> - ' + arts.length + ' article(s), ' + docs.length + ' document(s)</span></div>' +
          arts.map(a => '<div class="sum-item"><a href="#" data-sart="' + a.id + '">' + esc(a.titre) + '</a>' +
            '<span class="badge ' + esc(a.statut) + '">' + esc(STATUS_LABELS[a.statut] || a.statut) + '</span>' +
            (a.format === 'markdown' ? '<span class="badge format">MD</span>' : '') + '</div>').join('') +
          docs.map(d => '<div class="sum-item"><a href="#" data-sdoc="' + d.id + '">' +
            esc(d.name) + '</a> <span class="muted">(' + fmtSize(d.size) + ')</span></div>').join('') +
          '</div>' + sous;
      }).join('');
  };
  const sansCat = data.articles.filter(a => !a.categoryId);
  document.getElementById('summary-tree').innerHTML = render(null, 0) +
    (sansCat.length ? '<div class="sum-cat"><div class="sum-cat-head">Sans catégorie</div>' +
      sansCat.map(a => '<div class="sum-item"><a href="#" data-sart="' + a.id + '">' +
        esc(a.titre) + '</a></div>').join('') + '</div>' : '');

  const recents = [...data.articles].sort((a, b) => (b.updatedAt > a.updatedAt ? 1 : -1)).slice(0, 8);
  document.getElementById('summary-recent').innerHTML = recents.length
    ? recents.map(a => '<div class="sum-item"><a href="#" data-sart="' + a.id + '">' + esc(a.titre) + '</a>' +
        '<span class="muted"> - ' + fmtDate(a.updatedAt) + ' par ' + esc(a.updatedBy) + '</span></div>').join('')
    : '<div class="muted">Aucun article pour le moment.</div>';

  document.querySelectorAll('[data-sart]').forEach(el => {
    el.addEventListener('click', (e) => { e.preventDefault(); goToTab('contenu'); openArticle(parseInt(el.dataset.sart, 10)); });
  });
  document.querySelectorAll('[data-sdoc]').forEach(el => {
    el.addEventListener('click', (e) => { e.preventDefault(); goToTab('contenu'); openDocument(parseInt(el.dataset.sdoc, 10)); });
  });
  document.querySelectorAll('[data-scat]').forEach(el => {
    el.addEventListener('click', (e) => {
      e.preventDefault();
      currentFilter.catId = parseInt(el.dataset.scat, 10);
      currentFilter.pinned = false;
      goToTab('contenu');
      renderSidebar();
      renderList();
    });
  });
}

// --- Navigation par onglets et par adresse -------------------------------------------
function goToTab(name) {
  const btn = document.querySelector('.tab-btn[data-tab="' + name + '"]');
  if (btn && !btn.classList.contains('active')) btn.click();
}

// Adresse partageable : #ART-0007 ouvre directement l'article correspondant.
function openFromHash() {
  const m = /^#((?:ART|DOC)-\d{1,6})$/i.exec(location.hash || '');
  if (!m) return false;
  const ref = m[1].toUpperCase();
  if (ref.startsWith('ART-')) {
    const cible = ARTICLES.find(a => a.ref === ref);
    if (!cible) return false;
    goToTab('contenu');
    openArticle(cible.id);
    return true;
  }
  const doc = DOCUMENTS.find(d => d.ref === ref);
  if (!doc) return false;
  goToTab('contenu');
  openDocument(doc.id);
  return true;
}

window.addEventListener('beforeunload', (e) => {
  if (document.getElementById('edit-panel').style.display !== 'none' &&
      formInitial !== null && formSnapshot() !== formInitial) {
    e.preventDefault();
    e.returnValue = '';
  }
});

window.addEventListener('hashchange', () => {
  if (/^#sec-/.test(location.hash)) return; // ancre interne au sommaire d'article
  openFromHash();
});


// --- Images dans les articles -----------------------------------------------------
// Une image est une piece jointe de l'article, referencee par /api/attachments/...
// Elle herite donc automatiquement du controle d'acces de sa categorie. Aucune
// image externe n'est acceptee par le serveur (voir INTERNAL_IMG_RE).

// L'article doit exister pour porter une piece jointe : s'il n'est pas encore
// enregistre, on l'enregistre d'abord, de maniere transparente.
async function ensureArticleSaved() {
  if (editingArticleId) return editingArticleId;
  const titre = document.getElementById('f-titre').value.trim();
  if (!titre) { alert('Donnez d\u2019abord un titre à l\u2019article : l\u2019image y sera rattachée.'); return null; }
  const saved = await saveArticle(true);
  return saved ? saved.id : null;
}

// Fichiers dans les articles (images, PDF, tout autre fichier) : un seul geste
// pour tous - bouton « Image ou fichier », glisser-deposer ou coller. Une image
// devient un bloc image ; un PDF devient un lien qui s'affiche avec son apercu
// integre a la lecture (voir decorateContent) ; tout autre fichier devient un
// lien de telechargement. Meme syntaxe en Markdown : ![nom](fichier) pour une
// image ou un PDF, [nom](fichier) pour un lien simple.
const MAX_ATTACH_MO = 5;
const MAX_DOC_MO = 20;

function isPdfName(name) { return /\.pdf$/i.test(String(name || '')); }
function isImageFile(file) {
  return (file.type || '').startsWith('image/') || /\.(png|jpe?g|gif|webp|avif|bmp)$/i.test(file.name || '');
}

// Televerse un fichier pour l'article en cours d'edition. Jusqu'a 5 Mo : piece
// jointe de l'article. Au-dela (PDF volumineux, typiquement un scan), et jusqu'a
// 20 Mo : depose dans la bibliotheque documentaire, dans la categorie de
// l'article (meme controle d'acces), puis lie depuis l'article.
async function uploadFile(file) {
  if (!file) return null;
  const image = isImageFile(file);
  if (image && file.size > MAX_ATTACH_MO * 1024 * 1024) {
    alert('Image trop volumineuse (' + MAX_ATTACH_MO + ' Mo maximum) : « ' + file.name + ' ».');
    return null;
  }
  if (file.size > MAX_DOC_MO * 1024 * 1024) {
    alert('Fichier trop volumineux (' + MAX_DOC_MO + ' Mo maximum) : « ' + file.name + ' ».');
    return null;
  }
  const id = await ensureArticleSaved();
  if (!id) return null;
  const data = await readFileAsDataURL(file);
  if (file.size > MAX_ATTACH_MO * 1024 * 1024) {
    const cat = document.getElementById('f-categorie');
    const doc = await api('/api/documents', {
      method: 'POST', body: JSON.stringify({
        name: file.name, dataBase64: data, categoryId: cat && cat.value ? cat.value : null,
        description: 'Déposé depuis l’article « ' + document.getElementById('f-titre').value.trim() + ' »'
      })
    });
    DOCUMENTS.push(doc);
    return { url: '/api/documents/' + doc.id + '/file', name: doc.name, image: false, pdf: isPdfName(doc.name), ref: doc.ref };
  }
  const att = await api('/api/articles/' + id + '/attachments', {
    method: 'POST', body: JSON.stringify({ name: file.name, dataBase64: data })
  });
  return { url: '/api/attachments/' + encodeURIComponent(att.file), name: att.name, image, pdf: isPdfName(att.name) };
}

// Compatibilite : ancien point d'entree reserve aux images.
async function uploadImage(file) {
  if (!file) return null;
  if (!isImageFile(file)) { alert('Ce fichier n’est pas une image.'); return null; }
  return uploadFile(file);
}

function insertMarkdownAtCursor(texte) {
  const zone = document.getElementById('f-contenu-md');
  const pos = zone.selectionStart || zone.value.length;
  const avant = zone.value.slice(0, pos);
  // un fichier se place sur sa propre ligne : c'est ce qui permet l'apercu integre
  const prefixe = avant && !avant.endsWith('\n') ? '\n\n' : (avant.endsWith('\n\n') || !avant ? '' : '\n');
  const bloc = prefixe + texte + '\n';
  zone.value = avant + bloc + zone.value.slice(pos);
  zone.selectionStart = zone.selectionEnd = pos + bloc.length;
  zone.focus();
  schedulePreview();
}

function insertFileInEditor(f) {
  if (!f) return;
  const format = document.getElementById('f-format').value;
  const image = f.image !== false && !f.pdf && (f.image || /\.(png|jpe?g|gif|webp|avif|bmp)$/i.test(f.name || ''));
  if (format === 'markdown') {
    const nom = String(f.name || 'fichier').replace(/[\[\]]/g, '');
    insertMarkdownAtCursor((image || f.pdf ? '!' : '') + '[' + nom + '](' + f.url + ')');
  } else if (image) {
    BlockEditor.insertImageBlock(f.url, f.name);
  } else {
    BlockEditor.insertFileBlock(f.url, f.name);
  }
}
// Ancien nom, conserve (appele par les tests et d'anciens gestionnaires).
function insertImageInEditor(image) { insertFileInEditor(image); }

async function insertFiles(files) {
  for (const file of files) {
    try { insertFileInEditor(await uploadFile(file)); }
    catch (e) { alert('« ' + file.name + ' » : ' + e.message); }
  }
}

async function pickAndInsertImage() {
  const input = document.getElementById('image-file');
  input.value = '';
  input.onchange = () => insertFiles([...(input.files || [])]);
  input.click();
}

// Reutiliser une image deja jointe a l'article
async function pickExistingImage() {
  if (!editingArticleId) { alert('Enregistrez l’article avant de réutiliser une image jointe.'); return; }
  try {
    const images = await api('/api/articles/' + editingArticleId + '/images');
    if (!images.length) { alert('Aucune image n’est encore jointe à cet article.'); return; }
    const liste = images.map((im, i) => (i + 1) + '. ' + im.name).join('\n');
    const choix = prompt('Numéro de l’image à insérer :\n\n' + liste, '1');
    const idx = parseInt(choix, 10) - 1;
    if (images[idx]) insertImageInEditor(images[idx]);
  } catch (e) { alert(e.message); }
}

// Coller ou glisser-deposer des fichiers directement dans l'editeur. Sans ce
// gestionnaire, deposer un PDF faisait ouvrir le fichier par le navigateur a la
// place de la page, et le texte en cours de saisie etait perdu.
async function handleFileDrop(e) {
  const fichiers = [...((e.dataTransfer || e.clipboardData || {}).files || [])];
  if (!fichiers.length) return;
  e.preventDefault();
  await insertFiles(fichiers);
}
const handleImageDrop = handleFileDrop;

// --- Page d'un document (visionneuse) ------------------------------------------------
async function openDocument(id) {
  try {
    const doc = await api('/api/documents/' + id);
    currentArticleId = null;
    currentDocId = id;
    showPage();
    if (location.hash.toUpperCase() !== '#' + doc.ref) history.replaceState(null, '', '#' + doc.ref);
    renderDocumentPage(doc);
  } catch (e) { alert(e.message); }
}

function viewerHtml(doc) {
  const url = '/api/documents/' + doc.id + '/file';
  if (doc.vue === 'pdf') {
    return '<iframe class="viewer-pdf" src="' + url + '#view=FitH" title="' + esc(doc.name) + '"></iframe>' +
      '<div class="muted" style="margin-top:6px">Si le document ne s\u2019affiche pas, votre navigateur ne dispose ' +
      'pas de lecteur PDF intégré : utilisez le bouton Télécharger.</div>';
  }
  if (doc.vue === 'image') return '<img class="viewer-image" src="' + url + '" alt="' + esc(doc.name) + '">';
  if (doc.vue === 'video') return '<video class="viewer-media" src="' + url + '" controls></video>';
  if (doc.vue === 'audio') return '<audio class="viewer-media" src="' + url + '" controls></audio>';
  if (doc.vue === 'texte') return '<pre class="viewer-texte" id="viewer-texte">Chargement...</pre>';
  return '<div class="viewer-none"><p>Ce type de fichier ne peut pas être affiché dans le navigateur.</p>' +
    '<p class="muted">Les formats bureautiques (Word, Excel, PowerPoint), les archives et les fichiers ' +
    'pouvant contenir du code exécutable (HTML, SVG) sont uniquement téléchargeables, par choix de sécurité.</p></div>';
}

async function renderDocumentPage(doc) {
  const view = document.getElementById('article-view');
  view.style.display = '';
  let actions = '<a class="btn primary small" style="text-decoration:none" href="/api/documents/' + doc.id +
      '/file?download=1">Télécharger</a> ';
  if (doc.vue !== 'telechargement') {
    actions += '<a class="btn secondary small" style="text-decoration:none" target="_blank" rel="noopener" ' +
      'href="/api/documents/' + doc.id + '/file">Ouvrir dans un onglet</a> ';
  }
  if (canWrite()) actions += '<button class="btn secondary small" id="btn-doc-edit">Modifier la fiche</button> ';
  if (isAdmin()) actions += '<button class="btn danger small" id="btn-doc-del">Mettre à la corbeille</button> ';
  actions += favoriButtonHtml('document', doc.id) + ' ';
  actions += '<button class="btn secondary small" id="btn-back-list">Retour à la liste</button>';

  view.innerHTML = '<div class="article-view doc-view">' +
    '<div class="breadcrumb">' + breadcrumb(doc.categoryId) + '</div>' +
    '<div class="doc-hero">' +
      '<div style="display:flex;gap:10px;align-items:flex-start;flex-wrap:wrap">' +
        '<h1 style="flex:1">' + esc(doc.name) + '<span class="badge format">' +
          esc((doc.extension || '').replace('.', '').toUpperCase() || 'FICHIER') + '</span></h1>' +
        '<div>' + actions + '</div>' +
      '</div>' +
      '<div class="muted doc-meta-line">' + esc(doc.ref) +
        ' <button type="button" class="copy-ref-btn" data-copy-ref="[[' + esc(doc.ref) + ']]" title="Copier le lien interne">Copier [[' + esc(doc.ref) + ']]</button>' +
        ' - ' + fmtSize(doc.size) +
        ' - déposé par ' + esc(doc.by) + ' le ' + fmtDate(doc.at) +
        (doc.updatedBy ? ' - modifié par ' + esc(doc.updatedBy) + ' le ' + fmtDate(doc.updatedAt) : '') +
        ' - <a href="#' + esc(doc.ref) + '" class="permalink">lien direct</a></div>' +
      (doc.description ? '<p class="doc-description">' + esc(doc.description) + '</p>' : '') +
      ((doc.tags || []).length ? '<div style="margin-bottom:2px">' +
        doc.tags.map(t => '<span class="tag-chip tag-chip-link" data-tag="' + esc(t) + '">' + esc(t) + '</span>').join('') + '</div>' : '') +
    '</div>' +
    '<div class="viewer doc-preview-card">' + viewerHtml(doc) + '</div>' +
  '</div>';

  if (doc.vue === 'texte') {
    try {
      const res = await win_fetch('/api/documents/' + doc.id + '/file');
      const texte = await res.text();
      const cible = document.getElementById('viewer-texte');
      if (cible) cible.textContent = texte.slice(0, 200000);
    } catch (e) {
      const cible = document.getElementById('viewer-texte');
      if (cible) cible.textContent = 'Lecture impossible : ' + e.message;
    }
  }

  const back = document.getElementById('btn-back-list');
  if (back) back.addEventListener('click', closeView);
  const ed = document.getElementById('btn-doc-edit');
  if (ed) ed.addEventListener('click', () => startDocEdit(DOCUMENTS.find(d => d.id === doc.id) || doc));
  const del = document.getElementById('btn-doc-del');
  if (del) del.addEventListener('click', async () => { await deleteDoc(doc.id); closeView(); });
  view.querySelectorAll('[data-copy-ref]').forEach(btn => {
    btn.addEventListener('click', () => copyToClipboard(btn.dataset.copyRef, 'Référence copiée : ' + btn.dataset.copyRef));
  });
  wireFavoriButton();
  recordRecent('document', doc.id);
  view.querySelectorAll('[data-tag]').forEach(chip => {
    chip.addEventListener('click', () => browseTag(chip.dataset.tag).catch(e => alert(e.message)));
  });
  document.querySelectorAll('#article-view .breadcrumb a[data-bcat]').forEach(a => {
    a.addEventListener('click', (e) => {
      e.preventDefault();
      currentFilter.catId = a.dataset.bcat ? parseInt(a.dataset.bcat, 10) : undefined;
      closeView();
      renderSidebar();
      renderList();
    });
  });
}

// fetch nu (sans en-tete JSON) pour recuperer un fichier texte
function win_fetch(url) { return fetch(url); }

// --- Bascule entre les trois vues : liste, page, edition ---------------------------------
// L'edition se fait DANS la page (pas de fenetre modale) : le formulaire est un
// panneau a part entiere qui remplace la liste et la fiche.
// Quitter l'edition en cours, en demandant confirmation si des modifications
// ne sont pas enregistrees. Renvoie false si l'utilisateur renonce a quitter.
function leaveEditIfNeeded() {
  const enEdition = document.getElementById('edit-panel').style.display !== 'none';
  if (!enEdition) return true;
  if (formInitial !== null && formSnapshot() !== formInitial &&
      !confirm('Des modifications ne sont pas enregistrées. Quitter l\u2019édition sans les conserver ?')) {
    return false;
  }
  formInitial = null;
  clearDraft();
  setFocusMode(false);
  return true;
}

function setView(vue) {
  const panneaux = {
    liste: 'list-panel',
    page: 'article-view',
    edition: 'edit-panel',
    editionDoc: 'doc-edit-panel'
  };
  Object.entries(panneaux).forEach(([nom, id]) => {
    document.getElementById(id).style.display = (nom === vue) ? '' : 'none';
  });
  if (vue !== 'liste') document.getElementById('search-results').style.display = 'none';
  if (vue !== 'edition') setFocusMode(false);
  hideLinkPreview();
  window.scrollTo(0, 0);
}

function showPage() { setView('page'); }

// Glisser-deposer des fichiers sur la liste : le moyen le plus simple
// d'importer. Des fichiers .md deviennent des articles (avec les images et PDF
// deposes en meme temps) ; tout autre fichier (PDF, image, bureautique...)
// devient un document de la bibliotheque, dans la categorie affichee.
async function quickAddDocuments(files) {
  const cid = typeof currentFilter.catId === 'number' ? currentFilter.catId : null;
  const ok = []; const erreurs = [];
  for (const file of files) {
    if (file.size > MAX_DOC_MO * 1024 * 1024) { erreurs.push(file.name + ' (plus de ' + MAX_DOC_MO + ' Mo)'); continue; }
    try {
      const doc = await api('/api/documents', {
        method: 'POST',
        body: JSON.stringify({ name: file.name, dataBase64: await readFileAsDataURL(file), categoryId: cid })
      });
      ok.push(doc);
    } catch (e) { erreurs.push(file.name + ' (' + e.message + ')'); }
  }
  await loadAll();
  if (ok.length === 1 && !erreurs.length) { openDocument(ok[0].id); return; }
  let msg = ok.length + ' document(s) ajouté(s)' + (cid ? ' dans « ' + catPath(cid) + ' »' : '') + '.';
  if (erreurs.length) msg += '\nNon importés : ' + erreurs.join(', ') + '.';
  alert(msg);
}

function setupListDrop() {
  const zone = document.getElementById('list-panel');
  if (!zone) return;
  const avecFichiers = (e) => e.dataTransfer && [...(e.dataTransfer.types || [])].includes('Files');
  zone.addEventListener('dragover', (e) => {
    if (!avecFichiers(e) || !canWrite()) return;
    e.preventDefault();
    zone.classList.add('drop-files');
  });
  zone.addEventListener('dragleave', (e) => {
    if (!zone.contains(e.relatedTarget)) zone.classList.remove('drop-files');
  });
  zone.addEventListener('drop', (e) => {
    zone.classList.remove('drop-files');
    if (!avecFichiers(e) || !canWrite()) return;
    e.preventDefault();
    const files = [...e.dataTransfer.files];
    if (!files.length) return;
    if (files.some(f => /\.(md|markdown)$/i.test(f.name))) importMarkdownFiles(files);
    else quickAddDocuments(files);
  });
}
setupListDrop();

function showList() {
  setView('liste');
  document.getElementById('article-view').innerHTML = '';
}


// --- Rapport d'entretien --------------------------------------------------------------
async function loadMaintenance() {
  const jours = document.getElementById('maint-jours').value;
  const d = await api('/api/maintenance?jours=' + encodeURIComponent(jours));

  const lignesArticles = (liste, extra) => liste.length
    ? liste.map(a => '<div class="sum-item"><a href="#" data-mart="' + a.id + '">' + esc(a.titre) + '</a>' +
        ' <span class="muted">(' + esc(a.ref) +
        (a.categoryId ? ' - ' + esc(catPath(a.categoryId)) : ' - sans catégorie') +
        (extra ? ' - ' + extra(a) : '') + ')</span></div>').join('')
    : '<div class="muted">Rien à signaler.</div>';

  const sections = [
    { cle: 'liensMorts', titre: 'Liens internes morts', gravite: 'alerte',
      aide: 'Ces articles citent une référence qui n\u2019existe plus ou n\u2019est pas accessible.',
      rendu: () => lignesArticles(d.liensMorts, a => 'cible : ' + a.cibles.join(', ')) },
    { cle: 'revueDepassee', titre: 'Date de revue dépassée', gravite: 'alerte',
      aide: 'Rappel de relecture posé explicitement par l’auteur (champ « Date de revue »), désormais dépassé — distinct de la détection par inactivité ci-dessous.',
      rendu: () => lignesArticles(d.revueDepassee, a => 'revue prévue le ' + fmtDateOnly(a.dateRevue)) },
    { cle: 'aRevoir', titre: 'Articles publiés à relire', gravite: 'attention',
      aide: 'Publiés et non modifiés depuis la période choisie : leur contenu peut être périmé.',
      rendu: () => lignesArticles(d.aRevoir, a => 'modifié le ' + fmtDate(a.updatedAt)) },
    { cle: 'brouillonsAnciens', titre: 'Brouillons oubliés', gravite: 'attention',
      aide: 'Brouillons sans modification depuis plus de 30 jours : à publier ou à supprimer.',
      rendu: () => lignesArticles(d.brouillonsAnciens, a => 'depuis le ' + fmtDate(a.updatedAt)) },
    { cle: 'vides', titre: 'Articles quasiment vides', gravite: 'attention',
      aide: 'Moins de 40 caractères de texte : coquilles laissées en place.',
      rendu: () => lignesArticles(d.vides) },
    { cle: 'orphelins', titre: 'Articles publiés que personne ne cite', gravite: 'info',
      aide: 'Aucun autre article ne pointe vers eux et ils ne sont pas épinglés : difficiles à trouver autrement que par la recherche.',
      rendu: () => lignesArticles(d.orphelins) },
    { cle: 'sansCategorie', titre: 'Contenu sans catégorie', gravite: 'info',
      aide: 'Rangé nulle part, donc visible par tout le monde : à vérifier si le contenu est sensible.',
      rendu: () => (d.sansCategorie.articles.length + d.sansCategorie.documents.length)
        ? lignesArticles(d.sansCategorie.articles) +
          d.sansCategorie.documents.map(x => '<div class="sum-item"><a href="#" data-mdoc="' + x.id + '">' +
            esc(x.name) + '</a> <span class="muted">(' + esc(x.ref) + ')</span></div>').join('')
        : '<div class="muted">Rien à signaler.</div>' },
    { cle: 'sansTag', titre: 'Articles sans tag', gravite: 'info',
      aide: 'Les tags alimentent la recherche par filtre.',
      rendu: () => lignesArticles(d.sansTag) },
    { cle: 'imagesInutilisees', titre: 'Images jointes non insérées', gravite: 'info',
      aide: 'Téléversées mais absentes du contenu : elles occupent de l\u2019espace pour rien.',
      rendu: () => d.imagesInutilisees.length
        ? d.imagesInutilisees.map(x => '<div class="sum-item"><a href="#" data-mart="' + x.id + '">' +
            esc(x.titre) + '</a> <span class="muted">(' + esc(x.fichier) + ', ' + fmtSize(x.taille) + ')</span></div>').join('')
        : '<div class="muted">Rien à signaler.</div>' },
    { cle: 'categoriesVides', titre: 'Catégories vides', gravite: 'info',
      aide: 'Ni contenu ni sous-catégorie : à supprimer ou à alimenter.',
      rendu: () => d.categoriesVides.length
        ? d.categoriesVides.map(c => '<div class="sum-item">' + esc(catPath(c.id) || c.name) + '</div>').join('')
        : '<div class="muted">Rien à signaler.</div>' }
  ];

  const compte = (s) => s.cle === 'sansCategorie'
    ? d.sansCategorie.articles.length + d.sansCategorie.documents.length
    : (d[s.cle] || []).length;
  const totalPoints = sections.reduce((n, s) => n + compte(s), 0);

  document.getElementById('maint-summary').innerHTML =
    '<div class="maint-kpis">' +
      '<div class="maint-kpi"><div class="v">' + d.totaux.articles + '</div><div class="l">articles</div></div>' +
      '<div class="maint-kpi"><div class="v">' + d.totaux.documents + '</div><div class="l">documents</div></div>' +
      '<div class="maint-kpi' + (totalPoints ? ' warn' : ' ok') + '"><div class="v">' + totalPoints +
        '</div><div class="l">point(s) à traiter</div></div>' +
    '</div>' +
    (totalPoints ? '' : '<div class="muted" style="margin-top:8px">La base est saine, rien à corriger.</div>');

  document.getElementById('maint-sections').innerHTML = sections.map(s => {
    const n = compte(s);
    return '<div class="panel maint-section ' + s.gravite + (n ? '' : ' vide') + '">' +
      '<div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">' +
        '<h2 style="margin:0;flex:1">' + esc(s.titre) + '</h2>' +
        '<span class="badge ' + (n ? 'archive' : 'publie') + '">' + n + '</span></div>' +
      '<div class="muted" style="margin:6px 0 10px 0">' + s.aide + '</div>' +
      s.rendu() + '</div>';
  }).join('');

  document.querySelectorAll('[data-mart]').forEach(el => {
    el.addEventListener('click', (e) => {
      e.preventDefault();
      goToTab('contenu');
      openArticle(parseInt(el.dataset.mart, 10));
    });
  });
  document.querySelectorAll('[data-mdoc]').forEach(el => {
    el.addEventListener('click', (e) => {
      e.preventDefault();
      goToTab('contenu');
      openDocument(parseInt(el.dataset.mdoc, 10));
    });
  });
}

// --- Bandeau d'accueil du sommaire (elements statiques, cables une seule fois) ----
document.querySelectorAll('[data-hero-goto]').forEach(btn => {
  btn.addEventListener('click', () => goToTab(btn.dataset.heroGoto));
});
document.getElementById('home-search-focus').addEventListener('click', () => {
  document.getElementById('search').focus();
});

// --- Onglets et initialisation ---------------------------------------------------
document.querySelectorAll('.tab-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    if (!leaveEditIfNeeded()) return;
    document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    ['sommaire', 'contenu', 'graphe', 'historique', 'entretien', 'corbeille', 'utilisateurs'].forEach(t => {
      document.getElementById('tab-' + t).style.display = t === btn.dataset.tab ? '' : 'none';
    });
    if (btn.dataset.tab === 'sommaire') loadSummary().catch(e => alert(e.message));
    if (btn.dataset.tab === 'graphe') renderGraph();
    if (btn.dataset.tab === 'historique') loadHistory().catch(e => alert(e.message));
    if (btn.dataset.tab === 'entretien') loadMaintenance().catch(e => alert(e.message));
    if (btn.dataset.tab === 'corbeille') loadTrash().catch(e => alert(e.message));
    if (btn.dataset.tab === 'utilisateurs') {
      loadUsers().catch(e => alert(e.message));
      loadBackups().catch(e => alert(e.message));
      loadTemplatesTable().catch(e => alert(e.message));
      loadSettings().catch(() => { /* reglages indisponibles */ });
    }
  });
});

let searchTimer = null;
document.getElementById('search').addEventListener('input', (e) => {
  const q = e.target.value;
  currentFilter.search = q;
  clearTimeout(searchTimer);
  if (q.trim().length < 2) { showSearchResults(null); renderList(); return; }
  // recherche cote serveur (contenu complet), temporisee
  searchTimer = setTimeout(() => runSearch(q), 300);
});
document.getElementById('filter-status').addEventListener('change', (e) => {
  currentFilter.status = e.target.value;
  renderList();
});
document.getElementById('filter-type').addEventListener('change', (e) => {
  currentFilter.type = e.target.value;
  renderList();
});
document.getElementById('f-contenu-md').addEventListener('input', () => {
  schedulePreview();
  updateWordCount();
});
document.getElementById('btn-md-image').addEventListener('click', pickAndInsertImage);
// coller ou glisser-deposer une image dans l'un ou l'autre editeur
['f-contenu', 'f-contenu-md'].forEach(id => {
  const zone = document.getElementById(id);
  zone.addEventListener('paste', handleFileDrop);
  zone.addEventListener('drop', handleFileDrop);
  zone.addEventListener('dragover', (e) => e.preventDefault());
});
document.getElementById('btn-toggle-preview').addEventListener('click', () => {
  previewVisible = !previewVisible;
  document.getElementById('md-split').classList.toggle('no-preview', !previewVisible);
  document.getElementById('btn-toggle-preview').textContent =
    previewVisible ? 'Masquer l\u2019aperçu' : 'Afficher l\u2019aperçu';
  if (previewVisible) refreshPreview();
});
document.getElementById('btn-new').addEventListener('click', () => startArticleEdit(null));
const homeNewBtn = document.getElementById('home-new-article');
if (homeNewBtn) {
  homeNewBtn.addEventListener('click', () => {
    goToTab('contenu');
    startArticleEdit(null);
  });
}
document.getElementById('f-template').addEventListener('change', (e) => {
  applyTemplate(parseInt(e.target.value, 10));
});
document.getElementById('maint-jours').addEventListener('change', () => loadMaintenance().catch(e => alert(e.message)));
document.getElementById('btn-maint-refresh').addEventListener('click', () => loadMaintenance().catch(e => alert(e.message)));
document.getElementById('btn-adv-toggle').addEventListener('click', () => {
  const p = document.getElementById('adv-search');
  const ouvert = p.style.display === 'none';
  p.style.display = ouvert ? '' : 'none';
  if (ouvert) fillFacets();
});
document.getElementById('btn-export-branch').addEventListener('click', () => {
  // page imprimable produite par le serveur, comme l'export d'un seul article
  // (btn-print) : l'utilisateur choisit "Enregistrer au format PDF" dans la boite
  // d'impression du navigateur.
  if (typeof currentFilter.catId === 'number') {
    window.open('/api/categories/' + currentFilter.catId + '/export-pdf', '_blank', 'noopener');
  }
});
document.getElementById('btn-adv-reset').addEventListener('click', () => {
  ['adv-cat', 'adv-tag', 'adv-auteur', 'adv-statut', 'adv-format', 'adv-jours', 'adv-type']
    .forEach(id => { document.getElementById(id).value = ''; });
  const q = document.getElementById('search').value;
  if (q.trim().length >= 2) runSearch(q); else { showSearchResults(null); renderList(); }
});
['adv-cat', 'adv-tag', 'adv-auteur', 'adv-statut', 'adv-format', 'adv-jours', 'adv-type'].forEach(id => {
  document.getElementById(id).addEventListener('change', () => {
    const q = document.getElementById('search').value;
    // les filtres peuvent s'utiliser seuls, sans terme de recherche
    if (q.trim().length >= 2 || advActifs()) runSearch(q);
    else { showSearchResults(null); renderList(); }
  });
});
document.getElementById('btn-import-md').addEventListener('click', () => document.getElementById('md-files').click());
document.getElementById('btn-new-doc').addEventListener('click', () => startDocEdit(null));
document.getElementById('btn-save-article').addEventListener('click', () => saveArticle(false));
const saveStayBtn = document.getElementById('btn-save-stay');
if (saveStayBtn) saveStayBtn.addEventListener('click', () => saveArticle('stay'));
document.getElementById('btn-cancel-article').addEventListener('click', () => {
  if (formInitial !== null && formSnapshot() !== formInitial &&
      !confirm('Des modifications ne sont pas enregistrées. Quitter l\u2019édition sans les conserver ?')) return;
  formInitial = null;
  clearDraft();
  setFocusMode(false);
  if (editingArticleId) openArticle(editingArticleId);
  else { closeView(); showList(); }
});
document.getElementById('btn-save-doc').addEventListener('click', saveDoc);

const focusBtn = document.getElementById('btn-focus-mode');
if (focusBtn) focusBtn.addEventListener('click', () => setFocusMode(!document.body.classList.contains('focus-mode')));
['f-categorie', 'f-format', 'f-statut', 'f-epingle', 'f-date-revue'].forEach(id => {
  const el = document.getElementById(id);
  if (el) el.addEventListener('change', updatePropsSummary);
});

const listSortEl = document.getElementById('list-sort');
if (listSortEl) {
  listSortEl.addEventListener('change', () => {
    currentFilter.sort = listSortEl.value;
    renderList();
  });
}
const densityBtn = document.getElementById('btn-list-density');
function syncDensityBtn() {
  if (densityBtn) densityBtn.textContent = listCompact ? 'Vue détaillée' : 'Vue compacte';
}
if (densityBtn) {
  syncDensityBtn();
  densityBtn.addEventListener('click', () => {
    listCompact = !listCompact;
    try { localStorage.setItem('osm-bdc-list-compact', listCompact ? '1' : '0'); } catch (e) {}
    syncDensityBtn();
    renderList();
  });
}

// --- Palette de saut rapide (Ctrl+K) ------------------------------------------
let qjItems = [];
let qjIndex = 0;

function quickJumpBuildItems(query) {
  const q = foldAccentsClient(String(query || '').trim());
  const out = [];
  const pushAction = (title, sub, run) => {
    if (!q || foldAccentsClient(title + ' ' + sub).includes(q)) {
      out.push({ section: 'Actions rapides', kind: 'Action', title, sub, run });
    }
  };
  if (!q) {
    // Recemment consultes + favoris immediatement accessibles a l'ouverture
    const seen = new Set();
    (MY_RECENTS || []).slice(0, 6).forEach(r => {
      const cle = r.type + ':' + r.id;
      if (seen.has(cle)) return;
      const item = r.type === 'article' ? ARTICLES.find(a => a.id === r.id) : DOCUMENTS.find(d => d.id === r.id);
      if (!item) return;
      seen.add(cle);
      out.push({
        section: 'Récemment consultés',
        kind: item.ref,
        title: r.type === 'article' ? item.titre : item.name,
        sub: item.categoryId ? catPath(item.categoryId) : '',
        run: () => { goToTab('contenu'); if (r.type === 'article') openArticle(item.id); else openDocument(item.id); }
      });
    });
    (MY_FAVORIS || []).slice(0, 5).forEach(f => {
      const cle = f.type + ':' + f.id;
      if (seen.has(cle)) return;
      const item = f.type === 'article' ? ARTICLES.find(a => a.id === f.id) : DOCUMENTS.find(d => d.id === f.id);
      if (!item) return;
      seen.add(cle);
      out.push({
        section: 'Mes favoris',
        kind: item.ref,
        title: f.type === 'article' ? item.titre : item.name,
        sub: item.categoryId ? catPath(item.categoryId) : '',
        run: () => { goToTab('contenu'); if (f.type === 'article') openArticle(item.id); else openDocument(item.id); }
      });
    });
  } else {
    ARTICLES.filter(a => {
      const hay = foldAccentsClient(a.titre + ' ' + a.ref + ' ' + (a.tags || []).join(' ') + ' ' + (a.categoryId ? catPath(a.categoryId) : ''));
      return hay.includes(q);
    }).slice(0, 10).forEach(a => {
      out.push({
        section: 'Articles',
        kind: a.ref,
        title: a.titre,
        sub: a.categoryId ? catPath(a.categoryId) : '',
        run: () => { goToTab('contenu'); openArticle(a.id); }
      });
    });
    DOCUMENTS.filter(d => {
      const hay = foldAccentsClient(d.name + ' ' + d.ref + ' ' + (d.tags || []).join(' '));
      return hay.includes(q);
    }).slice(0, 6).forEach(d => {
      out.push({
        section: 'Documents',
        kind: d.ref,
        title: d.name,
        sub: d.categoryId ? catPath(d.categoryId) : '',
        run: () => { goToTab('contenu'); openDocument(d.id); }
      });
    });
    CATEGORIES.filter(c => foldAccentsClient(catPath(c.id)).includes(q)).slice(0, 5).forEach(c => {
      out.push({
        section: 'Catégories',
        kind: 'Catégorie',
        title: catPath(c.id),
        sub: countFor(c.id) + ' élément(s)',
        run: () => { goToTab('contenu'); selectCategory(String(c.id), false); }
      });
    });
  }
  if (canWrite()) {
    pushAction('Nouvel article', 'Créer une nouvelle fiche', () => { goToTab('contenu'); startArticleEdit(null); });
    pushAction('Ajouter un document', 'Déposer un fichier (PDF…)', () => { goToTab('contenu'); startDocEdit(null); });
  }
  pushAction('Ouvrir le graphe des liens', 'Vue interactive', () => goToTab('graphe'));
  if (canWrite()) pushAction('Rapport d’entretien', 'Liens morts et revues', () => goToTab('entretien'));
  if (q.length >= 2) {
    out.push({
      section: 'Recherche plein texte',
      kind: 'Chercher',
      title: 'Rechercher « ' + query.trim() + ' » dans tout le contenu (y compris PDF)',
      sub: 'Serveur',
      run: () => {
        const champ = document.getElementById('search');
        if (champ) champ.value = query.trim();
        currentFilter.search = query.trim();
        goToTab('contenu');
        runSearch(query.trim());
      }
    });
  }
  return out;
}

function renderQuickJump() {
  const input = document.getElementById('quick-jump-input');
  const list = document.getElementById('quick-jump-list');
  if (!input || !list) return;
  qjItems = quickJumpBuildItems(input.value);
  if (qjIndex >= qjItems.length) qjIndex = 0;
  if (!qjItems.length) {
    list.innerHTML = '<div class="qj-empty">Aucun résultat.</div>';
    return;
  }
  let html = '';
  let lastSec = null;
  qjItems.forEach((it, i) => {
    if (it.section !== lastSec) {
      html += '<div class="qj-section">' + esc(it.section) + '</div>';
      lastSec = it.section;
    }
    html += '<div class="qj-item' + (i === qjIndex ? ' active' : '') + '" data-qj="' + i + '">' +
      '<span class="qj-item-kind">' + esc(it.kind) + '</span>' +
      '<span class="qj-item-title">' + esc(it.title) + '</span>' +
      (it.sub ? '<span class="qj-item-sub">' + esc(it.sub) + '</span>' : '') +
      '</div>';
  });
  list.innerHTML = html;
  list.querySelectorAll('[data-qj]').forEach(el => {
    el.addEventListener('click', () => {
      const idx = parseInt(el.dataset.qj, 10);
      const item = qjItems[idx];
      closeQuickJump();
      if (item && item.run) item.run();
    });
  });
}

function openQuickJump() {
  const modal = document.getElementById('quick-jump-modal');
  const input = document.getElementById('quick-jump-input');
  if (!modal || !input) return;
  modal.classList.add('open');
  input.value = '';
  qjIndex = 0;
  renderQuickJump();
  input.focus();
}

function closeQuickJump() {
  const modal = document.getElementById('quick-jump-modal');
  if (modal) modal.classList.remove('open');
}

const qjBtn = document.getElementById('btn-quick-jump');
if (qjBtn) qjBtn.addEventListener('click', openQuickJump);
const qjModal = document.getElementById('quick-jump-modal');
if (qjModal) {
  qjModal.addEventListener('click', (e) => { if (e.target === qjModal) closeQuickJump(); });
}
const qjInput = document.getElementById('quick-jump-input');
if (qjInput) {
  qjInput.addEventListener('input', () => { qjIndex = 0; renderQuickJump(); });
  qjInput.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { e.preventDefault(); closeQuickJump(); return; }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (qjItems.length) { qjIndex = (qjIndex + 1) % qjItems.length; renderQuickJump(); }
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (qjItems.length) { qjIndex = (qjIndex - 1 + qjItems.length) % qjItems.length; renderQuickJump(); }
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      const item = qjItems[qjIndex];
      closeQuickJump();
      if (item && item.run) item.run();
    }
  });
}

// Raccourcis globaux : Ctrl+S (enregistrer sur place), Ctrl+Entree (enregistrer et lire),
// Ctrl+K (palette de saut rapide), / (recherche plein texte), n (nouvel article).
document.addEventListener('keydown', (e) => {
  const touche = e.key.toLowerCase();
  if ((e.ctrlKey || e.metaKey) && touche === 's') {
    if (document.getElementById('edit-panel').style.display !== 'none') {
      e.preventDefault();
      saveArticle('stay');
    } else if (document.getElementById('doc-edit-panel').style.display !== 'none') {
      e.preventDefault();
      saveDoc();
    }
    return;
  }
  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
    if (document.getElementById('edit-panel').style.display !== 'none') {
      e.preventDefault();
      saveArticle(false);
      return;
    }
  }
  if ((e.ctrlKey || e.metaKey) && touche === 'k') {
    e.preventDefault();
    const modal = document.getElementById('quick-jump-modal');
    if (modal && modal.classList.contains('open')) closeQuickJump();
    else openQuickJump();
    return;
  }
  if (e.key === 'Escape') {
    const modal = document.getElementById('quick-jump-modal');
    if (modal && modal.classList.contains('open')) { closeQuickJump(); return; }
    if (document.body.classList.contains('focus-mode')) { setFocusMode(false); return; }
  }
  if (!e.ctrlKey && !e.metaKey && !e.altKey) {
    const t = e.target;
    const enSaisie = t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable);
    const modalOuverte = !!document.querySelector('.modal.open');
    if (!enSaisie && !modalOuverte) {
      if (e.key === '/') {
        e.preventDefault();
        const champ = document.getElementById('search');
        if (champ) { champ.focus(); champ.select(); }
      } else if (touche === 'n' && canWrite()) {
        e.preventDefault();
        goToTab('contenu');
        startArticleEdit(null);
      }
    }
  }
});
document.getElementById('btn-cancel-doc').addEventListener('click', () => {
  if (editingDocId) openDocument(editingDocId); else showList();
});
document.getElementById('btn-cat-save').addEventListener('click', saveCat);
document.getElementById('btn-cat-reset').addEventListener('click', () => { editingCatId = null; fillCatForm(); });
document.getElementById('btn-close-cats').addEventListener('click', () => {
  document.getElementById('modal-cats').classList.remove('open');
});
document.getElementById('btn-close-revisions').addEventListener('click', () => {
  document.getElementById('modal-revisions').classList.remove('open');
});
document.getElementById('btn-save-settings').addEventListener('click', async () => {
  const titre = document.getElementById('set-title').value.trim();
  if (!titre) { alert('Le titre est obligatoire'); return; }
  const commentsEnabled = document.getElementById('set-comments').checked;
  try {
    await api('/api/settings', { method: 'PUT', body: JSON.stringify({ title: titre, commentsEnabled }) });
    await loadSettings();
    notify('Réglages enregistrés.');
  } catch (e) { alert(e.message); }
});
document.getElementById('btn-new-backup').addEventListener('click', async () => {
  try {
    const out = await api('/api/backups', { method: 'POST' });
    notify('Sauvegarde créée : ' + out.file);
    await loadBackups();
  } catch (e) { alert(e.message); }
});
document.getElementById('btn-new-group').addEventListener('click', () => openGroupModal(null));
document.getElementById('btn-save-group').addEventListener('click', saveGroup);
document.getElementById('btn-cancel-group').addEventListener('click', () => {
  document.getElementById('modal-group').classList.remove('open');
});
const newUserBtn = document.getElementById('btn-new-user');
if (newUserBtn) newUserBtn.addEventListener('click', () => openUserModal(null));
const saveUserBtn = document.getElementById('btn-save-user');
if (saveUserBtn) saveUserBtn.addEventListener('click', saveUser);
const cancelUserBtn = document.getElementById('btn-cancel-user');
if (cancelUserBtn) cancelUserBtn.addEventListener('click', () => {
  document.getElementById('modal-user').classList.remove('open');
});
const myPassBtn = document.getElementById('btn-my-password');
if (myPassBtn) myPassBtn.addEventListener('click', openPasswordModal);
const savePassBtn = document.getElementById('btn-save-password');
if (savePassBtn) savePassBtn.addEventListener('click', saveOwnPassword);
const cancelPassBtn = document.getElementById('btn-cancel-password');
if (cancelPassBtn) cancelPassBtn.addEventListener('click', () => {
  document.getElementById('modal-password').classList.remove('open');
});

wireTagInput('f-tags', 'f-tags-chips', 'f-tags-entry');
wireTagInput('d-tags', 'd-tags-chips', 'd-tags-entry');

(async function init() {
  try {
    ME = await api('/api/me');
    // Theme partage (OSM-ANNUAIRE) : cle absente -> variable statique d'osm-theme.css
    // inchangee. Meme technique que applyThemeVars d'OSM-DASHBOARD (values deja
    // resolues cote annuaire : pas de table de polices/palettes a dupliquer ici).
    if (ME.theme) {
      const t = ME.theme, root = document.documentElement.style;
      if (t.bg) root.setProperty('--bg-color', t.bg);
      if (t.cardBg) root.setProperty('--card-bg', t.cardBg);
      if (t.text) root.setProperty('--text-main', t.text);
      if (t.muted) root.setProperty('--text-muted', t.muted);
      if (t.primary) root.setProperty('--primary-color', t.primary);
      if (t.font) root.setProperty('--font-family', t.font);
      if (t.radius) root.setProperty('--card-radius', t.radius + 'px');
    }
    document.getElementById('user-info').textContent =
      (ME.displayName || ME.username) + ' (' + (ROLE_LABELS[ME.role] || ME.role) + ')';
    if (isStandalone()) {
      if (myPassBtn) myPassBtn.style.display = '';
      if (newUserBtn) newUserBtn.style.display = '';
      const desc = document.getElementById('users-mode-desc');
      if (desc) {
        desc.textContent = 'Mode autonome (sans OSM-ANNUAIRE) : les comptes sont stockés localement dans data/users.json (mots de passe hachés en scrypt).';
      }
    }
    if (ME.defaultPassword) {
      const banner = document.getElementById('default-pass-banner');
      if (isStandalone()) {
        banner.innerHTML = 'Le mot de passe par défaut est toujours en service. Changez-le sans attendre. ' +
          '<button type="button" class="btn secondary small" id="btn-banner-pass" style="margin-left:8px">Changer mon mot de passe</button>';
        const bp = document.getElementById('btn-banner-pass');
        if (bp) bp.addEventListener('click', openPasswordModal);
      }
      banner.style.display = '';
    }
    if (canWrite()) {
      document.getElementById('tab-maint').style.display = '';
      if (homeNewBtn) homeNewBtn.style.display = '';
    }
    if (isAdmin()) {
      document.getElementById('tab-users').style.display = '';
      document.getElementById('tab-trash').style.display = '';
    }
    await loadTemplates();
    setupExportImport();
    await loadSettings();
    await loadAll();
    await loadSummary();
    openFromHash();   // adresse partageable du type #ART-0007
  } catch (e) {
    // redirection deja geree par api() en cas de 401
  }
})();
