// OSM-BDC - Rendu HTML autonome pour impression / export PDF (article ou branche)
// Aucune bibliotheque PDF embarquee : le navigateur produit le PDF via
// "Enregistrer au format PDF".

'use strict';

const { escHtml, fmtDateFr } = require('./text');

const STATUS_LABELS = { brouillon: 'Brouillon', publie: 'Publié', archive: 'Archivé' };

const PRINT_CSS =
  'body{font-family:"Segoe UI",Arial,sans-serif;color:#111;background:#fff;max-width:19cm;' +
    'margin:0 auto;padding:18px;line-height:1.55;font-size:11.5pt}' +
  'header{border-bottom:2px solid #3b82f6;padding-bottom:10px;margin-bottom:18px}' +
  'h1{font-size:20pt;margin:0 0 6px 0}' +
  '.meta{color:#555;font-size:9.5pt}' +
  '.meta span{margin-right:14px}' +
  '.tags span{display:inline-block;border:1px solid #ccc;border-radius:10px;padding:1px 8px;' +
    'margin:2px 4px 2px 0;font-size:9pt;color:#333}' +
  'h2{font-size:15pt;margin:18px 0 6px 0;border-bottom:1px solid #ddd;padding-bottom:3px}' +
  'h3{font-size:13pt;margin:14px 0 4px 0}h4{font-size:11.5pt;margin:12px 0 4px 0}' +
  'img{max-width:100%;height:auto;border:1px solid #ddd;border-radius:4px}' +
  'table{border-collapse:collapse;margin:10px 0;width:100%}' +
  'th,td{border:1px solid #bbb;padding:5px 9px;text-align:left;font-size:10.5pt}' +
  'th{background:#f1f5f9}' +
  'pre{background:#f6f8fa;border:1px solid #ddd;border-radius:4px;padding:8px 10px;' +
    'white-space:pre-wrap;font-size:9.5pt}' +
  'code{background:#f6f8fa;padding:1px 4px;border-radius:3px;font-size:9.5pt}' +
  'blockquote{border-left:3px solid #3b82f6;margin:10px 0;padding:2px 12px;color:#444}' +
  'details{border:1px solid #ddd;border-radius:4px;padding:6px 10px;margin:10px 0;background:#f8fafc}' +
  'summary{font-weight:600;cursor:pointer}' +
  'a{color:#1d4ed8}' +
  'footer{margin-top:26px;border-top:1px solid #ddd;padding-top:8px;color:#666;font-size:9pt}' +
  '.toc{margin:18px 0;padding:14px 18px;background:#f8fafc;border:1px solid #ddd;border-radius:6px}' +
  '.toc h2{margin-top:0;border:none}.toc ul{margin:6px 0 0 0;padding-left:20px}' +
  '.toc a{color:#1d4ed8;text-decoration:none}' +
  '.chapitre{font-size:16pt;margin:26px 0 10px 0;padding:6px 10px;background:#eff6ff;' +
    'border-left:4px solid #3b82f6;border-bottom:none}' +
  '.article-bloc{page-break-before:always}.article-bloc:first-of-type{page-break-before:auto}' +
  '@media print{body{padding:0}a{text-decoration:none}' +
    'h1,h2,h3,h4{page-break-after:avoid}img,table,pre,blockquote{page-break-inside:avoid}' +
    '.chapitre{page-break-before:auto}}';

function articleHeaderHtml(article, chemin) {
  return '<header><h1>' + escHtml(article.titre) + '</h1><div class="meta">' +
    '<span>' + escHtml(article.ref) + '</span>' +
    (chemin ? '<span>' + escHtml(chemin) + '</span>' : '') +
    '<span>' + escHtml(STATUS_LABELS[article.statut] || article.statut) + '</span>' +
    '<span>Version du ' + escHtml(fmtDateFr(article.updatedAt)) + '</span>' +
    '<span>Par ' + escHtml(article.updatedBy) + '</span></div>' +
    ((article.tags || []).length
      ? '<div class="tags">' + article.tags.map(t => '<span>' + escHtml(t) + '</span>').join('') + '</div>'
      : '') +
  '</header>';
}

// Resout les liens internes <a href="#ART-xxxx"> / <a href="#DOC-xxxx"> dans
// l'HTML imprimable : remplace la reference brute par le titre actuel de la
// cible (en respectant titleByRef deja filtre selon les acces), et relie vers
// l'ancre #art-<id> quand la cible fait partie de la meme branche exportee.
function resolvePrintLinks(html, titleByRef, branchIdByRef) {
  if (!titleByRef) return String(html || '');
  return String(html || '').replace(
    /<a\b([^>]*)href="#((?:ART|DOC)-\d{1,6})"([^>]*)>([^<]*)<\/a>/gi,
    (full, before, rawRef, after, label) => {
      const ref = rawRef.toUpperCase();
      const targetTitle = titleByRef.get(ref);
      const text = (targetTitle && label.trim().toUpperCase() === ref) ? escHtml(targetTitle) : label;
      const href = (branchIdByRef && branchIdByRef.has(ref))
        ? '#art-' + branchIdByRef.get(ref)
        : '#' + ref;
      return '<a' + before + 'href="' + href + '"' + after + '>' + text + '</a>';
    }
  );
}

function printableHtml(article, chemin, options) {
  const opt = options || {};
  const appTitle = opt.appTitle || 'OSM-BDC';
  const bodyHtml = opt.titleByRef
    ? resolvePrintLinks(article.contenuHtml, opt.titleByRef, null)
    : article.contenuHtml;
  return '<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8">' +
    '<title>' + escHtml(article.ref + ' - ' + article.titre) + '</title>' +
    '<style>' + PRINT_CSS + '</style></head><body>' +
    articleHeaderHtml(article, chemin) +
    (bodyHtml || '<p><i>Article vide.</i></p>') +
    '<footer>Document issu de ' + escHtml(appTitle) + ', base de connaissance interne. ' +
      'Créé le ' + escHtml(fmtDateFr(article.createdAt)) + ' par ' + escHtml(article.createdBy) + '. ' +
      'Édité le ' + escHtml(fmtDateFr(new Date().toISOString())) + '.</footer>' +
    (opt.autoPrint ? '<script>window.addEventListener("load",function(){setTimeout(window.print,300)});</scr' + 'ipt>' : '') +
    '</body></html>';
}

function branchPrintableHtml(categorie, chemin, articles, options) {
  const opt = options || {};
  const appTitle = opt.appTitle || 'OSM-BDC';
  const pathOf = opt.pathOf || (() => '');
  const branchIdByRef = new Map(articles.map(a => [a.ref, a.id]));
  const parArticle = articles.map(a => ({ a, chemin: pathOf(a.categoryId) }));
  let toc = '', corps = '', dernierChemin = null;
  parArticle.forEach(({ a, chemin: c }) => {
    toc += '<li><a href="#art-' + a.id + '">' + escHtml(a.titre) + '</a> — ' + escHtml(c) + '</li>';
    if (c !== dernierChemin) { corps += '<h2 class="chapitre">' + escHtml(c) + '</h2>'; dernierChemin = c; }
    const bodyHtml = opt.titleByRef
      ? resolvePrintLinks(a.contenuHtml, opt.titleByRef, branchIdByRef)
      : a.contenuHtml;
    corps += '<div class="article-bloc" id="art-' + a.id + '">' +
      articleHeaderHtml(a, c) +
      (bodyHtml || '<p><i>Article vide.</i></p>') +
      '</div>';
  });
  return '<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8">' +
    '<title>' + escHtml(categorie.name) + ' — export</title>' +
    '<style>' + PRINT_CSS + '</style></head><body>' +
    '<header><h1>Export de la catégorie « ' + escHtml(categorie.name) + ' »</h1><div class="meta">' +
      (chemin ? '<span>' + escHtml(chemin) + '</span>' : '') +
      '<span>' + articles.length + ' article(s)</span>' +
      '<span>Exporté le ' + escHtml(fmtDateFr(new Date().toISOString())) + '</span></div></header>' +
    (articles.length
      ? '<div class="toc"><h2>Table des matières</h2><ul>' + toc + '</ul></div>' + corps
      : '<p><i>Aucun article dans cette branche.</i></p>') +
    '<footer>Document issu de ' + escHtml(appTitle) + ', base de connaissance interne.</footer>' +
    (opt.autoPrint ? '<script>window.addEventListener("load",function(){setTimeout(window.print,300)});</scr' + 'ipt>' : '') +
    '</body></html>';
}

module.exports = {
  STATUS_LABELS,
  PRINT_CSS,
  articleHeaderHtml,
  resolvePrintLinks,
  printableHtml,
  branchPrintableHtml
};
