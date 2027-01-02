// OSM-BDC - Tests de la synchronisation avec OSM Mobile : suivi des changements
// (lib/sync.js) et routes /api/device/* sur un serveur jetable.
'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const { ChangeTracker, DeviceStore } = require('../lib/sync');

const tmp = (n) => fs.mkdtempSync(path.join(os.tmpdir(), 'bdc-sync-' + n + '-'));

test('suivi : ajout, modification sans date, purge, champs recalculés ignorés', () => {
  const t = new ChangeTracker(path.join(tmp('suivi'), 'sync.json'));
  const state = { categories: [{ id: 1, name: 'A' }], articles: [{ id: 2, titre: 'x', contenuHtml: 'a' }], documents: [], templates: [] };
  t.scan(state);
  assert.equal(t.seq, 2);
  state.articles[0].contenuHtml = 'b';
  assert.equal(t.scan(state), false);
  state.articles[0].comments = [{ id: 3 }];
  t.scan(state);
  assert.deepEqual(t.changes(state, 2, 1e6).items.map(i => i.k + i.id), ['a2']);
  assert.equal('contenuHtml' in t.changes(state, 2, 1e6).items[0].data, false);
  state.articles = [];
  t.scan(state);
  assert.deepEqual(t.changes(state, 3, 1e6).items, [{ k: 'a', id: 2, s: 4, gone: true }]);
  assert.equal(t.changes(state, 0, 1e6).items.length, 1); // une lecture complete omet les suppressions
  const again = new ChangeTracker(t.file);
  assert.equal(again.scan(state), false); // conserve au redemarrage
  assert.equal(fs.statSync(t.file).mode & 0o777, 0o600);
});

test('suivi : lecture par pages', () => {
  const t = new ChangeTracker(path.join(tmp('pages'), 'sync.json'));
  const state = { categories: [], documents: [], templates: [], articles: [1, 2, 3, 4, 5].map(id => ({ id, contenu: 'x'.repeat(100) })) };
  t.scan(state);
  const seen = [];
  let since = 0; let out;
  do { out = t.changes(state, since, 150); seen.push(...out.items.map(i => i.id)); since = out.seq; } while (out.more);
  assert.deepEqual(seen, [1, 2, 3, 4, 5]);
});

test('connexion : code unique, périmé au bout de dix minutes, clé jamais conservée', () => {
  let now = Date.now();
  const f = path.join(tmp('app'), 'devices.json');
  const d = new DeviceStore(f, () => now);
  const old = d.newCode('admin').code;
  const code = d.newCode('admin').code;
  assert.equal(d.pair(old, 'x'), null); // remplace par le suivant
  const out = d.pair(code.toLowerCase().replace('-', ' '), 'Pixel <b>');
  assert.equal(out.device.name, 'Pixel b');
  assert.equal(d.pair(code, 'x'), null);
  assert.ok(!fs.readFileSync(f, 'utf8').includes(out.key));
  assert.equal(d.find(out.key).id, out.device.id);
  assert.equal(d.find('faux'), null);
  const late = d.newCode('admin').code;
  now += 11 * 60 * 1000;
  assert.equal(d.pair(late, 'x'), null);
});

test('routes /api/device', async (t) => {
  const data = tmp('api');
  const port = 3121;
  const base = 'http://127.0.0.1:' + port;
  const srv = spawn(process.execPath, ['server.js'], { cwd: path.join(__dirname, '..'), stdio: 'ignore', env: { ...process.env, PORT: port, OSM_DATA_DIR: data, OSM_STANDALONE: '1', SESSION_SECRET: 'test', TRUST_PROXY: '' } });
  t.after(() => { srv.kill(); fs.rmSync(data, { recursive: true, force: true }); });
  for (let i = 0; i < 60; i++) { try { await fetch(base + '/login.html'); break; } catch (e) { await new Promise(r => setTimeout(r, 100)); } }

  const login = await fetch(base + '/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'admin', password: 'ChangeMoi123!' }) });
  const cookie = login.headers.get('set-cookie').split(';')[0];
  const csrf = (await (await fetch(base + '/api/me', { headers: { cookie } })).json()).csrf;
  const web = async (method, url, body) => { const r = await fetch(base + url, { method, headers: { cookie, 'X-CSRF-Token': csrf, 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) }); return { status: r.status, ...(await r.json()) }; };
  let key = '';
  const dev = async (method, url, body) => {
    const raw = Buffer.isBuffer(body);
    const r = await fetch(base + '/api/device' + url, { method, headers: { Authorization: 'Bearer ' + key, 'Content-Type': raw ? 'application/octet-stream' : 'application/json' }, body: raw ? body : body && JSON.stringify(body) });
    return { http: r.status, ...(await r.json()) };
  };

  assert.equal((await dev('GET', '/hello')).http, 401);
  assert.equal((await dev('POST', '/pair', { code: 'AAAA-AAAA' })).http, 401);
  const { code } = await web('POST', '/api/devices/code');
  const paired = await dev('POST', '/pair', { code, name: 'Pixel' });
  key = paired.key;
  const hello = await dev('GET', '/hello');
  assert.equal(hello.tool, 'osm-bdc');
  // Une cle d'appareil n'ouvre pas les routes du web, et reciproquement.
  assert.equal((await fetch(base + '/api/articles', { headers: { Authorization: 'Bearer ' + key } })).status, 401);
  assert.equal((await fetch(base + '/api/device/hello', { headers: { cookie } })).status, 401);

  const cat = (await web('GET', '/api/summary')).categories[0];
  const page = await web('POST', '/api/articles', { titre: 'Accueil', format: 'markdown', contenu: 'Voir [[Serveur]]', categoryId: cat.id });
  let ch = await dev('GET', '/changes?since=0');
  const first = ch.items.find(i => i.k === 'a' && i.id === page.id);
  assert.equal(first.data.contenu, 'Voir [[Serveur]]');
  assert.equal('contenuHtml' in first.data, false);
  let { epoch, seq } = ch;
  const push = (...ops) => dev('POST', '/push', { epoch, ops });
  const next = async () => { ch = await dev('GET', '/changes?since=' + seq + '&epoch=' + epoch); seq = ch.seq; return ch.items; };

  await t.test('nouvelle page, numéro déjà pris, assainissement', async () => {
    const id = Date.now() + 1000;
    const r = (await push(
      { op: 'put', k: 'a', id, base: null, data: { ref: 'ART-0001', titre: 'Du téléphone', format: 'html', contenu: '<p onclick="x()">ok</p><script>1</script>', statut: 'publie', updatedAt: '2999-01-01T00:00:00.000Z' } },
      { op: 'put', k: 'a', id: id + 1, base: null, data: { ref: 'ART-0002', titre: 'Seconde', format: 'markdown', contenu: 'b' } })).results;
    assert.deepEqual(r.map(x => x.status), ['ok', 'ok']);
    assert.equal(new Set([page.ref, r[0].data.ref, r[1].data.ref]).size, 3);
    assert.equal(r[0].data.contenu, '<p>ok</p>');
    assert.ok(Date.parse(r[0].data.updatedAt) <= Date.now());
    // Reponse perdue puis envoi repete : rien n'est cree en double.
    const again = (await push({ op: 'put', k: 'a', id, base: null, data: r[0].data })).results[0];
    assert.equal(again.status, 'conflict');
    assert.deepEqual(again.data, r[0].data);
    assert.equal((await next()).length, 2);
  });

  await t.test('conflit, version archivée, renommage suivi', async () => {
    await web('POST', '/api/articles/' + page.id + '/executions', { etapes: ['un'] }); // ne change pas updatedAt
    const stale = (await push({ op: 'put', k: 'a', id: page.id, base: first.s, data: { ...first.data, contenu: 'autre' } })).results[0];
    assert.equal(stale.status, 'conflict');
    assert.equal(stale.data.executions.length, 1);
    const ok = (await push({ op: 'put', k: 'a', id: page.id, base: stale.s, data: { ...stale.data, contenu: 'Voir [[Serveur]] ici' } })).results[0];
    assert.equal(ok.status, 'ok');
    const rev = await (await fetch(base + '/api/device/articles/' + page.id + '/revisions', { headers: { Authorization: 'Bearer ' + key } })).json();
    assert.equal(rev[0].contenu, 'Voir [[Serveur]]');
    const srvPage = await web('POST', '/api/articles', { titre: 'Serveur', format: 'markdown', contenu: '' });
    const item = (await next()).find(i => i.id === srvPage.id);
    await push({ op: 'put', k: 'a', id: srvPage.id, base: item.s, data: { ...item.data, titre: 'Serveur web' } });
    assert.equal((await next()).find(i => i.id === page.id).data.contenu, 'Voir [[Serveur web]] ici');
  });

  await t.test('fichiers : envoi, lecture, retrait, noms refusés', async () => {
    const file = page.id + '-1-photo.png';
    assert.equal((await dev('PUT', '/files/attachments/' + file, Buffer.from('image'))).http, 200);
    assert.equal((await dev('PUT', '/files/attachments/' + file, Buffer.from('autre contenu'))).http, 409);
    assert.equal((await dev('PUT', '/files/attachments/..%2F..%2Fbdc.json', Buffer.from('x'))).http, 400);
    assert.equal((await dev('PUT', '/files/attachments/' + page.id + '-2-gros.png', Buffer.alloc(6 * 1024 * 1024))).http, 413);
    const cur = (await dev('GET', '/changes?since=0')).items.find(i => i.id === page.id);
    const r = (await push({ op: 'put', k: 'a', id: page.id, base: cur.s, data: { ...cur.data, attachments: [{ file, name: 'photo.png', size: 5 }, { file: '999-1-autre.png', name: 'x' }] } })).results[0];
    assert.deepEqual(r.data.attachments.map(x => x.file), [file]);
    const got = await fetch(base + '/api/device/files/attachments/' + file, { headers: { Authorization: 'Bearer ' + key } });
    assert.equal(await got.text(), 'image');
    await push({ op: 'put', k: 'a', id: page.id, base: r.s, data: { ...r.data, attachments: [] } });
    assert.equal(fs.existsSync(path.join(data, 'attachments', file)), false);
  });

  await t.test('document, corbeille puis suppression définitive', async () => {
    const id = Date.now() + 5000;
    await dev('PUT', '/files/documents/' + id + '-1-note.txt', Buffer.from('bonjour'));
    const made = (await push({ op: 'put', k: 'd', id, base: null, data: { ref: 'DOC-0001', name: 'note.txt', file: id + '-1-note.txt', size: 1 } })).results[0];
    assert.equal(made.data.size, 7);
    assert.equal((await push({ op: 'del', k: 'd', id, base: made.s })).results[0].status, 'refused'); // pas encore a la corbeille
    const bin = (await push({ op: 'put', k: 'd', id, base: made.s, data: { ...made.data, deleted: true } })).results[0];
    assert.equal(bin.data.deleted, true);
    assert.equal((await push({ op: 'del', k: 'd', id, base: bin.s })).results[0].gone, true);
    assert.equal(fs.existsSync(path.join(data, 'documents', id + '-1-note.txt')), false);
    assert.ok((await next()).some(i => i.id === id && i.gone));
    // Purge ici, modifie la-bas : la page revient avec son numero.
    const back = (await push({ op: 'put', k: 'd', id, base: bin.s, data: made.data })).results[0];
    assert.equal(back.data.ref, 'DOC-0001');
  });

  await t.test('catégories : restrictions gardées, boucle et suppression refusées', async () => {
    const list = (await dev('GET', '/changes?since=0')).items.filter(i => i.k === 'c');
    const c = list.find(i => i.id === cat.id);
    const loop = (await push({ op: 'put', k: 'c', id: c.id, base: c.s, data: { name: 'x', parentId: c.id } })).results[0];
    assert.equal(loop.status, 'refused');
    assert.equal(loop.data.name, c.data.name);
    assert.equal((await push({ op: 'del', k: 'c', id: c.id, base: c.s })).results[0].status, 'refused');
    const named = (await push({ op: 'put', k: 'c', id: c.id, base: c.s, data: { name: 'Nouveau', parentId: null, groupIds: [1] } })).results[0];
    assert.deepEqual(named.data.groupIds, []);
  });

  await t.test('restauration : nouvel état signalé, puis révocation', async () => {
    const b = await web('POST', '/api/backups');
    await web('POST', '/api/backups/restore', { file: b.file });
    assert.equal((await push()).http, 409);
    const all = await dev('GET', '/changes?since=' + seq + '&epoch=' + epoch);
    assert.equal(all.reset, true);
    assert.ok(all.items.length > 5 && all.epoch !== epoch);
    await web('DELETE', '/api/devices/' + paired.id);
    assert.equal((await dev('GET', '/hello')).http, 401);
  });
});
