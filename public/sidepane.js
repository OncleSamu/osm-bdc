// OSM-BDC - Deux pages cote a cote.
//
// Un panneau de lecture a droite de la page principale, facon onglets divises
// d'Obsidian : consulter une procedure tout en lisant (ou en redigeant) une autre.
// On y ouvre une page par :
//  - Maj+clic sur un lien interne de la page principale ;
//  - « Ouvrir à côté » dans le menu de l'arborescence (clic droit).
// Dans le panneau, un clic sur un lien navigue dans le panneau lui-meme ; Maj+clic
// l'ouvre dans la page principale. Le panneau reste affiche pendant l'edition de
// la page principale, pour rediger en ayant la reference sous les yeux.
//
// Lecture seule (cases a cocher desactivees, pas d'actions) : modifier se fait en
// ouvrant la page dans la vue principale (« Ouvrir ici »).
// Charge AVANT app.js : utilise ses globales uniquement a l'appel.

'use strict';

let sidePaneItem = null; // { type: 'art'|'doc', id }

function sidePaneEl() { return document.getElementById('side-pane'); }

function closeSidePane() {
  sidePaneItem = null;
  const p = sidePaneEl();
  if (p) { p.innerHTML = ''; p.style.display = 'none'; }
  const t = document.getElementById('tab-contenu');
  if (t) t.classList.remove('has-side');
}

async function openSidePane(type, id) {
  const p = sidePaneEl();
  if (!p) return;
  goToTab('contenu');
  sidePaneItem = { type, id };
  document.getElementById('tab-contenu').classList.add('has-side');
  p.style.display = '';
  const entete = (titre, ref, extra) =>
    '<div class="side-pane-head">' +
      '<div class="side-pane-title"><span class="side-pane-ref">' + esc(ref) + '</span>' + esc(titre) + '</div>' +
      '<button type="button" class="btn secondary small" id="side-pane-promote" title="Ouvrir cette page dans la vue principale">Ouvrir ici</button>' +
      '<button type="button" class="tree-act side-pane-close" id="side-pane-close" title="Fermer le panneau (Échap)" aria-label="Fermer le panneau">' +
        '<svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8"/></svg>' +
      '</button>' +
    '</div>' + (extra || '');
  try {
    if (type === 'art') {
      const a = ARTICLES.find(x => x.id === id);
      if (!a) throw new Error('Article introuvable ou inaccessible');
      p.innerHTML = entete(a.titre, a.ref,
        '<div class="muted side-pane-meta">' + (a.categoryId ? esc(catPath(a.categoryId)) : 'Sans catégorie') +
        ' · modifié le ' + fmtDate(a.updatedAt) + '</div>') +
        '<div class="article-content side-pane-body">' + (a.contenuHtml || '<span class="muted">Article vide.</span>') + '</div>';
      decorateContent(p.querySelector('.side-pane-body'), null);
    } else {
      const d = await api('/api/documents/' + id);
      if (!sidePaneItem || sidePaneItem.id !== id) return; // une autre page a ete ouverte entre-temps
      p.innerHTML = entete(d.name, d.ref,
        '<div class="muted side-pane-meta">' + fmtSize(d.size) +
        ' · <a href="/api/documents/' + d.id + '/file?download=1">Télécharger</a></div>') +
        '<div class="side-pane-body side-pane-doc">' + viewerHtml(d) + '</div>';
      const pre = p.querySelector('#viewer-texte');
      if (pre) {
        pre.removeAttribute('id');
        fetch('/api/documents/' + d.id + '/file').then(r => r.text())
          .then(t => { pre.textContent = t.slice(0, 200000); })
          .catch(() => { pre.textContent = 'Lecture impossible.'; });
      }
    }
  } catch (e) {
    p.innerHTML = entete('Page indisponible', '', '<div class="muted">' + esc(e.message) + '</div>');
  }
  document.getElementById('side-pane-close').addEventListener('click', closeSidePane);
  document.getElementById('side-pane-promote').addEventListener('click', () => {
    const it = sidePaneItem;
    closeSidePane();
    if (!it || !leaveEditIfNeeded()) return;
    if (it.type === 'art') openArticle(it.id); else openDocument(it.id);
  });
  p.scrollTop = 0;
}

// Liens d'une page -> cible { type, id }, ou null (lien externe, mort...).
function sidePaneTargetOf(a) {
  if (!a || a.classList.contains('broken')) return null;
  const m = /^#((?:ART|DOC)-\d{1,6})$/i.exec(a.getAttribute('href') || '');
  if (!m) return null;
  const ref = m[1].toUpperCase();
  if (ref.startsWith('DOC-')) {
    const d = DOCUMENTS.find(x => x.ref === ref);
    return d ? { type: 'doc', id: d.id } : null;
  }
  const art = ARTICLES.find(x => x.ref === ref);
  return art ? { type: 'art', id: art.id } : null;
}

(function wireSidePane() {
  // Phase de capture : passe avant les gestionnaires poses par decorateContent()
  // sur chaque lien (qui ouvrent dans la vue principale).
  document.addEventListener('click', (e) => {
    const a = e.target.closest && e.target.closest('a.internal-link');
    if (!a) return;
    const dansPanneau = !!a.closest('#side-pane');
    const dansPage = !!a.closest('#article-view');
    if (!dansPanneau && !dansPage) return;
    const cible = sidePaneTargetOf(a);
    if (!cible) return;
    if (dansPage && e.shiftKey) {
      // Maj+clic dans la page principale : ouvrir a cote
      e.preventDefault(); e.stopPropagation();
      hideLinkPreview();
      openSidePane(cible.type, cible.id);
    } else if (dansPanneau) {
      e.preventDefault(); e.stopPropagation();
      hideLinkPreview();
      if (e.shiftKey) {
        if (!leaveEditIfNeeded()) return;
        if (cible.type === 'art') openArticle(cible.id); else openDocument(cible.id);
      } else {
        openSidePane(cible.type, cible.id);
      }
    }
  }, true);
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !sidePaneItem || e.defaultPrevented) return;
    if (e.target.closest && e.target.closest('input, textarea, select, [contenteditable="true"], .modal.open')) return;
    if (document.querySelector('.modal.open') || document.getElementById('tree-menu').style.display === 'block') return;
    closeSidePane();
  });
})();
