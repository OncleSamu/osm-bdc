// OSM-BDC - Test frontend (jsdom branche sur un vrai serveur).
// Usage : node tests/test-front.js
// Demarre un serveur jetable, cree un jeu de donnees, charge public/index.html
// dans jsdom avec fetch proxifie vers le serveur, puis verifie le rendu.
// Methode reprise d'OSM-ITAM. Limites connues de jsdom : selecteur de fichiers,
// impression, rendu CSS reel, document.execCommand (a verifier dans un navigateur).

'use strict';

const { JSDOM } = require('jsdom');
const { spawn } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');

const PORT = 3199;
const BASE = 'http://127.0.0.1:' + PORT;
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'bdc-front-'));

// Comptes centralises dans OSM-ANNUAIRE (chantier 4 option A) : ce test ecrit
// directement un annuaire.json jetable, au meme format, avec un compte admin.
const ANNUAIRE_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'bdc-front-annuaire-'));
const ANNUAIRE_FILE = path.join(ANNUAIRE_DIR, 'annuaire.json');
(function seedAnnuaire() {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync('ChangeMoi123!', salt, 64, { N: 16384, r: 8, p: 1 }).toString('hex');
  fs.writeFileSync(ANNUAIRE_FILE, JSON.stringify({
    users: [{
      id: 1, username: 'admin', displayName: 'Administrateur',
      passwordHash: salt.toString('hex') + ':' + hash,
      annuaireAdmin: true, disabled: false, deleted: false, deletedAt: null, deletedBy: null,
      createdAt: new Date().toISOString(), lastLogin: null,
      roles: { 'osm-bdc': 'admin' }
    }]
  }, null, 2));
})();

let pass = 0, fail = 0;
function check(label, cond, detail) {
  if (cond) { pass++; console.log('OK    ' + label); }
  else { fail++; console.log('ECHEC ' + label + (detail ? ' -> ' + detail : '')); }
}

const wait = (ms) => new Promise(r => setTimeout(r, ms));

// Visibilite REELLE : un element dont un ancetre est masque n'est pas visible,
// meme si son propre style dit le contraire. Verifier seulement l'element avait
// laisse passer un panneau imbrique par erreur dans un autre panneau masque.
function estVisible(win, el) {
  if (!el) return false;
  let n = el;
  while (n && n.nodeType === 1 && n !== win.document.body) {
    const st = win.getComputedStyle(n);
    if (st.display === 'none' || st.visibility === 'hidden') return false;
    n = n.parentElement;
  }
  return true;
}

// ouvre un article depuis le sommaire general
function goTo(win, doc, titre) {
  const btn = doc.querySelector('.tab-btn[data-tab="sommaire"]');
  btn.dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
  return new Promise(r => setTimeout(() => {
    const lien = [...doc.querySelectorAll('#summary-tree [data-sart]')].find(a => a.textContent.includes(titre));
    lien.dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
    r();
  }, 400));
}

(async function main() {
  const srv = spawn('node', ['server.js'], {
    env: { ...process.env, OSM_DATA_DIR: DATA, OSM_ANNUAIRE_FILE: ANNUAIRE_FILE, PORT: String(PORT), SESSION_SECRET: 'test' },
    stdio: 'ignore'
  });
  const stop = () => {
    try { srv.kill(); } catch (e) { /* deja arrete */ }
    fs.rmSync(DATA, { recursive: true, force: true });
    fs.rmSync(ANNUAIRE_DIR, { recursive: true, force: true });
  };
  process.on('exit', stop);

  for (let i = 0; i < 40; i++) {
    try { await fetch(BASE + '/login.html'); break; } catch (e) { await wait(250); }
  }

  // --- jeu de donnees via l'API ---------------------------------------------
  let cookie = '';
  const call = async (url, options = {}) => {
    const res = await fetch(BASE + url, {
      ...options,
      headers: { 'Content-Type': 'application/json', Cookie: cookie, ...(options.headers || {}) }
    });
    const set = res.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0];
    const text = await res.text();
    try { return JSON.parse(text); } catch (e) { return text; }
  };

  await call('/login', { method: 'POST', body: JSON.stringify({ username: 'admin', password: 'ChangeMoi123!' }) });
  const me = await call('/api/me');
  const csrf = { 'X-CSRF-Token': me.csrf };

  const cat = await call('/api/categories', { method: 'POST', headers: csrf, body: JSON.stringify({ name: 'Sécurité' }) });
  await call('/api/categories', { method: 'POST', headers: csrf, body: JSON.stringify({ name: 'PSSI', parentId: cat.id }) });
  const cible = await call('/api/articles', {
    method: 'POST', headers: csrf,
    body: JSON.stringify({ titre: 'Article cible', format: 'markdown', statut: 'publie', categoryId: cat.id, contenu: 'Cible.' })
  });
  await call('/api/articles', {
    method: 'POST', headers: csrf,
    body: JSON.stringify({
      titre: 'Guide de sauvegarde', format: 'markdown', statut: 'publie', epingle: true, categoryId: cat.id,
      tags: ['sauvegarde'],
      contenu: '# Introduction\n\nVoir [[' + cible.ref + ']].\n\n## Restauration\n\nTexte unique : lexploitant.\n\n## Contrôles\n\nFin.\n\n### Detail\n\nx'
    })
  });

  const b64 = (s) => Buffer.from(s).toString('base64');
  await call('/api/documents', {
    method: 'POST', headers: csrf,
    body: JSON.stringify({ name: 'procedure.pdf', categoryId: cat.id, description: 'Procédure signée',
                           dataBase64: b64('%PDF-1.4 contenu') })
  });
  await call('/api/documents', {
    method: 'POST', headers: csrf,
    body: JSON.stringify({ name: 'notes.txt', categoryId: cat.id, dataBase64: b64('Ligne 1\nLigne 2') })
  });

  // --- chargement de l'application dans jsdom -------------------------------
  const html = fs.readFileSync('public/index.html', 'utf8');
  const erreurs = [];
  // fetch doit etre en place AVANT l'execution des scripts de la page :
  // l'initialisation de l'application demarre des l'analyse du document.
  const dom = new JSDOM(html, {
    runScripts: 'dangerously',
    url: BASE + '/index.html',
    pretendToBeVisual: true,
    beforeParse(win) {
      win.fetch = (url, options = {}) => fetch(String(url).startsWith('http') ? url : BASE + url, {
        ...options, headers: { Cookie: cookie, ...(options.headers || {}) }
      });
      win.alert = (m) => erreurs.push('alert: ' + m);
      win.confirm = () => true;
      win.scrollTo = () => {};
      win.Element.prototype.scrollIntoView = function () {};
      win.addEventListener('error', e => erreurs.push(e.message));
    }
  });
  const win = dom.window;

  await wait(1500);
  const doc = win.document;
  const $ = (s) => doc.querySelector(s);
  const txt = (s) => ($(s) ? $(s).textContent : '');

  check('aucune erreur JavaScript au chargement', erreurs.length === 0, erreurs.join(' | '));
  check('utilisateur identifie dans l\'en-tete', /Administrateur/.test(txt('#user-info')), txt('#user-info'));
  check('bandeau : mot de passe par defaut signale',
    estVisible(win, $('#default-pass-banner')) && /Changez-le sans attendre/.test(txt('#default-pass-banner')));

  // --- onglet Sommaire -------------------------------------------------------
  check('sommaire : totaux affiches',
    /2 article\(s\), 2 document\(s\)/.test(txt('#summary-totals')), txt('#summary-totals'));
  check('sommaire : arborescence rendue',
    /Sécurité/.test(txt('#summary-tree')) && /PSSI/.test(txt('#summary-tree')));
  check('sommaire : article epingle mis en avant', /Guide de sauvegarde/.test(txt('#summary-pinned')));
  check('sommaire : mes articles (auteur courant)',
    /Article cible/.test(txt('#summary-mine')) && /Guide de sauvegarde/.test(txt('#summary-mine')));
  check('sommaire : modifies recemment', doc.querySelectorAll('#summary-recent .sum-item').length === 2);

  // --- navigation vers un article via le sommaire ---------------------------
  const lien = [...doc.querySelectorAll('#summary-tree [data-sart]')]
    .find(a => a.textContent.includes('Guide de sauvegarde'));
  lien.dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
  await wait(600);

  check('clic depuis le sommaire : onglet Articles actif',
    $('.tab-btn[data-tab="contenu"]').classList.contains('active'));
  check('fiche article affichee', /Guide de sauvegarde/.test(txt('#article-view')));
  check('fil d\'Ariane cliquable', doc.querySelectorAll('#article-view .breadcrumb a[data-bcat]').length === 2);
  check('sommaire de l\'article genere (4 titres)',
    doc.querySelectorAll('#article-toc .toc a').length === 4,
    String(doc.querySelectorAll('#article-toc .toc a').length));
  check('titres ancres pour la navigation interne', !!$('#article-body #sec-0'));

  const interne = $('#article-body a.internal-link');
  check('lien interne resolu avec le titre actuel',
    interne && interne.textContent === 'Article cible' && !interne.classList.contains('broken'),
    interne ? interne.textContent : 'absent');
  check('adresse partageable renseignee', /#ART-/.test(win.location.hash), win.location.hash);

  // --- page par tag : clic sur une etiquette depuis la fiche article --------
  const etiquette = $('#article-view [data-tag]');
  check('etiquette affichee et cliquable', !!etiquette, txt('#article-view'));
  etiquette.dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
  await wait(900);
  check('page par tag : recherche avancee ouverte avec le tag preselectionne',
    estVisible(win, $('#adv-search')) && $('#adv-tag').value === 'sauvegarde');
  check('page par tag : contenu porteur du tag liste',
    estVisible(win, $('#search-results')) && /Guide de sauvegarde/.test(txt('#search-results')));

  $('#btn-adv-reset').dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
  await wait(400);
  $('#btn-adv-toggle').dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
  await wait(200);
  goTo(win, doc, 'Guide de sauvegarde');
  await wait(700);

  // --- liens entrants sur la cible ------------------------------------------
  interne.dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
  await wait(600);
  check('navigation par lien interne', /Article cible/.test(txt('#article-view h1')));
  check('liens entrants listes', /Cité par 1 article/.test(txt('#article-view')));

  // --- recherche plein texte -------------------------------------------------
  const champ = $('#search');
  champ.value = 'lexploitant';
  champ.dispatchEvent(new win.Event('input', { bubbles: true }));
  await wait(900);
  check('recherche : panneau de resultats affiche', $('#search-results').style.display !== 'none');
  check('recherche : trouve dans le corps du texte',
    /Guide de sauvegarde/.test(txt('#search-results')) && /trouvé dans : contenu/.test(txt('#search-results')));
  check('recherche : terme surligne dans l\'extrait', !!$('#search-results mark'));

  $('#btn-clear-search').dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
  await wait(300);
  check('recherche effacee : liste normale restauree', $('#search-results').style.display === 'none');

  // --- arborescence repliable -----------------------------------------------
  const toggle = $('.branch-toggle');
  const avant = doc.querySelectorAll('.cat-item').length;
  toggle.dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
  await wait(200);
  check('arborescence repliable', doc.querySelectorAll('.cat-item').length < avant,
    avant + ' -> ' + doc.querySelectorAll('.cat-item').length);

  // --- apercu Markdown --------------------------------------------------------
  $('#btn-new').dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
  await wait(200);
  $('#f-format').value = 'markdown';
  $('#f-format').dispatchEvent(new win.Event('change', { bubbles: true }));
  $('#f-contenu-md').value = '# Essai\n\nDu **gras** et <script>alert(1)</script>';
  $('#f-contenu-md').dispatchEvent(new win.Event('input', { bubbles: true }));
  await wait(1200);
  const apercu = $('#md-preview-body').innerHTML;
  check('apercu Markdown rendu', /<h1[^>]*>Essai<\/h1>/.test(apercu), apercu.slice(0, 120));
  check('apercu : contenu assaini', !/script/i.test(apercu));

  $('#btn-toggle-preview').dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
  await wait(200);
  check('apercu masquable', $('#md-split').classList.contains('no-preview'));

  // --- barre typographique ----------------------------------------------------
  check('palette de couleurs construite', doc.querySelectorAll('#tb-palette .swatch').length === 7);
  check('palette de surlignage construite', doc.querySelectorAll('#tb-palette-bg .swatch').length === 7);
  check('selecteurs police et taille presents',
    doc.querySelectorAll('#tb-font option').length === 8 && doc.querySelectorAll('#tb-size option').length === 7);

  // --- barre d'outils : menus deroulants -------------------------------------
  const menus = [...doc.querySelectorAll('.tb-menu')];
  check('barre d\'outils : menus deroulants presents', menus.length === 4, String(menus.length));
  menus[0].querySelector('.tb-menu-btn').dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
  check('menu : ouverture au clic', menus[0].classList.contains('open'));
  menus[3].querySelector('.tb-menu-btn').dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
  check('menu : un seul ouvert a la fois',
    !menus[0].classList.contains('open') && menus[3].classList.contains('open'));
  doc.body.dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
  check('menu : fermeture au clic exterieur', !doc.querySelector('.tb-menu.open'));
  check('menu Inserer : tableau, encadres et liens',
    /Tableau/.test(menus[3].textContent) && /Encadré d'information/.test(menus[3].textContent) &&
    /Lien vers un article/.test(menus[3].textContent));

  // --- aide Markdown ----------------------------------------------------------
  check('barre Markdown presente', doc.querySelectorAll('#md-toolbar [data-md]').length >= 15,
    String(doc.querySelectorAll('#md-toolbar [data-md]').length));
  check('memo Markdown masque par defaut', $('#md-help').style.display === 'none');
  $('#btn-md-help').dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
  check('memo Markdown affiche au clic sur Aide', $('#md-help').style.display !== 'none');
  check('memo : syntaxe des liens internes et des tableaux',
    /\[\[ART-0007\]\]/.test(txt('#md-help')) && /Tableau/.test(txt('#md-help')));
  $('#btn-md-help-close').dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
  check('memo Markdown refermable', $('#md-help').style.display === 'none');

  // --- insertion de syntaxe Markdown ------------------------------------------
  const zoneMd = $('#f-contenu-md');
  zoneMd.value = '';
  zoneMd.selectionStart = zoneMd.selectionEnd = 0;
  doc.querySelector('#md-toolbar [data-md="titre2"]').dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
  check('Markdown : insertion d\'un titre', /^## Section/.test(zoneMd.value), zoneMd.value);
  doc.querySelector('#md-toolbar [data-md="taches"]').dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
  check('Markdown : insertion d\'une liste de taches',
    /- \[ \] À faire/.test(zoneMd.value) && /- \[x\] Fait/.test(zoneMd.value), zoneMd.value);
  win.prompt = () => '3x2';
  doc.querySelector('#md-toolbar [data-md="tableau"]').dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
  check('Markdown : insertion d\'un tableau 3x2',
    /\| Colonne 1 \| Colonne 2 \| Colonne 3 \|/.test(zoneMd.value) && /\| --- \| --- \| --- \|/.test(zoneMd.value),
    zoneMd.value.slice(-120));

  // --- mode page : la liste s'efface au profit de l'article ------------------
  $('#btn-cancel-article').dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
  await wait(300);
  goTo(win, doc, 'Guide de sauvegarde');
  await wait(700);
  check('mode page : liste masquee quand un article est ouvert',
    !estVisible(win, $('#list-panel')) && estVisible(win, $('#article-view')));
  check('mode page : bouton de retour a la liste', /Retour à la liste/.test(txt('#article-view')));
  $('#btn-close-view').dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
  await wait(300);
  check('retour a la liste : liste reaffichee et fiche videe',
    estVisible(win, $('#list-panel')) && $('#article-view').innerHTML === '');
  check('retour a la liste : adresse nettoyee', !/#(ART|DOC)-/i.test(win.location.hash), win.location.hash);

  // --- page d'un document PDF ------------------------------------------------
  // les documents sont classes par date de modification : on cible par nom
  const docOpen = (nom) => [...doc.querySelectorAll('#content-list [data-doc-open]')]
    .find(b => b.closest('.doc-row').textContent.includes(nom));
  const boutonDoc = docOpen('procedure.pdf');
  check('liste : bouton de consultation propose', !!boutonDoc);
  boutonDoc.dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
  await wait(700);
  check('page document : titre et reference', /procedure\.pdf/.test(txt('#article-view')) &&
    /DOC-000/.test(txt('#article-view')));
  check('page document : visionneuse PDF integree', !!$('#article-view .viewer-pdf'));
  check('page document : adresse partageable DOC', /#DOC-/i.test(win.location.hash), win.location.hash);
  check('page document : telechargement et fil d\'Ariane',
    !!$('#article-view a[href*="download=1"]') && !!$('#article-view .breadcrumb a[data-bcat]'));

  // --- page d'un document texte ------------------------------------------------
  // sur une page document, le retour a la liste porte l'identifiant btn-back-list
  $('#btn-back-list').dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
  await wait(300);
  docOpen('notes.txt').dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
  await wait(800);
  check('page document : fichier texte affiche en clair',
    !!$('#viewer-texte') && /Ligne 1/.test(txt('#viewer-texte')), txt('#viewer-texte'));

  // --- navigation par adresse vers un document -----------------------------------
  win.location.hash = '#DOC-0001';
  win.dispatchEvent(new win.HashChangeEvent('hashchange'));
  await wait(600);
  check('adresse #DOC-0001 ouvre la page du document', /procedure\.pdf/.test(txt('#article-view')));

  // --- insertion d'une image dans un article ------------------------------------
  $('#btn-back-list').dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
  await wait(200);
  $('#btn-new').dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
  await wait(200);
  $('#f-titre').value = 'Procédure illustrée';
  $('#f-format').value = 'markdown';
  $('#f-format').dispatchEvent(new win.Event('change', { bubbles: true }));
  await wait(200);

  // PNG 1x1 reel
  const pngOctets = Buffer.from(
    '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a4944415478' +
    '9c63000100000500010d0a2db40000000049454e44ae426082', 'hex');
  const fichier = new win.File([pngOctets], 'schema.png', { type: 'image/png' });

  const image = await win.uploadImage(fichier);
  check('image televersee et rattachee a l\'article',
    image && /^\/api\/attachments\//.test(image.url), image ? image.url : 'aucune');
  // l'enregistrement automatique est verifie cote serveur : l'article existe
  const apresUpload = await call('/api/articles');
  check('article enregistre automatiquement avant l\'ajout de l\'image',
    apresUpload.some(a => a.titre === 'Procédure illustrée'));

  // l'apercu avait ete masque plus haut dans le scenario : on le reactive
  $('#btn-toggle-preview').dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
  win.insertImageInEditor(image);
  await wait(1200);
  check('balise Markdown inseree dans le texte',
    /!\[schema\.png\]\(\/api\/attachments\//.test($('#f-contenu-md').value), $('#f-contenu-md').value);
  check('image visible dans l\'apercu', !!$('#md-preview-body img'));

  // --- edition dans la page (et non dans une fenetre modale) ---------------------
  check('aucune fenetre modale d\'edition dans la page',
    !$('#modal-article') && !$('#modal-doc'));

  $('#btn-cancel-article').dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
  await wait(400);
  goTo(win, doc, 'Guide de sauvegarde');
  await wait(700);
  check('page article : bouton Modifier present', !!$('#btn-edit-article'));
  check('page article : bouton Modifier aussi en bas de page', !!$('#btn-edit-bottom'));

  $('#btn-edit-article').dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
  await wait(400);
  check('edition : formulaire affiche dans la page', estVisible(win, $('#edit-panel')));
  check('edition : liste et fiche masquees',
    !estVisible(win, $('#list-panel')) && !estVisible(win, $('#article-view')));
  check('edition : champs du formulaire reellement visibles',
    estVisible(win, $('#f-titre')) &&
    (estVisible(win, $('#f-contenu')) || estVisible(win, $('#f-contenu-md'))));
  check('edition : champs pre-remplis avec l\'article',
    $('#f-titre').value === 'Guide de sauvegarde' && /Introduction/.test($('#f-contenu-md').value));

  // --- autocompletion des liens internes [[ ----------------------------------
  const zoneAc = $('#f-contenu-md');
  zoneAc.value += '\n\nVoir [[Article';
  zoneAc.selectionStart = zoneAc.selectionEnd = zoneAc.value.length;
  zoneAc.dispatchEvent(new win.Event('input', { bubbles: true }));
  await wait(300);
  const suggestion = doc.querySelector('.ac-box .ac-item');
  check('autocompletion : suggestion proposee a la frappe de [[', !!suggestion);
  if (suggestion) {
    suggestion.dispatchEvent(new win.MouseEvent('mousedown', { bubbles: true, cancelable: true }));
    await wait(200);
    check('autocompletion : reference inseree dans le texte',
      /\[\[ART-\d+\]\]$/.test(zoneAc.value.trim()), zoneAc.value.slice(-30));
  }

  // enregistrement : retour direct sur la page de l'article
  $('#f-titre').value = 'Guide de sauvegarde (v2)';
  $('#btn-save-article').dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
  await wait(2500);   // enregistrement + rechargement des listes + rendu de la page
  check('enregistrement : retour sur la page de l\'article',
    !estVisible(win, $('#edit-panel')) && estVisible(win, $('#article-view')) &&
    /Guide de sauvegarde \(v2\)/.test(txt('#article-view')));

  // annulation : retour a la page sans modification
  $('#btn-edit-article').dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
  await wait(400);
  $('#btn-cancel-article').dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
  await wait(500);
  check('annulation : retour sur la page de l\'article',
    !estVisible(win, $('#edit-panel')) && /Guide de sauvegarde \(v2\)/.test(txt('#article-view')));

  // --- edition de la fiche d'un document depuis sa page --------------------------
  $('#btn-close-view').dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
  await wait(300);
  docOpen('procedure.pdf').dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
  await wait(700);
  $('#btn-doc-edit').dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
  await wait(400);
  check('page document : edition de la fiche dans la page',
    estVisible(win, $('#doc-edit-panel')) && $('#d-name').value === 'procedure.pdf');
  $('#d-description').value = 'Version approuvée';
  $('#btn-save-doc').dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
  await wait(1000);
  check('document : enregistrement puis retour sur sa page',
    !estVisible(win, $('#doc-edit-panel')) && /Version approuvée/.test(txt('#article-view')));

  // --- tableau et image dans l'editeur riche ------------------------------------
  $('#f-format').value = 'html';
  $('#f-format').dispatchEvent(new win.Event('change', { bubbles: true }));
  await wait(200);
  const zoneRiche = $('#f-contenu');
  zoneRiche.innerHTML = '<table><thead><tr><th>A</th><th>B</th></tr></thead>' +
    '<tbody><tr><td id="c1">1</td><td>2</td></tr></tbody></table>';
  // simule le curseur dans une cellule
  const cellule = $('#c1');
  const plage = doc.createRange();
  plage.selectNodeContents(cellule);
  win.getSelection().removeAllRanges();
  win.getSelection().addRange(plage);
  zoneRiche.dispatchEvent(new win.MouseEvent('mouseup', { bubbles: true }));
  await wait(150);
  check('tableau : barre contextuelle affichee', $('#tb-table').style.display !== 'none');

  doc.querySelector('#tb-table [data-tab="rowdown"]').dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
  check('tableau : ligne ajoutee', zoneRiche.querySelectorAll('tbody tr').length === 2);
  doc.querySelector('#tb-table [data-tab="colright"]').dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
  check('tableau : colonne ajoutee sur toutes les lignes',
    [...zoneRiche.querySelectorAll('tr')].every(tr => tr.children.length === 3));
  doc.querySelector('#tb-table [data-tab="header"]').dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
  check('tableau : bascule de la ligne d\'en-tete',
    zoneRiche.querySelectorAll('th').length === 0);

  // image : selection et placement
  zoneRiche.innerHTML = '<p>Avant</p><p><img src="/api/attachments/x.png" alt="s"></p><p>Après</p>';
  const imgEd = zoneRiche.querySelector('img');
  imgEd.dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
  await wait(120);
  check('image : barre contextuelle affichee', $('#tb-image').style.display !== 'none');
  doc.querySelector('#tb-image [data-img="center"]').dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
  check('image : centrage applique',
    imgEd.style.marginLeft === 'auto' && imgEd.style.marginRight === 'auto');
  doc.querySelector('#tb-image [data-imgsize="50"]').dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
  check('image : redimensionnement a 50%', imgEd.style.width === '50%');
  const avantDeplacement = zoneRiche.innerHTML.indexOf('<img');
  doc.querySelector('#tb-image [data-imgmove="up"]').dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
  check('image : deplacement vers le haut',
    zoneRiche.innerHTML.indexOf('<img') < avantDeplacement);

  // --- export PDF ---------------------------------------------------------------
  $('#btn-cancel-article').dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
  await wait(400);
  goTo(win, doc, 'Article cible');
  await wait(700);
  check('page article : bouton d\'export PDF', !!$('#btn-print'));
  let urlOuverte = null;
  win.open = (u) => { urlOuverte = u; return null; };
  $('#btn-print').dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
  check('export PDF : ouverture de la version imprimable',
    /\/api\/articles\/\d+\/print$/.test(urlOuverte || ''), String(urlOuverte));

  // --- non-regression : ajout d'un document depuis la liste ----------------------
  // Le formulaire document s'etait retrouve IMBRIQUE dans le panneau d'edition
  // d'article (masque) : le bouton semblait sans effet dans un vrai navigateur.
  check('structure : les quatre panneaux sont freres',
    $('#list-panel').parentElement === $('#article-view').parentElement &&
    $('#article-view').parentElement === $('#edit-panel').parentElement &&
    $('#edit-panel').parentElement === $('#doc-edit-panel').parentElement);

  $('#btn-cancel-doc').dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
  await wait(500);
  $('#btn-new-doc').dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
  await wait(400);
  check('Ajouter un document : formulaire reellement visible',
    estVisible(win, $('#doc-edit-panel')) && estVisible(win, $('#d-file')) && estVisible(win, $('#d-name')));
  check('Ajouter un document : champ fichier propose en creation',
    estVisible(win, $('#doc-file-row')) && $('#d-name').value === '');

  const pdf = new win.File([Buffer.from('%PDF-1.4 essai')], 'ajout.pdf', { type: 'application/pdf' });
  Object.defineProperty($('#d-file'), 'files', { value: [pdf], configurable: true });
  $('#d-file').dispatchEvent(new win.Event('change', { bubbles: true }));
  await wait(600);
  check('Ajouter un document : nom pre-rempli depuis le fichier', $('#d-name').value === 'ajout.pdf');
  $('#btn-save-doc').dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
  await wait(1500);
  const listeDocs = await call('/api/documents');
  check('Ajouter un document : document cree et sa page ouverte',
    listeDocs.some(d => d.name === 'ajout.pdf') && /ajout\.pdf/.test(txt('#article-view')));

  // --- non-regression : bascule au format Markdown --------------------------------
  $('#btn-close-view') ? $('#btn-close-view').dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }))
                       : $('#btn-back-list').dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
  await wait(400);
  $('#btn-new').dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
  await wait(300);
  check('format : editeur riche visible par defaut',
    estVisible(win, $('#editor-html')) && !estVisible(win, $('#editor-md')));
  $('#f-format').value = 'markdown';
  $('#f-format').dispatchEvent(new win.Event('change', { bubbles: true }));
  await wait(400);
  check('format Markdown : zone de saisie et barre Markdown affichees',
    estVisible(win, $('#editor-md')) && estVisible(win, $('#f-contenu-md')) &&
    estVisible(win, $('#md-toolbar')) && !estVisible(win, $('#editor-html')));
  $('#f-format').value = 'html';
  $('#f-format').dispatchEvent(new win.Event('change', { bubbles: true }));
  await wait(300);
  check('retour au format riche : barre d\'outils reaffichee',
    estVisible(win, $('#editor-html')) && !estVisible(win, $('#editor-md')));

  // --- modeles de page ------------------------------------------------------------
  $('#btn-cancel-article').dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
  await wait(400);
  $('#btn-new').dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
  await wait(400);
  check('modeles : selecteur propose a la creation',
    estVisible(win, $('#f-template-row')) && doc.querySelectorAll('#f-template option').length === 7,
    String(doc.querySelectorAll('#f-template option').length));
  const optProc = [...doc.querySelectorAll('#f-template option')].find(o => o.textContent === 'Procédure');
  $('#f-template').value = optProc.value;
  $('#f-template').dispatchEvent(new win.Event('change', { bubbles: true }));
  await wait(500);
  check('modele applique : squelette insere dans l\'editeur',
    /## Objet/.test($('#f-contenu-md').value) && /Points de contrôle/.test($('#f-contenu-md').value));
  check('modele : format du modele applique et zone Markdown visible',
    $('#f-format').value === 'markdown' && estVisible(win, $('#f-contenu-md')));
  check('modele : description affichee', /pas à pas/.test(txt('#f-template-desc')));
  check('titre d\'instance affiche dans l\'en-tete', $('#app-title').textContent.length > 0);

  $('#f-titre').value = 'Procédure issue du modèle';
  $('#btn-save-article').dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
  await wait(1800);
  check('modele : article enregistre avec le contenu du modele',
    /Objet/.test(txt('#article-view')) && /Procédure issue du modèle/.test(txt('#article-view')));
  check('modeles : selecteur absent en modification', (() => {
    $('#btn-edit-article').dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
    return !estVisible(win, $('#f-template-row'));
  })());
  $('#btn-cancel-article').dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
  await wait(500);

  // --- recherche avancee ------------------------------------------------------------
  $('#btn-close-view').dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
  await wait(300);
  check('recherche avancee : panneau masque par defaut', !estVisible(win, $('#adv-search')));
  $('#btn-adv-toggle').dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
  await wait(600);
  check('recherche avancee : panneau ouvert avec ses filtres',
    estVisible(win, $('#adv-search')) && estVisible(win, $('#adv-cat')) && estVisible(win, $('#adv-tag')));
  check('recherche avancee : facettes chargees depuis le serveur',
    doc.querySelectorAll('#adv-auteur option').length >= 2 &&
    doc.querySelectorAll('#adv-cat option').length >= 3);

  $('#adv-statut').value = 'publie';
  $('#adv-statut').dispatchEvent(new win.Event('change', { bubbles: true }));
  await wait(900);
  check('recherche avancee : filtre seul, sans terme de recherche',
    estVisible(win, $('#search-results')) && /selon les filtres/.test(txt('#search-results')));

  $('#btn-adv-reset').dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
  await wait(600);
  check('recherche avancee : reinitialisation',
    $('#adv-statut').value === '' && !estVisible(win, $('#search-results')));

  // --- graphe des liens internes -----------------------------------------------------
  doc.querySelector('.tab-btn[data-tab="graphe"]').dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
  await wait(600);
  check('graphe : onglet accessible', estVisible(win, $('#tab-graphe')));
  check('graphe : totaux affiches',
    /\d+ article\(s\), \d+ lien\(s\), \d+ isolé\(s\)/.test(txt('#graph-totals')), txt('#graph-totals'));
  check('graphe : svg rendu avec au moins un article et un lien',
    doc.querySelectorAll('.graph-node').length >= 2 && doc.querySelectorAll('.graph-edge').length >= 1);

  const noeud = $('.graph-node');
  noeud.dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
  await wait(700);
  check('graphe : clic sur un article ouvre sa fiche',
    $('.tab-btn[data-tab="contenu"]').classList.contains('active') && estVisible(win, $('#article-view')));

  // --- rapport d'entretien -----------------------------------------------------------
  doc.querySelector('.tab-btn[data-tab="entretien"]').dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
  await wait(900);
  check('entretien : onglet accessible et indicateurs affiches',
    estVisible(win, $('#tab-entretien')) && doc.querySelectorAll('#maint-summary .maint-kpi').length === 3);
  check('entretien : sections du rapport rendues',
    doc.querySelectorAll('#maint-sections .maint-section').length === 9,
    String(doc.querySelectorAll('#maint-sections .maint-section').length));
  check('entretien : liens morts et articles a relire presents',
    /Liens internes morts/.test(txt('#maint-sections')) && /Articles publiés à relire/.test(txt('#maint-sections')));
  check('entretien : articles sans tag remontes',
    /Articles sans tag/.test(txt('#maint-sections')) &&
    doc.querySelectorAll('#maint-sections [data-mart]').length > 0);

  const lienMaint = doc.querySelector('#maint-sections [data-mart]');
  lienMaint.dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
  await wait(800);
  check('entretien : un element ouvre directement l\'article concerne',
    $('.tab-btn[data-tab="contenu"]').classList.contains('active') && estVisible(win, $('#article-view')));

  console.log('\nResultat : ' + pass + ' reussis, ' + fail + ' echoues');
  if (erreurs.length) console.log('Messages captures : ' + erreurs.join(' | '));
  stop();
  process.exit(fail === 0 ? 0 : 1);
})().catch(e => { console.error('Erreur du test : ' + e.stack); process.exit(1); });
