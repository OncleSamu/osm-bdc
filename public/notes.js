// OSM-BDC - Prise de notes : capture rapide et note du jour.
//
// Capture rapide (touche « c », bouton « Note rapide » de l'en-tete, saut rapide) :
// une petite fenetre, on tape, Ctrl+Entree enregistre. La note devient un article
// Markdown en brouillon dans « Notes > Boîte de réception », titre tire de la
// premiere ligne. Rien a choisir au moment d'ecrire : on range plus tard, par
// glisser-deposer dans l'arborescence.
//
// Note du jour (touche « j », bouton du Sommaire, saut rapide) : ouvre la page
// « Journal AAAA-MM-JJ » de « Notes > Journal », creee au premier appel de la
// journee a partir d'un squelette (notes, a faire, lien vers la veille).
//
// Les categories « Notes », « Boîte de réception » et « Journal » sont creees a la
// demande, au premier usage. Aucune route serveur ajoutee.
// Charge AVANT app.js : utilise ses globales uniquement a l'appel.

'use strict';

const NOTES_ROOT = 'Notes';
const NOTES_INBOX = 'Boîte de réception';
const NOTES_JOURNAL = 'Journal';

// Categorie au chemin donne (noms compares sans accents ni casse), creee si absente.
async function notesEnsureCategory(chemin) {
  let parentId = null;
  for (const nom of chemin) {
    let cat = CATEGORIES.find(c => (c.parentId || null) === parentId &&
      normTitleClient(c.name) === normTitleClient(nom));
    if (!cat) {
      cat = await api('/api/categories', { method: 'POST', body: JSON.stringify({ name: nom, parentId }) });
      CATEGORIES = await api('/api/categories');
    }
    parentId = cat.id;
  }
  return parentId;
}

function notesIsoDate(d) {
  const x = d || new Date();
  return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0');
}
function notesJournalTitle(d) { return 'Journal ' + notesIsoDate(d); }

// --- Note du jour ---------------------------------------------------------------
async function openDailyNote() {
  if (!leaveEditIfNeeded()) return;
  const titre = notesJournalTitle();
  const existe = ARTICLES.find(a => normTitleClient(a.titre) === normTitleClient(titre));
  if (existe) { goToTab('contenu'); openArticle(existe.id); return; }
  if (!canWrite()) { notify('La note du jour n’existe pas encore (création réservée aux rédacteurs).'); return; }
  try {
    const catId = await notesEnsureCategory([NOTES_ROOT, NOTES_JOURNAL]);
    // derniere note de journal anterieure, pour chainer les jours entre eux
    const precedentes = ARTICLES.filter(a => /^Journal \d{4}-\d{2}-\d{2}$/.test(a.titre) && a.titre < titre)
      .sort((a, b) => (a.titre < b.titre ? 1 : -1));
    const veille = precedentes[0];
    const jour = new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    const contenu = '*' + jour.charAt(0).toUpperCase() + jour.slice(1) + '*\n\n' +
      '## Notes\n\n\n\n## À faire\n\n- [ ] \n\n## Liens\n\n' +
      (veille ? 'Jour précédent : [[' + veille.titre + ']]\n' : '');
    const a = await api('/api/articles', { method: 'POST', body: JSON.stringify({
      titre, format: 'markdown', statut: 'publie', categoryId: catId, tags: ['journal'], contenu
    }) });
    await loadAll();
    goToTab('contenu');
    const cree = ARTICLES.find(x => x.id === a.id);
    if (cree) startArticleEdit(cree);
    notify('Note du jour créée.');
  } catch (e) { alert(e.message); }
}

// --- Capture rapide --------------------------------------------------------------
function openQuickCapture() {
  if (!canWrite()) return;
  const m = document.getElementById('modal-capture');
  const zone = document.getElementById('capture-text');
  zone.value = '';
  document.getElementById('capture-status').textContent = '';
  m.classList.add('open');
  zone.focus();
}
function closeQuickCapture() { document.getElementById('modal-capture').classList.remove('open'); }

// Titre d'une note : sa premiere ligne non vide (sans marqueurs Markdown), sinon
// la date et l'heure.
function notesTitleFrom(texte) {
  const ligne = String(texte).split('\n').map(l => l.trim()).find(Boolean) || '';
  const propre = ligne.replace(/^#{1,6}\s+/, '').replace(/^[-*+]\s+(\[[ xX]\]\s+)?/, '').replace(/[*_`[\]]/g, '').trim();
  if (propre) return propre.length > 80 ? propre.slice(0, 79) + '…' : propre;
  const d = new Date();
  return 'Note du ' + d.toLocaleDateString('fr-FR') + ' ' + d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
}

async function saveQuickCapture(ouvrir) {
  const zone = document.getElementById('capture-text');
  const texte = zone.value.trim();
  if (!texte) { closeQuickCapture(); return; }
  const status = document.getElementById('capture-status');
  status.textContent = 'Enregistrement…';
  try {
    const catId = await notesEnsureCategory([NOTES_ROOT, NOTES_INBOX]);
    const titre = notesTitleFrom(texte);
    // la premiere ligne sert de titre : on ne la repete pas dans le corps
    const lignes = texte.split('\n');
    const premiere = lignes.findIndex(l => l.trim());
    const corps = notesTitleFrom(lignes[premiere] || '') === titre ? lignes.slice(premiere + 1).join('\n').trim() : texte;
    const a = await api('/api/articles', { method: 'POST', body: JSON.stringify({
      titre, format: 'markdown', statut: 'brouillon', categoryId: catId, tags: ['note'], contenu: corps
    }) });
    closeQuickCapture();
    await loadAll();
    if (ouvrir) { goToTab('contenu'); openArticle(a.id); }
    notify('Note « ' + titre + ' » rangée dans ' + NOTES_ROOT + ' > ' + NOTES_INBOX + '.');
  } catch (e) { status.textContent = ''; alert(e.message); }
}

(function wireNotes() {
  const zone = document.getElementById('capture-text');
  if (!zone) return;
  document.getElementById('btn-capture-save').addEventListener('click', () => saveQuickCapture(false));
  document.getElementById('btn-capture-open').addEventListener('click', () => saveQuickCapture(true));
  document.getElementById('btn-capture-cancel').addEventListener('click', closeQuickCapture);
  zone.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); saveQuickCapture(e.shiftKey); }
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeQuickCapture(); }
  });
  document.getElementById('btn-quick-capture').addEventListener('click', openQuickCapture);
  document.getElementById('home-daily-note').addEventListener('click', openDailyNote);
  // Raccourcis hors saisie : c = capture rapide, j = note du jour
  document.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const t = e.target;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
    if (document.querySelector('.modal.open')) return;
    const k = e.key.toLowerCase();
    if (k === 'c' && canWrite()) { e.preventDefault(); openQuickCapture(); }
    else if (k === 'j') { e.preventDefault(); openDailyNote(); }
  });
})();
