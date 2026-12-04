// OSM-BDC - Gestion du formulaire de connexion (page /login.html)
'use strict';

document.getElementById('login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const errorBox = document.getElementById('error');
  errorBox.textContent = '';
  try {
    const res = await fetch('/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: document.getElementById('username').value,
        password: document.getElementById('password').value
      })
    });
    if (res.ok) { location.href = '/'; return; }
    const data = await res.json().catch(() => ({}));
    errorBox.textContent = data.error || 'Connexion impossible';
  } catch (err) {
    errorBox.textContent = 'Serveur injoignable';
  }
});
