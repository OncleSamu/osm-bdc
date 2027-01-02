// OSM-BDC - Telephones connectes (onglet Administration) : code de connexion,
// liste et revocation. Routes : /api/devices*, reservees aux administrateurs.

let deviceCodeTimer = null;

function hideDeviceCode() {
  clearInterval(deviceCodeTimer);
  deviceCodeTimer = null;
  const zone = document.getElementById('device-code');
  if (zone) { zone.style.display = 'none'; zone.innerHTML = ''; }
}

async function loadDevices() {
  const list = await api('/api/devices');
  const zone = document.getElementById('devices-table');
  zone.innerHTML = list.length
    ? '<table class="data"><thead><tr><th>Téléphone</th><th>Compte</th><th>Connecté le</th><th>Dernière synchronisation</th><th></th></tr></thead><tbody>' +
      list.map(d => '<tr><td>' + esc(d.name) + '</td><td>' + esc(d.username) + '</td><td>' + fmtDate(d.createdAt) + '</td><td>' + fmtDate(d.lastSeen) +
        '</td><td style="text-align:right"><button class="btn danger small" data-revoke="' + esc(d.id) + '">Révoquer</button></td></tr>').join('') + '</tbody></table>'
    : '<div class="muted">Aucun téléphone connecté.</div>';
  zone.querySelectorAll('[data-revoke]').forEach(btn => btn.addEventListener('click', async () => {
    const d = list.find(x => x.id === btn.dataset.revoke);
    if (!confirm('Révoquer « ' + d.name + ' » ? Il ne pourra plus lire ni modifier la base. La copie déjà présente sur le téléphone n\u2019est pas effacée.')) return;
    try {
      await api('/api/devices/' + encodeURIComponent(d.id), { method: 'DELETE' });
      notify('Téléphone révoqué.');
      await loadDevices();
    } catch (e) { alert(e.message); }
  }));
  return list;
}

async function showDeviceCode() {
  const known = (await loadDevices()).map(d => d.id);
  const out = await api('/api/devices/code', { method: 'POST' });
  const zone = document.getElementById('device-code');
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
  zone.innerHTML =
    '<div>Dans OSM Mobile, ouvrez <strong>Plus &gt; Synchronisation</strong> et saisissez :</div>' +
    '<dl><dt>Adresse</dt><dd>' + esc(local ? 'http://<adresse de ce serveur>' + (location.port ? ':' + location.port : '') : location.origin) + '</dd>' +
    '<dt>Code</dt><dd class="device-code-value">' + esc(out.code) + '</dd></dl>' +
    '<div class="muted">Valable jusqu\u2019à ' + esc(new Date(out.expiresAt).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })) + ', une seule fois.</div>';
  zone.style.display = '';
  clearInterval(deviceCodeTimer);
  // L'ecran se met a jour des que le telephone est connecte.
  deviceCodeTimer = setInterval(async () => {
    if (Date.now() > Date.parse(out.expiresAt)) return hideDeviceCode();
    if (document.hidden || document.getElementById('tab-utilisateurs').style.display === 'none') return;
    const nouveau = (await loadDevices().catch(() => [])).find(d => !known.includes(d.id));
    if (nouveau) { hideDeviceCode(); notify('« ' + nouveau.name + ' » est connecté.'); }
  }, 4000);
}

document.getElementById('btn-device-code').addEventListener('click', () => showDeviceCode().catch(e => alert(e.message)));
