// OSM-BDC - Procedures : executions tracees d'une liste de controle.
//
// Toute page qui contient des cases a cocher [ ] peut etre « executee » : on
// demarre une execution, chaque etape cochee garde qui l'a faite et quand (avec
// une note facultative), puis on la termine ou l'abandonne. Le texte de la
// procedure n'est jamais modifie ; l'historique des executions reste consultable
// sous la page (qui, quand, combien d'etapes, notes).
//
// Les etapes sont lues dans le rendu de la page (li.task-item, poses par
// decorateContent), donc identiques en Markdown et en editeur riche.
// Charge AVANT app.js : utilise ses globales uniquement a l'appel.

'use strict';

let procExecutions = [];
let procArticleId = null;
let procHistoryOpen = false;

function procSteps() {
  return [...document.querySelectorAll('#article-body li.task-item .task-text')]
    .map(s => s.textContent.replace(/\s+/g, ' ').trim()).filter(Boolean);
}

function procDuree(debut, fin) {
  const ms = new Date(fin || Date.now()).getTime() - new Date(debut).getTime();
  const min = Math.max(0, Math.round(ms / 60000));
  if (min < 60) return min + ' min';
  const h = Math.floor(min / 60);
  return h + ' h ' + String(min % 60).padStart(2, '0');
}

function procRunHtml(e) {
  const pct = e.total ? Math.round((100 * e.faites) / e.total) : 0;
  return '<div class="exec-run" data-exec="' + e.id + '">' +
    '<div class="exec-run-head">' +
      '<strong>Exécution en cours</strong>' +
      '<span class="muted">démarrée par ' + esc(e.by) + ' le ' + fmtDate(e.startedAt) + ' · ' + procDuree(e.startedAt) + '</span>' +
    '</div>' +
    '<div class="exec-progress" title="' + e.faites + ' / ' + e.total + '"><span style="width:' + pct + '%"></span></div>' +
    '<div class="exec-count muted">' + e.faites + ' / ' + e.total + ' étape(s) faite(s)</div>' +
    '<ol class="exec-steps">' + e.etapes.map((t, i) =>
      '<li class="exec-step' + (t.fait ? ' done' : '') + '">' +
        '<label><input type="checkbox" data-exec-step="' + i + '"' + (t.fait ? ' checked' : '') + '> ' +
        '<span class="exec-step-text">' + esc(t.texte) + '</span></label>' +
        (t.fait ? '<span class="exec-who muted">' + esc(t.par) + ', ' + fmtDate(t.at) + '</span>' : '') +
        '<button type="button" class="exec-note-btn" data-exec-note="' + i + '" title="Ajouter ou modifier une note">' +
          (t.note ? 'Note' : '+ note') + '</button>' +
        (t.note ? '<div class="exec-note">' + esc(t.note) + '</div>' : '') +
      '</li>').join('') + '</ol>' +
    '<div class="exec-actions">' +
      '<button type="button" class="btn secondary small" data-exec-close="abandonnee">Abandonner</button>' +
      '<button type="button" class="btn primary small" data-exec-close="terminee">Terminer l’exécution</button>' +
    '</div></div>';
}

function procHistoryHtml(closes) {
  if (!closes.length) return '';
  return '<details class="exec-history"' + (procHistoryOpen ? ' open' : '') + '><summary>Historique des exécutions (' + closes.length + ')</summary>' +
    '<table class="data exec-table"><thead><tr><th>Date</th><th>Par</th><th>Durée</th><th>Étapes</th><th>Résultat</th></tr></thead><tbody>' +
    closes.map(e =>
      '<tr class="exec-row" data-exec-detail="' + e.id + '">' +
        '<td>' + fmtDate(e.startedAt) + '</td><td>' + esc(e.by) + '</td><td>' + procDuree(e.startedAt, e.finishedAt) + '</td>' +
        '<td>' + e.faites + ' / ' + e.total + '</td>' +
        '<td><span class="badge ' + (e.statut === 'terminee' && e.faites === e.total ? 'publie' : (e.statut === 'terminee' ? 'brouillon' : 'archive')) + '">' +
          (e.statut === 'terminee' ? (e.faites === e.total ? 'Terminée' : 'Terminée incomplète') : 'Abandonnée') + '</span></td>' +
      '</tr>' +
      '<tr class="exec-detail" data-exec-detail-of="' + e.id + '" style="display:none"><td colspan="5"><ol class="exec-steps exec-steps-ro">' +
        e.etapes.map(t => '<li class="exec-step' + (t.fait ? ' done' : '') + '"><span class="exec-step-text">' + esc(t.texte) + '</span>' +
          (t.fait ? ' <span class="exec-who muted">' + esc(t.par) + ', ' + fmtDate(t.at) + '</span>' : ' <span class="exec-who muted">non faite</span>') +
          (t.note ? '<div class="exec-note">' + esc(t.note) + '</div>' : '') + '</li>').join('') +
      '</ol></td></tr>').join('') +
    '</tbody></table></details>';
}

function procRender() {
  const box = document.getElementById('article-executions');
  if (!box) return;
  const etapes = procSteps();
  const enCours = procExecutions.find(e => e.statut === 'en_cours');
  const closes = procExecutions.filter(e => e.statut !== 'en_cours');
  if (!etapes.length && !procExecutions.length) { box.innerHTML = ''; box.style.display = 'none'; return; }
  box.style.display = '';
  let html = '<div class="exec-head"><h2>Exécutions</h2>';
  if (!enCours && etapes.length) {
    html += '<button type="button" class="btn primary small" id="btn-exec-start" title="Dérouler la procédure en traçant chaque étape, sans modifier son texte">' +
      'Démarrer une exécution (' + etapes.length + ' étape' + (etapes.length > 1 ? 's' : '') + ')</button>';
  }
  html += '</div>';
  if (enCours) html += procRunHtml(enCours);
  else if (!closes.length) html += '<div class="muted exec-empty">Déroulez cette procédure pour garder la trace de qui a fait chaque étape, et quand.</div>';
  html += procHistoryHtml(closes);
  box.innerHTML = html;

  const start = document.getElementById('btn-exec-start');
  if (start) start.addEventListener('click', procStart);
  box.querySelectorAll('[data-exec-step]').forEach(cb => {
    cb.addEventListener('change', () => procStep(enCours.id, parseInt(cb.dataset.execStep, 10), { fait: cb.checked }));
  });
  box.querySelectorAll('[data-exec-note]').forEach(b => {
    b.addEventListener('click', () => {
      const i = parseInt(b.dataset.execNote, 10);
      const note = prompt('Note pour l’étape « ' + enCours.etapes[i].texte + ' » :', enCours.etapes[i].note || '');
      if (note !== null) procStep(enCours.id, i, { note });
    });
  });
  box.querySelectorAll('[data-exec-close]').forEach(b => {
    b.addEventListener('click', () => procClose(enCours, b.dataset.execClose));
  });
  const hist = box.querySelector('.exec-history');
  if (hist) hist.addEventListener('toggle', () => { procHistoryOpen = hist.open; });
  box.querySelectorAll('[data-exec-detail]').forEach(tr => {
    tr.addEventListener('click', () => {
      const d = box.querySelector('[data-exec-detail-of="' + tr.dataset.execDetail + '"]');
      if (d) d.style.display = d.style.display === 'none' ? '' : 'none';
    });
  });
}

async function renderExecutions(article) {
  procArticleId = article.id;
  procExecutions = [];
  procRender();
  try {
    const liste = await api('/api/articles/' + article.id + '/executions');
    if (procArticleId !== article.id) return;
    procExecutions = liste;
    procRender();
  } catch (e) { /* section facultative : la page reste lisible */ }
}

async function procReload() {
  procExecutions = await api('/api/articles/' + procArticleId + '/executions');
  procRender();
}

async function procStart() {
  try {
    await api('/api/articles/' + procArticleId + '/executions', { method: 'POST', body: JSON.stringify({ etapes: procSteps() }) });
    await procReload();
    notify('Exécution démarrée.');
  } catch (e) { alert(e.message); }
}

async function procStep(eid, i, changes) {
  try {
    const maj = await api('/api/articles/' + procArticleId + '/executions/' + eid + '/etapes/' + i, {
      method: 'PUT', body: JSON.stringify(changes)
    });
    procExecutions = procExecutions.map(x => (x.id === eid ? maj : x));
    procRender();
  } catch (e) { alert(e.message); procReload().catch(() => {}); }
}

async function procClose(e, statut) {
  const reste = e.total - e.faites;
  if (statut === 'terminee' && reste > 0 &&
      !confirm(reste + ' étape(s) ne sont pas cochées. Terminer quand même l’exécution ?')) return;
  if (statut === 'abandonnee' && !confirm('Abandonner cette exécution ? Elle restera dans l’historique.')) return;
  try {
    await api('/api/articles/' + procArticleId + '/executions/' + e.id + '/cloture', {
      method: 'POST', body: JSON.stringify({ statut })
    });
    procHistoryOpen = true;
    await procReload();
    notify(statut === 'terminee' ? 'Exécution terminée et archivée.' : 'Exécution abandonnée.');
  } catch (err) { alert(err.message); }
}
