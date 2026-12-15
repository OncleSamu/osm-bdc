// OSM-BDC - Archive ZIP minimale, sans dependance (export/import complet)
//
// Pourquoi pas une bibliotheque : l'outil n'a que cinq dependances et aucune
// native ; le besoin ici est etroit et entierement maitrise.
//
// - Ecriture : methode "stored" (aucune compression). Les fichiers deposes
//   (PDF, images) sont deja compresses, deflate n'y gagnerait presque rien.
//   Le CRC est calcule AVANT d'ecrire l'en-tete local (deux lectures du
//   fichier) : pas de "data descriptor", lisible par tous les outils
//   (Explorateur Windows, macOS, unzip, 7-Zip).
//   Pas de ZIP64 : une archive est limitee a 4 Go et 65535 entrees, ce qui est
//   tres au-dela d'une base de connaissance (verifie, erreur explicite sinon).
// - Lecture : methodes "stored" et "deflate" (une archive refaite a la main
//   avec l'outil de compression du systeme reste importable), lecture par le
//   repertoire central avec acces aleatoire au fichier : l'archive n'est jamais
//   chargee entiere en memoire, seule l'entree demandee l'est.

'use strict';

const fs = require('fs');
const zlib = require('zlib');

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32Update(crc, buf) {
  let c = crc ^ 0xFFFFFFFF;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xFF] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}

const MAX_U32 = 0xFFFFFFFF;
const CHUNK = 1024 * 1024;

function dosDateTime(d) {
  const date = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  const time = (d.getHours() << 11) | (d.getMinutes() << 5) | Math.floor(d.getSeconds() / 2);
  return { date: date & 0xFFFF, time: time & 0xFFFF };
}

// Ecrivain synchrone vers un descripteur de fichier : l'archive est
// construite dans un fichier temporaire puis servie, ce qui garantit qu'une
// archive incomplete (disque plein, fichier disparu) n'est jamais envoyee.
class ZipWriter {
  constructor(fd) {
    this.fd = fd;
    this.offset = 0;
    this.entries = [];
    this.names = new Set();
  }

  _write(buf) {
    let done = 0;
    while (done < buf.length) done += fs.writeSync(this.fd, buf, done, buf.length - done);
    this.offset += buf.length;
    if (this.offset > MAX_U32) throw new Error('Archive trop volumineuse (4 Go maximum)');
  }

  _header(name, crc, size, when) {
    const nameBuf = Buffer.from(name, 'utf8');
    const { date, time } = dosDateTime(when || new Date());
    const h = Buffer.alloc(30);
    h.writeUInt32LE(0x04034b50, 0);
    h.writeUInt16LE(20, 4);          // version requise
    h.writeUInt16LE(0x0800, 6);      // drapeau : noms en UTF-8
    h.writeUInt16LE(0, 8);           // methode : stored
    h.writeUInt16LE(time, 10);
    h.writeUInt16LE(date, 12);
    h.writeUInt32LE(crc, 14);
    h.writeUInt32LE(size, 18);
    h.writeUInt32LE(size, 22);
    h.writeUInt16LE(nameBuf.length, 26);
    h.writeUInt16LE(0, 28);
    return { h, nameBuf, date, time };
  }

  _register(name, crc, size, date, time) {
    if (this.entries.length >= 0xFFFF) throw new Error('Archive : trop de fichiers (65535 maximum)');
    this.entries.push({ name, crc, size, date, time, offset: this.offset });
  }

  _checkName(name) {
    if (this.names.has(name)) throw new Error('Entrée en double dans l’archive : ' + name);
    this.names.add(name);
  }

  addBuffer(name, buf, when) {
    this._checkName(name);
    if (buf.length > MAX_U32) throw new Error('Fichier trop volumineux pour l’archive : ' + name);
    const crc = crc32Update(0, buf);
    const { h, nameBuf, date, time } = this._header(name, crc, buf.length, when);
    this._register(name, crc, buf.length, date, time);
    this._write(h); this._write(nameBuf); this._write(buf);
  }

  addFile(name, fullPath) {
    this._checkName(name);
    const st = fs.statSync(fullPath);
    if (st.size > MAX_U32) throw new Error('Fichier trop volumineux pour l’archive : ' + name);
    const src = fs.openSync(fullPath, 'r');
    try {
      const buf = Buffer.alloc(Math.min(CHUNK, Math.max(st.size, 1)));
      let crc = 0; let pos = 0; let n;
      while ((n = fs.readSync(src, buf, 0, buf.length, pos)) > 0) { crc = crc32Update(crc, buf.subarray(0, n)); pos += n; }
      if (pos !== st.size) throw new Error('Fichier modifié pendant l’export : ' + name);
      const { h, nameBuf, date, time } = this._header(name, crc, st.size, st.mtime);
      this._register(name, crc, st.size, date, time);
      this._write(h); this._write(nameBuf);
      pos = 0;
      while ((n = fs.readSync(src, buf, 0, buf.length, pos)) > 0) { this._write(buf.subarray(0, n)); pos += n; }
    } finally { fs.closeSync(src); }
  }

  finish() {
    const cdStart = this.offset;
    for (const e of this.entries) {
      const nameBuf = Buffer.from(e.name, 'utf8');
      const c = Buffer.alloc(46);
      c.writeUInt32LE(0x02014b50, 0);
      c.writeUInt16LE(0x031E, 4);    // cree par : Unix, 3.0
      c.writeUInt16LE(20, 6);
      c.writeUInt16LE(0x0800, 8);
      c.writeUInt16LE(0, 10);
      c.writeUInt16LE(e.time, 12);
      c.writeUInt16LE(e.date, 14);
      c.writeUInt32LE(e.crc, 16);
      c.writeUInt32LE(e.size, 20);
      c.writeUInt32LE(e.size, 24);
      c.writeUInt16LE(nameBuf.length, 28);
      c.writeUInt16LE(0, 30); c.writeUInt16LE(0, 32); c.writeUInt16LE(0, 34); c.writeUInt16LE(0, 36);
      c.writeUInt32LE((0o100644 << 16) >>> 0, 38); // attributs : fichier ordinaire rw-r--r--
      c.writeUInt32LE(e.offset, 42);
      this._write(c); this._write(nameBuf);
    }
    const cdSize = this.offset - cdStart;
    const end = Buffer.alloc(22);
    end.writeUInt32LE(0x06054b50, 0);
    end.writeUInt16LE(0, 4); end.writeUInt16LE(0, 6);
    end.writeUInt16LE(this.entries.length, 8);
    end.writeUInt16LE(this.entries.length, 10);
    end.writeUInt32LE(cdSize, 12);
    end.writeUInt32LE(cdStart, 16);
    end.writeUInt16LE(0, 20);
    this._write(end);
    return this.offset;
  }
}

// --- Lecture -------------------------------------------------------------------

function readAt(fd, pos, len) {
  const buf = Buffer.alloc(len);
  let done = 0;
  while (done < len) {
    const n = fs.readSync(fd, buf, done, len - done, pos + done);
    if (!n) throw new Error('Archive ZIP tronquée');
    done += n;
  }
  return buf;
}

// Ouvre une archive et liste ses entrees (fichiers uniquement, les dossiers
// sont ignores). Retourne { entries: Map(nom -> entree), read(nom), close() }.
// maxEntrySize : taille decompressee maximale acceptee par entree (protection
// contre une "bombe" de decompression).
function openZip(fullPath, opts) {
  const maxEntrySize = (opts && opts.maxEntrySize) || 100 * 1024 * 1024;
  const fd = fs.openSync(fullPath, 'r');
  try {
    const size = fs.fstatSync(fd).size;
    if (size < 22) throw new Error('Ce fichier n’est pas une archive ZIP');
    const tailLen = Math.min(size, 22 + 0xFFFF);
    const tail = readAt(fd, size - tailLen, tailLen);
    let eocd = -1;
    for (let i = tail.length - 22; i >= 0; i--) {
      if (tail.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
    }
    if (eocd < 0) throw new Error('Ce fichier n’est pas une archive ZIP');
    const count = tail.readUInt16LE(eocd + 10);
    const cdSize = tail.readUInt32LE(eocd + 12);
    const cdOffset = tail.readUInt32LE(eocd + 16);
    if (count === 0xFFFF || cdOffset === MAX_U32) throw new Error('Archive ZIP64 non prise en charge');
    if (cdOffset + cdSize > size) throw new Error('Archive ZIP corrompue');
    const cd = readAt(fd, cdOffset, cdSize);
    const entries = new Map();
    let p = 0;
    for (let i = 0; i < count; i++) {
      if (p + 46 > cd.length || cd.readUInt32LE(p) !== 0x02014b50) throw new Error('Archive ZIP corrompue');
      const flags = cd.readUInt16LE(p + 8);
      const method = cd.readUInt16LE(p + 10);
      const crc = cd.readUInt32LE(p + 16);
      const csize = cd.readUInt32LE(p + 20);
      const usize = cd.readUInt32LE(p + 24);
      const nlen = cd.readUInt16LE(p + 28);
      const xlen = cd.readUInt16LE(p + 30);
      const clen = cd.readUInt16LE(p + 32);
      const offset = cd.readUInt32LE(p + 42);
      const nameRaw = cd.subarray(p + 46, p + 46 + nlen);
      // Sans le drapeau UTF-8, les outils du systeme ecrivent souvent en CP437 ;
      // seuls les noms ASCII nous importent (noms de fichiers deja assainis a
      // l'envoi), latin1 suffit donc a ne jamais lever d'erreur.
      const name = nameRaw.toString((flags & 0x0800) ? 'utf8' : 'latin1').replace(/\\/g, '/');
      p += 46 + nlen + xlen + clen;
      if (name.endsWith('/')) continue;
      if (flags & 0x0001) throw new Error('Archive chiffrée non prise en charge');
      entries.set(name, { name, method, crc, csize, usize, offset });
    }
    return {
      entries,
      read(name) {
        const e = entries.get(name);
        if (!e) return null;
        if (e.usize > maxEntrySize) throw new Error('Fichier trop volumineux dans l’archive : ' + name);
        const lh = readAt(fd, e.offset, 30);
        if (lh.readUInt32LE(0) !== 0x04034b50) throw new Error('Archive ZIP corrompue (' + name + ')');
        const dataStart = e.offset + 30 + lh.readUInt16LE(26) + lh.readUInt16LE(28);
        const raw = e.csize ? readAt(fd, dataStart, e.csize) : Buffer.alloc(0);
        let data;
        if (e.method === 0) data = raw;
        else if (e.method === 8) data = zlib.inflateRawSync(raw, { maxOutputLength: maxEntrySize });
        else throw new Error('Méthode de compression non prise en charge (' + name + ')');
        if (data.length !== e.usize || crc32Update(0, data) !== e.crc) {
          throw new Error('Fichier endommagé dans l’archive : ' + name);
        }
        return data;
      },
      close() { try { fs.closeSync(fd); } catch (e) { /* deja ferme */ } }
    };
  } catch (e) {
    try { fs.closeSync(fd); } catch (e2) { /* deja ferme */ }
    throw e;
  }
}

module.exports = { ZipWriter, openZip, crc32Update };
