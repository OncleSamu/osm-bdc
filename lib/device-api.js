// OSM-BDC - Routes de synchronisation utilisees par OSM Mobile (/api/device/*).
// Authentification par cle d'appareil (Authorization: Bearer), jamais par
// cookie : ces routes sont donc hors de portee d'une attaque CSRF et se montent
// avant le middleware de session. Le compte qui a connecte le telephone doit
// rester administrateur, verifie a chaque requete : le telephone recoit toute la
// base, branches restreintes et corbeille comprises.
//
// Ecriture : chaque element porte le numero de changement (`base`) que le
// telephone connaissait. S'il a bouge depuis, rien n'est ecrit et la version du
// serveur est renvoyee ; c'est le telephone, qui a garde la version commune, qui
// fusionne puis renvoie. Un envoi repete apres une coupure est donc sans effet.

'use strict';

const fs = require('fs');
const path = require('path');
const { LISTS, outgoing } = require('./sync');

const PROTOCOL = 1;
const PAGE_BYTES = 4 * 1024 * 1024;
const OPS_MAX = 500;
const SAFE_FILE_RE = /^[\w-][\w.-]{0,199}$/;
const REF_AHEAD_MAX = 10000;

const isId = (n) => Number.isSafeInteger(n) && n > 0;
const iso = (s) => (typeof s === 'string' && /^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/.test(s) && !isNaN(Date.parse(s)) ? s : null);
const plain = (s, n) => String(s == null ? '' : s).replace(/[<>]/g, '').trim().slice(0, n);
const objects = (l) => (Array.isArray(l) ? l.filter(x => x && typeof x === 'object' && !Array.isArray(x)) : []);

/** Date donnee par le telephone, jamais dans le futur (horloge mal reglee). */
function when(s) {
  const now = new Date().toISOString();
  const d = iso(s);
  return d && Date.parse(d) <= Date.parse(now) ? d : now;
}

function cleanComments(list, username) {
  return objects(list).filter(c => isId(c.id)).slice(0, 1000).map(c => ({
    id: c.id, username: plain(c.username, 100) || username, by: plain(c.by, 100) || username, at: when(c.at), texte: plain(c.texte, 2000)
  })).filter(c => c.texte);
}

function cleanExecutions(list, username, keep) {
  return objects(list).filter(e => isId(e.id)).slice(-keep).map(e => {
    const fini = iso(e.finishedAt);
    const out = {
      id: e.id, username: plain(e.username, 100) || username, by: plain(e.by, 100) || username, startedAt: when(e.startedAt),
      finishedAt: fini ? when(fini) : null,
      statut: fini ? (e.statut === 'abandonnee' ? 'abandonnee' : 'terminee') : 'en_cours',
      etapes: objects(e.etapes).slice(0, 200).map(s => ({
        texte: plain(s.texte, 300), fait: !!s.fait, par: s.fait ? plain(s.par, 100) || null : null, at: s.fait ? iso(s.at) : null, note: plain(s.note, 500)
      }))
    };
    if (e.closedBy) out.closedBy = plain(e.closedBy, 100);
    return out;
  });
}

function mountDeviceApi(app, ctx) {
  const { tracker, devices, limiter, clientIp, utilisateurAnnuaire, addHistory } = ctx;
  let scanned = -1;
  function scan(force) {
    if (!force && scanned === ctx.version()) return;
    tracker.scan(ctx.state());
    scanned = ctx.version();
  }

  // --- Connexion d'un telephone ------------------------------------------------
  app.post('/api/device/pair', (req, res) => {
    const ip = 'device:' + clientIp(req);
    if (limiter.isLocked(ip)) return res.status(429).json({ error: 'Trop de tentatives. Réessayez dans 15 minutes.' });
    const out = devices.pair((req.body || {}).code, (req.body || {}).name);
    if (!out) {
      limiter.registerFailure(ip);
      return res.status(401).json({ error: 'Code inconnu ou expiré. Demandez un nouveau code dans OSM-BDC.' });
    }
    limiter.clear(ip);
    addHistory(out.device.username, 'appareil_connexion', null, out.device.name, { adminOnly: true });
    res.json({ key: out.key, id: out.device.id });
  });

  function requireDevice(req, res, next) {
    const m = /^Bearer ([\w-]{20,200})$/.exec(req.get('Authorization') || '');
    const device = m && devices.find(m[1]);
    if (!device) return res.status(401).json({ error: 'Ce téléphone n’est plus connecté à OSM-BDC.' });
    const user = utilisateurAnnuaire(device.username);
    if (!user || user.role !== 'admin') {
      return res.status(403).json({ error: 'Le compte qui a connecté ce téléphone n’est plus administrateur.' });
    }
    devices.seen(device);
    req.device = device;
    req.deviceUser = { username: user.username, displayName: user.displayName, role: user.role };
    next();
  }

  app.get('/api/device/hello', requireDevice, (req, res) => {
    scan();
    const s = ctx.state();
    res.json({
      tool: 'osm-bdc', protocol: PROTOCOL, epoch: tracker.epoch, seq: tracker.seq, title: s.meta.title || 'OSM-BDC',
      articles: s.articles.filter(a => !a.deleted).length, documents: s.documents.filter(d => !d.deleted).length
    });
  });

  // --- Lecture ------------------------------------------------------------------
  app.get('/api/device/changes', requireDevice, (req, res) => {
    scan();
    let since = parseInt(req.query.since, 10);
    if (!Number.isFinite(since) || since < 0) since = 0;
    // Etat remplace, ou serveur revenu en arriere : tout est a relire.
    const reset = since > 0 && (req.query.epoch !== tracker.epoch || since > tracker.seq);
    const out = tracker.changes(ctx.state(), reset ? 0 : since, PAGE_BYTES);
    const meta = ctx.state().meta;
    res.json({
      protocol: PROTOCOL, epoch: tracker.epoch, reset, ...out,
      meta: { title: meta.title || 'OSM-BDC', counterArt: meta.counterArt || 0, counterDoc: meta.counterDoc || 0, counterTpl: meta.counterTpl || 0 }
    });
  });

  app.get('/api/device/articles/:id/revisions', requireDevice, (req, res) => {
    const id = parseInt(req.params.id, 10);
    if (!ctx.state().articles.some(a => a.id === id)) return res.status(404).json({ error: 'Article introuvable' });
    res.json(ctx.readRevisions(id).map(r => ({ rev: r.rev, at: r.at, format: r.format, contenu: r.contenu })));
  });

  // --- Fichiers -----------------------------------------------------------------
  /** Chemin sur le disque, ou null. Seuls des noms simples sont acceptes [S11]. */
  function target(req) {
    const name = path.basename(String(req.params.file || ''));
    if (name !== req.params.file || !SAFE_FILE_RE.test(name) || name.endsWith('.tmp')) return null;
    const dir = ctx.dirs[req.params.folder];
    return dir ? path.join(dir, name) : null;
  }

  app.get('/api/device/files/:folder(attachments|documents|doctext)/:file', requireDevice, (req, res) => {
    const full = target(req);
    if (!full || !fs.existsSync(full)) return res.status(404).json({ error: 'Fichier introuvable' });
    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader('Content-Disposition', 'attachment');
    res.sendFile(full, { dotfiles: 'allow' }, err => { if (err && !res.headersSent) res.status(404).end(); });
  });

  // Le fichier arrive avant la fiche qui le cite. Il n'en remplace jamais un autre.
  app.put('/api/device/files/:folder(attachments|documents)/:file', requireDevice, async (req, res) => {
    const full = target(req);
    if (!full || !/^\d+-/.test(req.params.file)) return res.status(400).json({ error: 'Nom de fichier invalide' });
    const tmp = ctx.tmpPath('appareil');
    try {
      const size = await ctx.receiveToFile(req, tmp, ctx.maxSize[req.params.folder]);
      if (!size) return res.status(400).json({ error: 'Fichier vide' });
      if (fs.existsSync(full)) {
        return fs.statSync(full).size === size ? res.json({ ok: true }) : res.status(409).json({ error: 'Un autre fichier porte déjà ce nom' });
      }
      fs.renameSync(tmp, full);
      res.json({ ok: true });
    } catch (e) {
      // Lit la fin de l'envoi sans l'ecrire, sinon la reponse se perd avec la connexion.
      req.removeAllListeners('data');
      req.resume();
      if (!res.headersSent) res.status(e.status || 400).json({ error: e.status === 413 ? 'Fichier trop volumineux' : 'Envoi interrompu' });
    } finally { fs.unlink(tmp, () => {}); }
  });

  // --- Ecriture -----------------------------------------------------------------

  /**
   * Numero de page : celui du telephone s'il est encore libre, sinon le suivant.
   * Un numero deja distribue (<= start) ne sert pas a une autre page ; une page
   * purgee ici mais gardee par le telephone reprend en revanche le sien.
   */
  function pickRef(prefix, counter, list, wanted, start, back) {
    const meta = ctx.state().meta;
    const m = new RegExp('^' + prefix + '-(\\d{1,9})$').exec(String(wanted || ''));
    const n = m ? parseInt(m[1], 10) : 0;
    const ref = (x) => prefix + '-' + String(x).padStart(4, '0');
    if ((n > start || (back && n > 0)) && n <= start + REF_AHEAD_MAX && !list.some(x => x.ref === ref(n))) {
      meta[counter] = Math.max(meta[counter] || 0, n);
      return ref(n);
    }
    meta[counter] = (meta[counter] || 0) + 1;
    return ref(meta[counter]);
  }

  /** Corbeille : rend true si l'etat a change. */
  function applyTrash(item, data, who) {
    const on = !!data.deleted;
    if (!!item.deleted === on) return false;
    item.deleted = on;
    item.deletedAt = on ? when(data.deletedAt) : null;
    item.deletedBy = on ? plain(data.deletedBy, 100) || who : null;
    return true;
  }

  const unlink = (folder, file) => { try { fs.unlinkSync(path.join(ctx.dirs[folder], path.basename(file))); } catch (e) { /* deja absent */ } };

  function putArticle(req, old, data, start, back) {
    const state = ctx.state();
    const user = req.deviceUser;
    const who = user.displayName || user.username;
    const a = old || {
      id: data.id, ref: pickRef('ART', 'counterArt', state.articles, data.ref, start.art, back),
      createdAt: when(data.createdAt), createdBy: plain(data.createdBy, 100) || who,
      attachments: [], deleted: false, deletedAt: null, deletedBy: null
    };
    const before = { id: a.id, titre: a.titre, format: a.format, contenu: a.contenu, contenuHtml: a.contenuHtml };
    const body = {};
    for (const k of ['titre', 'tags', 'statut', 'epingle', 'responsable', 'proprietes', 'categoryId', 'dateRevue']) body[k] = data[k] === undefined ? null : data[k];
    if (!old || data.format !== old.format || data.contenu !== old.contenu) { body.format = data.format; body.contenu = data.contenu; }
    ctx.applyArticleFields({ session: { user } }, a, body, !old);
    a.updatedAt = when(data.updatedAt);
    a.updatedBy = plain(data.updatedBy, 100) || who;
    const comments = cleanComments(data.comments, user.username);
    if (comments.length || a.comments) a.comments = comments;
    const runs = cleanExecutions(data.executions, user.username, ctx.executionsKeep);
    if (runs.length || a.executions) a.executions = runs;
    const had = a.attachments || [];
    a.attachments = objects(data.attachments).filter(x => SAFE_FILE_RE.test(String(x.file)) &&
      (had.some(h => h.file === x.file) || String(x.file).startsWith(a.id + '-'))).slice(0, 500).map(x => had.find(h => h.file === x.file) || {
      file: x.file, name: plain(x.name, 200) || x.file, size: Number(x.size) || 0, by: plain(x.by, 100) || who, at: when(x.at)
    });
    had.filter(h => !a.attachments.some(x => x.file === h.file)).forEach(h => unlink('attachments', h.file));
    const trashed = applyTrash(a, data, who);
    if (!old) state.articles.push(a);
    else if (before.contenu !== a.contenu || before.titre !== a.titre) {
      ctx.pushRevision(before, a.updatedBy);
      ctx.renameLinks(a, before.titre);
    }
    addHistory(user.username, !old ? 'creation' : trashed ? (a.deleted ? 'mise_corbeille' : 'restauration') : 'modification', a, 'Depuis « ' + req.device.name + ' »');
    return a;
  }

  function putDocument(req, old, data, start, back) {
    const state = ctx.state();
    const user = req.deviceUser;
    const who = user.displayName || user.username;
    const file = String(data.file || '');
    if (!old && !(SAFE_FILE_RE.test(file) && file.startsWith(data.id + '-'))) return null;
    const d = old || {
      id: data.id, ref: pickRef('DOC', 'counterDoc', state.documents, data.ref, start.doc, back), name: '', file, size: 0, categoryId: null,
      description: '', tags: [], by: plain(data.by, 100) || who, at: when(data.at), deleted: false, deletedAt: null, deletedBy: null, texteExtrait: false
    };
    d.name = plain(data.name, 200) || d.name || file;
    d.description = String(data.description || '').slice(0, 1000);
    d.tags = (Array.isArray(data.tags) ? data.tags : []).map(t => String(t).trim().slice(0, 50)).filter(Boolean).slice(0, 20);
    const cid = data.categoryId == null ? null : Number(data.categoryId);
    if (cid === null || state.categories.some(c => c.id === cid)) d.categoryId = cid;
    d.updatedAt = when(data.updatedAt);
    d.updatedBy = plain(data.updatedBy, 100) || who;
    const trashed = applyTrash(d, data, who);
    if (!old) {
      try { d.size = fs.statSync(path.join(ctx.dirs.documents, d.file)).size; } catch (e) { d.size = Number(data.size) || 0; }
      state.documents.push(d);
    }
    addHistory(user.username, !old ? 'doc_ajout' : trashed ? (d.deleted ? 'doc_mise_corbeille' : 'doc_restauration') : 'doc_modification', d, 'Depuis « ' + req.device.name + ' »');
    return d;
  }

  function putCategory(req, old, data) {
    const state = ctx.state();
    const name = String(data.name || '').trim().slice(0, 100);
    const parentId = data.parentId == null ? null : Number(data.parentId);
    const parent = (id) => state.categories.find(c => c.id === id);
    if (!name || (parentId !== null && !parent(parentId))) return null;
    for (let p = parentId, n = 0; p !== null && p !== undefined; p = (parent(p) || {}).parentId, n++) if (p === data.id || n > 50) return null;
    // Les restrictions d'acces ne se reglent que sur le web.
    const c = old || { id: data.id, name, parentId, groupIds: [] };
    c.name = name; c.parentId = parentId;
    if (!old) state.categories.push(c);
    addHistory(req.deviceUser.username, old ? 'categorie_modification' : 'categorie_creation', null, name, { categoryId: c.id });
    return c;
  }

  function putTemplate(req, old, data) {
    const state = ctx.state();
    const nom = String(data.nom || '').trim().slice(0, 120);
    if (!nom) return null;
    const format = data.format === 'html' ? 'html' : 'markdown';
    const contenu = String(data.contenu || '').slice(0, 200000);
    const t = old || { id: data.id };
    Object.assign(t, { nom, description: String(data.description || '').slice(0, 300), format, contenu: format === 'html' ? ctx.sanitizeHtml(contenu) : contenu });
    state.templates = state.templates || [];
    if (!old) state.templates.push(t);
    state.meta.counterTpl = Math.max(state.meta.counterTpl || 0, t.id);
    addHistory(req.deviceUser.username, old ? 'modele_modification' : 'modele_creation', null, nom);
    return t;
  }

  /** Suppression definitive. Rend false si elle n'est pas permise. */
  function remove(req, k, item) {
    const state = ctx.state();
    const user = req.deviceUser.username;
    if (k === 'a') { if (!item.deleted) return false; ctx.purgeArticle(item); addHistory(user, 'purge', item); }
    else if (k === 'd') { if (!item.deleted) return false; ctx.purgeDocument(item); addHistory(user, 'doc_purge', item); }
    else if (k === 'c') {
      if (state.categories.some(c => c.parentId === item.id) || state.articles.some(a => a.categoryId === item.id) || state.documents.some(d => d.categoryId === item.id)) return false;
      state.categories = state.categories.filter(c => c !== item);
      addHistory(user, 'categorie_suppression', null, item.name);
    } else { state.templates = state.templates.filter(t => t !== item); addHistory(user, 'modele_suppression', null, item.nom); }
    return true;
  }

  app.post('/api/device/push', requireDevice, (req, res) => {
    const { epoch, ops } = req.body || {};
    if (!Array.isArray(ops) || ops.length > OPS_MAX) return res.status(400).json({ error: 'Envoi invalide' });
    scan();
    if (epoch !== tracker.epoch) return res.status(409).json({ error: 'La base a été remplacée sur le serveur.', reset: true });
    const state = ctx.state();
    const start = { art: state.meta.counterArt || 0, doc: state.meta.counterDoc || 0 };
    const put = { a: putArticle, d: putDocument, c: putCategory, t: putTemplate };
    const newDocs = [];
    // Resultats : l'element tel qu'enregistre est lu a la fin, quand tous les numeros sont connus.
    const results = ops.map(op => {
      const k = op && op.k;
      const head = { k, id: op && op.id };
      if (!LISTS[k] || !isId(op.id)) return { ...head, status: 'refused' };
      let old = (state[LISTS[k]] || []).find(x => x.id === op.id);
      const known = tracker.seqOf(k + op.id);
      if (op.op === 'del') {
        if (!old) return { ...head, status: 'ok', gone: true };
        if (op.base !== known) return { ...head, status: 'conflict' };
        return remove(req, k, old) ? { ...head, status: 'ok', gone: true } : { ...head, status: 'refused' };
      }
      if (op.op !== 'put' || !op.data || typeof op.data !== 'object') return { ...head, status: 'refused' };
      // Purge entre-temps : le telephone a modifie l'element, il est garde.
      if (old && op.base !== known) return { ...head, status: 'conflict' };
      const saved = put[k](req, old, { ...op.data, id: op.id }, start, isId(op.base));
      if (!saved) return { ...head, status: 'refused' };
      if (k === 'd' && !old) newDocs.push(saved);
      return { ...head, status: 'ok' };
    });
    ctx.saveState();
    scan(true);
    for (const r of results) {
      if (r.gone || !LISTS[r.k]) continue;
      const item = (state[LISTS[r.k]] || []).find(x => x.id === r.id);
      if (item) { r.s = tracker.seqOf(r.k + r.id); r.data = outgoing(item); } else r.gone = true;
    }
    res.json({ epoch: tracker.epoch, seq: tracker.seq, results });
    newDocs.forEach(d => ctx.extractText(d));
  });
}

module.exports = { mountDeviceApi, PROTOCOL };
