// OSM-BDC - Graphe interactif des liens internes (SVG, forces + desempilement)
'use strict';

// --- Graphe des liens internes --------------------------------------------------------
// Construit a partir de ARTICLES et DOCUMENTS (deja filtres selon les acces par
// le serveur) et du HTML rendu de chaque article (liens [[ART-xxxx]] et [[DOC-xxxx]]).
// Supporte filtres par categorie/tag, mise en evidence par recherche et surbrillance
// du voisinage au survol d'un noeud.

function fillGraphFilters() {
  const catSel = document.getElementById('graph-filter-cat');
  const tagSel = document.getElementById('graph-filter-tag');
  if (catSel) {
    const prev = catSel.value;
    catSel.innerHTML = '<option value="">Toutes les catégories</option>' +
      flatTree().map(({ cat, depth }) =>
        '<option value="' + cat.id + '">' + '\u00A0\u00A0'.repeat(depth) + esc(cat.name) + '</option>').join('');
    if ([...catSel.options].some(o => o.value === prev)) catSel.value = prev;
  }
  if (tagSel) {
    const prev = tagSel.value;
    const tags = new Set();
    ARTICLES.forEach(a => (a.tags || []).forEach(t => tags.add(t)));
    tagSel.innerHTML = '<option value="">Tous les tags</option>' +
      [...tags].sort((a, b) => a.localeCompare(b, 'fr')).map(t =>
        '<option value="' + esc(t) + '">#' + esc(t) + '</option>').join('');
    if ([...tagSel.options].some(o => o.value === prev)) tagSel.value = prev;
  }
}

function computeGraph(opts) {
  const opt = opts || {};
  const catId = opt.catId ? parseInt(opt.catId, 10) : null;
  const tag = opt.tag ? String(opt.tag).toLowerCase() : '';
  const allowedCats = catId ? new Set(descendantIds(catId)) : null;

  const filteredArticles = ARTICLES.filter(a => {
    if (allowedCats && (!a.categoryId || !allowedCats.has(a.categoryId))) return false;
    if (tag && !(a.tags || []).some(t => t.toLowerCase() === tag)) return false;
    return true;
  });

  const nodes = filteredArticles.map(a => ({
    key: 'art:' + a.id, id: a.id, kind: 'article', ref: a.ref, titre: a.titre,
    epingle: !!a.epingle, degre: 0
  }));
  const byRef = new Map();
  filteredArticles.forEach(a => byRef.set(a.ref, 'art:' + a.id));

  const docByRef = new Map();
  DOCUMENTS.forEach(d => docByRef.set(d.ref, d));
  const addedDocs = new Set();

  const vus = new Set();
  const edges = [];
  const degres = new Map(nodes.map(n => [n.key, 0]));
  // [[ART-xxxx]] rendu en href="#ART-xxxx", [[Nom de la page]] en href="#page/<titre>"
  // (resolu ici par findByTitle, comme a l'affichage de l'article)
  const linkRe = /href="#((?:ART|DOC)-\d{1,6}|page\/[^"]+)"/gi;

  filteredArticles.forEach(a => {
    const srcKey = 'art:' + a.id;
    const html = String(a.contenuHtml || '');
    linkRe.lastIndex = 0;
    let m;
    while ((m = linkRe.exec(html)) !== null) {
      let ref = m[1].toUpperCase();
      if (/^page\//i.test(m[1])) {
        let titre = m[1].slice(5);
        try { titre = decodeURIComponent(titre.replace(/&amp;/g, '&')); } catch (e) { /* titre brut */ }
        const trouve = findByTitle(titre);
        if (!trouve) continue;
        ref = trouve.item.ref;
      }
      let targetKey = byRef.get(ref);
      if (!targetKey && ref.startsWith('DOC-')) {
        const d = docByRef.get(ref);
        if (d) {
          targetKey = 'doc:' + d.id;
          if (!addedDocs.has(targetKey)) {
            addedDocs.add(targetKey);
            nodes.push({
              key: targetKey, id: d.id, kind: 'document', ref: d.ref, titre: d.name,
              epingle: false, degre: 0
            });
            degres.set(targetKey, 0);
          }
        }
      }
      if (!targetKey || targetKey === srcKey) continue;
      const cle = srcKey < targetKey ? srcKey + '|' + targetKey : targetKey + '|' + srcKey;
      if (vus.has(cle)) continue;
      vus.add(cle);
      edges.push({ source: srcKey, target: targetKey });
      degres.set(srcKey, (degres.get(srcKey) || 0) + 1);
      degres.set(targetKey, (degres.get(targetKey) || 0) + 1);
    }
  });
  nodes.forEach(n => { n.degre = degres.get(n.key) || 0; });
  return { nodes, edges };
}

function graphLabelText(n) {
  return n.titre.length > 28 ? n.titre.slice(0, 27) + '\u2026' : n.titre;
}

function graphNodeHalfW(n) {
  const rayon = n.epingle ? 9 : 6;
  return (rayon + 4 + graphLabelText(n).length * 6.2) / 2;
}
const GRAPH_HALF_H = 11;

function layoutGraph(nodes, edges, w, h) {
  const parKey = new Map(nodes.map(n => [n.key, n]));
  const k = Math.sqrt((w * h) / Math.max(1, nodes.length)) * 0.9;
  nodes.forEach(n => {
    n.halfW = graphNodeHalfW(n);
    n.cx = n.halfW - (n.epingle ? 9 : 6);
  });
  const largeurMoy = nodes.reduce((s, n) => s + n.halfW * 2, 0) / Math.max(1, nodes.length);
  const colW = Math.max(150, largeurMoy + 30);
  const cols = Math.max(1, Math.floor(w / colW));
  let gi = 0;
  nodes.forEach(n => {
    if (n.degre > 0) {
      n.x = w / 2 + (Math.random() - 0.5) * w * 0.3;
      n.y = h / 2 + (Math.random() - 0.5) * h * 0.3;
    } else {
      const r = Math.floor(gi / cols), c = gi % cols;
      n.x = 40 + c * colW + colW / 2;
      n.y = 40 + r * 38;
      gi++;
    }
  });
  const iterations = nodes.length > 300 ? 90 : 420;
  for (let iter = 0; iter < iterations; iter++) {
    nodes.forEach(n => { n.fx = 0; n.fy = 0; });
    for (let i = 0; i < nodes.length; i++) {
      for (let j = i + 1; j < nodes.length; j++) {
        const a = nodes[i], b = nodes[j];
        let dx = (a.x + a.cx) - (b.x + b.cx);
        let dy = a.y - b.y;
        const ox = (a.halfW + b.halfW) - Math.abs(dx);
        const oy = (2 * GRAPH_HALF_H) - Math.abs(dy);
        const dist = Math.sqrt(dx * dx + dy * dy) || 0.01;
        let ux = dx / dist, uy = dy / dist;
        let force = (k * k) / dist;
        if (ox > 0 && oy > 0) {
          force += (k * k) / dist * 3;
          if (ox < oy) { ux = (dx >= 0 ? 1 : -1); uy = 0; }
          else { ux = 0; uy = (dy >= 0 ? 1 : -1); }
          force += Math.min(ox, oy) * 1.6;
        }
        a.fx += ux * force; a.fy += uy * force;
        b.fx -= ux * force; b.fy -= uy * force;
      }
    }
    edges.forEach(e => {
      const a = parKey.get(e.source), b = parKey.get(e.target);
      let dx = a.x - b.x, dy = a.y - b.y;
      let dist = Math.sqrt(dx * dx + dy * dy) || 0.01;
      const force = (dist * dist) / k;
      dx /= dist; dy /= dist;
      a.fx -= dx * force; a.fy -= dy * force;
      b.fx += dx * force; b.fy += dy * force;
    });
    const temp = Math.max(1, 44 * (1 - iter / iterations));
    nodes.forEach(n => {
      n.fx += (w / 2 - n.x) * 0.008;
      n.fy += (h / 2 - n.y) * 0.008;
      const mag = Math.sqrt(n.fx * n.fx + n.fy * n.fy) || 0.01;
      const lim = Math.min(mag, temp);
      n.x += (n.fx / mag) * lim;
      n.y += (n.fy / mag) * lim;
      n.x = Math.max(24, Math.min(w - n.halfW * 2 - 8, n.x));
      n.y = Math.max(20, Math.min(h - 20, n.y));
    });
  }

  const maxPass = nodes.length > 100 ? 140 : 60;
  for (let pass = 0; pass < maxPass; pass++) {
    let bouge = false;
    for (let i = 0; i < nodes.length; i++) {
      for (let j = i + 1; j < nodes.length; j++) {
        const a = nodes[i], b = nodes[j];
        const dx = (a.x + a.cx) - (b.x + b.cx);
        const dy = a.y - b.y;
        const ox = (a.halfW + b.halfW + 6) - Math.abs(dx);
        const oy = (2 * GRAPH_HALF_H + 2) - Math.abs(dy);
        if (ox > 0 && oy > 0) {
          bouge = true;
          if (ox <= oy) {
            const push = (ox / 2 + 0.5) * (dx >= 0 ? 1 : -1);
            a.x += push; b.x -= push;
          } else {
            const push = (oy / 2 + 0.5) * (dy >= 0 ? 1 : -1);
            a.y += push; b.y -= push;
          }
        }
      }
    }
    nodes.forEach(n => {
      n.x = Math.max(24, Math.min(w - n.halfW * 2 - 8, n.x));
      n.y = Math.max(20, Math.min(h - 20, n.y));
    });
    if (!bouge) break;
  }
}

let graphView = null;
let graphFullView = null;
let graphCurrentNodes = [];
let graphCurrentEdges = [];

function graphSetViewBox(svg) {
  svg.setAttribute('viewBox', graphView.x + ' ' + graphView.y + ' ' + graphView.w + ' ' + graphView.h);
  if (graphFullView && svg) {
    const ratio = graphView.w / graphFullView.w;
    svg.classList.toggle('labels-caches', ratio > 1.35);
  }
}

function applyGraphSearchHighlight() {
  if (!graphActiveSvg) return;
  const champ = document.getElementById('graph-search');
  const q = champ ? foldAccentsClient(champ.value.trim()) : '';
  graphActiveSvg.querySelectorAll('[data-node-key]').forEach(g => {
    const n = graphCurrentNodes.find(x => x.key === g.dataset.nodeKey);
    const match = !!q && n && (foldAccentsClient(n.titre).includes(q) || foldAccentsClient(n.ref).includes(q));
    g.classList.toggle('highlighted', match);
  });
}

function renderGraph() {
  fillGraphFilters();
  const holder = document.getElementById('graph-holder');
  const catSel = document.getElementById('graph-filter-cat');
  const tagSel = document.getElementById('graph-filter-tag');
  const { nodes, edges } = computeGraph({
    catId: catSel ? catSel.value : '',
    tag: tagSel ? tagSel.value : ''
  });
  graphCurrentNodes = nodes;
  graphCurrentEdges = edges;

  const nbArticles = nodes.filter(n => n.kind === 'article').length;
  const nbDocs = nodes.filter(n => n.kind === 'document').length;
  const isoles = nodes.filter(n => n.kind === 'article' && n.degre === 0).length;
  document.getElementById('graph-totals').textContent =
    nbArticles + ' article(s)' + (nbDocs ? ', ' + nbDocs + ' document(s)' : '') +
    ', ' + edges.length + ' lien(s), ' + isoles + ' isolé(s)';
  if (!nodes.length) {
    holder.innerHTML = '<div class="muted">Aucun contenu à représenter pour ce filtre.</div>';
    return;
  }

  const facteur = Math.max(1, nodes.length / 45);
  const W = Math.max(900, Math.ceil(Math.sqrt(facteur) * 940));
  const H = Math.max(560, Math.ceil(Math.sqrt(facteur) * 600));
  layoutGraph(nodes, edges, W, H);
  graphView = { x: 0, y: 0, w: W, h: H };
  graphFullView = { x: 0, y: 0, w: W, h: H };

  const parKey = new Map(nodes.map(n => [n.key, n]));
  const neighbors = new Map(nodes.map(n => [n.key, new Set([n.key])]));
  edges.forEach(e => {
    neighbors.get(e.source).add(e.target);
    neighbors.get(e.target).add(e.source);
  });

  const svgNS = 'http://www.w3.org/2000/svg';
  const parts = [];
  edges.forEach(e => {
    const a = parKey.get(e.source), b = parKey.get(e.target);
    parts.push('<line class="graph-edge" data-src="' + esc(e.source) + '" data-dst="' + esc(e.target) +
      '" x1="' + a.x + '" y1="' + a.y + '" x2="' + b.x + '" y2="' + b.y + '"></line>');
  });
  nodes.forEach(n => {
    const rayon = n.epingle ? 9 : 6;
    const isDoc = n.kind === 'document';
    const cls = 'graph-node' +
      (isDoc ? ' graph-node-doc' : '') +
      (!isDoc && n.degre === 0 ? ' graph-node-isole' : '') +
      (n.epingle ? ' graph-node-epingle' : '');
    const shape = isDoc
      ? '<rect x="-6" y="-6" width="12" height="12" rx="2"></rect>'
      : '<circle r="' + rayon + '"></circle>';
    parts.push('<g class="' + cls + '" data-node="' + n.id + '" data-kind="' + n.kind +
      '" data-node-key="' + esc(n.key) + '" transform="translate(' + n.x + ',' + n.y + ')">' +
      '<title>' + esc(n.ref) + ' - ' + esc(n.titre) + (!isDoc && n.degre === 0 ? ' (isolé)' : '') + '</title>' +
      shape +
      '<text x="' + (rayon + 4) + '" y="4">' + esc(graphLabelText(n)) + '</text>' +
      '</g>');
  });
  holder.innerHTML = '<svg class="graph-svg" viewBox="0 0 ' + W + ' ' + H + '" xmlns="' + svgNS + '"></svg>';
  const svg = holder.querySelector('svg');
  svg.innerHTML = parts.join('');

  svg.querySelectorAll('[data-node]').forEach(g => {
    g.addEventListener('click', () => {
      goToTab('contenu');
      if (g.dataset.kind === 'document') openDocument(parseInt(g.dataset.node, 10));
      else openArticle(parseInt(g.dataset.node, 10));
    });
    g.addEventListener('mouseenter', () => {
      const cle = g.dataset.nodeKey;
      const proches = neighbors.get(cle) || new Set([cle]);
      svg.classList.add('has-focus');
      svg.querySelectorAll('[data-node-key]').forEach(other => {
        other.classList.toggle('dimmed', !proches.has(other.dataset.nodeKey));
      });
      svg.querySelectorAll('.graph-edge').forEach(line => {
        const incident = line.dataset.src === cle || line.dataset.dst === cle;
        line.classList.toggle('dimmed', !incident);
        line.classList.toggle('focus-edge', incident);
      });
    });
    g.addEventListener('mouseleave', () => {
      svg.classList.remove('has-focus');
      svg.querySelectorAll('.dimmed').forEach(el => el.classList.remove('dimmed'));
      svg.querySelectorAll('.focus-edge').forEach(el => el.classList.remove('focus-edge'));
    });
  });

  svg.addEventListener('wheel', (e) => {
    e.preventDefault();
    const scale = e.deltaY > 0 ? 1.12 : 0.9;
    const rect = svg.getBoundingClientRect();
    const mx = graphView.x + (e.clientX - rect.left) / rect.width * graphView.w;
    const my = graphView.y + (e.clientY - rect.top) / rect.height * graphView.h;
    graphView.w = Math.max(60, Math.min(W * 3, graphView.w * scale));
    graphView.h = Math.max(40, Math.min(H * 3, graphView.h * scale));
    graphView.x = mx - (e.clientX - rect.left) / rect.width * graphView.w;
    graphView.y = my - (e.clientY - rect.top) / rect.height * graphView.h;
    graphSetViewBox(svg);
  }, { passive: false });

  graphDrag = null;
  graphActiveSvg = svg;
  svg.addEventListener('mousedown', (e) => {
    if (e.target.closest('[data-node]')) return;
    graphDrag = { x: e.clientX, y: e.clientY, vx: graphView.x, vy: graphView.y };
  });

  document.getElementById('btn-graph-reset').onclick = () => {
    graphView = { x: graphFullView.x, y: graphFullView.y, w: graphFullView.w, h: graphFullView.h };
    graphSetViewBox(svg);
  };
  applyGraphSearchHighlight();
}

['graph-filter-cat', 'graph-filter-tag'].forEach(id => {
  const el = document.getElementById(id);
  if (el) el.addEventListener('change', () => renderGraph());
});
const graphSearchEl = document.getElementById('graph-search');
if (graphSearchEl) graphSearchEl.addEventListener('input', applyGraphSearchHighlight);

let graphDrag = null;
let graphActiveSvg = null;
window.addEventListener('mousemove', (e) => {
  if (!graphDrag || !graphActiveSvg || !graphView) return;
  const rect = graphActiveSvg.getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  graphView.x = graphDrag.vx - (e.clientX - graphDrag.x) / rect.width * graphView.w;
  graphView.y = graphDrag.vy - (e.clientY - graphDrag.y) / rect.height * graphView.h;
  graphSetViewBox(graphActiveSvg);
});
window.addEventListener('mouseup', () => { graphDrag = null; });
