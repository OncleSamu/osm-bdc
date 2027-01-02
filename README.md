# OSM-BDC — Base de connaissance

Base de connaissance de la suite OSM : articles rédigés dans l'application (éditeur riche
ou **Markdown**, au choix par article), import de fichiers Markdown, **bibliothèque
documentaire** (PDF et autres), le tout rangé dans une **arborescence de catégories et
sous-catégories** dont l'accès peut être **restreint à des groupes d'utilisateurs**
(exemple : la branche « Sécurité > PSSI » réservée au groupe « RSSI »).

Depuis la version 1.5, OSM-BDC sert à égalité quatre usages : **prise de notes** (note
rapide, note du jour), **procédures** (responsable, check-lists exécutables et tracées),
**documentation** (intégration d'une page, d'une section ou d'un PDF dans une autre) et
**wiki** (arborescence unique, liens `[[Nom de la page]]`, graphe local, mentions non
liées, deux pages côte à côte, propriétés et vue tableau). Installation en une commande
Docker, voir plus bas.

## Fonctionnalités

- **Articles** : référence automatique `ART-xxxx`, titre, catégorie, tags, statuts
  Brouillon / Publié / Archivé, épinglage, pièces jointes (5 Mo), recherche globale.
- **Deux formats de rédaction** au choix par article : éditeur riche ou **Markdown**
  (rendu côté serveur, tableaux compris). Un badge `MD` signale les articles Markdown.
- **Aperçu Markdown en direct** : pendant la rédaction, le rendu s'affiche à côté du
  texte. L'aperçu est produit par le serveur, il est donc strictement identique à ce qui
  sera enregistré (même conversion, même assainissement). Repliable.
- **Barre d'outils compacte** : annuler/rétablir, styles de paragraphe, gras/italique/
  souligné/barré, listes et retraits, alignement, et un menu « Insérer » regroupant
  image, tableau, liens, encadrés, séparateur et date. Couleur, surlignage, police et
  taille sont rangés dans deux menus déroulants. Seules les propriétés de typographie et
  de mise en page sont conservées à l'enregistrement : tout autre style est retiré.
- **Tableaux personnalisables** : insertion au format « colonnes x lignes », puis une
  barre contextuelle apparaît dès que le curseur est dans un tableau — ajouter ou
  supprimer une ligne ou une colonne, basculer la ligne d'en-tête, passer en pleine
  largeur, supprimer le tableau.
- **Placement des images** : cliquer sur une image affiche une barre contextuelle —
  aligner à gauche, centrer, aligner à droite, habiller le texte autour, redimensionner
  (25 / 50 / 75 / 100 %), monter ou descendre l'image dans le texte, la retirer.
- **Aide Markdown** : une barre d'outils dédiée insère la syntaxe (titres, gras, listes,
  tâches à cocher, citations, blocs de code, liens, liens internes, images, tableaux) et
  un mémo repliable détaille toute la syntaxe avec des exemples.
- **Export PDF** : le bouton « Exporter en PDF » d'un article ouvre une version
  imprimable mise en page (en-tête, métadonnées, sauts de page maîtrisés) et lance la
  boîte d'impression du navigateur, où il suffit de choisir « Enregistrer au format
  PDF ».
- **Import Markdown** : sélectionnez un ou plusieurs fichiers `.md`, chacun devient un
  article en brouillon (titre repris du premier `# titre` du fichier, sinon du nom du
  fichier), rangé dans la catégorie sélectionnée. Sélectionnez **en même temps** leurs
  images et PDF : ils sont rattachés aux articles qui les citent et les liens relatifs
  (`![schéma](images/schema.png)`) sont corrigés — un dossier exporté d'Obsidian, de
  Joplin ou de GitHub arrive complet.
- **Glisser-déposer des fichiers sur la liste** : les PDF, images et autres fichiers
  deviennent des documents de la bibliothèque, dans la catégorie affichée ; les `.md`
  deviennent des articles (avec les images déposées en même temps).
- **Images, PDF et fichiers dans les articles** : un seul bouton « Image / PDF », ou un
  simple glisser-déposer ou collage dans l'éditeur (riche ou Markdown), pour une image,
  un PDF ou tout autre fichier. Le fichier est rattaché à l'article et inséré dans le
  texte : une image s'affiche, un **PDF s'affiche avec son aperçu intégré** (boutons
  Ouvrir et Télécharger), tout autre fichier devient un lien. En Markdown, même syntaxe
  pour une image et un PDF : `![nom](fichier)`. Un PDF de plus de 5 Mo (scan) est
  déposé automatiquement dans la bibliothèque (20 Mo) et lié depuis l'article. Indispensable pour rédiger de vraies procédures illustrées.
  Un clic sur une image de l'article l'ouvre en taille réelle. Seules les images
  **hébergées par l'outil** sont acceptées : aucune image externe n'est chargée.
- **Prise de notes** : **Note rapide** (bouton de l'en-tête, touche `c`) ouvre une petite
  fenêtre ; on tape, `Ctrl+Entrée` enregistre. La première ligne devient le titre et la
  note est rangée en brouillon dans *Notes > Boîte de réception*, à classer plus tard
  par glisser-déposer. **Note du jour** (bouton du Sommaire, touche `j`) ouvre ou crée
  « Journal AAAA-MM-JJ » dans *Notes > Journal*, avec un squelette (notes, à faire) et
  un lien vers le jour précédent. Les catégories sont créées au premier usage.
- **Procédures exécutables** : toute page qui contient des cases `[ ]` peut être
  **exécutée** (« Démarrer une exécution » sous la page) : chaque étape cochée garde
  qui l'a faite et quand, avec une note facultative, puis on termine ou abandonne.
  Le texte de la procédure n'est jamais modifié ; l'historique des exécutions (date,
  personne, durée, étapes faites, détail) reste sous la page. Ouvert à tout compte qui
  voit la page, lecture seule comprise, comme les commentaires. Champ **Responsable**
  (qui tient la page à jour) dans les propriétés de l'article, affiché sur la page et
  dans la liste.
- **Propriétés et vue tableau** : des propriétés libres « nom : valeur » sur chaque
  article (Version, Système, Criticité…), saisies dans ses propriétés (les noms déjà
  utilisés sont proposés) et affichées en tête de page. Le bouton **Vue tableau** de la
  liste montre les articles affichés (mêmes filtres : catégorie, tag, statut,
  recherche) en tableau, avec responsable, date de revue et une colonne par propriété,
  tri par clic sur un en-tête, filtre sur toutes les colonnes et **export CSV**.
- **Bibliothèque documentaire** : dépôt de documents (20 Mo maximum) avec référence
  `DOC-xxxx`, description, tags, catégorie.
- **Consultation des documents dans le navigateur** : les PDF s'affichent directement
  dans une visionneuse intégrée, ainsi que les images, les fichiers texte
  (txt, md, csv, log, json, conf) et les fichiers audio et vidéo. Les formats
  bureautiques et les archives restent téléchargeables. Par choix de sécurité, les
  fichiers pouvant exécuter du code (HTML, SVG, XML, JS) ne sont **jamais** affichés
  dans la page : ils sont uniquement téléchargeables.
- **Catégories et sous-catégories** : arborescence libre, contenu déplaçable, compteurs,
  la sélection d'une catégorie affiche aussi le contenu de ses sous-catégories.
- **Arborescence unique dans la barre latérale** : un seul arbre pour tout l'outil,
  visible depuis le Sommaire comme depuis les pages, qui montre les catégories **et**
  leurs articles et documents. La page ouverte y est surlignée et sa branche dépliée
  automatiquement ; l'état replié/déplié est mémorisé par navigateur. Un champ
  « Filtrer l'arborescence » (sans accents ni casse) déplie ce qui correspond.
  Tout se gère sur place : bouton « + » pour un nouvel article dans une catégorie,
  **clic droit** (ou bouton « … », ou Maj+F10) pour le menu (nouvelle sous-catégorie,
  renommer, déplacer vers…, propriétés et accès, export PDF de la branche, corbeille),
  **renommage en ligne** (F2 ou double-clic), **glisser-déposer** des articles,
  documents et catégories (zone « racine » en bas de l'arbre pendant le glisser d'une
  catégorie). Un déplacement qui fait entrer un contenu dans une branche restreinte,
  ou l'en fait sortir, demande confirmation. Navigation au clavier : flèches, Entrée.
- **Accès par groupes** : l'administrateur crée des groupes d'utilisateurs et peut
  restreindre une catégorie à un ou plusieurs groupes. La restriction s'applique à toute
  la branche (articles, documents, pièces jointes, historique) et est appliquée **côté
  serveur** ; un contenu inaccessible répond 404, son existence n'est pas révélée.
  Le marqueur `[R]` signale une branche restreinte. Les administrateurs voient tout.
- **Modèles de page** : à la création d'un article, partez d'un squelette prêt à
  l'emploi. Six modèles sont fournis — Note, Procédure, Compte rendu de réunion, Fiche
  de configuration, Document de référence (politique, plan : structure adaptée à une
  PSSI, un PCA ou un PRA, avec rôles, contrôle et cycle de vie) et Fiche de test ou
  d'exercice. N'importe quel article peut devenir un modèle depuis sa page, et les
  modèles se gèrent dans l'onglet Administration.
- **Titre propre à votre instance** : l'application s'appelle comme vous le décidez
  (« Wiki interne », « Base documentaire »...), réglable dans Administration ou par la
  variable `APP_TITLE` au premier démarrage. Le titre apparaît dans l'en-tête et dans
  les documents exportés en PDF.
- **Recherche plein texte et recherche avancée** : la recherche porte sur le **corps des
  articles**, les titres, références, tags et descriptions de documents, avec extrait du
  passage trouvé et terme surligné. Le panneau « Recherche avancée » ajoute des filtres
  (catégorie et sa branche, tag, auteur, statut, format, modifié depuis, type de
  contenu), utilisables seuls ou combinés à des mots-clés. Opérateurs disponibles :
  `"expression exacte"` et `-motAExclure` ; plusieurs mots sont tous exigés.
  Couvre aussi le texte à l'intérieur des documents PDF déposés (extraction à
  l'import, bibliothèque JS pure, aucune dépendance native).
- **Rapport d'entretien** : un onglet dédié signale ce qui se dégrade avec le temps —
  liens internes morts, articles publiés non relus depuis la période choisie, brouillons
  oubliés, articles quasiment vides, articles que personne ne cite, contenu sans
  catégorie ou sans tag, images jointes jamais insérées, catégories vides. Chaque ligne
  ouvre directement le contenu concerné.
- **Liens internes par titre, façon Obsidian** : écrivez `[[Nom de la page]]` (ou
  `[[Nom de la page|autre libellé]]`) pour lier un article ou un document par son titre,
  sans accents ni casse à respecter. Taper `[[` propose les pages existantes et insère
  leur titre ; un titre qui n'existe pas encore peut être lié tout de suite (« Nouvelle
  page ») : le lien s'affiche en rouge et un clic **crée la page**, titre pré-rempli,
  dans la même catégorie. **Renommer une page met à jour** les liens `[[ancien titre]]`
  des autres pages. L'adresse `.../#page/Nom%20de%20la%20page` ouvre aussi une page.
  La forme par référence `[[ART-0007]]` (ou `[[ART-0007|libellé]]`) reste valable : son
  libellé suit le titre actuel. Les deux formes comptent dans « Cité par », le graphe
  et les liens morts du rapport d'entretien.
- **Intégrations `![[...]]`** : `![[Nom de la page]]` insère le contenu d'une autre page,
  `![[Nom de la page#Section]]` une seule section (jusqu'au titre suivant de même
  niveau), `![[ART-0007]]` par référence, `![[schema.png]]` ou `![[procedure.pdf]]` un
  document (image affichée, PDF dans la visionneuse, texte en clair, autre format en
  fiche de téléchargement), `![[...|légende]]` avec une légende. Le contenu intégré est
  toujours celui du moment, filtré par les droits du lecteur : un texte de référence
  (prérequis, avertissement) s'écrit une fois et se met à jour partout. Boucles et
  imbrications excessives (plus de 3) sont signalées au lieu d'être suivies. Les cases
  d'une procédure intégrée comptent comme étapes de l'exécution de la page hôte.
- **Voisinage de chaque page** : sous l'article, un **mini-graphe local** montre la page
  au centre, les pages qu'elle cite et celles qui la citent (trait plein, pointillé ou
  épais pour les deux sens), et les liens entre ces voisines ; un clic ouvre la page,
  « Graphe complet » bascule vers l'onglet Graphe. À côté, les **mentions non liées**
  listent les pages qui écrivent le titre en toutes lettres sans faire de lien, avec
  l'extrait ; « Lier » transforme la première mention en `[[Titre]]` (hors code, liens,
  titres et tableaux Markdown), ou propose d'ouvrir la page si elle est écrite autrement.
- **Deux pages côte à côte** : **Maj+clic** sur un lien interne (ou sur une page de
  l'arborescence, ou « Ouvrir à côté » dans son menu) ouvre la page dans un panneau à
  droite, sans quitter la page principale. Les liens du panneau naviguent dans le
  panneau (Maj+clic : dans la vue principale), « Ouvrir ici » l'y bascule, Échap le
  ferme. Le panneau reste affiché pendant l'édition, pour rédiger une procédure avec sa
  référence sous les yeux. Sur un écran étroit, il passe sous la page.
- **Une page par article et par document** : ouvrir un contenu affiche sa propre page
  (la liste s'efface, un bouton ramène à la liste), avec fil d'Ariane, sommaire des
  titres, métadonnées, pièces jointes et liens entrants. Chaque page a son adresse
  partageable : `.../#ART-0007` pour un article, `.../#DOC-0001` pour un document.
- **Édition dans la page** : le bouton « Modifier » (en haut et en bas de chaque page)
  ouvre le formulaire à la place de la page, sans fenêtre modale — même principe pour la
  fiche d'un document. La barre Enregistrer / Annuler reste visible en bas d'écran même
  sur un long article, et quitter l'édition avec des modifications non enregistrées
  demande confirmation. Après enregistrement, on revient directement sur la page.
- **Navigation** : onglet **Sommaire** (vue d'ensemble : épinglés, favoris, mes articles,
  modifiés récemment) avec l'arborescence latérale, **sommaire automatique**
  des titres à l'intérieur d'un article, **fil d'Ariane** cliquable.
- **Historique** : audit log (qui / quand / quoi) sur les 2000 dernières actions.
- **Versions d'article** : chaque enregistrement qui modifie le titre ou le contenu
  archive la version précédente (30 dernières par article). Bouton « Versions » sur la
  fiche : comparaison ligne à ligne avec la version actuelle et restauration en un clic
  (la version courante est elle-même archivée avant d'être remplacée).
- **Corbeille** : la suppression d'un article ou d'un document est réversible. L'élément
  sort des listes et des accès directs, reste consultable dans l'onglet Corbeille (admin),
  et peut être restauré. La purge définitive est manuelle et explicite ; au-delà de la
  rétention (30 jours par défaut), la purge est automatique.
- **Sauvegardes automatiques** : une sauvegarde complète toutes les 24 h (et au démarrage
  si la dernière date de plus de 24 h), 14 fichiers conservés par défaut — **fichiers
  déposés compris** (pièces jointes, documents, texte extrait des PDF), pas seulement
  les métadonnées. Sauvegarde manuelle et restauration en un clic depuis l'onglet
  Administration ; toute restauration crée d'abord une sauvegarde de sécurité complète
  de l'état courant et ne supprime jamais un fichier déjà présent sur le disque.
- **Export / import complet en ZIP** (admin) : le bouton « Exporter » (archive ZIP complète)
  télécharge une archive avec **tout** le contenu — articles, catégories, groupes,
  historique, versions, images, pièces jointes et documents (PDF…). Le bouton
  « Importer » la restaure telle quelle, ici ou sur une autre instance. L'archive est
  vérifiée entièrement avant tout changement (une archive endommagée est refusée sans
  rien modifier), et une sauvegarde de sécurité complète est créée avant l'import.
  L'archive s'ouvre aussi avec l'outil de compression du système pour récupérer ses
  fichiers à la main. Un ancien export JSON (métadonnées seules, `/api/export`) reste
  importable ; les fichiers qui manquent alors sont signalés à la fin de l'import.
- **Commentaires** (activables dans Administration, désactivés par défaut) : fil de
  discussion simple sous chaque article, ouvert à tout compte authentifié y compris
  en lecture seule, hérite du contrôle d'accès de l'article.
- **Favoris personnels et récemment consultés** : bouton « Ajouter aux favoris » sur
  chaque article et document, liste des dernières pages consultées — deux panneaux
  privés sur le Sommaire, propres à chaque compte, sans effet pour les autres.
- **Export Markdown** : le bouton « Exporter en Markdown » d'un article télécharge son
  contenu en texte portable, quel que soit son format de rédaction d'origine.
- **Raccourcis clavier et confort d'écriture** : `Ctrl+K` (palette de saut rapide),
  `/` (recherche plein texte), `n` (nouvel article), `Ctrl+S` (enregistrer sans quitter
  l'éditeur), `Ctrl+Entrée` (enregistrer et lire), `Ctrl+Z` / `Ctrl+Shift+Z` (annuler /
  rétablir dans l'éditeur par blocs), `Ctrl+B` / `Ctrl+I` (gras / italique), raccourcis
  Markdown à la volée (`# `, `- `, `[] `, `> `, `>>> `, ```` ``` ````), Mode Focus,
  blocs repliables (`<details>`) et listes de tâches cochables directement en lecture,
  bouton *Copier* sur chaque bloc de code, aperçu au survol des liens internes,
  duplication d'article, index des tags en barre latérale, tri et vue compacte.

## Installation en une commande

Sur n'importe quelle machine avec Docker, sans cloner le dépôt ni préparer de dossier :

```bash
docker run -d --name osm-bdc -p 3005:3000 -v osm-bdc-data:/data --restart unless-stopped ghcr.io/onclesamu/osm-bdc:latest
```

Ouvrez ensuite `http://<machine>:3005` et connectez-vous avec `admin` / `ChangeMoi123!`.
Un assistant s'ouvre aussitôt : nom de la base et nouveau mot de passe, et c'est prêt.
Les données vivent dans le volume Docker `osm-bdc-data` ; le secret de session est généré
au premier démarrage et conservé dans ce volume, si bien que personne n'est déconnecté
par un redémarrage. Rien d'autre n'est à régler pour un usage en réseau local.

Mise à jour : `docker pull ghcr.io/onclesamu/osm-bdc:latest && docker rm -f osm-bdc` puis
la même commande `docker run` (les données restent dans le volume).

> L'image est publiée par le workflow `.github/workflows/docker-publish.yml` à chaque
> fusion sur `master` et à chaque étiquette `vX.Y.Z` (amd64 et arm64). Après la toute
> première publication, rendez le paquet public une fois dans GitHub (Packages > osm-bdc >
> Package settings > Change visibility), sinon `docker pull` demande une authentification.

## Déploiement : deux modes au choix

OSM-BDC peut tourner **seul (mode autonome, sans OSM-ANNUAIRE)** ou **intégré à la suite OSM (avec OSM-ANNUAIRE)**. Toutes les fonctionnalités du wiki (articles, documents, PDF, groupes d'accès, sauvegardes) sont strictement identiques dans les deux cas — seule la gestion des comptes change.

| | Mode autonome *(sans OSM-ANNUAIRE)* | Mode suite *(avec OSM-ANNUAIRE)* |
|---|---|---|
| **Pour qui ?** | Utiliser OSM-BDC tout seul (perso ou équipe), sans rien d'autre à installer | Intégrer OSM-BDC aux autres outils OSM avec un annuaire unique (et SSO/OIDC optionnel) |
| **Où sont les comptes ?** | Localement dans `./data/users.json` (gérés dans Administration > Comptes) | Centralisés dans `../osm-annuaire/data/annuaire.json` (gérés dans OSM-ANNUAIRE) |
| **Commande Docker** | `docker compose -f docker-compose.standalone.yml up -d` (ou la commande `docker run` ci-dessus) | `docker compose up -d --build` |
| **Commande Node.js** | `OSM_STANDALONE=1 npm start` *(ou simplement `npm start` si aucun annuaire voisin n'existe)* | `OSM_ANNUAIRE_FILE=/chemin/annuaire.json npm start` |
| **Premier compte** | Créé automatiquement : `admin` / `ChangeMoi123!` (changeable directement dans OSM-BDC) | Celui d'OSM-ANNUAIRE (`admin` / `ChangeMoi123!`, à changer dans OSM-ANNUAIRE) |

> **Règle de détection automatique** : si `OSM_STANDALONE=1` est défini, le mode autonome est toujours forcé. Sinon, OSM-BDC utilise OSM-ANNUAIRE dès que `OSM_ANNUAIRE_FILE` est défini ou que `../osm-annuaire/data/annuaire.json` existe ; à défaut, il bascule automatiquement en mode autonome.

---

### Option A — Déployer SANS OSM-ANNUAIRE (mode autonome)

#### Avec Docker (recommandé)

```bash
# 1. Démarrer (image prête à l'emploi, données dans le volume nommé osm-bdc-data)
docker compose -f docker-compose.standalone.yml up -d
#    ou, pour construire l'image depuis ce dépôt : ... up -d --build

# 2. Vérifier
docker compose -f docker-compose.standalone.yml ps
docker compose -f docker-compose.standalone.yml logs -f
```

Journal attendu :

```
[OSM-BDC] SESSION_SECRET non défini : secret généré et conservé dans /data/.session-secret (...)
[OSM-BDC] Serveur démarré sur le port 3000
[OSM-BDC] Données : /data
[OSM-BDC] Sauvegardes automatiques toutes les 24 h, 14 conservées
[OSM-BDC] Rétention de la corbeille : 30 jours
[OSM-BDC] Mode autonome (sans OSM-ANNUAIRE) — comptes stockés dans : /data/users.json
[OSM-BDC] Sauvegarde automatique : backup-....json
```

Ouvrez `http://localhost:3005`, connectez-vous avec **`admin`** / **`ChangeMoi123!`**, puis suivez l'assistant de premier lancement (nom de la base et nouveau mot de passe ; « Plus tard » laisse le bandeau rouge en rappel). Vous pouvez ensuite créer d'autres comptes dans **Administration > Comptes utilisateurs**.

#### Avec Node.js direct (Node >= 18, sans Docker)

```bash
npm install
OSM_STANDALONE=1 npm start     # http://localhost:3005
```

---

### Option B — Déployer AVEC OSM-ANNUAIRE (suite OSM)

Prérequis : le dépôt `osm-annuaire` est placé à côté d'`osm-bdc` (`../osm-annuaire/data/annuaire.json`).

#### Avec Docker (recommandé)

```bash
# 1. Préparer le dossier de données (une seule fois)
mkdir -p data && sudo chown -R 1000:1000 data

# 2. Construire et démarrer avec le montage lecture seule de l'annuaire
docker compose up -d --build

# 3. Vérifier
docker compose ps
docker compose logs -f
```

Journal attendu :

```
[OSM-BDC] Serveur démarré sur le port 3000
[OSM-BDC] Données : /data
[OSM-BDC] Sauvegardes automatiques toutes les 24 h, 14 conservées
[OSM-BDC] Rétention de la corbeille : 30 jours
[OSM-BDC] Comptes lus depuis l'annuaire partagé : /annuaire/annuaire.json
[OSM-BDC] Sauvegarde automatique : backup-....json
```

#### Avec Node.js direct (Node >= 18, sans Docker)

```bash
npm install
OSM_ANNUAIRE_FILE=../osm-annuaire/data/annuaire.json npm start   # http://localhost:3005
```

---

### Remarques Docker et dépannage

**Sous Windows avec WSL** : placez le projet dans le système de fichiers Linux
(`~/osm/osm-bdc`), **jamais** sous `/mnt/c/...` ni dans un dossier synchronisé
(OneDrive, Dropbox). Les permissions Linux n'y sont pas réelles, les écritures
atomiques s'y comportent mal, et une synchronisation cloud peut corrompre la base en
cours d'écriture.

Commandes utiles *(ajoutez `-f docker-compose.standalone.yml` en mode autonome)* :

```bash
docker compose restart              # redémarrer
docker compose down                 # arrêter (les données restent dans ./data)
docker compose up -d --build        # reconstruire après une mise à jour du code
docker compose exec osm-bdc sh      # ouvrir un terminal dans le conteneur
```

**Si quelque chose ne va pas** :

| Symptôme | Cause probable | Correction |
|---|---|---|
| « n'est pas accessible en écriture » au démarrage | dossier hôte `./data` monté sans les droits de l'uid 1000 (mode suite) | utiliser un volume nommé comme en mode autonome, ou `sudo chown -R 1000:1000 data` puis `docker compose restart` |
| `port is already allocated` | le port 3005 est déjà pris | changer `3005:3000` en `3006:3000` dans le fichier compose utilisé |
| état `unhealthy` | le serveur n'a pas démarré | `docker compose logs` pour voir l'erreur |
| page inaccessible depuis une autre machine | pare-feu de l'hôte | ouvrir le port, ou passer par un reverse proxy |
| `npm ci` échoue au build | `package-lock.json` désynchronisé | `npm install --package-lock-only` puis reconstruire |
| `permission denied ... docker.sock` | utilisateur sans accès au démon Docker | Docker Desktop : activer l'intégration WSL de la distribution. Docker dans WSL : `sudo usermod -aG docker $USER` puis rouvrir la session |
| `EACCES` persistant malgré le `chown` | projet placé sous `/mnt/c/...` (Windows/WSL) | déplacer le projet dans le système de fichiers Linux, par exemple `~/osm/osm-bdc` |

**Avant une mise en service réelle** derrière un reverse proxy HTTPS, décommentez
`TRUST_PROXY=1` dans votre fichier compose. `SESSION_SECRET` est facultatif : sans lui,
un secret est généré au premier démarrage et conservé dans `/data/.session-secret`.
Définissez-le seulement si plusieurs outils de la suite partagent leurs sessions.

### Liste de mise en service

À dérouler dans l'ordre avant d'ouvrir l'outil à d'autres personnes.

1. **Secret de session** : rien à faire, il est généré et conservé dans le dossier de
   données. Pour l'imposer (sessions partagées entre outils de la suite), définissez
   `SESSION_SECRET` avec la sortie de `openssl rand -hex 32`.
2. **Comptes et mot de passe administrateur** :
   - **En mode autonome** : connectez-vous avec `admin` / `ChangeMoi123!` et suivez l'assistant de premier lancement (ou *Mot de passe* dans l'en-tête), puis créez vos comptes nominatifs dans **Administration > Comptes utilisateurs**.
   - **En mode suite (OSM-ANNUAIRE)** : créez les comptes nominatifs et changez le mot de passe administrateur dans **OSM-ANNUAIRE** (port 3007) ; OSM-BDC les lit en lecture seule.
3. **Titre de l'instance** : Administration, section Réglages (ou variable
   `APP_TITLE` au premier démarrage).
4. **Groupes d'accès** : créez les groupes et restreignez les branches sensibles
   (Administration, section Groupes d'accès).
5. **Sauvegarde côté hôte** : voir la section suivante — une défense en profondeur
   en plus des sauvegardes internes (qui couvrent déjà les fichiers déposés).
6. **HTTPS** : l'outil parle HTTP ; en dehors d'un usage strictement local, placez-le
   derrière un reverse proxy TLS et activez `TRUST_PROXY=1` et `COOKIE_SECURE=1`.
7. **Authentification déléguée (optionnel, mode suite uniquement)** : OSM-BDC peut aussi s'authentifier via
   OSM-ANNUAIRE en OIDC (Authorization Code + PKCE) plutôt qu'en session locale —
   désactivé par défaut, voir `OIDC_ISSUER`/`OIDC_CLIENT_ID`/`OIDC_REDIRECT_URI`
   ci-dessous. Sans effet sur le reste tant que `OIDC_ISSUER` n'est pas défini.

Exemple de bloc nginx :

```nginx
server {
    listen 443 ssl;
    server_name wiki.exemple.interne;
    # ssl_certificate ... ; ssl_certificate_key ... ;
    client_max_body_size 30m;    # depots de documents (20 Mo + enrobage base64)
    location / {
        proxy_pass http://127.0.0.1:3005;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

### Sauvegarde et restauration

Les sauvegardes automatiques internes (`data/backups/`, une par jour, 14 conservées
par défaut) couvrent les articles, catégories, documents, modèles, groupes,
préférences personnelles **et les fichiers déposés** (pièces jointes, documents,
texte extrait des PDF) — restauration en un clic depuis Administration, sauvegarde de
sécurité complète créée automatiquement avant tout import ou restauration ; rien de
présent sur le disque n'est jamais supprimé par une restauration.

Cela reste une copie sur le **même disque** que les données vivantes : en défense en
profondeur contre une panne ou une corruption de ce disque, copiez aussi
régulièrement le dossier `./data` complet en dehors de la machine :

```bash
# Sauvegarde (le serveur peut rester en marche : écritures atomiques)
tar czf osm-bdc-$(date +%F).tar.gz data

# Restauration
docker compose down
rm -rf data && tar xzf osm-bdc-2026-07-21.tar.gz
sudo chown -R 1000:1000 data
docker compose up -d
```

Avec le volume nommé `osm-bdc-data` (installation en une commande ou mode autonome) :

```bash
# Sauvegarde du volume dans le dossier courant
docker run --rm -v osm-bdc-data:/data -v "$PWD":/sauv alpine tar czf /sauv/osm-bdc-$(date +%F).tar.gz -C /data .

# Restauration (conteneur arrêté)
docker stop osm-bdc
docker run --rm -v osm-bdc-data:/data -v "$PWD":/sauv alpine sh -c "rm -rf /data/* /data/.session-secret && tar xzf /sauv/osm-bdc-2026-07-21.tar.gz -C /data && chown -R 1000:1000 /data"
docker start osm-bdc
```

Placez la commande de sauvegarde dans une crontab de l'hôte et copiez l'archive hors
de la machine. Testez une restauration au moins une fois : une sauvegarde jamais
restaurée n'est pas une sauvegarde. L'export complet en ZIP (bouton « Exporter tout
(ZIP) ») est un complément pratique pour copier le contenu vers une autre instance.

### Synchronisation avec OSM Mobile

L'application Android OSM Mobile garde une copie complète de la base et fonctionne
sans réseau. Pour la relier à ce serveur :

1. Administration > Téléphones connectés > **Connecter un téléphone** : une adresse et
   un code s'affichent, valables dix minutes et une seule fois.
2. Dans OSM Mobile, **Plus > Synchronisation** : saisir l'adresse et le code.

Le serveur doit être joignable depuis le téléphone : même réseau local, VPN privé
(WireGuard, Tailscale), ou adresse publique en HTTPS. Seul un administrateur peut
connecter un téléphone, car celui-ci reçoit toute la base, branches restreintes et
corbeille comprises. Un téléphone perdu se révoque au même endroit ; la copie qu'il
contient n'est pas effacée à distance.

Restent propres à chaque appareil : les favoris, l'historique et la liste des versions.
Après un import ou la restauration d'une sauvegarde, le téléphone demande confirmation
avant de suivre.

### Mise à jour

```bash
tar czf avant-maj-$(date +%F).tar.gz data    # toujours une sauvegarde avant
docker compose up -d --build                  # reconstruit l'image et redémarre
docker compose logs -f                        # une éventuelle migration s'affiche ici
```

Les migrations de données sont automatiques et journalisées au démarrage
(`[OSM-BDC] Migration du modele vN vers vN+1`). Elles ne suppriment jamais rien.

### Sécurité : ce qui est en place

- **Deux modes de comptes** au choix : **autonome** (`data/users.json`, création/gestion
  dans Administration > Comptes avec protection du dernier administrateur) ou **centralisé
  dans OSM-ANNUAIRE** (lecture seule à chaque connexion, OIDC Authorization Code + PKCE
  optionnel). Dans les deux modes : mots de passe hachés en **scrypt** (module `crypto`
  de Node, fonction mémoire-dure, comparaison en temps constant) et rôles
  `lecture` / `redacteur` / `admin`.
- Sessions httpOnly + SameSite, jeton **CSRF** sur toute écriture, verrouillage
  15 minutes après 5 échecs de connexion par adresse IP, alerte tant que le mot de
  passe par défaut est en service.
- **Contrôle d'accès par groupes** sur les branches de catégories ; tout refus est
  un **404**, l'existence d'un contenu restreint n'est jamais révélée (recherche,
  facettes, sommaire et rapport d'entretien compris).
- Contenu **assaini côté serveur** (parseur, pas d'expressions régulières) : balises
  et styles en liste blanche, images internes uniquement, liens `javascript:`
  neutralisés.
- Fichiers servis avec type MIME explicite et `nosniff` ; les formats pouvant
  exécuter du code (HTML, SVG, XML, JS) ne sont **jamais** affichés dans la page.
- En-têtes durcis sur les pages : Content-Security-Policy stricte (`script-src 'self'`
  sans `'unsafe-inline'` sur les pages principales grâce à l'externalisation des scripts
  dans `public/`), X-Frame-Options, Referrer-Policy, Permissions-Policy ; signature du
  serveur retirée.
- Conteneur **non-root**, port interne non exposé directement, journal d'audit des
  2000 dernières actions, corbeille et versions d'articles, sauvegardes quotidiennes.

Ce que l'outil ne fait **pas** : HTTPS (à déléguer au reverse proxy), double facteur,
et antivirus sur les fichiers déposés — les documents sont stockés et servis tels
quels, en téléchargement forcé pour les types à risque.

Compte initial : `admin` / `ChangeMoi123!` (créé automatiquement dans `data/users.json`
en mode autonome, ou fourni par OSM-ANNUAIRE en mode suite — à changer immédiatement).

### Variables d'environnement

| Variable | Défaut | Rôle |
|---|---|---|
| `PORT` | 3005 (3000 dans l'image Docker) | port d'écoute |
| `APP_TITLE` | `OSM-BDC` | titre affiché au premier démarrage (modifiable ensuite dans Administration) |
| `OSM_DATA_DIR` | `./data` (`/data` en Docker) | répertoire des données |
| `OSM_STANDALONE` | auto | `1` pour forcer le mode autonome (sans OSM-ANNUAIRE, comptes dans `data/users.json`) |
| `OSM_ANNUAIRE_FILE` | *(voir docker-compose.yml)* | chemin de l'annuaire partagé (`annuaire.json`) ; si absent et aucun annuaire voisin trouvé, bascule en mode autonome |
| `SESSION_SECRET` | généré et conservé dans `DATA/.session-secret` | secret de session ; à imposer seulement pour partager les sessions entre outils |
| `BACKUP_KEEP` | 14 | nombre de sauvegardes automatiques conservées |
| `TRASH_RETENTION_DAYS` | 30 | jours avant purge automatique de la corbeille (0 = jamais) |
| `TRUST_PROXY` | désactivé | `1` derrière un reverse proxy (active aussi le cookie Secure) |
| `COOKIE_SECURE` | désactivé | `1` pour forcer le cookie Secure |
| `COOKIE_DOMAIN` | désactivé | cookie de session partagé entre outils (mode suite) ; sans effet si absent |
| `OSM_SESSIONS_DIR` | répertoire local | répertoire de sessions partagé, utile seulement avec `COOKIE_DOMAIN` |
| `OIDC_ISSUER` / `OIDC_CLIENT_ID` / `OIDC_REDIRECT_URI` | désactivé | authentification déléguée à OSM-ANNUAIRE en OIDC ; sans effet si `OIDC_ISSUER` est absent |
| `SUMMARY_TOKEN` | aucun (route refusée) | jeton exigé sur `GET /api/osm-summary` (widget OSM-DASHBOARD) |

## Rôles et groupes

| Action | lecture | redacteur | admin |
|---|---|---|---|
| Consulter articles, documents, historique (selon ses groupes) | oui | oui | oui |
| Créer / modifier des articles, importer du Markdown | non | oui | oui |
| Créer, renommer et supprimer des modèles de page | non | oui | oui |
| Consulter le rapport d'entretien | non | oui | oui |
| Déposer / modifier des documents, pièces jointes | non | oui | oui |
| Créer / renommer / déplacer des catégories | non | oui | oui |
| Restreindre une catégorie à des groupes | non | non | oui |
| Restaurer une version d'article | non | oui | oui |
| Mettre à la corbeille un article ou un document | non | non | oui |
| Restaurer depuis la corbeille, purger définitivement | non | non | oui |
| Supprimer une catégorie (vide) | non | non | oui |
| Créer / restaurer une sauvegarde | non | non | oui |
| Connecter ou révoquer un téléphone (OSM Mobile) | non | non | oui |
| Gérer les groupes d'accès, export / import JSON | non | non | oui |
| Gérer les comptes utilisateurs *(mode autonome uniquement)* | non | non | oui |

Les **rôles** définissent ce qu'on peut faire, les **groupes** définissent ce qu'on peut
voir : un rédacteur ne voit et ne modifie que les branches auxquelles ses groupes lui
donnent accès.

## Données et sauvegarde

Tout est dans `OSM_DATA_DIR` (jamais dans le code de l'application) :
`bdc.json` (articles, documents, catégories, modèles), `groups.json`, `history.json`,
`prefs.json` (favoris et récemment consultés, personnel à chaque compte),
`users.json` *(en mode autonome uniquement ; en mode suite les comptes vivent dans
OSM-ANNUAIRE)*, `attachments/` (pièces jointes), `documents/` (bibliothèque), `doctext/`
(texte extrait des PDF, pour la recherche), `revisions/` (versions d'articles),
`backups/` (sauvegardes automatiques), `sync.json` et `devices.json` (suivi des changements et
téléphones connectés ; seule l'empreinte des clés est conservée), `sessions/` (sessions persistantes). Une base
d'une version antérieure est migrée automatiquement au démarrage.

**Important** : les sauvegardes automatiques couvrent tout ce qui précède, fichiers
déposés et versions d'articles (`revisions/`) compris, tout comme l'export complet en
ZIP. Seul l'ancien export JSON (`/api/export`) reste limité aux métadonnées.

## Tests

```bash
node tests/test-conventions.js   # controles de conformite aux conventions de la suite
node --test tests/test-unit.js   # tests unitaires des modules metiers (lib/text, files, migrations, print)
node --test tests/test-sync.js   # synchronisation avec OSM Mobile (suivi, connexion, routes /api/device)
bash tests/test-api.sh    # cas API : auth, CSP strict, CSRF, XSS, Markdown, groupes,
                          # corbeille, versions, sauvegardes (fichiers et revisions compris),
                          # liens internes, recherche (PDF compris), commentaires, favoris, migrations
node tests/test-front.js  # cas d'interface (jsdom : npm install avant, voir ci-dessous)
bash tests/test-oidc.sh   # authentification deleguee a OSM-ANNUAIRE en OIDC (optionnel)
```

`jsdom` est une dépendance de développement (`devDependencies`) : elle est installée
par `npm install` mais exclue de l'image Docker (`npm install --omit=dev`), le serveur n'en
a pas besoin pour tourner. Le contrôle de conventions est une analyse statique : il ne démarre rien et ne demande
aucune dépendance. Les tests unitaires utilisent le moteur natif `node:test` sans aucune
dépendance supplémentaire. Le contrôle de conventions vérifie la conformité au document
`CONVENTIONS-SUITE-OSM.md` commun à la suite (absence d'emoji, accents, ports, variables
d'environnement, socle de sécurité, conteneurisation, intégrité du balisage). Le manifeste
propre à cet outil est `osm-conventions.json`. `npm test` enchaîne les quatre premières
suites ; `npm run test:all` les cinq, OIDC compris.

Les suites API et interface démarrent leur propre serveur jetable sur un port et un
répertoire temporaires, puis s'arrêtent. En local, `export no_proxy=127.0.0.1` peut être
nécessaire.
