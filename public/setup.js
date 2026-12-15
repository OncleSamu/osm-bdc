// OSM-BDC - Assistant de premier lancement (mode autonome).
// S'ouvre pour l'administrateur tant que le compte cree au premier demarrage
// garde son mot de passe par defaut : nom de la base et nouveau mot de passe en
// un seul ecran. S'appuie sur les routes existantes (/api/me/password et
// /api/settings) ; "Plus tard" laisse le bandeau d'avertissement en place.

function setupShouldOpen() {
  return typeof isStandalone === 'function' && isStandalone() &&
    typeof isAdmin === 'function' && isAdmin() && ME && ME.defaultPassword;
}

function setupError(message) {
  const el = document.getElementById('setup-error');
  if (!el) return;
  el.textContent = message || '';
  el.style.display = message ? '' : 'none';
}

function openSetupAssistant() {
  const modal = document.getElementById('modal-setup');
  if (!modal) return;
  const titre = document.getElementById('setup-title');
  const actuel = (typeof INSTANCE_SETTINGS !== 'undefined' && INSTANCE_SETTINGS && INSTANCE_SETTINGS.title) || '';
  titre.value = actuel && actuel !== 'OSM-BDC' ? actuel : '';
  titre.placeholder = actuel || 'Ma base de connaissance';
  document.getElementById('setup-pass').value = '';
  document.getElementById('setup-confirm').value = '';
  setupError('');
  modal.classList.add('open');
  titre.focus();
}

function closeSetupAssistant() {
  const modal = document.getElementById('modal-setup');
  if (modal) modal.classList.remove('open');
}

async function saveSetupAssistant() {
  const titre = document.getElementById('setup-title').value.trim();
  const pass = document.getElementById('setup-pass').value;
  const confirmation = document.getElementById('setup-confirm').value;
  if (pass.length < 8) { setupError('Le mot de passe doit faire au moins 8 caractères.'); return; }
  if (pass !== confirmation) { setupError('Les deux mots de passe ne correspondent pas.'); return; }
  if (pass === 'ChangeMoi123!') { setupError('Choisissez un mot de passe différent de celui par défaut.'); return; }
  const bouton = document.getElementById('btn-setup-save');
  bouton.disabled = true;
  try {
    await api('/api/me/password', { method: 'POST', body: JSON.stringify({ currentPassword: 'ChangeMoi123!', newPassword: pass }) });
    ME.defaultPassword = false;
    const bandeau = document.getElementById('default-pass-banner');
    if (bandeau) bandeau.style.display = 'none';
    if (titre) {
      const corps = { title: titre };
      await api('/api/settings', { method: 'PUT', body: JSON.stringify(corps) });
      if (typeof loadSettings === 'function') await loadSettings();
    }
    closeSetupAssistant();
    notify('Configuration enregistrée. Bonne rédaction.');
  } catch (e) {
    setupError(e.message);
  } finally {
    bouton.disabled = false;
  }
}

(function wireSetupAssistant() {
  const later = document.getElementById('btn-setup-later');
  const save = document.getElementById('btn-setup-save');
  if (later) later.addEventListener('click', closeSetupAssistant);
  if (save) save.addEventListener('click', saveSetupAssistant);
  const modal = document.getElementById('modal-setup');
  if (modal) modal.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target && e.target.tagName === 'INPUT') { e.preventDefault(); saveSetupAssistant(); }
  });
})();
