// OSM-BDC - Graphe interactif des liens internes (SVG, forces + desempilement)
'use strict';

// --- Graphe des liens internes --------------------------------------------------------
// Construit a partir de ARTICLES (deja filtre selon les acces par /api/articles) et du
// HTML rendu de chaque article (deja enrichi des liens [[ART-xxxx]] par le serveur, cote
// affichage). Un article inaccessible ne peut pas apparaitre comme cible : sa reference
// n'est simplement pas trouvee dans ARTICLES, comme pour un lien mort.
function computeGraph() {
  const nodes = ARTICLES.map(a => ({ id: a.id, ref: a.ref, titre: a.titre, epingle: !!a.epingle, degre: 0 }));
  const byRef = new Map(ARTICLES.map(a => [a.ref, a.id]));
  const vus = new Set();
  const edges = [];
  const degres = new Map(nodes.map(n => [n.id, 0]));
  const linkRe = /href="#(ART-\d{1,6})"/gi;
  ARTICLES.forEach(a => {
    const html = String(a.contenuHtml || '');
    linkRe.lastIndex = 0;
    let m;
    while ((m = linkRe.exec(html)) !== null) {
      const ref = m[1].toUpperCase();
      const targetId = byRef.get(ref);
      if (targetId == null || targetId === a.id) continue;
      const cle = a.id < targetId ? a.id + '-' + targetId : targetId + '-' + a.id;
      if (vus.has(cle)) continue;
      vus.add(cle);
      edges.push({ source: a.id, target: targetId });
      degres.set(a.id, (degres.get(a.id) || 0) + 1);
      degres.set(targetId, (degres.get(targetId) || 0) + 1);
    }
  });
  nodes.forEach(n => { n.degre = degres.get(n.id) || 0; });
  return { nodes, edges };
}

// Disposition par forces (Fruchterman-Reingold simplifie), pas de dependance.
// Chaque noeud a une LARGEUR reelle (rayon + libelle mesure) et une hauteur de
// ligne : la repulsion tient compte de l'encombrement des ETIQUETTES, pas
// seulement du centre des noeuds, sinon les libelles se chevauchent (ils sont
// larges et le texte part vers la droite). C'est ce qui evite le tas illisible
// de noeuds isoles en haut du graphe.
function graphLabelText(n) {
  return n.titre.length > 28 ? n.titre.slice(0, 27) + '\u2026' : n.titre;
}

// Largeur approximative d'une etiquette, en px : rayon du point + marge + texte.
// ~6.2 px par caractere a la taille de police du graphe (mesure empirique, evite
// de creer un canvas de mesure a chaque rendu).
function graphNodeHalfW(n) {
  const rayon = n.epingle ? 9 : 6;
  return (rayon + 4 + graphLabelText(n).length * 6.2) / 2;
}
const GRAPH_HALF_H = 11;   // demi-hauteur d'une ligne de libelle

function layoutGraph(nodes, edges, w, h) {
  const parId = new Map(nodes.map(n => [n.id, n]));
  const k = Math.sqrt((w * h) / Math.max(1, nodes.length)) * 0.9;
  nodes.forEach(n => {
    n.halfW = graphNodeHalfW(n);
    n.cx = n.halfW - (n.epingle ? 9 : 6);   // decalage du centre du point vs centre de l'etiquette
  });
  // Placement initial ORDONNE plutot qu'aleatoire : rend le rendu reproductible
  // (plus de "loterie" d'un affichage a l'autre) et evite le tas de depart. Les
  // noeuds relies demarrent au centre (les liens les organisent), les isoles sur
  // une grille lache calee sur la largeur moyenne des etiquettes.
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
        // distance entre les centres des ETIQUETTES (le texte part vers la droite
        // du point, donc le centre de l'etiquette est decale de cx)
        let dx = (a.x + a.cx) - (b.x + b.cx);
        let dy = a.y - b.y;
        // chevauchement des boites d'etiquette : combien elles se penetrent en x et y
        const ox = (a.halfW + b.halfW) - Math.abs(dx);
        const oy = (2 * GRAPH_HALF_H) - Math.abs(dy);
        const dist = Math.sqrt(dx * dx + dy * dy) || 0.01;
        let ux = dx / dist, uy = dy / dist;
        // repulsion de base (Fruchterman-Reingold)
        let force = (k * k) / dist;
        // si les deux etiquettes se recouvrent, forte poussee supplementaire,
        // surtout sur l'axe le moins penetre (les separer proprement)
        if (ox > 0 && oy > 0) {
          force += (k * k) / dist * 3;
          if (ox < oy) { ux = (dx >= 0 ? 1 : -1); uy = 0; }   // separer horizontalement
          else { ux = 0; uy = (dy >= 0 ? 1 : -1); }           // ou verticalement
          force += Math.min(ox, oy) * 1.6;
        }
        a.fx += ux * force; a.fy += uy * force;
        b.fx -= ux * force; b.fy -= uy * force;
      }
    }
    edges.forEach(e => {
      const a = parId.get(e.source), b = parId.get(e.target);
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

  // Passe finale de desempilement : les forces placent bien la structure
  // globale, mais laissent parfois deux etiquettes qui se touchent encore.
  // On les separe directement, par balayages successifs, jusqu'a ce qu'il n'en
  // reste plus (ou 60 balayages max). Cible le probleme exact des libelles qui
  // "se mangent", de facon deterministe.
  const maxPass = nodes.length > 100 ? 140 : 60;
  for (let pass = 0; pass < maxPass; pass++) {
    let bouge = false;
    for (let i = 0; i < nodes.length; i++) {
      for (let j = i + 1; j < nodes.length; j++) {
        const a = nodes[i], b = nodes[j];
        const dx = (a.x + a.cx) - (b.x + b.cx);
        const dy = a.y - b.y;
        const ox = (a.halfW + b.halfW + 6) - Math.abs(dx);   // +6 px de marge
        const oy = (2 * GRAPH_HALF_H + 2) - Math.abs(dy);
        if (ox > 0 && oy > 0) {
          bouge = true;
          // separer sur l'axe le moins penetre : deplacement minimal, moins
          // destructeur pour la lisibilite des liens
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
    // re-borner apres deplacement : l'etiquette (rayon + texte a droite) doit
    // tenir entiere, d'ou la marge droite = 2*halfW.
    nodes.forEach(n => {
      n.x = Math.max(24, Math.min(w - n.halfW * 2 - 8, n.x));
      n.y = Math.max(20, Math.min(h - 20, n.y));
    });
    if (!bouge) break;
  }
}

let graphView = null;
let graphFullView = null;
function graphSetViewBox(svg) {
  svg.setAttribute('viewBox', graphView.x + ' ' + graphView.y + ' ' + graphView.w + ' ' + graphView.h);
  // au-dela d'un certain dezoom (la vue montre beaucoup plus large que l'ecran),
  // les libelles deviennent illisibles : on ne garde que les points.
  if (graphFullView && svg) {
    const ratio = graphView.w / graphFullView.w;
    svg.classList.toggle('labels-caches', ratio > 1.35);
  }
}

function renderGraph() {
  const holder = document.getElementById('graph-holder');
  const { nodes, edges } = computeGraph();
  const isoles = nodes.filter(n => n.degre === 0).length;
  document.getElementById('graph-totals').textContent =
    nodes.length + ' article(s), ' + edges.length + ' lien(s), ' + isoles + ' isolé(s)';
  if (!nodes.length) {
    holder.innerHTML = '<div class="muted">Aucun article à représenter.</div>';
    return;
  }
  // Surface adaptee a la densite : chaque etiquette a besoin de sa place. Sous
  // ~50 articles, 900x560 suffit ; au-dela, on agrandit pour eviter que les
  // libelles debordent ou se tassent. Le zoom (molette) et le deplacement
  // (glisser) permettent de circuler ; "Recentrer" revient a la vue complete.
  const facteur = Math.max(1, nodes.length / 45);
  const W = Math.max(900, Math.ceil(Math.sqrt(facteur) * 940));
  const H = Math.max(560, Math.ceil(Math.sqrt(facteur) * 600));
  layoutGraph(nodes, edges, W, H);
  graphView = { x: 0, y: 0, w: W, h: H };
  graphFullView = { x: 0, y: 0, w: W, h: H };

  const svgNS = 'http://www.w3.org/2000/svg';
  const parts = [];
  edges.forEach(e => {
    const a = nodes.find(n => n.id === e.source), b = nodes.find(n => n.id === e.target);
    parts.push('<line class="graph-edge" x1="' + a.x + '" y1="' + a.y + '" x2="' + b.x + '" y2="' + b.y + '"></line>');
  });
  nodes.forEach(n => {
    const rayon = n.epingle ? 9 : 6;
    const cls = 'graph-node' + (n.degre === 0 ? ' graph-node-isole' : '') + (n.epingle ? ' graph-node-epingle' : '');
    parts.push('<g class="' + cls + '" data-node="' + n.id + '" transform="translate(' + n.x + ',' + n.y + ')">' +
      '<title>' + esc(n.ref) + ' - ' + esc(n.titre) + (n.degre === 0 ? ' (isolé)' : '') + '</title>' +
      '<circle r="' + rayon + '"></circle>' +
      '<text x="' + (rayon + 4) + '" y="4">' + esc(graphLabelText(n)) + '</text>' +
      '</g>');
  });
  holder.innerHTML = '<svg class="graph-svg" viewBox="0 0 ' + W + ' ' + H + '" xmlns="' + svgNS + '"></svg>';
  const svg = holder.querySelector('svg');
  svg.innerHTML = parts.join('');

  svg.querySelectorAll('[data-node]').forEach(g => {
    g.addEventListener('click', () => { goToTab('contenu'); openArticle(parseInt(g.dataset.node, 10)); });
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
}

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
