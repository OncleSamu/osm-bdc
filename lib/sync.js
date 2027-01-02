// OSM-BDC - Synchronisation avec les telephones (OSM Mobile) : suivi des
// changements et telephones connectes. Logique sans Express, testable seule ;
// les routes vivent dans lib/device-api.js.
//
// Suivi : la date de modification d'un article ne bouge ni pour un commentaire,
// ni pour une etape cochee, ni pour une piece jointe, et une purge ne laisse
// rien derriere elle. Chaque element recoit donc un numero de changement,
// deduit en comparant l'etat courant a l'empreinte vue au passage precedent.
// Aucun point d'ecriture du serveur n'a a y penser : tout ce qui modifie
// `state` est vu, import et restauration compris.

'use strict';

const crypto = require('crypto');
const fs = require('fs');
const { readJSON } = require('./common/atomic');

// Types d'elements : lettre de la cle -> liste dans `state`.
// L'ordre compte : une categorie doit exister avant les pages qu'elle range.
const LISTS = { c: 'categories', t: 'templates', a: 'articles', d: 'documents' };
const DERIVED = new Set(['contenuHtml', 'resume']); // recalcules par le serveur

/** Element tel qu'il voyage : sans les champs recalcules. */
function outgoing(item) {
  const o = {};
  for (const k of Object.keys(item)) if (!DERIVED.has(k)) o[k] = item[k];
  return o;
}

function fingerprint(item) {
  return crypto.createHash('sha1').update(JSON.stringify(outgoing(item))).digest('base64').slice(0, 20);
}

const newEpoch = () => crypto.randomBytes(9).toString('base64url');

// Fichier prive (empreintes de cles) : droits 600, ecriture atomique.
function writePrivate(file, obj) {
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(obj), { encoding: 'utf8', mode: 0o600 });
  fs.renameSync(tmp, file);
}

class ChangeTracker {
  /** @param {string} file  Fichier de suivi (sync.json) */
  constructor(file) {
    this.file = file;
    const d = readJSON(file, null);
    this.data = d && d.epoch && d.items ? d : { epoch: newEpoch(), seq: 0, items: {} };
  }

  get epoch() { return this.data.epoch; }
  get seq() { return this.data.seq; }
  seqOf(key) { const e = this.data.items[key]; return e && !e.x ? e.s : null; }

  /** Compare l'etat a la derniere empreinte et numerote ce qui a change. */
  scan(state) {
    const items = this.data.items;
    const seen = new Set();
    let changed = false;
    for (const k of Object.keys(LISTS)) {
      for (const item of state[LISTS[k]] || []) {
        const key = k + item.id;
        const h = fingerprint(item);
        seen.add(key);
        const e = items[key];
        if (e && !e.x && e.h === h) continue;
        items[key] = { s: ++this.data.seq, h };
        changed = true;
      }
    }
    for (const key of Object.keys(items)) {
      if (!items[key].x && !seen.has(key)) { items[key] = { s: ++this.data.seq, x: 1 }; changed = true; }
    }
    if (changed || !fs.existsSync(this.file)) this.save();
    return changed;
  }

  /** L'etat entier a ete remplace (import, restauration) : les telephones redemandent confirmation. */
  reset() {
    this.data.epoch = newEpoch();
    this.save();
  }

  /**
   * Changements posterieurs a `since`, du plus ancien au plus recent, par pages
   * d'environ `maxBytes`. Depuis 0, les suppressions sont inutiles et omises.
   */
  changes(state, since, maxBytes) {
    const byKey = new Map();
    for (const k of Object.keys(LISTS)) for (const i of state[LISTS[k]] || []) byKey.set(k + i.id, i);
    const todo = Object.entries(this.data.items)
      .filter(([, e]) => e.s > since && !(e.x && since === 0))
      .sort((a, b) => a[1].s - b[1].s);
    const items = [];
    let size = 0;
    let seq = since;
    for (const [key, e] of todo) {
      if (size > maxBytes) return { items, seq, more: true };
      const head = { k: key[0], id: Number(key.slice(1)), s: e.s };
      if (e.x) items.push({ ...head, gone: true });
      else {
        const data = outgoing(byKey.get(key));
        size += JSON.stringify(data).length;
        items.push({ ...head, data });
      }
      seq = e.s;
    }
    return { items, seq: this.data.seq, more: false };
  }

  save() { writePrivate(this.file, this.data); }
}

// ---------------------------------------------------------------------------
// Telephones connectes
// ---------------------------------------------------------------------------
// Un code court, valable dix minutes et une seule fois, est echange contre une
// cle aleatoire de 256 bits. Seule l'empreinte de la cle est conservee.

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // sans 0/O ni 1/I
const CODE_TTL_MS = 10 * 60 * 1000;
const DEVICES_MAX = 20;
const sha256 = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
const cleanName = (s) => String(s || '').replace(/[<>\u0000-\u001f]/g, '').trim().slice(0, 60) || 'Téléphone';

class DeviceStore {
  constructor(file, now) {
    this.file = file;
    this.now = now || Date.now;
    this.devices = readJSON(file, []);
    this.codes = new Map(); // code -> { username, until }, en memoire seulement
  }

  /** Nouveau code pour ce compte ; le precedent ne vaut plus. */
  newCode(username) {
    for (const [c, v] of this.codes) if (v.username === username || v.until < this.now()) this.codes.delete(c);
    let code = '';
    for (let i = 0; i < 8; i++) code += CODE_ALPHABET[crypto.randomInt(CODE_ALPHABET.length)];
    const until = this.now() + CODE_TTL_MS;
    this.codes.set(code, { username, until });
    return { code: code.slice(0, 4) + '-' + code.slice(4), expiresAt: new Date(until).toISOString() };
  }

  /** Echange un code contre une cle. null si le code est faux ou perime. */
  pair(rawCode, name) {
    const code = String(rawCode || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    const entry = this.codes.get(code);
    if (!entry || entry.until < this.now()) return null;
    if (this.devices.length >= DEVICES_MAX) return null;
    this.codes.delete(code);
    const key = crypto.randomBytes(32).toString('base64url');
    const at = new Date(this.now()).toISOString();
    const device = { id: crypto.randomBytes(8).toString('hex'), name: cleanName(name), username: entry.username, hash: sha256(key), createdAt: at, lastSeen: at };
    this.devices.push(device);
    this.save();
    return { key, device };
  }

  /** Telephone qui presente cette cle, ou null. */
  find(key) {
    if (!key) return null;
    const h = Buffer.from(sha256(key));
    return this.devices.find(d => { const b = Buffer.from(String(d.hash)); return b.length === h.length && crypto.timingSafeEqual(b, h); }) || null;
  }

  /** Derniere visite, ecrite au plus une fois par minute. */
  seen(device) {
    if (this.now() - Date.parse(device.lastSeen) < 60000) return;
    device.lastSeen = new Date(this.now()).toISOString();
    this.save();
  }

  list() { return this.devices.map(({ hash, ...d }) => d); }

  remove(id) {
    const d = this.devices.find(x => x.id === id);
    if (!d) return null;
    this.devices = this.devices.filter(x => x !== d);
    this.save();
    return d;
  }

  save() { writePrivate(this.file, this.devices); }
}

module.exports = { ChangeTracker, DeviceStore, LISTS, outgoing };
