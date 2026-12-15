// OSM-BDC - Integrations ![[...]] : une page, une section ou un document dans une autre.
//
//   ![[Nom de la page]]           la page entiere
//   ![[Nom de la page#Section]]   une seule section (le titre et ce qui le suit
//                                 jusqu'au prochain titre de meme niveau ou plus haut)
//   ![[ART-0007]] / ![[DOC-0003]] par reference
//   ![[Schema reseau.png]]        un document : image affichee, PDF dans la
//                                 visionneuse, texte en clair, autre format en fiche
//   ![[...|legende]]              legende affichee en tete du bloc
//
// Le serveur rend ![[...]] en <a href="#embed/<cible>"> (lib/text.js) ; ce module le
// remplace, a l'affichage, par le contenu courant de la cible tel que le lecteur a
// le droit de le voir (ARTICLES et DOCUMENTS sont deja filtres par le serveur) :
// une mise a jour de la page source se voit partout ou elle est integree, ce qui
// evite de recopier un meme texte de reference (avertissement, prerequis...) dans
// dix procedures. Profondeur limitee a 3 et boucles detectees (A integre B qui
// integre A).
// Charge AVANT app.js : utilise ses globales uniquement a l'appel.

'use strict';

const EMBED_MAX_DEPTH = 3;

// Resolution d'une cible : reference ou titre, section optionnelle apres le
// dernier « # ».
function embedResolve(cible) {
  let nom = cible;
  let section = '';
  const diese = cible.lastIndexOf('#');
  if (diese > 0) { nom = cible.slice(0, diese).trim(); section = cible.slice(diese + 1).trim(); }
  const ref = /^(ART|DOC)-\d{1,6}$/i.test(nom) ? nom.toUpperCase() : null;
  if (ref) {
    if (ref.startsWith('DOC-')) {
      const d = DOCUMENTS.find(x => x.ref === ref);
      return d ? { type: 'doc', item: d, section } : null;
    }
    const a = ARTICLES.find(x => x.ref === ref);
    return a ? { type: 'art', item: a, section } : null;
  }
  const t = findByTitle(nom) || (section ? null : findByTitle(cible));
  if (!t) return null;
  return { type: t.type, item: t.item, section: findByTitle(nom) ? section : '' };
}

// Extrait une section d'un HTML rendu : le titre dont le texte correspond, et ce
// qui suit jusqu'au prochain titre de niveau egal ou superieur.
function embedSection(html, section) {
  const tmp = document.createElement('div');
  tmp.innerHTML = html;
  const cle = normTitleClient(section);
  const titres = [...tmp.querySelectorAll('h1, h2, h3, h4, h5, h6')];
  const h = titres.find(x => normTitleClient(x.textContent) === cle);
  if (!h || h.parentNode !== tmp) return null;
  const niveau = parseInt(h.tagName.slice(1), 10);
  const out = document.createElement('div');
  let n = h;
  out.appendChild(h.cloneNode(true));
  while ((n = n.nextSibling)) {
    if (n.nodeType === 1 && /^H[1-6]$/.test(n.tagName) && parseInt(n.tagName.slice(1), 10) <= niveau) break;
    out.appendChild(n.cloneNode(true));
  }
  return out.innerHTML;
}

function embedDocHtml(d) {
  const url = '/api/documents/' + d.id + '/file';
  const ext = (String(d.name).split('.').pop() || '').toLowerCase();
  if (['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp'].includes(ext)) {
    return '<img class="embed-image" src="' + url + '" alt="' + esc(d.name) + '">';
  }
  if (ext === 'pdf') {
    return '<iframe class="embed-pdf" src="' + url + '#view=FitH" title="' + esc(d.name) + '"></iframe>';
  }
  if (['txt', 'md', 'csv', 'log', 'json', 'conf'].includes(ext)) {
    return '<pre class="embed-text" data-embed-text="' + d.id + '">Chargement…</pre>';
  }
  return '<div class="embed-file muted">' + esc(d.name) + (d.size ? ' · ' + fmtSize(d.size) : '') +
    ' · <a href="' + url + '?download=1">Télécharger</a></div>';
}

function embedChainOf(root) {
  const chain = [];
  let n = root;
  while (n && n.closest) {
    const e = n.closest('[data-embed-ref]');
    if (!e) break;
    chain.push(e.dataset.embedRef);
    n = e.parentElement;
  }
  // la page elle-meme, si on est dans la vue principale
  if (typeof currentArticleId === 'number' && root.closest && root.closest('#article-view')) {
    const a = ARTICLES.find(x => x.id === currentArticleId);
    if (a) chain.push(a.ref);
  }
  return chain;
}

function decorateEmbeds(root) {
  const liens = [...root.querySelectorAll('a[href^="#embed/"]')];
  if (!liens.length) return;
  const chain = embedChainOf(root);
  liens.forEach(a => {
    let cible = a.getAttribute('href').slice(7);
    try { cible = decodeURIComponent(cible); } catch (e) { /* cible brute */ }
    const legende = a.textContent.trim() !== cible ? a.textContent.trim() : '';
    const r = embedResolve(cible);
    const bloc = document.createElement('div');
    bloc.className = 'embed';
    if (!r) {
      bloc.classList.add('embed-missing');
      bloc.innerHTML = '<div class="embed-head"><span>Intégration introuvable : ' + esc(cible) + '</span></div>' +
        '<div class="muted embed-body">La page ou le document n’existe pas, ou vous n’y avez pas accès.</div>';
    } else if (chain.includes(r.item.ref) || chain.length >= EMBED_MAX_DEPTH) {
      bloc.classList.add('embed-missing');
      bloc.innerHTML = '<div class="embed-head"><span>' + esc(r.item.ref) + ' non intégré ici : ' +
        (chain.includes(r.item.ref) ? 'il s’intègre lui-même (boucle)' : 'trop d’intégrations imbriquées') + '</span></div>';
    } else {
      const nom = r.type === 'art' ? r.item.titre : r.item.name;
      let corps;
      if (r.type === 'art') {
        corps = r.section ? embedSection(r.item.contenuHtml || '', r.section) : (r.item.contenuHtml || '');
        if (corps === null) corps = '<div class="muted">Section « ' + esc(r.section) + ' » introuvable dans cette page.</div>';
      } else {
        corps = embedDocHtml(r.item);
      }
      bloc.dataset.embedRef = r.item.ref;
      bloc.innerHTML = '<div class="embed-head">' +
          '<a href="#' + esc(r.item.ref) + '" class="internal-link embed-source" title="Ouvrir la source">' +
            esc(nom) + (r.section ? ' › ' + esc(r.section) : '') + '</a>' +
          (legende ? '<span class="embed-caption">' + esc(legende) + '</span>' : '') +
          '<span class="embed-kind">' + (r.type === 'art' ? 'Intégré' : 'Document') + '</span>' +
        '</div><div class="embed-body' + (r.type === 'art' ? ' article-content' : '') + '">' + corps + '</div>';
      const corpsEl = bloc.querySelector('.embed-body');
      if (r.type === 'art') decorateContent(corpsEl, null);
      const pre = bloc.querySelector('[data-embed-text]');
      if (pre) {
        fetch('/api/documents/' + pre.dataset.embedText + '/file').then(x => x.text())
          .then(t => { pre.textContent = t.slice(0, 20000); })
          .catch(() => { pre.textContent = 'Lecture impossible.'; });
      }
      const src = bloc.querySelector('.embed-source');
      src.addEventListener('click', (e) => {
        e.preventDefault();
        if (e.shiftKey && typeof openSidePane === 'function') { openSidePane(r.type, r.item.id); return; }
        if (!leaveEditIfNeeded()) return;
        if (r.type === 'art') openArticle(r.item.id); else openDocument(r.item.id);
      });
    }
    // bloc a la place du paragraphe s'il ne contenait que le lien, sinon juste apres
    const p = a.parentElement;
    if (p && p.tagName === 'P' && p.textContent.trim() === a.textContent.trim() && p !== root) {
      p.replaceWith(bloc);
    } else if (p && p.tagName === 'P' && p !== root) {
      a.remove();
      p.after(bloc);
    } else {
      a.replaceWith(bloc);
    }
  });
}
