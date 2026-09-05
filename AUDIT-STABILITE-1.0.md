# Audit de stabilité — OSM-BDC 1.0

> Document de constat, phase 1 du brief « OSM-BDC 1.0 ». Aucune correction n'est
> appliquée ici. Chaque point cite le code source à l'endroit exact du constat.
> À valider avant toute correction (phase 2).

Date : 2026-09-03. Base de code : après remise à niveau sur `osm-bdc-REFERENCE.zip`
(correctif du graphe), les trois suites de tests au vert (145 conformités
conventions, 151 tests API, 119 tests front).

---

## 1. Ce qui peut faire perdre des données

### 1.1 L'export JSON et les sauvegardes n'incluent jamais les pièces jointes ni les documents déposés — cas confirmé de perte réelle

**Constat.** `GET /api/export` (`server.js:1942-1945`) ne sérialise que
`{state, groups, history}` : aucun fichier binaire. Les sauvegardes périodiques et
manuelles suivent exactement le même principe — `lib/common/backup.js` le
documente lui-même en tête de fichier (lignes 6-8) : *« Les fichiers binaires
(pièces jointes, documents déposés) ne sont jamais inclus — ils restent sur
disque, sauvegarder le répertoire de données complet reste nécessaire pour
eux. »* `POST /api/import` (`server.js:1947-1971`) et `POST /api/backups/restore`
(`server.js:1830-1848`) font le mouvement inverse : ils remplacent entièrement
`state` (donc la liste des pièces jointes et documents) sans jamais toucher aux
répertoires `attachments/` et `documents/` sur disque.

Or rien, ni dans l'interface ni dans les messages de confirmation, ne prévient
l'utilisateur de cette limite :

- le bouton est intitulé sobrement « Exporter JSON » / « Importer JSON »
  (`public/index.html:18-19`) ;
- la confirmation d'import dit *« Remplacer toute la base de connaissance par
  cet export ? Une sauvegarde de sécurité sera créée. »*
  (`public/index.html:2605`) — la formulation laisse croire à une protection
  complète, alors que cette « sauvegarde de sécurité » (`server.js:1953-1954`)
  est elle-même un JSON sans binaires.

**Mécanisme de la perte.** Deux scénarios distincts produisent le même résultat
concret (fichiers inaccessibles, indiscernable d'une suppression) :

1. Un administrateur exporte le JSON en le croyant complet, puis restaure ce
   JSON seul sur une nouvelle installation ou après un nettoyage du disque : les
   entrées `documents`/`attachments` existent dans l'état restauré, mais
   pointent vers des fichiers absents (`404` au téléchargement).
2. Une restauration (sauvegarde ou import) plus ancienne que l'état courant
   réécrit `state.documents`/`state.articles[].attachments` avec la photographie
   d'un instant passé : tout ce qui a été déposé depuis devient orphelin sur
   disque — toujours présent en octets, mais sans plus aucune entrée dans
   `state` pour y accéder, donc perdu du point de vue de l'utilisateur.

C'est exactement le cas prioritaire confirmé par le commanditaire : perte réelle
de PDF et d'images après une restauration.

**Risque** : élevé (perte de contenu binaire, irréversible en pratique côté
application, alors que l'utilisateur croit avoir sauvegardé).
**Coût de correction** : moyen — deux volets indépendants :
(a) prévenir explicitement dans l'UI et dans les réponses API que l'export/la
sauvegarde JSON ne couvre pas les fichiers, et que sauvegarder `DATA_DIR` en
entier reste la seule sauvegarde complète ;
(b) faire de la sauvegarde/restauration une opération qui protège réellement les
binaires (archive incluant `attachments/`, `documents/`, ou au minimum : la
restauration ne supprime/n'orpheline jamais un fichier référencé par l'état
courant sans le signaler).
**Recommandation** : CORRIGER. C'est la priorité absolue de la phase 2
(2a) du brief.

### 1.2 Un `bdc.json` illisible fait repartir le serveur sur une base vide, sans alerte

**Constat.** `readJSON(file, fallback)` (`lib/common/atomic.js:16-18`) retourne le
`fallback` aussi bien quand le fichier est absent que quand il est présent mais
invalide (JSON corrompu). Au démarrage (`server.js:200-217`), les deux cas sont
traités identiquement : `state` est `null` → on réinitialise une base neuve et on
l'écrit immédiatement.

**Risque.** L'écriture elle-même est atomique (`writeJSON` : fichier `.tmp` puis
`rename`, donc `bdc.json` ne peut pas être corrompu par le mécanisme normal
d'écriture). Le risque vient d'ailleurs : une copie de disque interrompue, une
restauration partielle d'une archive `tar`, une édition manuelle ratée. Dans tous
ces cas, le serveur démarre silencieusement comme si c'était une toute première
installation. Les répertoires `attachments/`, `documents/`, `revisions/`
contiennent pourtant toujours tous les fichiers — désormais orphelins et
invisibles, sans qu'aucun journal ne signale qu'il s'agit d'un incident plutôt
que d'un premier lancement légitime.

**Risque** : moyen (peu probable en usage normal, mais silencieux et à fort
impact s'il survient).
**Coût de correction** : faible — distinguer « fichier absent » (premier
lancement) de « fichier présent mais illisible » (incident probable) ; dans ce
second cas, refuser de démarrer avec un message clair plutôt que réinitialiser.
**Recommandation** : CORRIGER, rattaché à la phase 2a (même famille de risque,
correction peu coûteuse).

### 1.3 Écriture des pièces jointes et documents non atomique

**Constat.** Contrairement à `writeJSON` (tmp + rename), l'écriture des binaires
utilise directement `fs.writeFileSync(cheminFinal, buffer)`
(`server.js:1597` pour les pièces jointes, `server.js:1683` pour les documents).

**Risque.** Le buffer est entièrement en mémoire avant l'écriture (pas de flux),
donc la fenêtre réelle de fichier tronqué référencé par `state` est étroite :
soit l'écriture aboutit et la métadonnée est ajoutée juste après, soit elle lève
une exception (disque plein) avant que la métadonnée ne soit enregistrée — dans
ce dernier cas on obtient au pire un fichier partiel orphelin sur disque (aucune
entrée dans `state` n'y fait référence), pas un fichier corrompu accessible
depuis l'application.
**Coût de correction** : faible (même patron que `atomic.js` : écrire en
`.tmp`, puis `renameSync`).
**Recommandation** : NON-BUT pour la 1.0 en l'état — la fenêtre de risque
réelle (fichier tronqué *référencé*) est négligeable, à la différence des
points 1.1 et 1.2. À corriger « au passage » si la phase 2a touche de toute
façon ce code, sans en faire un chantier séparé.

### 1.4 `/api/import` contourne la chaîne de migration

**Constat.** Le chargement au démarrage applique une chaîne de migrations
cumulative v1→v2→v3→v4 (`server.js:296-351`). `/api/import`
(`server.js:1947-1971`) ne repasse pas par cette chaîne : il complète juste
quelques champs par défaut (`categories`, `documents`, `templates`) puis force
directement `incoming.meta.version = 4` (`server.js:1964`), quelle que soit la
version réelle du JSON importé.

**Risque.** Importer un export très ancien (antérieur à la corbeille ou aux
catégories structurées) produirait un état marqué « v4 » sans en avoir
réellement la forme (`categorie` en chaîne au lieu de `categoryId`, absence de
`deleted`/`deletedAt`/`deletedBy`). Cas rare en usage courant, mais latent tant
que l'import et le démarrage n'empruntent pas le même chemin de mise à niveau.
**Coût de correction** : faible à moyen (faire passer l'objet importé par les
mêmes fonctions de migration que le démarrage, ou refuser l'import si sa version
est antérieure à la version courante).
**Recommandation** : CORRIGER, mais rattaché à la garantie de migration
(section 3), donc en phase 2c plutôt qu'en urgence 2a.

### 1.5 Fenêtre de perte inhérente à la fréquence des sauvegardes automatiques

**Constat.** Sauvegarde automatique toutes les 24 h (`BACKUP_INTERVAL_MS`,
`server.js`), 14 conservées par défaut (`BACKUP_KEEP`).

**Risque** : tout ce qui est créé ou modifié entre deux sauvegardes est perdu en
cas d'incident disque non couvert par ailleurs (hors du périmètre applicatif :
RAID, snapshots, sauvegarde système). Ce n'est pas un défaut de code, c'est une
limite de fréquence assumée.
**Recommandation** : NON-BUT — à documenter explicitement comme limite connue
plutôt qu'à considérer comme un manque.

---

## 2. Ce qui peut faire fuiter un accès

### 2.1 L'historique expose le titre des éléments purgés à tout compte authentifié — cas connu confirmé

**Constat.** `GET /api/history` (`server.js:1921-1938`) filtre les entrées par
droit d'accès en retrouvant l'article ou le document référencé dans
`state.articles`/`state.documents` et en appliquant `canSeeCategory`
(lignes 1927-1935). Mais la purge définitive — `purgeArticle`/`purgeDocument`
(`server.js:534-545`) — retire l'élément de ces tableaux, alors que les entrées
d'historique (`history.json`) sont permanentes et contiennent le titre en clair
(`addHistory`, `server.js:282-294`, champ `titre`). Quand l'élément n'est plus
retrouvé, le filtre bascule sur son cas par défaut : **visible**. Le code
documente lui-même cette limite à la ligne 1934 :
`return true; // contenu supprime : limite connue, voir CONTEXTE-PROJET`.

**Risque.** Dès qu'un élément restreint à un groupe est purgé — manuellement par
un administrateur, ou **automatiquement** après `TRASH_RETENTION_DAYS` (30 jours
par défaut, `purgeOldTrash`, `server.js:516-531`, déclenché sans aucune action
humaine au fil de `scheduledMaintenance`) — son titre devient lisible par
n'importe quel compte authentifié via `/api/history`, y compris pour du contenu
qui n'a jamais été destiné à être vu par ce compte. Le titre seul peut déjà être
une information sensible (nom d'une procédure de crise, intitulé d'un incident,
etc.).

**Risque** : moyen à élevé selon la sensibilité des titres concernés (fuite de
métadonnée, jamais de contenu).
**Coût de correction** : faible à moyen. Options envisageables : figer dans
l'entrée d'historique, au moment de la purge, l'information de restriction
connue à cet instant (pour permettre un filtrage rétroactif) ; ou plus simple,
anonymiser le champ `titre` des entrées dont l'élément référencé n'existe plus
dans `state` (garder l'action et l'auteur, perdre le titre) ; ou encore
restreindre par défaut aux administrateurs les entrées d'historique sans
élément retrouvable.
**Recommandation** : CORRIGER. C'est le point demandé en phase 2b du brief.

### 2.2 Sous-cas : la purge d'un élément déjà public fuit aussi, sans conséquence

Un élément purgé qui n'était restreint à aucun groupe fuit son titre par le même
mécanisme — sans effet puisqu'il était déjà visible de tous avant sa purge. Ce
n'est pas un point séparé : cela confirme simplement que le filtre actuel ne
distingue à aucun moment « élément public purgé » de « élément restreint
purgé » — il faudrait qu'il le fasse pour corriger 2.1 proprement.

### 2.3 Téléchargements de pièces jointes et de documents : rien trouvé au-delà de 2.1

`GET /api/attachments/:file` (`server.js:1610-1621`) et
`GET /api/documents/:id/file` (`server.js:1705-1711`) revérifient
`canSeeCategory` et l'état `deleted` sur l'élément vivant à chaque requête, sans
mise en cache de droit. C'est déjà couvert par les tests API existants
(« piece jointe restreinte : non-membre -> 404 », « non-membre : document
restreint -> 404 », etc.). Aucune fuite supplémentaire trouvée dans ces chemins.

---

## 3. Ce que le format de données promet

### 3.1 État actuel des migrations

Quatre versions de schéma se sont succédé, chaînées et rejouées automatiquement
au démarrage (`server.js:296-351`) :

- v1 → v2 : catégories en chaînes converties en entités, articles marqués
  `format: html`.
- v2 → v3 : ajout de la corbeille (`deleted`, `deletedAt`, `deletedBy`) sur
  articles et documents.
- v3 → v4 : ajout des modèles de page (`state.templates`, `meta.counterTpl`).

Chaque migration est déclenchée par comparaison `meta.version < N`, donc une
base très ancienne remonte automatiquement toute la chaîne en une seule
initialisation. C'est une bonne base pour un engagement de compatibilité — la
mécanique existe déjà et fonctionne, elle n'a simplement jamais été formulée
comme une promesse figée.

**Deux failles dans cette garantie, aujourd'hui :**

- `/api/import` ne suit pas cette chaîne (voir 1.4) : un JSON d'une version
  ancienne importé directement se retrouve marqué « v4 » sans avoir la forme
  attendue.
- Aucun test n'exerce aujourd'hui le contrat inverse : qu'une base v4 minimale,
  écrite à la main dans sa forme actuelle, se recharge sans migration ni perte
  après un changement de code futur. Les tests actuels vérifient que le code
  migre correctement une vieille structure, pas qu'il reconnaît et respecte
  la structure courante comme un plancher stable.

### 3.2 Ce qu'il faudrait figer pour la 1.0

- `state.meta.version` gelé à sa valeur actuelle (4) comme version plancher
  garantie : toute évolution de schéma après la 1.0 devient une migration
  `v4 → v5` explicite, jamais une modification rétroactive de la forme v4
  elle-même.
- Forme contractuelle (aujourd'hui implicite, à documenter et tester) d'un
  article — `id, ref, titre, format, contenu, contenuHtml, categoryId, tags,
  attachments[], deleted/deletedAt/deletedBy, statut, epingle, dateRevue,
  updatedAt/updatedBy` — d'un document, d'une catégorie et d'un groupe. Un
  renommage de champ sans migration dédiée casserait silencieusement une base
  1.x existante.

**Coût de correction** : moyen — écrire le test de non-régression « une base v4
minimale démarre et se recharge sans perte », aligner `/api/import` sur la
chaîne de migration du démarrage (1.4), et consigner dans
`CONTEXTE-PROJET_OSM-BDC.md` la version de schéma comme gelée à compter de la
1.0.
**Recommandation** : CORRIGER, en phase 2c comme prévu par le brief.

---

## Synthèse

| # | Constat | Risque | Coût | Recommandation | Phase |
|---|---|---|---|---|---|
| 1.1 | Export/sauvegarde JSON sans les binaires, restauration pouvant orpheliner ou casser des fichiers | Élevé | Moyen | Corriger | 2a (priorité absolue) |
| 1.2 | `bdc.json` illisible → réinitialisation silencieuse | Moyen | Faible | Corriger | 2a |
| 1.3 | Écriture non atomique des binaires | Faible | Faible | Non-but (correction opportuniste) | — |
| 1.4 | `/api/import` contourne la chaîne de migration | Faible à moyen | Faible à moyen | Corriger | 2c |
| 1.5 | Fenêtre de 24 h entre sauvegardes | Assumé | — | Non-but (documenter) | — |
| 2.1 | Historique : titre des éléments purgés visible par tous | Moyen à élevé | Faible à moyen | Corriger | 2b |
| 2.2 | Purge d'un élément public (sans conséquence) | Nul | — | Inclus dans 2.1 | 2b |
| 2.3 | Téléchargements pièces jointes/documents | — | — | Rien à corriger | — |
| 3.1/3.2 | Garantie de migration non formalisée, `/api/import` hors chaîne | Moyen | Moyen | Corriger | 2c |

Aucune correction n'a été appliquée à ce stade. Ce document attend validation
avant l'ouverture de la phase 2.
