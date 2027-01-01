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
  // l'article peut etre dans une branche repliee : on passe par le filtre de
  // l'arborescence, qui deplie tout ce qui correspond, puis on le vide.
  return new Promise(r => setTimeout(() => {
    const filtre = doc.getElementById('tree-filter');
    filtre.value = titre;
    filtre.dispatchEvent(new win.Event('input', { bubbles: true }));
    const lien = [...doc.querySelectorAll('#cat-list [data-tree-art]')].find(a => a.textContent.includes(titre));
    lien.dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
    filtre.value = '';
    filtre.dispatchEvent(new win.Event('input', { bubbles: true }));
    r();
  }, 400));
}

// place le curseur en fin de texte d'un bloc de l'editeur (Entree/Retour arriere
// de l'editeur par blocs, chantier 3, s'appuient sur une vraie selection)
function placerCurseurFin(win, el) {
  const range = win.document.createRange();
  range.selectNodeContents(el);
  range.collapse(false);
  const sel = win.getSelection();
  sel.removeAllRanges();
  sel.addRange(range);
}

function placerCurseurDebut(win, el) {
  const range = win.document.createRange();
  range.selectNodeContents(el);
  range.collapse(true);
  const sel = win.getSelection();
  sel.removeAllRanges();
  sel.addRange(range);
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
  // Article HTML existant, non cree par l'editeur par blocs : sert a verifier que la
  // bascule progressive (chantier 3) ne perd rien a l'ouverture d'un contenu ancien.
  const contenuRiche = '<h2>Vue d’ensemble</h2>' +
    '<p>Texte avec <strong>gras</strong> et <a href="https://ssi.gouv.fr">un lien</a>.</p>' +
    '<ul><li>Premier point</li><li>Second point</li></ul>' +
    '<table style="width:100%"><thead><tr><th>Colonne 1</th><th>Colonne 2</th></tr></thead>' +
    '<tbody><tr><td>a</td><td>b</td></tr></tbody></table>' +
    // Image en <figure> (forme ecrite par ce chantier, brief 3b) : verifie que la
    // bascule progressive relit aussi bien ses propres exports qu'un vieux contenu.
    '<figure style="width:50%;float:left;margin:0 16px 8px 0">' +
    '<img src="/api/attachments/x.png" alt="Capture" style="width:100%;max-width:100%;height:auto">' +
    '<figcaption>Une légende existante</figcaption></figure>' +
    '<div style="border-left:3px solid #3b82f6;background-color:#0f172a;padding:8px 12px;border-radius:4px">' +
    '<b style="color:#3b82f6">Information</b><br>À compléter.</div>';
  await call('/api/articles', {
    method: 'POST', headers: csrf,
    body: JSON.stringify({ titre: 'Article existant riche', format: 'html', statut: 'publie', categoryId: cat.id, contenu: contenuRiche })
  });

  // Meme structure de titres que "Guide de sauvegarde" ci-dessus (une fois les
  // niveaux Markdown decales, phase 3g), pour verifier que le sommaire, les
  // ancres et le lien interne rendent a l'identique quel que soit le format
  // d'origine : Titre 1 -> <h2>, Titre 2 -> <h3>, Titre 3 -> <h4> (v8.5).
  await call('/api/articles', {
    method: 'POST', headers: csrf,
    body: JSON.stringify({
      titre: 'Guide riche', format: 'html', statut: 'publie', categoryId: cat.id,
      tags: ['sauvegarde'],
      contenu: '<h2>Introduction</h2><p>Voir [[' + cible.ref + ']].</p>' +
        '<h3>Restauration</h3><p>Texte concernant le prestataire externe.</p>' +
        '<h3>Contrôles</h3><p>Fin.</p><h4>Detail</h4><p>x</p>'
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
  // Les scripts sont externalises dans public/ (CSP strict sans unsafe-inline) :
  // jsdom ne chargeant pas les ressources externes sans resources:'usable', on
  // resout localement les <script src="/..."> depuis public/ pour executer les
  // memes fichiers que ceux servis par Express.
  const html = fs.readFileSync('public/index.html', 'utf8').replace(
    /<script\s+src="\/([^"]+)"><\/script>/g,
    (_, fichier) => '<script>\n' + fs.readFileSync(path.join('public', fichier), 'utf8') + '\n</script>'
  );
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
    /4 article\(s\), 2 document\(s\)/.test(txt('#summary-totals')), txt('#summary-totals'));
  check('sommaire : arborescence laterale visible depuis le sommaire',
    estVisible(win, $('#cat-list')) && /Sécurité/.test(txt('#cat-list')) && /PSSI/.test(txt('#cat-list')));
  check('sommaire : article epingle mis en avant', /Guide de sauvegarde/.test(txt('#summary-pinned')));
  check('sommaire : mes articles (auteur courant)',
    /Article cible/.test(txt('#summary-mine')) && /Guide de sauvegarde/.test(txt('#summary-mine')));
  check('sommaire : modifies recemment', doc.querySelectorAll('#summary-recent .sum-item').length === 4);

  // --- navigation vers un article via le sommaire ---------------------------
  const lien = [...doc.querySelectorAll('#cat-list [data-tree-art]')]
    .find(a => a.textContent.includes('Guide de sauvegarde'));
  lien.dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
  await wait(600);

  check('clic dans l\'arborescence : onglet Articles actif',
    $('.tab-btn[data-tab="contenu"]').classList.contains('active'));
  check('fiche article affichee', /Guide de sauvegarde/.test(txt('#article-view')));
  check('fil d\'Ariane cliquable', doc.querySelectorAll('#article-view .breadcrumb a[data-bcat]').length === 2);
  check('sommaire de l\'article genere (4 titres)',
    doc.querySelectorAll('#article-toc .toc a').length === 4,
    String(doc.querySelectorAll('#article-toc .toc a').length));
  check('titres ancres pour la navigation interne', !!$('#article-body #sec-0'));
  // Niveaux d'indentation du sommaire (phase 3g) : compares plus bas a ceux
  // d'une fiche equivalente ecrite avec l'editeur riche, memes titres logiques
  // (voir "article riche : ... memes niveaux de sommaire qu'une fiche Markdown").
  const tocLevels = () => [...doc.querySelectorAll('#article-toc .toc li')]
    .map(li => [...li.classList].find(c => c.startsWith('toc-l')) || 'toc-l1');
  const tocMarkdown = tocLevels();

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
  // 2 et non 1 : "Guide riche" (phase 3g) cite aussi "Article cible" via [[...]].
  check('liens entrants listes', /Cité par 2 article/.test(txt('#article-view')));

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
  // <h2> et non <h1> (phase 3g) : les titres Markdown sont decales d'un niveau
  // au rendu pour ne jamais doubler le <h1> propre a la page de l'article.
  check('apercu Markdown rendu', /<h2[^>]*>Essai<\/h2>/.test(apercu), apercu.slice(0, 120));
  check('apercu : contenu assaini', !/script/i.test(apercu));

  $('#btn-toggle-preview').dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
  await wait(200);
  check('apercu masquable', $('#md-split').classList.contains('no-preview'));

  // --- editeur par blocs : bascule vers HTML, bloc initial -----------------------
  // (Markdown vide d'abord : sinon la bascule convertirait l'essai ci-dessus en blocs)
  $('#f-contenu-md').value = '';
  $('#f-format').value = 'html';
  $('#f-format').dispatchEvent(new win.Event('change', { bubbles: true }));
  await wait(200);
  check('editeur par blocs visible en format HTML', estVisible(win, $('#f-contenu')));
  check('bloc initial unique, paragraphe vide',
    doc.querySelectorAll('#f-contenu .block').length === 1 &&
    doc.querySelector('#f-contenu .block').dataset.type === 'paragraphe');

  // --- menu / : insertion filtree par la frappe -----------------------------------
  let contenuBloc = doc.querySelector('#f-contenu .block .block-content');
  contenuBloc.textContent = '/titre';
  contenuBloc.dispatchEvent(new win.Event('input', { bubbles: true }));
  await wait(150);
  const candidats = [...doc.querySelectorAll('.ac-box .ac-item')];
  check('menu / : propositions filtrees par la frappe',
    candidats.length >= 3 && candidats.some(it => it.dataset.slashType === 'titre1'), String(candidats.length));
  candidats.find(it => it.dataset.slashType === 'titre1')
    .dispatchEvent(new win.MouseEvent('mousedown', { bubbles: true, cancelable: true }));
  await wait(150);
  check('menu / : bloc converti en titre', doc.querySelector('#f-contenu .block').dataset.type === 'titre1');

  // --- Entree pour enchainer, Retour arriere pour fusionner -----------------------
  contenuBloc = doc.querySelector('#f-contenu .block .block-content');
  contenuBloc.textContent = 'Mon titre';
  contenuBloc.dispatchEvent(new win.Event('input', { bubbles: true }));
  placerCurseurFin(win, contenuBloc);
  contenuBloc.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  await wait(150);
  check('Entree : nouveau bloc paragraphe cree apres le titre',
    doc.querySelectorAll('#f-contenu .block').length === 2 &&
    doc.querySelectorAll('#f-contenu .block')[1].dataset.type === 'paragraphe');
  check('Entree : le titre garde son texte',
    doc.querySelector('#f-contenu .block .block-content').textContent === 'Mon titre');
  const second = doc.querySelectorAll('#f-contenu .block .block-content')[1];
  check('Entree : le focus part sur le nouveau bloc', doc.activeElement === second);

  second.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Backspace', bubbles: true, cancelable: true }));
  await wait(150);
  check('Retour arriere en debut de bloc vide : fusion, un seul bloc restant',
    doc.querySelectorAll('#f-contenu .block').length === 1);
  check('Retour arriere : texte du bloc precedent preserve',
    doc.querySelector('#f-contenu .block .block-content').textContent === 'Mon titre');

  // --- mise en forme en ligne (remplace document.execCommand) --------------------
  const texteBloc = doc.querySelector('#f-contenu .block .block-content');
  const rangeTout = doc.createRange();
  rangeTout.selectNodeContents(texteBloc);
  win.getSelection().removeAllRanges();
  win.getSelection().addRange(rangeTout);
  win.toggleMark('strong');
  check('mise en forme en ligne : gras applique sans execCommand',
    !!texteBloc.querySelector('strong'), texteBloc.innerHTML);
  check('serialisation : le gras survit dans le HTML genere',
    /<h2><strong>Mon titre<\/strong><\/h2>/.test(win.BlockEditor.getHtml()), win.BlockEditor.getHtml());

  // --- regression : un rendu declenche par un AUTRE bloc ne doit pas effacer le
  // texte tape (bogue reel trouve en verification visuelle : b.content n'etait mis
  // a jour qu'aux frontieres structurelles - Entree, fusion, choix du menu / -, pas
  // a chaque frappe ; un rendu entre-temps ecrasait le texte non encore synchronise) ---
  $('#btn-be-add-end').dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
  await wait(100);
  let blocsActuels = [...doc.querySelectorAll('#f-contenu .block .block-content')];
  const dernierBloc = blocsActuels[blocsActuels.length - 1];
  dernierBloc.textContent = 'Texte tape sans passer par Entree';
  dernierBloc.dispatchEvent(new win.Event('input', { bubbles: true }));
  $('#btn-be-add-end').dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
  await wait(100);
  blocsActuels = [...doc.querySelectorAll('#f-contenu .block .block-content')];
  check('regression : texte non perdu par le rendu declenche par un autre bloc',
    blocsActuels.some(el => el.textContent === 'Texte tape sans passer par Entree'),
    blocsActuels.map(el => el.textContent).join(' | '));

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

  // PDF dans un article : apercu integre pour ![nom](x.pdf) ou un lien seul sur sa ligne
  const zonePdf = win.document.createElement('div');
  zonePdf.innerHTML = '<p><img src="/api/attachments/1-2-proc.pdf" alt="Procédure"></p>' +
    '<p><a href="/api/attachments/1-3-plan.pdf">Plan</a></p>' +
    '<p>Voir <a href="/api/attachments/1-4-x.pdf">ce PDF</a> dans le texte.</p>' +
    '<p><a href="https://exemple.org/y.pdf">externe</a></p>';
  win.decoratePdfEmbeds(zonePdf);
  const cadres = [...zonePdf.querySelectorAll('.pdf-embed iframe')].map(f => f.getAttribute('src'));
  check('PDF : apercu integre pour l\'image PDF et le lien seul, pas pour un lien dans une phrase ni externe',
    cadres.length === 2 && cadres[0].startsWith('/api/attachments/1-2-proc.pdf') &&
    cadres[1].startsWith('/api/attachments/1-3-plan.pdf'), JSON.stringify(cadres));
  check('PDF : libelle repris du texte alternatif',
    zonePdf.querySelector('.pdf-embed-title').textContent === 'Procédure');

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
    // facon Obsidian : le TITRE est insere ([[Nom de la page]]), plus la reference
    check('autocompletion : lien par titre insere dans le texte',
      /\[\[Article [^\]]+\]\]$/.test(zoneAc.value.trim()), zoneAc.value.slice(-30));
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

  // --- bloc tableau dans l'editeur par blocs --------------------------------------
  $('#f-format').value = 'html';
  $('#f-format').dispatchEvent(new win.Event('change', { bubbles: true }));
  await wait(200);
  win.BlockEditor.mount('<table style="width:100%"><thead><tr><th>A</th><th>B</th></tr></thead>' +
    '<tbody><tr><td>1</td><td>2</td></tr></tbody></table>');
  await wait(100);
  check('bascule progressive : tableau existant reconnu comme un bloc',
    doc.querySelectorAll('#f-contenu .block').length === 1 &&
    doc.querySelector('#f-contenu .block').dataset.type === 'tableau');
  let table = doc.querySelector('#f-contenu .block-table table');
  check('tableau : cellules rendues, editables individuellement',
    table.rows.length === 2 && table.rows[0].cells[0].tagName === 'TH' &&
    table.rows[0].cells[0].getAttribute('contenteditable') === 'true');

  const blocTableau = table.closest('.block');
  blocTableau.querySelector('[data-trow]').dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
  await wait(100);
  check('tableau : ligne ajoutee', doc.querySelector('#f-contenu .block-table table').rows.length === 3);
  doc.querySelector('#f-contenu .block-table [data-tcol]').dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
  await wait(100);
  check('tableau : colonne ajoutee sur toutes les lignes',
    [...doc.querySelector('#f-contenu .block-table table').rows].every(tr => tr.cells.length === 3));
  doc.querySelector('#f-contenu .block-table [data-thead]').dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
  await wait(100);
  check('tableau : bascule de la ligne d\'en-tete',
    doc.querySelector('#f-contenu .block-table table').querySelectorAll('th').length === 0);

  // --- bloc image dans l'editeur par blocs ----------------------------------------
  win.BlockEditor.insertImageBlock('/api/attachments/x.png', 's');
  await wait(100);
  let blocImage = [...doc.querySelectorAll('#f-contenu .block')].find(b => b.dataset.type === 'image');
  check('image : bloc insere avec la bonne source',
    !!blocImage && /x\.png$/.test(blocImage.querySelector('img').getAttribute('src')));
  blocImage.querySelector('[data-imgsize="50"]').dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
  await wait(100);
  blocImage = [...doc.querySelectorAll('#f-contenu .block')].find(b => b.dataset.type === 'image');
  // La taille choisie (brief 3b) vit sur le <figure> englobant, pas sur l'<img> qui
  // remplit toujours son cadre a 100% - voir imageFigureStyle()/parseImageStyle().
  check('image : redimensionnement a 50%',
    /width:\s*50%/.test(blocImage.querySelector('figure').getAttribute('style')));
  blocImage.querySelector('[data-imgalign="centre"]').dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
  await wait(100);
  blocImage = [...doc.querySelectorAll('#f-contenu .block')].find(b => b.dataset.type === 'image');
  check('image : placement au centre', /margin:\s*0 auto/.test(blocImage.querySelector('figure').getAttribute('style')));
  const legende = blocImage.querySelector('.block-image-caption');
  legende.textContent = 'Une légende de test';
  legende.dispatchEvent(new win.Event('input', { bubbles: true }));
  await wait(100);

  const nbAvantSuppression = doc.querySelectorAll('#f-contenu .block').length;
  blocImage.querySelector('.block-del').dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
  await wait(100);
  check('bloc : suppression', doc.querySelectorAll('#f-contenu .block').length === nbAvantSuppression - 1);

  // --- collage propre : jamais le HTML source (Word, page web) dans l'editeur ----
  win.BlockEditor.mount('<p></p>');
  await wait(100);
  const blocColle = doc.querySelector('#f-contenu .block-content');
  const rangeColle = doc.createRange();
  rangeColle.selectNodeContents(blocColle);
  win.getSelection().removeAllRanges();
  win.getSelection().addRange(rangeColle);
  const evenementColle = new win.Event('paste', { bubbles: true, cancelable: true });
  evenementColle.clipboardData = {
    getData: (type) => type === 'text/plain' ? 'Ligne un\nLigne deux' :
      '<p class="MsoNormal" style="mso-margin-top-alt:auto">Ligne un<o:p></o:p></p><p>Ligne deux</p>'
  };
  blocColle.dispatchEvent(evenementColle);
  await wait(100);
  check('collage propre : texte brut insere, aucune balise du presse-papiers',
    blocColle.innerHTML === 'Ligne un<br>Ligne deux', blocColle.innerHTML);

  // Dans un bloc de code, les retours a la ligne restent des \n litteraux (white-space:
  // pre-wrap), pas des <br> - meme convention que la frappe normale dans ce bloc.
  win.BlockEditor.mount('<pre><code></code></pre>');
  await wait(100);
  const blocCodeColle = doc.querySelector('#f-contenu .block-content');
  const rangeCode = doc.createRange();
  rangeCode.selectNodeContents(blocCodeColle);
  win.getSelection().removeAllRanges();
  win.getSelection().addRange(rangeCode);
  const evenementColleCode = new win.Event('paste', { bubbles: true, cancelable: true });
  evenementColleCode.clipboardData = { getData: (type) => type === 'text/plain' ? 'ligne(1)\nligne(2)' : '' };
  blocCodeColle.dispatchEvent(evenementColleCode);
  await wait(100);
  check('collage propre : retours a la ligne litteraux dans un bloc de code',
    blocCodeColle.textContent === 'ligne(1)\nligne(2)', JSON.stringify(blocCodeColle.textContent));

  // --- bascule progressive : un article HTML existant s'ouvre sans perte ---------
  $('#btn-cancel-article').dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
  await wait(300);
  goTo(win, doc, 'Article existant riche');
  await wait(700);

  // --- export Markdown d'un article HTML (anti-enfermement, brief 3c) ------------
  // win.ARTICLES (declare avec let dans public/index.html) n'est pas expose sur
  // window (contrairement aux fonctions et a "var BlockEditor") : les donnees
  // necessaires au test passent par l'API directement plutot que par le
  // scope interne de la page.
  check('page article : bouton d\'export Markdown present', !!$('#btn-export-md'));
  const mdRiche = win.buildArticleMarkdown({ format: 'html', titre: 'Article existant riche' });
  check('export Markdown : titre en tete', mdRiche.startsWith('# Article existant riche\n\n'), mdRiche.slice(0, 60));
  check('export Markdown : titre converti en ##', /^## Vue d.ensemble$/m.test(mdRiche), mdRiche);
  check('export Markdown : gras et lien conserves', mdRiche.includes('**gras**') && mdRiche.includes('[un lien](https://ssi.gouv.fr)'), mdRiche);
  check('export Markdown : liste a puces', mdRiche.includes('- Premier point\n- Second point'), mdRiche);
  check('export Markdown : tableau', /\|\s*Colonne 1\s*\|\s*Colonne 2\s*\|/.test(mdRiche) && mdRiche.includes('| a | b |'), mdRiche);
  check('export Markdown : image et legende (figure)',
    mdRiche.includes('![Capture](/api/attachments/x.png)') && mdRiche.includes('*Une légende existante*'), mdRiche);
  check('export Markdown : encadre en citation avec intitule',
    /^> \*\*Information :\*\*/m.test(mdRiche) && mdRiche.includes('> À compléter.'), mdRiche);

  // Source deja Markdown : passe-plat + reference interne [[REF]] resolue en
  // lien lisible hors de l'outil (elle ne l'est sinon qu'a l'affichage,
  // jamais dans le texte source - voir MD_INTERNAL_LINK_RE).
  const cibleArticle = (await call('/api/articles')).find(a => a.titre === 'Article cible');
  const mdSource = win.buildArticleMarkdown({
    format: 'markdown', titre: 'Export brut',
    contenu: '# Sous-titre\n\nUn lien vers [[' + cibleArticle.ref + ']] et un [[' + cibleArticle.ref + '|libellé choisi]].\n\n```\n# pas un titre\n```'
  });
  check('export Markdown (source Markdown) : reference interne resolue en lien',
    mdSource.includes('[' + cibleArticle.titre + '](#' + cibleArticle.ref + ')') &&
    mdSource.includes('[libellé choisi](#' + cibleArticle.ref + ')'), mdSource);
  // phase 3g : le fichier exporte commence deja par "# " + le titre de la
  // fiche (ligne precedente) - un "# " du corps doublerait ce titre, decale
  // donc en "## " comme au rendu (renderContent(), server.js) ; jamais a
  // l'interieur d'un bloc de code.
  check('export Markdown (source Markdown) : titre du corps decale, jamais au dela d\'un titre unique de fiche',
    mdSource.startsWith('# Export brut\n\n') && /^## Sous-titre$/m.test(mdSource) && !/^# Sous-titre$/m.test(mdSource),
    mdSource);
  check('export Markdown (source Markdown) : "#" dans un bloc de code non converti',
    mdSource.includes('```\n# pas un titre\n```'), mdSource);

  $('#btn-edit-article').dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
  await wait(400);
  const typesOuverts = [...doc.querySelectorAll('#f-contenu .block')].map(b => b.dataset.type);
  check('bascule progressive : article existant decoupe en blocs reconnus',
    typesOuverts.join(',') === 'titre1,paragraphe,liste-puce,liste-puce,tableau,image,encadre-info',
    typesOuverts.join(','));
  check('bascule progressive : lien conserve dans le paragraphe',
    /href="https:\/\/ssi\.gouv\.fr"/.test(doc.querySelectorAll('#f-contenu .block')[1].querySelector('.block-content').innerHTML));
  check('bascule progressive : aller-retour sans perte (cellules du tableau)',
    win.BlockEditor.getHtml().includes('<td>a</td>') && win.BlockEditor.getHtml().includes('<td>b</td>'),
    win.BlockEditor.getHtml());
  const blocImageExistant = [...doc.querySelectorAll('#f-contenu .block')].find(b => b.dataset.type === 'image');
  check('bascule progressive : taille/alignement/legende d’une image existante reconnus',
    !!blocImageExistant &&
    blocImageExistant.querySelector('[data-imgsize="50"]').classList.contains('active') &&
    blocImageExistant.querySelector('[data-imgalign="gauche"]').classList.contains('active') &&
    blocImageExistant.querySelector('.block-image-caption').textContent.trim() === 'Une légende existante');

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
  // non-regression : les etiquettes des noeuds ne doivent pas se chevaucher.
  // On mesure les boites d'etiquette (position du noeud + demi-largeur du libelle)
  // et on verifie qu'aucune paire ne se penetre a la fois en x et en y.
  {
    const gnodes = [...doc.querySelectorAll('.graph-node')].map(g => {
      const tr = /translate\(([-\d.]+),([-\d.]+)\)/.exec(g.getAttribute('transform')) || [0, 0, 0];
      const texte = (g.querySelector('text') || {}).textContent || '';
      const rayon = g.classList.contains('graph-node-epingle') ? 9 : 6;
      const halfW = (rayon + 4 + texte.length * 6.2) / 2;
      return { x: parseFloat(tr[1]), y: parseFloat(tr[2]), halfW, cx: halfW - rayon };
    });
    let chevauchements = 0;
    for (let i = 0; i < gnodes.length; i++) {
      for (let j = i + 1; j < gnodes.length; j++) {
        const a = gnodes[i], b = gnodes[j];
        const ox = (a.halfW + b.halfW) - Math.abs((a.x + a.cx) - (b.x + b.cx));
        const oy = 22 - Math.abs(a.y - b.y);
        if (ox > 0 && oy > 0) chevauchements++;
      }
    }
    check('graphe : aucune etiquette ne se chevauche', chevauchements === 0,
      chevauchements + ' paire(s) en chevauchement');
  }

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
    doc.querySelectorAll('#maint-sections .maint-section').length === 10,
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

  // --- commentaires (activables, brief 3d) ---------------------------------------
  doc.querySelector('.tab-btn[data-tab="utilisateurs"]').dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
  await wait(400);
  check('reglages : case Commentaires presente et decochee par defaut',
    !!$('#set-comments') && $('#set-comments').checked === false);
  $('#set-comments').checked = true;
  $('#btn-save-settings').dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
  await wait(500);
  check('reglages : commentaires actives (API)', (await call('/api/settings')).commentsEnabled === true);

  goTo(win, doc, 'Article cible');
  await wait(700);
  check('article : section commentaires affichee une fois actives', estVisible(win, $('#comments-section')));
  await wait(300); // chargement asynchrone de la liste (loadComments)
  check('article : aucun commentaire au depart', /Aucun commentaire/.test(txt('#comments-list')));

  $('#comment-text').value = 'Ligne un\nLigne deux';
  $('#btn-comment-send').dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
  await wait(500);
  check('commentaire publie : auteur et texte affiches',
    /Administrateur/.test(txt('#comments-list')) && $('#comments-list').innerHTML.includes('Ligne un<br>Ligne deux'),
    txt('#comments-list'));
  check('commentaire publie : champ de saisie vide apres envoi', $('#comment-text').value === '');

  const btnDel = $('#comments-list [data-comment-del]');
  check('commentaire : bouton de suppression propose a l\'auteur (admin)', !!btnDel);
  btnDel.dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
  await wait(500);
  check('commentaire retire de la liste apres suppression', /Aucun commentaire/.test(txt('#comments-list')));

  // Desactivation : la section disparait a la reouverture de l'article.
  doc.querySelector('.tab-btn[data-tab="utilisateurs"]').dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
  await wait(400);
  $('#set-comments').checked = false;
  $('#btn-save-settings').dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
  await wait(500);
  goTo(win, doc, 'Article cible');
  await wait(700);
  check('article : section commentaires absente une fois desactivees', !$('#comments-section'));

  // --- favoris et "recemment consultes" personnels (brief 3e) --------------------
  // "Article cible" est deja ouvert (goTo juste au-dessus) : recordRecent() a du
  // etre appele automatiquement par renderView(), sans aucune action explicite.
  check('article : bouton favori present, propose l\'ajout au depart',
    !!$('#btn-favori') && txt('#btn-favori') === 'Ajouter aux favoris');
  $('#btn-favori').dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
  await wait(400);
  check('article : bouton favori bascule apres ajout', txt('#btn-favori') === 'Retirer des favoris');

  doc.querySelector('.tab-btn[data-tab="sommaire"]').dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
  await wait(700);
  check('sommaire : favori personnel affiche', /Article cible/.test(txt('#summary-favoris')));
  check('sommaire : consultation enregistree automatiquement, sans bouton dedie',
    /Article cible/.test(txt('#summary-perso-recent')));

  goTo(win, doc, 'Article cible');
  await wait(700);
  check('article : bouton favori reflete l\'etat au rechargement de la fiche',
    txt('#btn-favori') === 'Retirer des favoris');
  $('#btn-favori').dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
  await wait(400);
  doc.querySelector('.tab-btn[data-tab="sommaire"]').dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
  await wait(700);
  check('sommaire : favori retire de la liste apres bascule', !/Article cible/.test(txt('#summary-favoris')));

  // --- raccourcis clavier (brief 3f) ----------------------------------------------
  goTo(win, doc, 'Article cible');
  await wait(700);
  $('#btn-edit-article').dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
  await wait(400);
  $('#f-format').value = 'html';
  $('#f-format').dispatchEvent(new win.Event('change', { bubbles: true }));
  await wait(200);

  let contenuUn = doc.querySelector('#f-contenu .block .block-content');
  contenuUn.textContent = 'Premier bloc';
  contenuUn.dispatchEvent(new win.Event('input', { bubbles: true }));
  $('#btn-be-add-end').dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
  await wait(150);
  let blocsNav = [...doc.querySelectorAll('#f-contenu .block .block-content')];
  const contenuDeux = blocsNav[blocsNav.length - 1];
  contenuDeux.textContent = 'Second bloc';
  contenuDeux.dispatchEvent(new win.Event('input', { bubbles: true }));

  placerCurseurDebut(win, contenuDeux);
  contenuDeux.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true, cancelable: true }));
  await wait(150);
  check('fleche haut : caret en debut de bloc, focus part sur le bloc precedent',
    doc.activeElement === doc.querySelectorAll('#f-contenu .block .block-content')[0]);

  const contenuUnApres = doc.querySelectorAll('#f-contenu .block .block-content')[0];
  placerCurseurFin(win, contenuUnApres);
  contenuUnApres.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
  await wait(150);
  check('fleche bas : caret en fin de bloc, focus part sur le bloc suivant',
    doc.activeElement === doc.querySelectorAll('#f-contenu .block .block-content')[1]);

  const contenuMef = doc.querySelectorAll('#f-contenu .block .block-content')[1];
  const rangeGras = doc.createRange();
  rangeGras.selectNodeContents(contenuMef);
  win.getSelection().removeAllRanges();
  win.getSelection().addRange(rangeGras);
  contenuMef.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'b', ctrlKey: true, bubbles: true, cancelable: true }));
  win.getSelection().removeAllRanges();   // jsdom n'implemente pas Range.getBoundingClientRect : evite
                                           // que le debounce de la mini-barre flottante (60ms) ne plante
                                           // sur une selection encore en place, sans rapport avec 3f.
  await wait(150);
  check('Ctrl+B : gras applique sur la selection sans passer par execCommand',
    !!contenuMef.querySelector('strong'), contenuMef.innerHTML);

  const rangeItalique = doc.createRange();
  rangeItalique.selectNodeContents(contenuMef.querySelector('strong'));
  win.getSelection().removeAllRanges();
  win.getSelection().addRange(rangeItalique);
  contenuMef.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'i', ctrlKey: true, bubbles: true, cancelable: true }));
  win.getSelection().removeAllRanges();
  await wait(150);
  check('Ctrl+I : italique applique sur une selection deja en gras',
    !!contenuMef.querySelector('em'), contenuMef.innerHTML);

  doc.dispatchEvent(new win.KeyboardEvent('keydown', { key: 's', ctrlKey: true, bubbles: true, cancelable: true }));
  await wait(1200);
  check('Ctrl+S : enregistrement sur place sans quitter l\'editeur',
    estVisible(win, $('#edit-panel')) && /Enregistré à/.test(txt('#edit-draft-status')), txt('#edit-draft-status'));

  doc.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, bubbles: true, cancelable: true }));
  await wait(2500);   // enregistrement + rechargement des listes + rendu de la page
  check('Ctrl+Entree : enregistrement puis retour sur la page de l\'article',
    !estVisible(win, $('#edit-panel')) && estVisible(win, $('#article-view')));

  // --- coherence des deux editeurs (brief 3g) --------------------------------------
  // Meme sommaire, memes ancres, meme resolution du lien interne et memes
  // etiquette/recherche qu'une fiche Markdown equivalente (voir tocMarkdown,
  // capture plus haut sur "Guide de sauvegarde") : "rendent aussi bien" ne
  // doit pas dependre du format d'origine.
  $('#btn-close-view').dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
  await wait(300);
  goTo(win, doc, 'Guide riche');
  await wait(700);
  check('article riche : fiche affichee', /Guide riche/.test(txt('#article-view')));
  check('article riche : sommaire genere avec le meme nombre de titres qu\'une fiche Markdown equivalente',
    doc.querySelectorAll('#article-toc .toc a').length === 4,
    String(doc.querySelectorAll('#article-toc .toc a').length));
  const tocRiche = tocLevels();
  check('article riche : memes niveaux de sommaire qu\'une fiche Markdown pour les memes titres logiques',
    JSON.stringify(tocRiche) === JSON.stringify(tocMarkdown), tocRiche.join(',') + ' vs ' + tocMarkdown.join(','));
  check('article riche : titres ancres comme sur une fiche Markdown', !!$('#article-body #sec-0'));

  const interneRiche = $('#article-body a.internal-link');
  check('article riche : lien interne resolu comme sur une fiche Markdown',
    interneRiche && interneRiche.textContent === 'Article cible' && !interneRiche.classList.contains('broken'),
    interneRiche ? interneRiche.textContent : 'absent');

  check('article riche : etiquette affichee comme sur une fiche Markdown', !!$('#article-view [data-tag]'), txt('#article-view'));

  const champRiche = $('#search');
  champRiche.value = 'prestataire externe';
  champRiche.dispatchEvent(new win.Event('input', { bubbles: true }));
  await wait(900);
  check('article riche : trouve par la recherche plein texte comme une fiche Markdown',
    /Guide riche/.test(txt('#search-results')) && /trouvé dans : contenu/.test(txt('#search-results')));
  $('#btn-clear-search').dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
  await wait(300);

  // --- passage d'un format a l'autre : conversion automatique (1.6) -----------------
  // La bascule convertit le contenu dans l'autre format, sans alerte, et rien
  // n'est ecrase cote serveur tant que l'edition n'est pas enregistree.
  goTo(win, doc, 'Guide riche');
  await wait(700);
  const avantBascule = (await call('/api/articles')).find(a => a.titre === 'Guide riche');
  $('#btn-edit-article').dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
  await wait(400);
  const alertesAvant = erreurs.length;
  $('#f-format').value = 'markdown';
  $('#f-format').dispatchEvent(new win.Event('change', { bubbles: true }));
  await wait(200);
  const mdConverti = $('#f-contenu-md').value;
  check('bascule riche -> Markdown : contenu converti, sans alerte',
    erreurs.length === alertesAvant && mdConverti.trim().length > 0 && estVisible(win, $('#f-contenu-md')),
    mdConverti.slice(0, 160));
  $('#f-format').value = 'html';
  $('#f-format').dispatchEvent(new win.Event('change', { bubbles: true }));
  await wait(200);   // editeur riche deja rempli : confirmation (OK par defaut du test)
  await wait(800);
  check('bascule Markdown -> riche : contenu reconverti en blocs',
    doc.querySelectorAll('#f-contenu .block').length > 0 && !win.BlockEditor.isEmpty());

  $('#btn-cancel-article').dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
  await wait(400);
  const apresAnnulation = (await call('/api/articles')).find(a => a.titre === 'Guide riche');
  check('bascule annulee : format et contenu inchanges cote serveur',
    apresAnnulation.format === avantBascule.format && apresAnnulation.contenu === avantBascule.contenu,
    apresAnnulation.format);

  // --- ameliorations 1.1.0 --------------------------------------------------------
  check('edition article : barre d\'actions collante (.edit-actions) presente',
    !!doc.querySelector('#edit-panel .edit-actions'));

  const hl = win.highlight('Procédure de sécurité réseau', ['securite', 'procedure']);
  check('surlignage : multi-termes et insensible aux accents',
    hl.includes('<mark>Procédure</mark>') && hl.includes('<mark>sécurité</mark>'), hl);

  const docsPourLien = await call('/api/documents');
  const unDoc = docsPourLien[0];
  check('autocompletion [[ : propose aussi les documents DOC-xxxx',
    win.acCandidats(unDoc.ref).some(c => c.ref === unDoc.ref));

  const mdDocLien = win.buildArticleMarkdown({
    format: 'markdown', titre: 'Export doc',
    contenu: 'Consulter [[' + unDoc.ref + ']] svp.'
  });
  check('export Markdown : reference interne [[DOC-xxxx]] resolue en lien',
    mdDocLien.includes('[' + unDoc.name + '](#' + unDoc.ref + ')'), mdDocLien);

  const zoneDocLien = doc.createElement('div');
  zoneDocLien.innerHTML = '<a href="#' + unDoc.ref + '">' + unDoc.ref + '</a><a href="#DOC-9999">DOC-9999</a>';
  win.decorateContent(zoneDocLien);
  const liensDoc = zoneDocLien.querySelectorAll('a');
  check('decorateContent : lien [[DOC-xxxx]] resolu vers le nom et lien mort signale',
    liensDoc[0].textContent === unDoc.name && !liensDoc[0].classList.contains('broken') &&
    liensDoc[1].classList.contains('broken'), zoneDocLien.innerHTML);

  // Annuler / Retablir + synchro #be-type + conservation du texte au changement de type
  $('#btn-edit-article').dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
  await wait(300);
  win.BlockEditor.mount('<p>Texte initial</p>');
  const premierBloc = doc.querySelector('#f-contenu .block .block-content');
  premierBloc.dispatchEvent(new win.FocusEvent('focusin', { bubbles: true }));
  check('editeur par blocs : #be-type synchronise sur le bloc focalise',
    $('#be-type').value === 'paragraphe', $('#be-type').value);
  $('#be-type').value = 'titre1';
  $('#be-type').dispatchEvent(new win.Event('change', { bubbles: true }));
  check('editeur par blocs : changement de type via #be-type conserve le texte',
    win.BlockEditor.getHtml().includes('<h2>Texte initial</h2>'), win.BlockEditor.getHtml());
  win.BlockEditor.undo();
  check('editeur par blocs : Annuler restaure l\'etat precedent',
    win.BlockEditor.getHtml().includes('<p>Texte initial</p>'), win.BlockEditor.getHtml());
  win.BlockEditor.redo();
  check('editeur par blocs : Retablir reapplique la modification',
    win.BlockEditor.getHtml().includes('<h2>Texte initial</h2>'), win.BlockEditor.getHtml());
  $('#btn-cancel-article').dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
  await wait(300);

  // --- Ameliorations 1.3.0 (UX ecriture, lecture, navigation) -------------------
  // 1. Palette de saut rapide Ctrl+K
  doc.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true, cancelable: true }));
  check('raccourci Ctrl+K : ouvre la palette de saut rapide et focalise le champ',
    $('#quick-jump-modal').classList.contains('open') && doc.activeElement === $('#quick-jump-input'));
  $('#quick-jump-input').value = 'Guide';
  $('#quick-jump-input').dispatchEvent(new win.Event('input', { bubbles: true }));
  check('palette Ctrl+K : filtre les articles correspondants',
    doc.querySelectorAll('#quick-jump-list .qj-item').length >= 1 && /Guide/.test(txt('#quick-jump-list')));
  $('#quick-jump-input').dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  check('palette Ctrl+K : Echap ferme la palette', !$('#quick-jump-modal').classList.contains('open'));

  // 2. Raccourci / -> focus recherche plein texte
  doc.body.dispatchEvent(new win.KeyboardEvent('keydown', { key: '/', bubbles: true, cancelable: true }));
  check('raccourci / : focalise la barre de recherche plein texte', doc.activeElement === $('#search'));

  // 3. Mode Focus, puces de tags, compteur de mots, raccourcis Markdown et blocs taches/depliable
  $('#btn-edit-article').dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
  await wait(300);
  $('#btn-focus-mode').dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
  check('edition : Mode Focus active et replie les proprietes',
    doc.body.classList.contains('focus-mode') && !$('#edit-props').open);
  $('#btn-focus-mode').dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
  check('edition : quitter Mode Focus retire la classe', !doc.body.classList.contains('focus-mode'));

  $('#f-tags-entry').value = 'architecture';
  $('#f-tags-entry').dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  check('edition : saisie de tags en puces synchronisee avec #f-tags',
    doc.querySelectorAll('#f-tags-chips .tag-pill').length >= 1 && $('#f-tags').value.includes('architecture'),
    $('#f-tags').value);

  win.BlockEditor.mount('<p></p>');
  const blocMd = doc.querySelector('#f-contenu .block .block-content');
  blocMd.textContent = '# Titre rapide';
  blocMd.dispatchEvent(new win.Event('input', { bubbles: true }));
  check('editeur par blocs : raccourci "# " convertit le bloc en titre1',
    win.BlockEditor.getHtml().includes('<h2>Titre rapide</h2>'), win.BlockEditor.getHtml());

  win.BlockEditor.mount('<ul><li>[ ] Etape 1</li><li>[x] Etape 2</li></ul><details><summary>Annexe</summary><p>Detail</p></details>');
  const roundTrip13 = win.BlockEditor.getHtml();
  check('editeur par blocs : aller-retour liste de taches et section repliable',
    roundTrip13.includes('[ ] Etape 1') && roundTrip13.includes('[x] Etape 2') &&
    roundTrip13.includes('<details><summary>Annexe</summary><p>Detail</p></details>'), roundTrip13);
  check('edition : compteur de mots affiche', /\d+\s+mot/.test(txt('#edit-word-count')), txt('#edit-word-count'));

  $('#btn-cancel-article').dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
  await wait(300);

  // 4. Lecture : bouton Copier code, checklists interactives, menu Actions et Dupliquer
  const zone13 = doc.createElement('div');
  zone13.innerHTML = '<pre><code>echo bonjour</code></pre><ul><li>[ ] Faire</li><li>[x] Fait</li></ul>';
  win.decorateContent(zone13);
  check('decorateContent : bouton Copier ajoute sur chaque bloc <pre>',
    !!zone13.querySelector('pre .code-copy-btn'));
  check('decorateContent : listes [ ] / [x] transformees en cases a cocher',
    zone13.querySelectorAll('li.task-item input[type="checkbox"]').length === 2 &&
    zone13.querySelectorAll('li.task-item.done').length === 1);
  check('page article : menu Actions et bouton Dupliquer presents',
    !!$('#article-action-menu') && !!$('#btn-duplicate-article') && !!$('#btn-copy-ref'));

  // 5. Barre laterale tags, tri et vue compacte
  $('#btn-close-view').dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
  await wait(200);
  check('barre laterale : index des tags affiche', doc.querySelectorAll('#sidebar-tags .sidebar-tag-chip').length >= 1);
  $('#list-sort').value = 'titre';
  $('#list-sort').dispatchEvent(new win.Event('change', { bubbles: true }));
  $('#btn-list-density').dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
  check('liste : vue compacte activee', !!doc.querySelector('#content-list .content-row.compact'));
  $('#btn-list-density').dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));

  // Remplacement de fichier propose aussi en modification d'un document existant
  win.startDocEdit(unDoc);
  await wait(200);
  check('modification document : champ de remplacement de fichier visible',
    estVisible(win, $('#doc-file-row')) && /Remplacer le fichier/.test(txt('#doc-file-label')));
  $('#btn-cancel-doc').dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
  await wait(200);

  // diffLines optimise : prefixe/suffixe communs conserves exactement
  const dOpt = win.diffLines('A\nB\nC\nD', 'A\nB2\nC\nD');
  check('diffLines : prefixe/suffixe communs et ligne modifiee exacts',
    dOpt.map(x => x.t + x.l).join('|') === '=A|-B|+B2|=C|=D', dOpt.map(x => x.t + x.l).join('|'));

  // --- Arborescence unique (tree.js) ------------------------------------------
  // Un seul arbre, categories + articles + documents, gere sur place.
  const ev = (el, type, init) => el.dispatchEvent(new win.MouseEvent(type, Object.assign({ bubbles: true, cancelable: true }, init || {})));
  const treeRow = (type, label) => [...doc.querySelectorAll('#cat-list .tree-row[data-tree-type="' + type + '"]')]
    .find(r => r.querySelector('.cat-label') && r.querySelector('.cat-label').textContent === label);
  doc.querySelector('.tab-btn[data-tab="sommaire"]').dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
  await wait(300);
  win.localStorage.removeItem('osm-bdc.tree.open');
  $('#tree-collapse-all').dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
  await wait(50);
  check('arbre : tout replier masque les pages', !doc.querySelector('#cat-list .tree-leaf[data-tree-art]'));
  ev(treeRow('cat', 'Sécurité').querySelector('.branch-toggle'), 'click');
  await wait(50);
  check('arbre : deplier une categorie montre ses pages et sous-categories',
    !!treeRow('art', 'Article cible') && !!treeRow('cat', 'PSSI'));
  check('arbre : le chevron seul ne change pas d\'onglet',
    $('.tab-btn[data-tab="sommaire"]').classList.contains('active'));
  check('arbre : sous-categorie et pages indentees sous leur parent',
    parseInt(treeRow('art', 'Article cible').style.paddingLeft, 10) > parseInt(treeRow('cat', 'Sécurité').style.paddingLeft, 10));

  // filtre sans accents
  $('#tree-filter').value = 'securite';
  $('#tree-filter').dispatchEvent(new win.Event('input', { bubbles: true }));
  check('arbre : filtre sans accents garde la branche et son contenu',
    !!treeRow('cat', 'Sécurité') && !!treeRow('art', 'Article cible'));
  $('#tree-filter').value = 'zzzz-introuvable';
  $('#tree-filter').dispatchEvent(new win.Event('input', { bubbles: true }));
  check('arbre : filtre sans resultat le dit', /Rien ne correspond/.test(txt('#cat-list')));
  $('#tree-filter').value = '';
  $('#tree-filter').dispatchEvent(new win.Event('input', { bubbles: true }));

  // ouvrir une page depuis l'arbre : surlignee, branche depliee
  $('#tree-collapse-all').dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
  const cibleArt = win.eval('ARTICLES').find(a => a.titre === 'Article cible');
  win.location.hash = '#' + cibleArt.ref;
  await wait(500);
  const actif = doc.querySelector('#cat-list .tree-leaf.active');
  check('arbre : page ouverte surlignee et sa branche depliee',
    !!actif && /Article cible/.test(actif.textContent), actif ? actif.textContent : 'aucune');

  // menu contextuel (clic droit)
  ev(treeRow('cat', 'Sécurité'), 'contextmenu', { clientX: 40, clientY: 40 });
  await wait(30);
  const menuTxt = txt('#tree-menu');
  check('arbre : clic droit ouvre le menu de categorie',
    $('#tree-menu').style.display === 'block' && /Nouvel article ici/.test(menuTxt) &&
    /Nouvelle sous-catégorie/.test(menuTxt) && /Renommer/.test(menuTxt) && /Propriétés et accès/.test(menuTxt));
  check('arbre : suppression grisee pour une categorie non vide',
    [...doc.querySelectorAll('#tree-menu .tree-menu-item')].find(b => /Supprimer/.test(b.textContent)).disabled === true);
  doc.body.dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
  check('arbre : un clic ailleurs ferme le menu', $('#tree-menu').style.display === 'none');

  // creer une sous-categorie en ligne depuis le menu
  ev(treeRow('cat', 'Sécurité'), 'contextmenu', { clientX: 40, clientY: 40 });
  ev([...doc.querySelectorAll('#tree-menu .tree-menu-item')].find(b => /Nouvelle sous-catégorie/.test(b.textContent)), 'click');
  await wait(30);
  const creation = $('#cat-list .tree-create-input');
  check('arbre : saisie en ligne d\'une nouvelle sous-categorie', !!creation);
  creation.value = 'Procédures réseau';
  creation.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  await wait(500);
  const nouvelle = win.eval('CATEGORIES').find(c => c.name === 'Procédures réseau');
  check('arbre : sous-categorie creee au bon endroit',
    !!nouvelle && nouvelle.parentId === win.eval('CATEGORIES').find(c => c.name === 'Sécurité').id);

  // renommer en ligne (F2)
  const ligneNouvelle = treeRow('cat', 'Procédures réseau');
  ligneNouvelle.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'F2', bubbles: true }));
  await wait(30);
  const renom = $('#cat-list .tree-rename-input');
  check('arbre : F2 passe la ligne en renommage', !!renom && renom.value === 'Procédures réseau');
  renom.value = 'Réseau';
  renom.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  await wait(500);
  check('arbre : categorie renommee', win.eval('CATEGORIES').some(c => c.name === 'Réseau') && !!treeRow('cat', 'Réseau'));

  // Echap annule un renommage
  treeRow('art', 'Article cible').dispatchEvent(new win.KeyboardEvent('keydown', { key: 'F2', bubbles: true }));
  await wait(30);
  $('#cat-list .tree-rename-input').value = 'Ne doit pas rester';
  $('#cat-list .tree-rename-input').dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  await wait(300);
  check('arbre : Echap annule le renommage', win.eval('ARTICLES').some(a => a.titre === 'Article cible'));

  // glisser-deposer : une page vers une autre categorie, puis une categorie vers la racine
  const dnd = (src, dst) => {
    const mk = (t) => { const e = new win.Event(t, { bubbles: true, cancelable: true }); return e; };
    src.dispatchEvent(mk('dragstart'));
    dst.dispatchEvent(mk('dragover'));
    dst.dispatchEvent(mk('drop'));
  };
  dnd(treeRow('art', 'Article cible'), treeRow('cat', 'Réseau'));
  await wait(500);
  const reseauId = win.eval('CATEGORIES').find(c => c.name === 'Réseau').id;
  check('arbre : glisser une page dans une categorie la deplace',
    win.eval('ARTICLES').find(a => a.titre === 'Article cible').categoryId === reseauId);
  const secuId = win.eval('CATEGORIES').find(c => c.name === 'Sécurité').id;
  dnd(treeRow('cat', 'Sécurité'), treeRow('cat', 'Réseau'));
  await wait(400);
  check('arbre : une categorie ne peut pas aller dans sa propre sous-categorie',
    (win.eval('CATEGORIES').find(c => c.id === secuId).parentId || null) === null);
  dnd(treeRow('cat', 'Réseau'), $('#cat-list [data-tree-root]'));
  await wait(500);
  check('arbre : glisser une categorie sur la zone racine la remonte',
    (win.eval('CATEGORIES').find(c => c.id === reseauId).parentId || null) === null);
  // remise en place pour la suite
  await win.treeMove('art', win.eval('ARTICLES').find(a => a.titre === 'Article cible').id, secuId);
  await win.deleteCat(reseauId);
  await wait(300);
  check('arbre : categorie vide supprimee depuis l\'arbre', !win.eval('CATEGORIES').some(c => c.id === reseauId));

  // l'arbre n'accompagne que le Sommaire et les pages
  doc.querySelector('.tab-btn[data-tab="graphe"]').dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
  await wait(200);
  check('arbre : masque sur l\'onglet Graphe (pleine largeur)', !estVisible(win, $('#bdc-sidebar')));
  doc.querySelector('.tab-btn[data-tab="contenu"]').dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
  await wait(200);
  check('arbre : visible sur Articles et documents, avec les filtres de liste',
    estVisible(win, $('#bdc-sidebar')) && estVisible(win, $('#sidebar-filters')));
  check('arbre : plus de fenetre "Gerer les categories" ni de second arbre au sommaire',
    !$('#btn-edit-cats') && !$('#summary-tree') && !$('#cats-tree'));

  // --- Liens par titre [[Nom de la page]] ---------------------------------------
  const apiW = win.eval('api');
  const pageWiki = await apiW('/api/articles', { method: 'POST', body: JSON.stringify({
    titre: 'Page wiki front', format: 'markdown', statut: 'publie',
    contenu: 'Voir [[article cible]] et [[Page inexistante]].' }) });
  await win.eval('loadAll')();
  win.openArticle(pageWiki.id);
  await wait(500);
  const liens = [...doc.querySelectorAll('#article-view .article-content a.internal-link')];
  const bon = liens.find(a => /Article cible/i.test(a.textContent));
  const mort = liens.find(a => /Page inexistante/.test(a.textContent));
  check('lien par titre : resolu vers la page (casse ignoree)',
    !!bon && !bon.classList.contains('broken') && /^#ART-/.test(bon.getAttribute('href')), bon ? bon.outerHTML : 'absent');
  check('lien par titre : page absente signalee a creer', !!mort && mort.classList.contains('broken'));
  mort.dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
  await wait(200);
  check('lien par titre : clic sur une page absente ouvre sa creation, titre pre-rempli',
    estVisible(win, $('#edit-panel')) && $('#f-titre').value === 'Page inexistante');
  $('#btn-cancel-article').dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
  await wait(200);
  check('autocompletion [[ : propose une nouvelle page pour un titre inconnu',
    win.eval('acCandidats')('Sujet inédit').some(c => c.nouvelle && c.titre === 'Sujet inédit'));
  check('autocompletion [[ : insere le titre plutot que la reference',
    win.eval('acLienPour')({ ref: 'ART-0001', titre: 'Article cible' }) === '[[Article cible]]');
  win.location.hash = '#page/' + encodeURIComponent('article cible');
  await wait(500);
  check('adresse #page/<titre> ouvre la page', /Article cible/.test(txt('#article-view h2, #article-view h1')) ||
    /Article cible/.test(txt('#article-view')));
  await apiW('/api/articles/' + pageWiki.id, { method: 'DELETE' });
  await win.eval('loadAll')();

  // --- Voisinage : mini-graphe local et mentions non liees ----------------------
  const mk = (b) => apiW('/api/articles', { method: 'POST', body: JSON.stringify(Object.assign({ format: 'markdown', statut: 'publie' }, b)) });
  const pol = await mk({ titre: 'Politique de rotation', contenu: 'Voir [[Article cible]].' });
  const cite = await mk({ titre: 'Page qui cite', contenu: 'Appliquer la [[Politique de rotation]].' });
  const mentionne = await mk({ titre: 'Page qui mentionne', contenu: 'Il faut relire la politique de rotation chaque année.\n\n| a | politique de rotation |' });
  await win.eval('loadAll')();
  win.openArticle(pol.id);
  await wait(500);
  const noeuds = [...doc.querySelectorAll('#article-connections .lg-node[data-lg-id]')].map(n => n.textContent);
  check('voisinage : mini-graphe avec pages citees et citantes',
    noeuds.some(t => /Article cible/.test(t)) && noeuds.some(t => /Page qui cite/.test(t)) && noeuds.length === 2, noeuds.join(' / '));
  check('voisinage : la page courante au centre', /Politique de rotation/.test(txt('#article-connections .lg-self')));
  check('mentions non liees : page qui ecrit le titre sans lien listee, pas celle qui lie',
    /Page qui mentionne/.test(txt('#article-connections .conn-mentions')) &&
    !/Page qui cite/.test(txt('#article-connections .conn-mentions')));
  const lier = $('#article-connections [data-mention-link="' + mentionne.id + '"]');
  lier.dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
  await wait(800);
  const apres = await apiW('/api/articles/' + mentionne.id);
  check('mentions non liees : « Lier » transforme la premiere mention (hors tableau)',
    apres.contenu.startsWith('Il faut relire la [[Politique de rotation|politique de rotation]] chaque') &&
    /\| politique de rotation \|/.test(apres.contenu), apres.contenu);
  check('mentions non liees : la page liee sort de la liste',
    !$('#article-connections .conn-mentions') &&
    [...doc.querySelectorAll('#article-connections .lg-node')].some(n => /Page qui mentionne/.test(n.textContent)));
  const lgNode = [...doc.querySelectorAll('#article-connections .lg-node[data-lg-id]')].find(n => /Page qui cite/.test(n.textContent));
  lgNode.dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
  await wait(500);
  check('voisinage : clic sur un noeud ouvre la page', /Page qui cite/.test(txt('#article-view')) &&
    doc.querySelector('#cat-list .tree-leaf.active') && /Page qui cite/.test(doc.querySelector('#cat-list .tree-leaf.active').textContent));
  for (const a of [pol, cite, mentionne]) await apiW('/api/articles/' + a.id, { method: 'DELETE' });
  await win.eval('loadAll')();

  // --- Deux pages cote a cote ---------------------------------------------------
  const pA = await mk({ titre: 'Procédure A', contenu: 'Voir [[Procédure B]].' });
  const pB = await mk({ titre: 'Procédure B', contenu: 'Puis [[Procédure C]].' });
  const pC = await mk({ titre: 'Procédure C', contenu: 'Fin.' });
  await win.eval('loadAll')();
  win.openArticle(pA.id);
  await wait(500);
  const lienB = [...doc.querySelectorAll('#article-body a.internal-link')].find(a => /Procédure B/.test(a.textContent));
  lienB.dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true, shiftKey: true }));
  await wait(300);
  check('cote a cote : Maj+clic ouvre la page liee a cote, la page principale reste',
    estVisible(win, $('#side-pane')) && /Procédure B/.test(txt('#side-pane .side-pane-title')) &&
    /Procédure A/.test(txt('#article-view')) && $('#tab-contenu').classList.contains('has-side'));
  const lienC = [...doc.querySelectorAll('#side-pane a.internal-link')].find(a => /Procédure C/.test(a.textContent));
  lienC.dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
  await wait(300);
  check('cote a cote : un lien du panneau navigue dans le panneau',
    /Procédure C/.test(txt('#side-pane .side-pane-title')) && /Procédure A/.test(txt('#article-view')));
  doc.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  await wait(100);
  check('cote a cote : Echap ferme le panneau', !estVisible(win, $('#side-pane')) && !$('#tab-contenu').classList.contains('has-side'));
  ev(treeRow('art', 'Procédure B'), 'contextmenu', { clientX: 40, clientY: 40 });
  ev([...doc.querySelectorAll('#tree-menu .tree-menu-item')].find(b => /Ouvrir à côté/.test(b.textContent)), 'click');
  await wait(300);
  check('cote a cote : « Ouvrir à côté » depuis l\'arborescence', /Procédure B/.test(txt('#side-pane .side-pane-title')));
  $('#side-pane-promote').dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
  await wait(500);
  check('cote a cote : « Ouvrir ici » bascule la page dans la vue principale',
    !estVisible(win, $('#side-pane')) && /Procédure B/.test(txt('#article-view')));
  for (const a of [pA, pB, pC]) await apiW('/api/articles/' + a.id, { method: 'DELETE' });
  await win.eval('loadAll')();

  // --- Notes : capture rapide et note du jour ----------------------------------
  check('notes : bouton « Note rapide » visible pour un redacteur', estVisible(win, $('#btn-quick-capture')));
  doc.body.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'c', bubbles: true }));
  await wait(100);
  check('notes : la touche c ouvre la capture rapide', $('#modal-capture').classList.contains('open'));
  $('#capture-text').value = '# Idée : automatiser les sauvegardes\nVoir avec [[Article cible]].';
  $('#capture-text').dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, bubbles: true }));
  await wait(900);
  const noteArt = win.eval('ARTICLES').find(a => a.titre === 'Idée : automatiser les sauvegardes');
  const inbox = noteArt && win.eval('catPath')(noteArt.categoryId);
  check('notes : capture enregistree, titre tire de la premiere ligne, rangee dans la boite de reception',
    !!noteArt && inbox === 'Notes > Boîte de réception' && noteArt.statut === 'brouillon' &&
    noteArt.contenu === 'Voir avec [[Article cible]].', noteArt ? inbox + ' / ' + noteArt.contenu : 'absente');
  check('notes : fenetre de capture refermee', !$('#modal-capture').classList.contains('open'));
  const iso = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  const hier = new Date(Date.now() - 86400000);
  const jHier = await apiW('/api/articles', { method: 'POST', body: JSON.stringify({ titre: 'Journal ' + iso(hier), format: 'markdown', statut: 'publie', contenu: 'x' }) });
  await win.eval('loadAll')();
  await win.openDailyNote();
  await wait(600);
  const jour = win.eval('ARTICLES').find(a => a.titre === 'Journal ' + iso(new Date()));
  check('notes : note du jour creee dans Notes > Journal et ouverte en edition',
    !!jour && win.eval('catPath')(jour.categoryId) === 'Notes > Journal' && estVisible(win, $('#edit-panel')) &&
    $('#f-titre').value === jour.titre);
  check('notes : la note du jour renvoie a la precedente', !!jour && jour.contenu.includes('[[Journal ' + iso(hier) + ']]'));
  $('#btn-cancel-article').dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
  await wait(200);
  const avantNb = win.eval('ARTICLES').length;
  await win.openDailyNote();
  await wait(500);
  check('notes : un second appel ouvre la meme note sans doublon',
    win.eval('ARTICLES').length === avantNb && /Journal/.test(txt('#article-view')));
  for (const a of [noteArt, jour, jHier]) if (a) await apiW('/api/articles/' + a.id, { method: 'DELETE' });
  await win.eval('loadAll')();

  // --- Procedures : responsable et executions ----------------------------------
  const proc = await mk({ titre: 'Procédure de bascule', responsable: 'Équipe réseau',
    contenu: '## Étapes\n\n- [ ] Prévenir les équipes\n- [ ] Basculer le lien\n- [ ] Vérifier' });
  await win.eval('loadAll')();
  win.openArticle(proc.id);
  await wait(600);
  check('procedure : responsable affiche sur la page', /responsable : Équipe réseau/.test(txt('#article-view')));
  check('procedure : bouton de demarrage avec le nombre d\'etapes', /Démarrer une exécution \(3 étapes\)/.test(txt('#article-executions')));
  $('#btn-exec-start').dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
  await wait(500);
  check('procedure : execution en cours avec ses 3 etapes', doc.querySelectorAll('#article-executions [data-exec-step]').length === 3);
  const cb0 = $('#article-executions [data-exec-step="0"]');
  cb0.checked = true;
  cb0.dispatchEvent(new win.Event('change', { bubbles: true }));
  await wait(500);
  check('procedure : etape cochee tracee (qui)', /Administrateur/.test(txt('#article-executions .exec-step.done')) &&
    /1 \/ 3/.test(txt('#article-executions .exec-count')));
  const avantContenu = (await apiW('/api/articles/' + proc.id)).contenu;
  check('procedure : le texte de la procedure n\'est pas modifie', /- \[ \] Prévenir les équipes/.test(avantContenu));
  [...doc.querySelectorAll('#article-executions [data-exec-close]')].find(b => b.dataset.execClose === 'terminee')
    .dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
  await wait(600);
  check('procedure : execution terminee archivee dans l\'historique',
    /Historique des exécutions \(1\)/.test(txt('#article-executions')) && /Terminée incomplète/.test(txt('#article-executions')) &&
    !!$('#btn-exec-start'));
  win.startArticleEdit(win.eval('ARTICLES').find(a => a.id === proc.id));
  await wait(200);
  check('procedure : champ responsable pre-rempli en edition', $('#f-responsable').value === 'Équipe réseau');
  $('#btn-cancel-article').dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
  await wait(200);
  await apiW('/api/articles/' + proc.id, { method: 'DELETE' });
  await win.eval('loadAll')();

  // --- Integrations ![[...]] -----------------------------------------------------
  const src = await mk({ titre: 'Prérequis communs', contenu: '## Accès\n\nCompte d\'administration requis.\n\n## Règles\n\n- [ ] Prévenir\n\n## Annexe\n\nTexte annexe.' });
  const hote = await mk({ titre: 'Procédure hôte', contenu: '## Intro\n\nAvant tout :\n\n![[Prérequis communs#Règles]]\n\nEt aussi ![[prérequis communs|Rappel]]\n\n![[Page fantôme]]' });
  const boucle = await mk({ titre: 'Page en boucle', contenu: '![[Page en boucle]]' });
  await win.eval('loadAll')();
  win.openArticle(hote.id);
  await wait(500);
  const embeds = [...doc.querySelectorAll('#article-body .embed')];
  check('integration : trois blocs integres', embeds.length === 3, String(embeds.length));
  check('integration : une section seule (titre et contenu, sans la suite)',
    /Règles/.test(embeds[0].textContent) && /Prévenir/.test(embeds[0].textContent) &&
    !/Annexe/.test(embeds[0].textContent) && !/Accès/.test(embeds[0].textContent));
  check('integration : page entiere avec sa legende, titre insensible a la casse',
    /Rappel/.test(embeds[1].querySelector('.embed-head').textContent) && /Annexe/.test(embeds[1].textContent));
  check('integration : cible absente signalee', embeds[2].classList.contains('embed-missing') && /Page fantôme/.test(embeds[2].textContent));
  check('integration : les titres integres ne polluent pas le sommaire de l\'article',
    !/Annexe/.test(txt('#article-toc')));
  check('integration : les cases integrees sont en lecture seule', !!embeds[0].querySelector('li.task-item input[disabled]'));
  embeds[1].querySelector('.embed-source').dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
  await wait(500);
  check('integration : le titre du bloc ouvre la source', /Prérequis communs/.test(txt('#article-view h1')));
  win.openArticle(boucle.id);
  await wait(400);
  check('integration : une page qui s\'integre elle-meme ne boucle pas', /boucle/.test(txt('#article-body .embed-missing')));
  for (const a of [src, hote, boucle]) await apiW('/api/articles/' + a.id, { method: 'DELETE' });
  await win.eval('loadAll')();

  // --- Proprietes et vue tableau ---------------------------------------------------
  win.startArticleEdit(null);
  await wait(200);
  $('#f-titre').value = 'Serveur web';
  $('#btn-prop-add').dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
  $('#btn-prop-add').dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
  const pr = doc.querySelectorAll('#f-props .prop-row');
  pr[0].querySelector('.prop-key').value = 'Criticité'; pr[0].querySelector('.prop-val').value = 'Haute';
  pr[1].querySelector('.prop-key').value = 'Système'; pr[1].querySelector('.prop-val').value = 'Debian 12';
  await win.saveArticle(false);
  await wait(600);
  const srvA = win.eval('ARTICLES').find(a => a.titre === 'Serveur web');
  check('proprietes : saisies dans le formulaire et enregistrees',
    !!srvA && srvA.proprietes['Criticité'] === 'Haute' && srvA.proprietes['Système'] === 'Debian 12');
  check('proprietes : affichees en tete de page', /Criticité\s*Haute/.test(txt('#article-view .props-view')));
  const srvB = await mk({ titre: 'Serveur base', proprietes: { 'Criticité': 'Basse', 'Système': 'Rocky 9' } });
  await win.eval('loadAll')();
  win.selectCategory('__none__');
  await wait(200);
  if (!win.eval('listTable')) $('#btn-list-table').dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
  await wait(200);
  const entetes = [...doc.querySelectorAll('.table-props th')].map(th => th.textContent);
  check('vue tableau : une colonne par propriete', entetes.some(t => /Criticité/.test(t)) && entetes.some(t => /Système/.test(t)), entetes.join('|'));
  [...doc.querySelectorAll('.table-props th')].find(th => /Criticité/.test(th.textContent))
    .dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
  await wait(100);
  const premieres = () => [...doc.querySelectorAll('.table-props tbody tr[data-table-art] .cell-title')].map(td => td.textContent);
  check('vue tableau : tri par propriete (vides en bas)', premieres()[0] === 'Serveur base' && premieres()[1] === 'Serveur web', premieres().join('|'));
  $('#table-filter').value = 'debian';
  $('#table-filter').dispatchEvent(new win.Event('input', { bubbles: true }));
  await wait(100);
  check('vue tableau : filtre sur toutes les colonnes', premieres().length === 1 && premieres()[0] === 'Serveur web', premieres().join('|'));
  $('#table-filter').value = '';
  $('#table-filter').dispatchEvent(new win.Event('input', { bubbles: true }));
  doc.querySelector('.table-props tbody tr[data-table-art]').dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
  await wait(400);
  check('vue tableau : clic sur une ligne ouvre la page', estVisible(win, $('#article-view')));
  $('#btn-list-table').dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
  for (const a of [srvA, srvB]) await apiW('/api/articles/' + a.id, { method: 'DELETE' });
  await win.eval('loadAll')();

  // Assistant de premier lancement (setup.js) : la logique d'ouverture et de
  // validation est testee ici ; l'enregistrement reel (mode autonome) l'est
  // dans le navigateur et par tests/test-api.sh (POST /api/me/password).
  check('premier lancement : ferme hors mode autonome', !win.eval('setupShouldOpen()') && !$('#modal-setup').classList.contains('open'));
  win.eval("ME.authMode = 'standalone'; ME.defaultPassword = true;");
  check('premier lancement : prevu pour l\'admin autonome au mot de passe par defaut', !!win.eval('setupShouldOpen()'));
  win.eval('openSetupAssistant()');
  check('premier lancement : la fenetre s\'ouvre', $('#modal-setup').classList.contains('open'));
  $('#setup-pass').value = 'court'; $('#setup-confirm').value = 'court';
  $('#btn-setup-save').dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
  await wait(50);
  check('premier lancement : mot de passe trop court refuse', /8 caract/.test(txt('#setup-error')), txt('#setup-error'));
  $('#setup-pass').value = 'LongEtSur2026!'; $('#setup-confirm').value = 'Different2026!';
  $('#btn-setup-save').dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
  await wait(50);
  check('premier lancement : confirmation differente refusee', /correspondent pas/.test(txt('#setup-error')), txt('#setup-error'));
  $('#setup-pass').value = 'ChangeMoi123!'; $('#setup-confirm').value = 'ChangeMoi123!';
  $('#btn-setup-save').dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
  await wait(50);
  check('premier lancement : mot de passe par defaut refuse', /différent/.test(txt('#setup-error')), txt('#setup-error'));
  $('#btn-setup-later').dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
  check('premier lancement : Plus tard ferme la fenetre', !$('#modal-setup').classList.contains('open'));
  win.eval("ME.authMode = 'annuaire'; ME.defaultPassword = false;");

  // Texte sauvegardes a jour (ne mentionne plus "comptes")
  doc.querySelector('.tab-btn[data-tab="utilisateurs"]').dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
  await wait(500);
  check('sauvegardes : libelle a jour (mentionne versions, plus comptes)',
    /versions/.test(txt('#backup-info')) && !/comptes/.test(txt('#backup-info')), txt('#backup-info'));

  // --- modes d'ecriture (1.6) ---------------------------------------------------------
  const mdConv = win.htmlSourceToMarkdown(
    '<h2>Titre</h2><p>Voir [[ART-0001]] et [[Ma page|ici]] et ![[Schéma]]</p>' +
    '<ul><li>[x] fait</li><li>[ ] à faire</li></ul><p><a href="/api/attachments/a.pdf">plan.pdf</a></p>');
  check('conversion riche -> Markdown : titre remonte d\'un niveau', /^# Titre$/m.test(mdConv), mdConv);
  check('conversion riche -> Markdown : liens [[...]] et ![[...]] intacts',
    mdConv.includes('[[ART-0001]]') && mdConv.includes('[[Ma page|ici]]') && mdConv.includes('![[Schéma]]'), mdConv);
  check('conversion riche -> Markdown : cases a cocher', /^- \[x\] fait$/m.test(mdConv) && /^- \[ \] à faire$/m.test(mdConv), mdConv);
  check('conversion riche -> Markdown : PDF garde son apercu', mdConv.includes('![plan.pdf](/api/attachments/a.pdf)'), mdConv);

  win.goToTab('contenu');
  $('#btn-new').dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
  await wait(300);
  $('#f-contenu-md').value = '';
  $('#f-format').value = 'markdown';
  $('#f-format').dispatchEvent(new win.Event('change', { bubbles: true }));
  await wait(100);
  const zoneEcr = $('#f-contenu-md');
  const toucheMd = (key, opts) => zoneEcr.dispatchEvent(new win.KeyboardEvent('keydown',
    Object.assign({ key, bubbles: true, cancelable: true }, opts || {})));
  const ecrire = (v, pos) => { zoneEcr.value = v; zoneEcr.setSelectionRange(pos === undefined ? v.length : pos, pos === undefined ? v.length : pos); };
  ecrire('- premier');
  toucheMd('Enter');
  check('Markdown : Entree prolonge la liste a puces', zoneEcr.value === '- premier\n- ', JSON.stringify(zoneEcr.value));
  toucheMd('Enter');
  check('Markdown : Entree sur un element vide sort de la liste', zoneEcr.value === '- premier\n', JSON.stringify(zoneEcr.value));
  ecrire('1. un\n2. deux', 5);
  toucheMd('Enter');
  check('Markdown : liste numerotee prolongee et renumerotee', zoneEcr.value === '1. un\n2. \n3. deux', JSON.stringify(zoneEcr.value));
  ecrire('- [x] fait');
  toucheMd('Enter');
  check('Markdown : une tache prolongee repart non cochee', zoneEcr.value === '- [x] fait\n- [ ] ', JSON.stringify(zoneEcr.value));
  ecrire('```\n- dans le code');
  toucheMd('Enter');
  check('Markdown : rien dans un bloc de code', zoneEcr.value === '```\n- dans le code', JSON.stringify(zoneEcr.value));
  ecrire('- a\n- b');
  toucheMd('Tab');
  check('Markdown : Tab indente la ligne de liste', zoneEcr.value === '- a\n    - b', JSON.stringify(zoneEcr.value));
  toucheMd('Tab', { shiftKey: true });
  check('Markdown : Maj+Tab desindente', zoneEcr.value === '- a\n- b', JSON.stringify(zoneEcr.value));
  ecrire('mot important');
  zoneEcr.setSelectionRange(4, 13);
  toucheMd('b', { ctrlKey: true });
  check('Markdown : Ctrl+B met la selection en gras', zoneEcr.value === 'mot **important**', JSON.stringify(zoneEcr.value));
  toucheMd('b', { ctrlKey: true });
  check('Markdown : Ctrl+B a nouveau retire le gras', zoneEcr.value === 'mot important', JSON.stringify(zoneEcr.value));
  zoneEcr.setSelectionRange(0, 3);
  toucheMd('`');
  check('Markdown : ` entoure la selection', zoneEcr.value === '`mot` important', JSON.stringify(zoneEcr.value));

  // editeur riche : Markdown en ligne a la frappe
  $('#f-format').value = 'html';
  $('#f-contenu-md').value = '';
  $('#f-format').dispatchEvent(new win.Event('change', { bubbles: true }));
  await wait(100);
  win.BlockEditor.mount('');
  await wait(100);
  const blocRiche = doc.querySelector('#f-contenu .block .block-content');
  blocRiche.textContent = 'du **gras**';
  const rg = doc.createRange();
  rg.setStart(blocRiche.firstChild, blocRiche.firstChild.textContent.length);
  rg.collapse(true);
  win.getSelection().removeAllRanges();
  win.getSelection().addRange(rg);
  blocRiche.dispatchEvent(new win.InputEvent('input', { bubbles: true, inputType: 'insertText', data: '*' }));
  win.getSelection().removeAllRanges();
  check('riche : **gras** tape devient du gras', blocRiche.querySelector('strong') &&
    blocRiche.querySelector('strong').textContent === 'gras', blocRiche.innerHTML);
  check('riche : aucun caractere invisible enregistre', !/​/.test(win.BlockEditor.getHtml()), win.BlockEditor.getHtml());
  check('riche : detection du Markdown colle', win.looksLikeMarkdown('# Titre\n- un\n- deux') && !win.looksLikeMarkdown('une ligne'));

  console.log('\nResultat : ' + pass + ' reussis, ' + fail + ' echoues');
  if (erreurs.length) console.log('Messages captures : ' + erreurs.join(' | '));
  stop();
  process.exit(fail === 0 ? 0 : 1);
})().catch(e => { console.error('Erreur du test : ' + e.stack); process.exit(1); });
