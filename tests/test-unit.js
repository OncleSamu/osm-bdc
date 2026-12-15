// OSM-BDC - Tests unitaires des modules metiers (lib/text, lib/files, lib/migrations, lib/print)
// Execution : node --test tests/test-unit.js (aucune dependance externe, runner natif Node >= 18).

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const text = require('../lib/text');
const files = require('../lib/files');
const migrations = require('../lib/migrations');
const print = require('../lib/print');

// --- lib/text.js --------------------------------------------------------------

test('escHtml échappe les caractères HTML spéciaux', () => {
  assert.equal(text.escHtml('<script>"a&b"</script>'), '&lt;script&gt;&quot;a&amp;b&quot;&lt;/script&gt;');
  assert.equal(text.escHtml(null), '');
  assert.equal(text.escHtml(undefined), '');
});

test('todayIsoLocal retourne une date AAAA-MM-JJ en heure locale', () => {
  const d = new Date(2026, 2, 7, 15, 30, 0); // 7 mars 2026
  assert.equal(text.todayIsoLocal(d), '2026-03-07');
  assert.match(text.todayIsoLocal(), /^\d{4}-\d{2}-\d{2}$/);
});

test('stripHtml retire les balises et compresse les espaces', () => {
  assert.equal(text.stripHtml('<p>Bonjour <b>le</b>\n  monde</p>'), 'Bonjour le monde');
  assert.equal(text.stripHtml(''), '');
});

test('foldAccents et foldWithMap plient les diacritiques avec correspondance exacte', () => {
  assert.equal(text.foldAccents('Sécurité RÉSEAU — été'), 'securite reseau — ete');
  const { folded, map } = text.foldWithMap('Été chaud');
  assert.equal(folded, 'ete chaud');
  assert.equal(map.length, folded.length);
  assert.equal(map[0], 0);
  assert.equal(map[4], 4);
});

test('extractSnippet centre l extrait sans sensibilité aux accents', () => {
  const corpus = 'Introduction générale. ' + 'x '.repeat(80) + 'Procédure de sécurité réseau critique. Fin.';
  const snip = text.extractSnippet(corpus, 'securite reseau', 60);
  assert.ok(snip.includes('sécurité réseau'), 'extrait attendu autour du terme accentué : ' + snip);
  assert.ok(snip.startsWith('...'), 'ellipse de début attendue');
});

test('parseQuery gère expressions exactes, exclusions et pliage des accents', () => {
  const q = text.parseQuery('"plan de reprise" Sécurité -obsolète -"hors périmètre"');
  assert.deepEqual(q.expressions, ['plan de reprise']);
  assert.deepEqual(q.requisFold, ['plan de reprise', 'securite']);
  assert.deepEqual(q.exclusFold, ['hors perimetre', 'obsolete']);
  assert.equal(q.principal, 'plan de reprise');
});

test('linkInternalRefs transforme [[ART-...]] et [[DOC-...]] hors <pre>/<code>', () => {
  const html = '<p>Voir [[ART-0007]], [[DOC-0012|Guide PDF]] et <code>[[ART-9999]]</code></p>' +
    '<pre>Exemple [[DOC-0001]]</pre>';
  const out = text.linkInternalRefs(html);
  assert.ok(out.includes('<a href="#ART-0007">ART-0007</a>'));
  assert.ok(out.includes('<a href="#DOC-0012">Guide PDF</a>'));
  assert.ok(out.includes('<code>[[ART-9999]]</code>'));
  assert.ok(out.includes('<pre>Exemple [[DOC-0001]]</pre>'));
});

test('refsCitedBy dédoublonne les références ART et DOC en majuscules', () => {
  const refs = text.refsCitedBy({
    contenu: 'Cf [[art-0001]], [[ART-0001|bis]] et [[doc-0004|Annexe]].'
  });
  assert.deepEqual(refs, ['ART-0001', 'DOC-0004']);
});

test('linkInternalRefs rend [[Nom de la page]] en lien #page/ et laisse les references telles quelles', () => {
  const html = text.linkInternalRefs('<p>Voir [[L&#39;accueil &amp; co|ici]], [[Note]] et [[ART-0001]]</p><code>[[pas moi]]</code>');
  assert.match(html, /<a href="#page\/L'accueil%20%26%20co">ici<\/a>/);
  assert.match(html, /<a href="#page\/Note">Note<\/a>/);
  assert.match(html, /<a href="#ART-0001">ART-0001<\/a>/);
  assert.match(html, /<code>\[\[pas moi\]\]<\/code>/);
});

test('linkInternalRefs rend ![[...]] en lien #embed/ (titre, section, reference, legende)', () => {
  const html = text.linkInternalRefs('<p>![[Politique#Règles]]</p><p>![[ART-0002|légende]]</p>');
  assert.match(html, /<a href="#embed\/Politique%23R%C3%A8gles">Politique#Règles<\/a>/);
  assert.match(html, /<a href="#embed\/ART-0002">légende<\/a>/);
  assert.deepEqual(text.titlesCitedBy({ contenu: '![[Politique]]' }), ['politique']);
});

test('titlesCitedBy normalise les titres cites (accents, casse, espaces) et ignore les references', () => {
  assert.deepEqual(text.titlesCitedBy({ contenu: 'a [[Été  Chaud]] [[ART-0001]] [[B|libellé]]' }), ['ete chaud', 'b']);
  assert.equal(text.normTitle('  L&#39;Été   Chaud '), "l'ete chaud");
});

test('renameWikiLinks suit un renommage sans toucher aux autres liens', () => {
  const r = text.renameWikiLinks('x [[été chaud]] [[Ete Chaud|lib]] [[autre]] [[ART-0001]]', 'Été chaud', 'Hiver', 'markdown');
  assert.equal(r.n, 2);
  assert.equal(r.contenu, 'x [[Hiver]] [[Hiver|lib]] [[autre]] [[ART-0001]]');
  const h = text.renameWikiLinks('<p>[[Vieux]]</p>', 'Vieux', "L'outil <neuf>", 'html');
  assert.equal(h.contenu, '<p>[[L&#39;outil &lt;neuf&gt;]]</p>');
});

test('sanitizeCommentText retire les chevrons, normalise CRLF et borne à COMMENT_MAX_LENGTH', () => {
  assert.equal(text.sanitizeCommentText('  <b>Salut</b>\r\nLigne 2  '), 'bSalut/b\nLigne 2');
  const longText = 'a'.repeat(text.COMMENT_MAX_LENGTH + 500);
  assert.equal(text.sanitizeCommentText(longText).length, text.COMMENT_MAX_LENGTH);
});

// --- lib/files.js -------------------------------------------------------------

test('fileKind interdit strictement les types actifs (NEVER_INLINE) en affichage en ligne', () => {
  for (const name of ['payload.svg', 'page.html', 'doc.htm', 'feed.xml', 'app.js', 'mail.mhtml', 'style.xsl']) {
    const k = files.fileKind(name);
    assert.equal(k.inline, false, name + ' ne doit jamais être inline');
    assert.equal(k.mime, 'application/octet-stream');
    assert.equal(k.vue, 'telechargement');
  }
});

test('fileKind autorise les types sûrs (PDF, image, texte, vidéo, audio) et bloque les inconnus', () => {
  assert.deepEqual(files.fileKind('rapport.PDF'), { ext: '.pdf', mime: 'application/pdf', vue: 'pdf', inline: true });
  assert.deepEqual(files.fileKind('schema.png'), { ext: '.png', mime: 'image/png', vue: 'image', inline: true });
  assert.deepEqual(files.fileKind('notes.txt'), { ext: '.txt', mime: 'text/plain; charset=utf-8', vue: 'texte', inline: true });
  assert.equal(files.fileKind('archive.zip').inline, false);
});

test('writeBinaryAtomic et copyDirInto copient sans détruire les fichiers préexistants', () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'osm-bdc-unit-'));
  try {
    const src = path.join(base, 'src');
    const dst = path.join(base, 'dst');
    fs.mkdirSync(src, { recursive: true });
    fs.mkdirSync(dst, { recursive: true });

    const binPath = path.join(src, 'a.bin');
    files.writeBinaryAtomic(binPath, Buffer.from([1, 2, 3, 4]));
    assert.equal(fs.existsSync(binPath + '.tmp'), false);
    assert.deepEqual(fs.readFileSync(binPath), Buffer.from([1, 2, 3, 4]));

    fs.writeFileSync(path.join(dst, 'existant.txt'), 'conserver');
    files.copyDirInto(src, dst, true);
    assert.equal(fs.readFileSync(path.join(dst, 'existant.txt'), 'utf8'), 'conserver');
    assert.deepEqual(fs.readFileSync(path.join(dst, 'a.bin')), Buffer.from([1, 2, 3, 4]));
    // Lien dur attendu sur un même système de fichiers Linux
    assert.equal(fs.statSync(binPath).ino, fs.statSync(path.join(dst, 'a.bin')).ino);
  } finally {
    fs.rmSync(base, { recursive: true, force: true });
  }
});

// --- lib/migrations.js --------------------------------------------------------

test('defaultTemplates fournit les 6 modèles attendus', () => {
  const tpls = migrations.defaultTemplates();
  assert.equal(tpls.length, 6);
  assert.ok(tpls.every(t => t.id && t.nom && t.format === 'markdown' && t.contenu.length > 0));
});

test('migrateStateObject migre proprement un état v1 jusqu à SCHEMA_VERSION (v4)', () => {
  let seq = 100;
  const logs = [];
  const stateV1 = {
    meta: { title: 'Test', counter: 2, categories: ['Réseau'] },
    articles: [
      { id: 1, ref: 'ART-0001', titre: 'A', categorie: 'Réseau', contenu: '<p>Un</p>' },
      { id: 2, ref: 'ART-0002', titre: 'B', categorie: 'Sécurité', contenu: '<p>Deux</p>' }
    ]
  };
  const histV1 = [{ articleId: 1, action: 'creation' }];

  migrations.migrateStateObject(stateV1, histV1, () => ++seq, (m) => logs.push(m));

  assert.equal(stateV1.meta.version, migrations.SCHEMA_VERSION);
  assert.equal(stateV1.meta.counterArt, 2);
  assert.equal(stateV1.meta.counterDoc, 0);
  assert.equal(stateV1.categories.length, 2);
  assert.equal(stateV1.articles[0].format, 'html');
  assert.equal(stateV1.articles[0].deleted, false);
  assert.equal(stateV1.articles[0].categorie, undefined);
  assert.ok(typeof stateV1.articles[0].categoryId === 'number');
  assert.equal(stateV1.templates.length, 6);
  assert.equal(histV1[0].itemId, 1);
  assert.equal(histV1[0].articleId, undefined);
  assert.equal(logs.length, 3);
});

test('migrateStateObject laisse un état déjà en v4 intact', () => {
  const logs = [];
  const stateV4 = {
    meta: { version: 4, counterArt: 1, counterDoc: 0, counterTpl: 1 },
    categories: [],
    articles: [],
    documents: [],
    templates: [{ id: 1, nom: 'Perso', description: '', format: 'markdown', contenu: 'x' }]
  };
  migrations.migrateStateObject(stateV4, [], () => 1, (m) => logs.push(m));
  assert.equal(logs.length, 0);
  assert.equal(stateV4.templates.length, 1);
  assert.equal(stateV4.templates[0].nom, 'Perso');
});

// --- lib/print.js -------------------------------------------------------------

test('resolvePrintLinks remplace les références accessibles, préserve les libellés personnalisés et ancre les liens intra-branche', () => {
  const titleByRef = new Map([
    ['ART-0001', 'Guide <réseau>'],
    ['DOC-0002', 'Plan.pdf']
  ]);
  const branchIdByRef = new Map([['ART-0001', 42]]);
  const html = '<p><a href="#ART-0001">ART-0001</a> ' +
    '<a href="#ART-0001">Voir le guide</a> ' +
    '<a href="#DOC-0002">DOC-0002</a> ' +
    '<a href="#ART-9999">ART-9999</a></p>';

  const out = print.resolvePrintLinks(html, titleByRef, branchIdByRef);
  assert.ok(out.includes('<a href="#art-42">Guide &lt;réseau&gt;</a>'));
  assert.ok(out.includes('<a href="#art-42">Voir le guide</a>'));
  assert.ok(out.includes('<a href="#DOC-0002">Plan.pdf</a>'));
  assert.ok(out.includes('<a href="#ART-9999">ART-9999</a>'));
});

test('printableHtml et branchPrintableHtml respectent autoPrint et échappent les métadonnées', () => {
  const art = {
    id: 10, ref: 'ART-0010', titre: 'Procédure <test>', statut: 'publie',
    categoryId: 5, tags: ['sécurité'],
    contenuHtml: '<p>Lien <a href="#ART-0010">ART-0010</a></p>',
    createdAt: '2026-01-01T10:00:00.000Z', createdBy: 'Admin',
    updatedAt: '2026-01-02T10:00:00.000Z', updatedBy: 'Admin'
  };
  const titles = new Map([['ART-0010', 'Procédure <test>']]);

  const singleNoPrint = print.printableHtml(art, 'Infra', { autoPrint: false, appTitle: 'BDC Test', titleByRef: titles });
  assert.ok(singleNoPrint.includes('Procédure &lt;test&gt;'));
  assert.ok(singleNoPrint.includes('BDC Test'));
  assert.equal(singleNoPrint.includes('window.print'), false);

  const branchAuto = print.branchPrintableHtml(
    { id: 5, name: 'Infra' },
    'Infra',
    [art],
    { autoPrint: true, appTitle: 'BDC Test', titleByRef: titles, pathOf: () => 'Infra' }
  );
  assert.ok(branchAuto.includes('Table des matières'));
  assert.ok(branchAuto.includes('href="#art-10"'));
  assert.ok(branchAuto.includes('window.print'));
});

// --- lib/users.js (mode autonome sans OSM-ANNUAIRE) ---------------------------

const { createLocalUsersStore } = require('../lib/users');
const { verifyPassword } = require('../lib/common/auth');

test('createLocalUsersStore crée admin par défaut, gère CRUD, mot de passe et garde-fou S8', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'osm-bdc-users-'));
  const file = path.join(dir, 'users.json');
  try {
    const store = createLocalUsersStore(file, 'ChangeMoi123!');
    const admin = store.find('admin');
    assert.ok(admin && admin.role === 'admin');
    assert.equal(verifyPassword('ChangeMoi123!', admin.hash), true);

    // Garde-fou S8 : impossible de retrograder ou supprimer le dernier admin
    assert.equal(store.update('admin', { role: 'redacteur' }).status, 400);
    assert.equal(store.remove('admin', 'autre').status, 400);

    // Creation d'un redacteur + mot de passe trop court refuse
    assert.equal(store.create({ username: 'alice', displayName: 'Alice', role: 'redacteur', password: '123' }).status, 400);
    const created = store.create({ username: 'alice', displayName: 'Alice', role: 'redacteur', password: 'Password123!' });
    assert.equal(created.user.username, 'alice');
    assert.equal(store.create({ username: 'alice', displayName: 'Dup', role: 'lecture', password: 'Password123!' }).status, 409);

    // Changement de mot de passe personnel
    assert.equal(store.changeOwnPassword('alice', 'mauvais', 'NouveauPass123!').status, 400);
    assert.equal(store.changeOwnPassword('alice', 'Password123!', 'NouveauPass123!').ok, true);
    assert.equal(verifyPassword('NouveauPass123!', store.find('alice').hash), true);

    // Roster sans hachage + suppression
    assert.equal(store.roster().every(u => u.hash === undefined), true);
    assert.equal(store.remove('alice', 'alice').status, 400);
    assert.equal(store.remove('alice', 'admin').ok, true);
    assert.equal(store.find('alice'), null);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

