// OSM-BDC - Gestion des comptes locaux (mode autonome, sans OSM-ANNUAIRE)
// Active uniquement lorsque OSM_STANDALONE=1 ou qu'aucun annuaire partage n'est
// configure ni present. Meme hachage scrypt [S1/S2] et ecritures atomiques que
// le reste de la suite, avec garde-fou S8 (dernier administrateur protege).

'use strict';

const fs = require('fs');
const { hashPassword, verifyPassword, MIN_LENGTH } = require('./common/auth');
const { readJSON, writeJSON } = require('./common/atomic');

const ROLES = ['admin', 'redacteur', 'lecture'];
const USERNAME_RE = /^[a-z0-9._-]{2,40}$/;

function createLocalUsersStore(filePath, defaultPassword) {
  const initialPass = defaultPassword || 'ChangeMoi123!';
  let users = [];

  if (fs.existsSync(filePath)) {
    const loaded = readJSON(filePath, null);
    if (Array.isArray(loaded)) {
      users = loaded;
    } else {
      throw new Error('Fichier des comptes locaux illisible : ' + filePath);
    }
  } else {
    users = [{
      username: 'admin',
      displayName: 'Administrateur',
      role: 'admin',
      hash: hashPassword(initialPass),
      createdAt: new Date().toISOString()
    }];
    writeJSON(filePath, users);
  }

  function save() {
    writeJSON(filePath, users);
  }

  function countAdmins() {
    return users.filter(u => u.role === 'admin').length;
  }

  function find(username) {
    const cle = String(username || '').trim().toLowerCase();
    const u = users.find(x => x.username === cle);
    if (!u) return null;
    return { username: u.username, displayName: u.displayName, role: u.role, hash: u.hash };
  }

  function roster() {
    return users
      .map(u => ({ username: u.username, displayName: u.displayName, role: u.role }))
      .sort((a, b) => a.username.localeCompare(b.username, 'fr'));
  }

  function all() {
    return users.map(u => ({ ...u }));
  }

  function replaceAll(list) {
    if (!Array.isArray(list) || !list.length) return false;
    const valides = list.filter(u => u && typeof u.username === 'string' && typeof u.hash === 'string' && ROLES.includes(u.role));
    if (!valides.some(u => u.role === 'admin')) return false;
    users = valides.map(u => ({
      username: u.username.toLowerCase(),
      displayName: String(u.displayName || u.username).slice(0, 80),
      role: u.role,
      hash: u.hash,
      createdAt: u.createdAt || new Date().toISOString()
    }));
    save();
    return true;
  }

  function create({ username, displayName, role, password }) {
    const uname = String(username || '').trim().toLowerCase();
    if (!USERNAME_RE.test(uname)) {
      return { error: 'Identifiant invalide (2 à 40 caractères : lettres minuscules, chiffres, ., _, -)', status: 400 };
    }
    if (users.some(u => u.username === uname)) {
      return { error: 'Un compte avec cet identifiant existe déjà', status: 409 };
    }
    const r = ROLES.includes(role) ? role : null;
    if (!r) return { error: 'Rôle invalide (admin, redacteur ou lecture)', status: 400 };
    if (typeof password !== 'string' || password.length < MIN_LENGTH) {
      return { error: 'Le mot de passe doit faire au moins ' + MIN_LENGTH + ' caractères', status: 400 };
    }
    const entry = {
      username: uname,
      displayName: String(displayName || uname).trim().slice(0, 80) || uname,
      role: r,
      hash: hashPassword(password),
      createdAt: new Date().toISOString()
    };
    users.push(entry);
    save();
    return { user: { username: entry.username, displayName: entry.displayName, role: entry.role } };
  }

  function update(username, { displayName, role, password }) {
    const uname = String(username || '').trim().toLowerCase();
    const u = users.find(x => x.username === uname);
    if (!u) return { error: 'Compte introuvable', status: 404 };
    if (role !== undefined) {
      if (!ROLES.includes(role)) return { error: 'Rôle invalide (admin, redacteur ou lecture)', status: 400 };
      if (u.role === 'admin' && role !== 'admin' && countAdmins() <= 1) {
        return { error: 'Impossible de rétrograder le dernier administrateur', status: 400 };
      }
      u.role = role;
    }
    if (displayName !== undefined) {
      const nom = String(displayName || '').trim().slice(0, 80);
      if (nom) u.displayName = nom;
    }
    if (password !== undefined && password !== '') {
      if (typeof password !== 'string' || password.length < MIN_LENGTH) {
        return { error: 'Le mot de passe doit faire au moins ' + MIN_LENGTH + ' caractères', status: 400 };
      }
      u.hash = hashPassword(password);
    }
    save();
    return { user: { username: u.username, displayName: u.displayName, role: u.role } };
  }

  function remove(username, actorUsername) {
    const uname = String(username || '').trim().toLowerCase();
    if (uname === String(actorUsername || '').trim().toLowerCase()) {
      return { error: 'Impossible de supprimer votre propre compte', status: 400 };
    }
    const idx = users.findIndex(x => x.username === uname);
    if (idx === -1) return { error: 'Compte introuvable', status: 404 };
    if (users[idx].role === 'admin' && countAdmins() <= 1) {
      return { error: 'Impossible de supprimer le dernier administrateur', status: 400 };
    }
    users.splice(idx, 1);
    save();
    return { ok: true };
  }

  function changeOwnPassword(username, currentPassword, newPassword) {
    const uname = String(username || '').trim().toLowerCase();
    const u = users.find(x => x.username === uname);
    if (!u) return { error: 'Compte introuvable', status: 404 };
    if (!verifyPassword(String(currentPassword || ''), u.hash)) {
      return { error: 'Mot de passe actuel incorrect', status: 400 };
    }
    if (typeof newPassword !== 'string' || newPassword.length < MIN_LENGTH) {
      return { error: 'Le nouveau mot de passe doit faire au moins ' + MIN_LENGTH + ' caractères', status: 400 };
    }
    u.hash = hashPassword(newPassword);
    save();
    return { ok: true };
  }

  return { find, roster, all, replaceAll, create, update, remove, changeOwnPassword, countAdmins };
}

module.exports = { ROLES, USERNAME_RE, createLocalUsersStore };
