// OSM-BDC - Classification de fichiers, envoi securise et copies atomiques
// Regle de securite [S18] : on ne sert JAMAIS en ligne un type pouvant executer
// du script dans notre origine (html, svg, xml, js...). Ces fichiers restent
// telechargeables en piece jointe uniquement, avec nosniff.

'use strict';

const fs = require('fs');
const path = require('path');

const VIEWABLE = {
  '.pdf':  { mime: 'application/pdf', vue: 'pdf' },
  '.png':  { mime: 'image/png', vue: 'image' },
  '.jpg':  { mime: 'image/jpeg', vue: 'image' },
  '.jpeg': { mime: 'image/jpeg', vue: 'image' },
  '.gif':  { mime: 'image/gif', vue: 'image' },
  '.webp': { mime: 'image/webp', vue: 'image' },
  '.avif': { mime: 'image/avif', vue: 'image' },
  '.bmp':  { mime: 'image/bmp', vue: 'image' },
  '.txt':  { mime: 'text/plain; charset=utf-8', vue: 'texte' },
  '.md':   { mime: 'text/plain; charset=utf-8', vue: 'texte' },
  '.csv':  { mime: 'text/plain; charset=utf-8', vue: 'texte' },
  '.log':  { mime: 'text/plain; charset=utf-8', vue: 'texte' },
  '.json': { mime: 'text/plain; charset=utf-8', vue: 'texte' },
  '.conf': { mime: 'text/plain; charset=utf-8', vue: 'texte' },
  '.mp4':  { mime: 'video/mp4', vue: 'video' },
  '.webm': { mime: 'video/webm', vue: 'video' },
  '.mp3':  { mime: 'audio/mpeg', vue: 'audio' },
  '.wav':  { mime: 'audio/wav', vue: 'audio' },
  '.ogg':  { mime: 'audio/ogg', vue: 'audio' }
};

// Types explicitement interdits d'affichage en ligne (risque de script dans
// notre origine) : toujours servis en telechargement, quel que soit le parametre.
const NEVER_INLINE = new Set(['.html', '.htm', '.xhtml', '.svg', '.xml', '.js', '.mhtml', '.xsl']);

function fileKind(name) {
  const ext = path.extname(String(name || '')).toLowerCase();
  if (NEVER_INLINE.has(ext)) return { ext, mime: 'application/octet-stream', vue: 'telechargement', inline: false };
  const v = VIEWABLE[ext];
  if (!v) return { ext, mime: 'application/octet-stream', vue: 'telechargement', inline: false };
  return { ext, mime: v.mime, vue: v.vue, inline: true };
}

function sendFile(req, res, fullPath, displayName) {
  const kind = fileKind(displayName);
  const forceDownload = req.query.download === '1' || !kind.inline;
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Type', forceDownload ? 'application/octet-stream' : kind.mime);
  const ascii = String(displayName).replace(/[^\x20-\x7E]/g, '_').replace(/"/g, "'");
  res.setHeader('Content-Disposition',
    (forceDownload ? 'attachment' : 'inline') + '; filename="' + ascii + '"; filename*=UTF-8\'\'' +
    encodeURIComponent(displayName));
  res.sendFile(fullPath, err => { if (err && !res.headersSent) res.status(404).end(); });
}

// Ecriture atomique d'un binaire (AUDIT-STABILITE-1.0.md point 1.3) : fichier
// temporaire puis rename, jamais d'ecriture directe sur le fichier final.
function writeBinaryAtomic(fullPath, buffer) {
  const tmp = fullPath + '.tmp';
  fs.writeFileSync(tmp, buffer);
  fs.renameSync(tmp, fullPath);
}

// Copie non destructive : ecrase les fichiers de meme nom, n'efface jamais
// rien de present dans destDir qui ne serait pas dans srcDir. Pour les
// binaires immuables (attachments/, documents/), preferHardlink tente un lien
// dur (fs.linkSync) afin d'eviter de multiplier par BACKUP_KEEP l'espace disque,
// avec repli transparent sur une copie normale si le systeme de fichiers ne le
// supporte pas.
function copyDirInto(srcDir, destDir, preferHardlink) {
  fs.mkdirSync(destDir, { recursive: true });
  if (!fs.existsSync(srcDir)) return;
  if (!preferHardlink) {
    fs.cpSync(srcDir, destDir, { recursive: true, force: true, errorOnExist: false });
    return;
  }
  for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
    const src = path.join(srcDir, entry.name);
    const dst = path.join(destDir, entry.name);
    if (entry.isDirectory()) {
      copyDirInto(src, dst, true);
    } else if (entry.isFile()) {
      try {
        if (fs.existsSync(dst)) fs.unlinkSync(dst);
        fs.linkSync(src, dst);
      } catch (e) {
        fs.copyFileSync(src, dst);
      }
    }
  }
}

module.exports = {
  VIEWABLE,
  NEVER_INLINE,
  fileKind,
  sendFile,
  writeBinaryAtomic,
  copyDirInto
};
