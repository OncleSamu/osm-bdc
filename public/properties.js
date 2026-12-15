// OSM-BDC - Proprietes des pages et vue tableau (facon base de donnees Notion).
//
// Proprietes : des paires libres « nom : valeur » sur chaque article (Version,
// Systeme, Criticite, Client...), saisies dans les proprietes de l'article et
// affichees en tete de page. Les noms deja utilises ailleurs sont proposes, pour
// que tout le monde ecrive « Criticité » de la meme facon.
//
// Vue tableau (bouton « Vue tableau » de la liste) : les articles affiches par la
// liste (memes filtres : categorie, tag, statut, recherche) en tableau, une
// colonne par propriete presente, tri par clic sur un en-tete, filtre rapide sur
// toutes les cellules, et export CSV de ce qui est affiche.
// Charge AVANT app.js : utilise ses globales uniquement a l'appel.

'use strict';

const PROPS_MAX = 20;
let listTable = false;
try { listTable = localStorage.getItem('osm-bdc-list-table') === '1'; } catch (e) { /* stockage indisponible */ }
let tableSort = { col: 'titre', dir: 1 };
let tableFilter = '';

// --- Edition --------------------------------------------------------------------
function propsKnownKeys() {
  const n = new Map();
  ARTICLES.forEach(a => Object.keys(a.proprietes || {}).forEach(k => n.set(k, (n.get(k) || 0) + 1)));
  return [...n.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'fr')).map(x => x[0]);
}

function propsRowHtml(k, v) {
  return '<div class="prop-row">' +
    '<input type="text" class="prop-key" maxlength="40" list="props-keys" placeholder="Nom (ex. Version)" value="' + esc(k || '') + '">' +
    '<input type="text" class="prop-val" maxlength="200" placeholder="Valeur" value="' + esc(v || '') + '">' +
    '<button type="button" class="tree-act prop-del" title="Retirer cette propriété" aria-label="Retirer">' +
      '<svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8"/></svg>' +
    '</button></div>';
}

function propsEditorFill(proprietes) {
  const box = document.getElementById('f-props');
  if (!box) return;
  const entrees = Object.entries(proprietes || {});
  box.innerHTML = entrees.map(([k, v]) => propsRowHtml(k, v)).join('');
  document.getElementById('props-keys').innerHTML = propsKnownKeys().map(k => '<option value="' + esc(k) + '"></option>').join('');
}

function propsCollect() {
  const out = {};
  document.querySelectorAll('#f-props .prop-row').forEach(r => {
    const k = r.querySelector('.prop-key').value.trim();
    const v = r.querySelector('.prop-val').value.trim();
    if (k && v && Object.keys(out).length < PROPS_MAX) out[k] = v;
  });
  return out;
}

// --- Affichage sur la page --------------------------------------------------------
function propsViewHtml(article) {
  const entrees = Object.entries(article.proprietes || {});
  if (!entrees.length) return '';
  return '<dl class="props-view">' + entrees.map(([k, v]) =>
    '<div class="prop-item"><dt>' + esc(k) + '</dt><dd>' + esc(v) + '</dd></div>').join('') + '</dl>';
}

// --- Vue tableau ------------------------------------------------------------------
const TABLE_BASE_COLS = [
  { id: 'titre', label: 'Titre', val: a => a.titre },
  { id: 'categorie', label: 'Catégorie', val: a => (a.categoryId ? catPath(a.categoryId) : '') },
  { id: 'statut', label: 'Statut', val: a => STATUS_LABELS[a.statut] || a.statut },
  { id: 'responsable', label: 'Responsable', val: a => a.responsable || '' },
  { id: 'revue', label: 'Date de revue', val: a => a.dateRevue || '' },
  { id: 'modifie', label: 'Modifié', val: a => a.updatedAt || '', show: a => fmtDate(a.updatedAt) }
];

function tableColumns(articles) {
  const n = new Map();
  articles.forEach(a => Object.keys(a.proprietes || {}).forEach(k => n.set(k, (n.get(k) || 0) + 1)));
  const props = [...n.entries()].sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0], 'fr')).slice(0, 10)
    .map(([k]) => ({ id: 'p:' + k, label: k, val: a => (a.proprietes || {})[k] || '', prop: true }));
  // les colonnes de base vides pour toute la selection sont masquees
  const base = TABLE_BASE_COLS.filter(c => c.id === 'titre' || c.id === 'statut' || c.id === 'modifie' ||
    articles.some(a => c.val(a)));
  return base.concat(props);
}

function tableRows(articles, cols) {
  const q = foldAccentsClient(tableFilter.trim());
  let rows = articles;
  if (q) rows = rows.filter(a => cols.some(c => foldAccentsClient(c.val(a)).includes(q)));
  const col = cols.find(c => c.id === tableSort.col) || cols[0];
  return rows.slice().sort((x, y) => {
    const vx = col.val(x), vy = col.val(y);
    if (!vx && vy) return 1;           // les cellules vides toujours en bas
    if (vx && !vy) return -1;
    return tableSort.dir * String(vx).localeCompare(String(vy), 'fr', { numeric: true });
  });
}

function tableViewHtml(articles) {
  const cols = tableColumns(articles);
  const rows = tableRows(articles, cols);
  return '<div class="table-view">' +
    '<div class="table-tools">' +
      '<input type="search" id="table-filter" class="table-filter" placeholder="Filtrer le tableau (toutes colonnes)…" value="' + esc(tableFilter) + '">' +
      '<span class="muted">' + rows.length + ' / ' + articles.length + ' article(s)</span>' +
      '<button type="button" class="btn secondary small" id="btn-table-csv" title="Exporter les lignes affichées">Exporter CSV</button>' +
    '</div>' +
    '<div class="table-scroll"><table class="data table-props"><thead><tr>' +
    cols.map(c => '<th data-sort="' + esc(c.id) + '" class="' + (c.prop ? 'is-prop' : '') + (tableSort.col === c.id ? ' sorted' : '') + '" title="Trier">' +
      esc(c.label) + (tableSort.col === c.id ? (tableSort.dir > 0 ? ' ▴' : ' ▾') : '') + '</th>').join('') +
    '</tr></thead><tbody>' +
    (rows.length ? rows.map(a => '<tr data-table-art="' + a.id + '">' + cols.map(c => {
      const v = c.show ? c.show(a) : c.val(a);
      if (c.id === 'titre') return '<td class="cell-title">' + esc(v) + '</td>';
      if (c.id === 'statut') return '<td><span class="badge ' + esc(a.statut) + '">' + esc(v) + '</span></td>';
      if (c.id === 'revue') return '<td>' + (v ? fmtDateOnly(v) : '') + '</td>';
      return '<td>' + esc(v) + '</td>';
    }).join('') + '</tr>').join('')
      : '<tr><td colspan="' + cols.length + '" class="muted">Aucun article ne correspond.</td></tr>') +
    '</tbody></table></div></div>';
}

function wireTableView(articles) {
  document.querySelectorAll('[data-table-art]').forEach(tr => {
    tr.addEventListener('click', (e) => {
      const id = parseInt(tr.dataset.tableArt, 10);
      if (e.shiftKey && typeof openSidePane === 'function') { openSidePane('art', id); return; }
      openArticle(id);
    });
  });
  document.querySelectorAll('.table-props th[data-sort]').forEach(th => {
    th.addEventListener('click', () => {
      tableSort = tableSort.col === th.dataset.sort ? { col: th.dataset.sort, dir: -tableSort.dir } : { col: th.dataset.sort, dir: 1 };
      renderList();
    });
  });
  const f = document.getElementById('table-filter');
  if (f) {
    f.addEventListener('input', () => {
      tableFilter = f.value;
      const pos = f.selectionStart;
      renderList();
      const g = document.getElementById('table-filter');
      if (g) { g.focus(); try { g.setSelectionRange(pos, pos); } catch (e) { /* type search */ } }
    });
  }
  const csv = document.getElementById('btn-table-csv');
  if (csv) csv.addEventListener('click', () => tableExportCsv(articles));
}

function tableExportCsv(articles) {
  const cols = tableColumns(articles);
  const rows = tableRows(articles, cols);
  const cell = (v) => {
    let s = String(v == null ? '' : v);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; // pas de formule interpretee par le tableur
    return '"' + s.replace(/"/g, '""') + '"';
  };
  const lignes = [['Référence'].concat(cols.map(c => c.label)).map(cell).join(';')]
    .concat(rows.map(a => [a.ref].concat(cols.map(c => (c.show ? c.show(a) : c.val(a)))).map(cell).join(';')));
  const blob = new Blob(['﻿' + lignes.join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const lien = document.createElement('a');
  lien.href = url;
  lien.download = 'articles-' + new Date().toISOString().slice(0, 10) + '.csv';
  document.body.appendChild(lien);
  lien.click();
  lien.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

(function wireProps() {
  const box = document.getElementById('f-props');
  if (box) {
    box.addEventListener('click', (e) => {
      const del = e.target.closest('.prop-del');
      if (del) del.closest('.prop-row').remove();
    });
    document.getElementById('btn-prop-add').addEventListener('click', () => {
      box.insertAdjacentHTML('beforeend', propsRowHtml('', ''));
      const rows = box.querySelectorAll('.prop-row');
      rows[rows.length - 1].querySelector('.prop-key').focus();
    });
  }
  const btn = document.getElementById('btn-list-table');
  if (btn) {
    const sync = () => {
      btn.textContent = listTable ? 'Vue liste' : 'Vue tableau';
      const dens = document.getElementById('btn-list-density');
      if (dens) dens.style.display = listTable ? 'none' : '';
    };
    sync();
    btn.addEventListener('click', () => {
      listTable = !listTable;
      try { localStorage.setItem('osm-bdc-list-table', listTable ? '1' : '0'); } catch (e) { /* stockage indisponible */ }
      sync();
      renderList();
    });
  }
})();
