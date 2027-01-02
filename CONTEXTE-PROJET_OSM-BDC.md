# OSM-BDC — Document de contexte projet

> Référence pour toute personne (ou IA assistante) reprenant le projet.
>
> **Conventions de la suite : voir `CONVENTIONS-SUITE-OSM.md` (source de vérité).**
> Registre des ports et des outils, règles de rédaction, charte graphique, architecture
> imposée, socle de sécurité, rôles, variables d'environnement, conteneurisation et
> tests **n'y sont pas recopiés ici** : ils y sont référencés. Ce document ne contient
> que ce qui est propre à OSM-BDC — fonctionnalités, modèle de données, API, historique
> des décisions, écarts assumés.
>
> **État actuel : 1.6.0** (ligne stable `1.x`, schéma figé à 4). La numérotation suit
> le semver de `package.json` (voir la promesse de compatibilité au §5) — la série
> `v1` à `v8.28` ci-dessous reste le repère historique, elle ne continue pas. Voir §0
> pour le résumé version par version. Étapes : v1 base minimale ; v2 Markdown, documents,
> arborescence et groupes d'accès ; v3 corbeille, versions et sauvegardes ; v4 aperçu,
> recherche, liens internes, typographie et navigation ; v5 images, consultation des
> documents et une page par contenu ; v6 barre d'outils repensée, tableaux, placement
> des images et export PDF ; v6.1 correctifs ; v7 modèles de page, recherche avancée et
> rapport d'entretien ; v7.1 positionnement wiki généraliste ; v7.2 durcissement et
> installation, **déploiement Docker validé en conditions réelles** ; v7.3 alignement
> sur le socle commun (scrypt, contrôle de conventions par script, documentation
> référencée) ; v8 comptes retrofités vers OSM-ANNUAIRE (chantier 4 option A),
> `bcryptjs` retiré des dépendances ; v8.1 charte graphique extraite vers
> `osm-theme.css` (chantier 2, implémentation de référence) ; v8.2 auth/session/
> csrf/ratelimit/atomic/http/sanitize/backup/exchange extraits vers `common/`
> (chantier 1, vague 1/3, implémentation de référence pour le comportement),
> `session-file-store` retiré des dépendances, comparaison CSRF corrigée en
> temps constant au passage ; v8.3 chantier 1 de la refonte visuelle (soin visuel) :
> sommaire transformé en page d'accueil (épinglés, mes articles, récents, arborescence
> repliée), page article resserrée en largeur de lecture avec sommaire d'article
> collant et surlignage de la section courante, temps de lecture estimé, page document
> resserrée en fiche — CSS et gabarits client uniquement, aucune donnée ni route
> modifiée, non vérifié visuellement faute de navigateur disponible dans cette session ;
> v8.4 chantier 2 de la refonte (circulation par les liens) : autocomplétion des
> `[[`, vue graphe des liens internes (nouvel onglet, SVG, disposition par forces,
> zoom/glisser), page par tag via la recherche avancée existante — aucune route
> serveur ajoutée, deux bogues d'affichage trouvés et corrigés en écrivant les tests
> (voir plus bas), non vérifié visuellement pour la même raison qu'en v8.3 ; v8.5
> chantier 3 de la refonte, dernier du plan (éditeur par blocs, solde de la dette
> `document.execCommand`) : nouvel éditeur pour le format HTML (le format Markdown,
> son textarea, ne change pas), toujours sans migration de schéma ni changement de
> `sanitizeHtml()` — voir la section dédiée plus bas pour le détail et les limites
> assumées de ce premier jet ; non vérifié visuellement dans cette session, plus
> sensible ici vu l'ampleur des interactions (glisser-déposer, menu `/`, mini-barre
> flottante) ; **v8.6 vérification visuelle en navigateur des trois chantiers de la
> refonte** (session suivante, conteneur Docker reconstruit pour charger le code) :
> tout conforme, glisser-déposer entre blocs compris (confirmé le 18/08/2026 après un
> premier essai automatisé non concluant par imprécision de visée, pas par limite de
> l'outil ni du code) — **un vrai bogue trouvé et corrigé**, absent des tests jsdom :
> le texte tapé dans un bloc pouvait être effacé par le rendu déclenché par un
> **autre** bloc (`b.content` non synchronisé à chaque frappe), voir la section
> « Éditeur par blocs » pour le détail ; test de non-régression ajouté ; **v8.7
> chantier 4 option C (OIDC, PLAN-SOCLE-SUITE-OSM.md), OSM-BDC pilote** : OSM-ANNUAIRE
> devient fournisseur OIDC (comptes/rôles/mots de passe qu'il détenait déjà, pas de
> huitième service), OSM-BDC en est le premier client — désactivé par défaut
> (`OIDC_ISSUER` non défini), aucun changement de comportement tant qu'il ne l'est pas.
> Le rôle ne voyage jamais dans le jeton, résolu localement exactement comme avant ce
> chantier ; voir la section dédiée plus bas pour le détail, les décisions et un vrai
> effet de bord trouvé côté OSM-ANNUAIRE en écrivant le flux. **v8.8 barre d'outils
> permanente de l'éditeur par blocs** : le changement de type de bloc n'exige plus de
> taper `/` (devient un raccourci optionnel), et la typographie riche
> (police/taille/couleur de texte/surlignage/effacer la mise en forme), retirée
> délibérément à la v8.5 en abandonnant `document.execCommand`, est réintroduite sans
> jamais y revenir — même API Selection/Range que la mini-barre flottante existante.
> Aucun changement serveur (`sanitizeHtml()`/`ALLOWED_STYLES` couvraient déjà ces
> styles). Vérifié en navigateur (voir la section « Éditeur par blocs » plus bas) :
> tous les nouveaux contrôles fonctionnent, `/` reste opérationnel sans régression,
> mise en forme confirmée persistée après enregistrement et rechargement. **v8.9
> sauvegarde automatique du brouillon (localStorage, purement client) et mise en
> forme dans les cellules de tableau** : deux demandes du propriétaire après la v8.8.
> Le brouillon protège contre la fermeture accidentelle d'un onglet non enregistré
> (risque observé pendant les tests de la v8.8), sans jamais appeler le serveur avant
> un `Enregistrer` explicite — `PUT /api/articles/:id` crée une version archivée à
> chaque appel qui change le contenu, un appel périodique l'aurait transformé en
> bruit. La mise en forme des cellules de tableau n'a demandé que l'élargissement
> d'une frontière déjà existante (`.block-content` → aussi `td`/`th`) : les cellules
> stockaient déjà du HTML riche (`innerHTML`), pas du texte brut — voir la section
> dédiée plus bas pour le détail des deux. **v8.10 export PDF d'une branche entière**
> (catégorie + sous-catégories) : dernier point de la liste « Confort restant » (§7
> point 8) — l'export d'un seul article existait déjà depuis la v6, l'export de
> branche non. Même principe que l'export d'article (page HTML autonome, impression
> navigateur, aucune dépendance PDF) : `printableHtml()` refactorée pour partager son
> CSS et ses utilitaires (`PRINT_CSS`, `escHtml`, `fmtDateFr`) avec la nouvelle
> `branchPrintableHtml()`, qui produit une table des matières et regroupe les
> articles par chapitre (chemin de catégorie). Contrôle d'accès vérifié à deux
> niveaux (catégorie racine **et** chaque catégorie d'article individuellement, une
> sous-catégorie plus profonde pouvant porter sa propre restriction) — voir la
> section dédiée plus bas. **v8.11 glisser-déposer d'un article vers une catégorie de
> la barre latérale** : avant-dernier point de la liste « Confort restant » (§7 point
> 8), différent du glisser-déposer déjà fait entre blocs d'un même article (v8.5).
> Réutilise le même principe (`dragstart`/`dragover`/`drop` natifs) mais entre deux
> panneaux distincts (liste d'articles → barre latérale) plutôt qu'au sein d'une même
> liste. Action d'écriture (`draggable` posé uniquement si `canWrite()`), catégorie
> cible mise à jour par un appel `PUT` minimal construit à partir de l'article déjà
> chargé côté client, sans passer par le formulaire d'édition. Voir « Navigation »
> plus bas pour le détail. **v8.12 date de revue par article** : dernier point de la
> liste « Confort restant » (§7 point 8), désormais soldée. Champ optionnel
> `dateRevue` (`YYYY-MM-DD`), posé par l'auteur — sur le modèle des pastilles
> d'échéance d'OSM-INCIDENT, mais en bien plus simple : un seul indicateur passif par
> article, pas de moteur de délais réglementaires ni de notification active (cloche,
> son). Distinct du `aRevoir` déjà existant dans le rapport d'entretien (qui détecte
> l'inactivité par `updatedAt`, sans intention déclarée) : une nouvelle section
> « Date de revue dépassée » s'y ajoute, sans toucher à l'existant. Pastille colorée
> (dépassée / à revoir sous 30 jours / planifiée) sur la ligne de liste et la fiche
> article. Voir « Rapport d'entretien » plus bas pour le détail.

## 0. Changelog (résumé, version par version)

Résumé condensé, une ligne par version — le détail (motifs, arbitrages, bogues
trouvés, décompte des tests) reste au §6 « Historique des décisions », qui ne change
pas de rôle : ce changelog est un index de lecture rapide, pas un remplacement.

- **v1** — base de connaissance minimale : éditeur riche, articles/catégories/tags,
  rôles admin/rédacteur/lecture, socle de sécurité de départ.
- **v2** — rédaction Markdown (au choix par article), import de documentation (PDF…),
  catégories/sous-catégories avec accès restreint par groupe.
- **v3** — durcissement « protection du contenu » : corbeille, versions d'articles,
  sauvegardes périodiques.
- **v4** — aperçu de rendu, recherche plein texte, liens internes `[[...]]`,
  typographie, navigation.
- **v5** — images dans les articles, consultation des documents dans le navigateur,
  une page par contenu (adresse partageable).
- **v6** — barre d'outils de rédaction repensée, tableaux, placement des images,
  export PDF d'un article. **v6.1** : deux régressions corrigées.
- **v7** — modèles de page, recherche avancée, rapport d'entretien. **v7.1** :
  positionnement wiki généraliste. **v7.2** : durcissement final, installation,
  déploiement Docker validé en conditions réelles.
- **v8** — comptes retrofités vers l'annuaire partagé OSM-ANNUAIRE (chantier suite
  4A), `bcryptjs` retiré. **v8.1** : charte graphique extraite vers `osm-theme.css`
  (chantier 2, implémentation de référence). **v8.2** : auth/session/csrf/ratelimit/
  atomic/http/sanitize/backup/exchange extraits vers `common/` (chantier 1, vague
  1/3, implémentation de référence).
- **v8.3 à v8.6** — refonte visuelle en trois chantiers : page d'accueil et pages de
  lecture resserrées (v8.3) ; circulation par les liens, autocomplétion `[[`, vue
  graphe, page par tag (v8.4) ; éditeur par blocs, fin de `document.execCommand`
  (v8.5) ; vérification visuelle des trois en navigateur réel, un vrai bogue trouvé
  et corrigé (texte perdu entre blocs) (v8.6).
- **v8.7** — OIDC (chantier suite 4C), OSM-ANNUAIRE devient aussi fournisseur
  d'identité, OSM-BDC premier client (pilote), désactivé par défaut.
- **v8.8** — barre d'outils permanente de l'éditeur par blocs (police, taille,
  couleur, surlignage), `/` devient un raccourci optionnel.
- **v8.9** — brouillon sauvegardé automatiquement (client uniquement), mise en forme
  dans les cellules de tableau.
- **v8.10** — export PDF d'une branche entière (catégorie + sous-catégories).
- **v8.11** — glisser-déposer d'un article vers une catégorie de la barre latérale.
- **v8.12** — date de revue par article (rappel de relecture posé par l'auteur).
- **v8.13, v8.14** — « OSM-ANNUAIRE gère les autres » (chantier suite 5, pilote) :
  activer/désactiver l'outil, thème visuel partagé ; premier jet du thème corrigé
  après relecture (v8.14).
- **v8.15** — intégration du contrat suite OSM (chantier 6) : widgets OSM-DASHBOARD,
  `GET /api/osm-summary`.
- **v8.16** — correctif du chevauchement des étiquettes de la vue graphe.
- **v8.17 à v8.19** — brief « OSM-BDC 1.0 », phases 2a à 2c : sauvegarde et
  restauration intègres, binaires compris (v8.17) ; fermeture de la fuite de titres
  des éléments purgés dans l'historique (v8.18) ; garantie de migration, schéma gelé
  à 4 pour la 1.0 (v8.19).
- **v8.20 à v8.27** — brief « OSM-BDC 1.0 », phases 3a à 4 : navigation (refonte) et
  recherche plein texte dans les PDF (v8.20) ; éditeur riche plus soigné, images,
  collage propre (v8.21) ; export Markdown d'un article (v8.22) ; commentaires
  activables (v8.23) ; favoris personnels et récemment consultés (v8.24) ; raccourcis
  clavier (v8.25) ; cohérence des deux éditeurs, un vrai défaut corrigé (doublon de
  `<h1>`) (v8.26) ; non-buts assumés de la 1.0, écrits noir sur blanc (v8.27).
- **v8.28** — brief « OSM-BDC 1.0 », phase 5 (durcissement de finition) : couverture
  de test ciblée sur les scénarios de perte de données et de fuite d'accès de l'audit
  initial, revue des confirmations sur les opérations destructrices (aucun défaut
  trouvé), ce changelog et la promesse de compatibilité 1.x (§5).
- **1.0.0** — brief « OSM-BDC 1.0 », phase 6 (gel de version, dernière du brief) :
  couplage à la suite vérifié à jour (socle commun, `osm-theme.css`,
  `test-conventions.js` — tous synchronisés avec la référence de la suite),
  vérification finale des trois suites de tests, contrôle d'absence d'emoji.
  Cohérence documentaire : deux entrées obsolètes du §7 corrigées (chantier 1
  faussement décrit comme partiel, chantier 6 faussement décrit comme à venir —
  tous deux soldés depuis), un écart de sécurité obsolète retiré du §1.1 (les
  sauvegardes ne contournent plus l'absence des binaires depuis la v8.17, la ligne
  ne l'avait jamais reflété), `README.md` entièrement remis à niveau (comptes
  centralisés dans OSM-ANNUAIRE, OIDC, recherche PDF, sauvegardes complètes,
  fonctionnalités 3d à 3f absentes du fichier). **Un vrai bogue trouvé et corrigé,
  au-delà de la documentation** : le bandeau de mot de passe par défaut renvoyait
  vers un bouton « Mot de passe » inexistant dans OSM-BDC (reliquat d'avant le
  chantier 4 option A) — corrigé pour renvoyer vers OSM-ANNUAIRE, qui gère
  réellement les comptes depuis la v8, exactement comme le dit déjà son propre
  panneau Administration. **`package.json` (déjà à `1.0.0`) devient à partir d'ici
  la référence de version de l'outil** ; la série `v1`-`v8.28` ne continue pas, voir
  l'en-tête de ce document. **OSM-BDC est en version stable 1.0.0.**
- **1.1.0** — améliorations rétrocompatibles (schéma inchangé à 4) : recherche plein
  texte et surlignage multi-termes insensibles aux accents + tri des documents ; liens
  internes étendus aux documents `[[DOC-xxxx]]` (rendu, autocomplétion, rapport
  d'entretien, export Markdown) ; résolution des titres des liens internes et ancres
  intra-branche dans les exports PDF ; remplacement du fichier binaire d'un document
  existant sans changer sa référence `DOC-xxxx` ; pile Annuler/Rétablir (`Ctrl+Z` /
  `Ctrl+Shift+Z`), synchronisation de `#be-type` et barres collantes (`.tb`,
  `.edit-actions`) dans l'éditeur par blocs ; raccourci recherche globale (`Ctrl+K`,
  `/`), autocomplétion des tags (`<datalist>`) et notifications discrètes (toasts) ;
  verrouillage optimiste (`expectedUpdatedAt` → 409) et mises à jour partielles
  (`moveArticleToCategory`) ; sauvegardes incluant `revisions/`, hardlinks sur les
  binaires immuables et contrôle de schéma + migration dans `/api/backups/restore` ;
  fermeture de la fuite des noms de catégories restreintes et groupes dans
  `/api/history` ; alignement client/serveur sur la date de revue du jour ; générateur
  d'identifiants monotone (`newId`) ; cache `stat` sur `annuaire.json`, cache mémoire
  `doctext`, optimisation de `diffLines()` et correction de la fuite d'écouteurs
  `window` dans la vue Graphe.
- **1.2.0** — modularisation et durcissement CSP (zéro dépendance ajoutée, zéro étape
  de build, `lib/common/*` inchangé, schéma inchangé à 4) : extraction de la logique
  métier pure du serveur en quatre modules dédiés (`lib/text.js`, `lib/files.js`,
  `lib/migrations.js`, `lib/print.js`) ; externalisation de tout le JavaScript client
  en fichiers statiques (`public/login.js`, `public/graph.js`, `public/editor.js`,
  `public/app.js`), ramenant `public/index.html` au seul balisage HTML ; durcissement
  de la Content-Security-Policy sur les pages principales à `script-src 'self'`
  (suppression complète de `'unsafe-inline'`, les deux routes d'impression conservant
  `DEFAULT_CSP` pour leur script autonome `window.print`) ; ajout d'une suite de tests
  unitaires natifs Node (`tests/test-unit.js`, intégrée à `npm test`).
- **1.3.0** — confort d'écriture, de lecture et d'organisation (schéma inchangé à 4,
  zéro dépendance ajoutée) : palette de saut rapide `Ctrl+K` (récents, favoris,
  articles, documents, catégories, actions rapides) ; enregistrement sur place sans
  quitter l'éditeur (`Ctrl+S` + bouton *Enregistrer*, `Ctrl+Entrée` pour *Enregistrer
  et lire*) ; Mode Focus (masquage de la barre latérale et repli des propriétés) ;
  saisie des tags en puces et compteur de mots/temps de lecture en direct ; raccourcis
  Markdown à la volée dans l'éditeur par blocs (`# `, `- `, `[] `, `> `, `>>> `,
  ```` ``` ````) et nouveaux blocs *Liste de tâches* et *Section repliable*
  (`<details><summary>` autorisé via `buildSanitizer`, cases à cocher Markdown
  préservées et interactives en lecture) ; barre d'actions d'article épurée (menu
  *Actions ▾*, duplication d'article `POST /api/articles/:id/duplicate`, préférences
  locales de taille/largeur de lecture) ; bouton *Copier* sur chaque bloc de code et
  sur les références `[[ART-xxxx]]`/`[[DOC-xxxx]]` ; aperçu au survol des liens
  internes et création rapide depuis un lien mort ; index des tags et création rapide
  dans la barre latérale ; tri multi-critères et vue compacte de la liste ; graphe
  enrichi avec filtres par catégorie/tag, recherche de nœud, documents cités et
  surbrillance du voisinage au survol.
- **1.4.0** — double mode de déploiement **avec ou sans OSM-ANNUAIRE** (rétrocompatibilité
  totale en mode suite, `docker-compose.yml` inchangé, schéma inchangé à 4) : ajout du
  mode autonome (`OSM_STANDALONE=1`, ou bascule automatique si `OSM_ANNUAIRE_FILE` est
  absent et aucun annuaire voisin n'existe) adossé à `lib/users.js` (`data/users.json`
  haché en `scrypt` via `lib/common/auth.js`, compte initial `admin` / `ChangeMoi123!`,
  routes `POST /api/me/password` et `POST/PUT/DELETE /api/users` actives uniquement en
  mode autonome avec garde-fou S8 sur le dernier administrateur, inclusion dans les
  sauvegardes/restaurations) ; exposition de `authMode` dans `/api/me` ; interface
  adaptative (bouton *Mot de passe*, gestion des comptes dans Administration et bandeau
  d'alerte adapté) ; ajout de `docker-compose.standalone.yml` et refonte de la section
  déploiement du `README.md`.
- **1.5.0** — objectif du propriétaire : un outil complet pour quatre usages à égalité
  (notes, procédures, documentation, wiki), au plus près d'Obsidian et de Notion, avec
  la navigation entre pages comme priorité, et un déploiement le plus simple possible.
  Toujours **aucune migration** (schéma 4, champs optionnels). Livré en quatre étapes :
- **1.5.0, étape 1 « mode wiki »** — **arborescence unique** (`public/tree.js`,
  client seul, aucune route ni donnée modifiée) : la barre latérale montre catégories,
  articles et documents, et accompagne le Sommaire comme les pages (elle est masquée
  sur les autres onglets). Elle remplace la liste de catégories seule et le second
  arbre du Sommaire (« Parcourir par catégorie », retiré), deux vues différentes de la
  même chose jugées peu claires par le propriétaire. Décision du propriétaire : on
  **garde les catégories** (pas de sous-pages façon Notion), mais tout se gère dans
  l'arbre — création et renommage en ligne, menu contextuel, glisser-déposer des
  catégories elles-mêmes (le serveur refusait déjà les cycles). La fenêtre « Gérer les
  catégories » devient « Propriétés de la catégorie » (nom, parent, accès par groupes),
  ouverte depuis le menu. Vérifié en navigateur (Playwright) : un vrai bogue trouvé et
  corrigé, la zone « racine » apparaissait en tête de l'arbre au début d'un glisser et
  décalait toutes les lignes sous le pointeur, d'où un dépôt dans la mauvaise catégorie ;
  elle est désormais en fin d'arbre. 22 cas ajoutés à `tests/test-front.js`.
  **Liens par titre `[[Nom de la page]]`** (même étape) : rendus côté serveur en
  `<a href="#page/<titre encodé>">` (`lib/text.js`, `linkInternalRefs`), résolus à
  l'affichage côté client (`findByTitle`, article d'abord puis document, nom avec ou
  sans extension, plus ancienne référence en cas d'homonymes) : jamais figés dans
  `contenuHtml`, pour qu'une page créée après coup rende le lien valide sans
  réenregistrer la page qui la cite. Côté serveur, `titleIndex()` fait la même
  résolution pour « Cité par » et les liens morts du rapport d'entretien. Le renommage
  d'un article réécrit `[[ancien titre]]` dans le contenu des autres pages
  (`renameWikiLinks`, sauf si une autre page porte encore l'ancien titre), sans créer de
  version, et le signale (`liensMisAJour`). L'autocomplétion des `[[` insère désormais
  le titre (la référence seulement en cas d'homonymes ou de `[ ] |` dans le titre) et
  propose « Nouvelle page » pour un titre inconnu. Aucun changement de schéma.
  **Voisinage d'une page** (même étape, `public/connections.js`, client seul) :
  mini-graphe local radial (14 voisines au plus, les plus connectées d'abord) et
  mentions non liées (titre de 3 caractères au moins, mot entier, sans accents ni
  casse, hors liens et code ; articles archivés ignorés). « Lier » réécrit la première
  mention du source en `[[Titre]]` ou `[[Titre|texte d'origine]]` avec
  `expectedUpdatedAt` (verrouillage optimiste) ; zones exclues : liens, balises, code,
  liens Markdown, titres et lignes de tableau Markdown. Vérifié en navigateur : libellés
  latéraux du mini-graphe coupés dans une première version, ellipse resserrée.
  **Deux pages côte à côte** (même étape, `public/sidepane.js`, client seul) : panneau
  de lecture seule à droite (`#side-pane`, grille sur `#tab-contenu.has-side`), ouvert par
  Maj+clic sur un lien interne ou une ligne de l'arborescence, ou par le menu de
  l'arborescence. Interception des clics en phase de capture, avant les gestionnaires
  posés par `decorateContent()`. Vérifié en navigateur, en lecture et en édition.
  L'étape 1 du plan (mode wiki) est complète avec ce point.
- **1.5.0, étape 2 « équilibrer les 4 usages »** — client et petits ajouts
  serveur, **aucune migration** (champs optionnels, même raisonnement que `dateRevue`) :
  *notes* (`public/notes.js` : capture rapide touche `c` vers *Notes > Boîte de
  réception*, note du jour touche `j` « Journal AAAA-MM-JJ » chaînée à la veille,
  catégories créées au premier usage) ; *procédures* (`article.responsable`, texte
  libre ; `article.executions[]` stockées comme les commentaires, 50 conservées, routes
  `GET/POST /api/articles/:id/executions`, `PUT .../etapes/:i`, `POST .../cloture`,
  ouvertes à tout compte qui voit l'article, une seule exécution en cours à la fois ;
  `public/procedures.js`) ; *documentation* (intégrations `![[...]]`, `EMBED_RE` dans
  `lib/text.js`, rendu `#embed/`, remplacement à l'affichage par `public/embeds.js`,
  section par titre, profondeur 3, boucles détectées ; `decorateContent()` ne redécore
  pas un contenu intégré) ; *wiki* (`article.proprietes` { nom: valeur }, 20 paires,
  clés réservées `__proto__`… refusées ; vue tableau, tri, filtre, export CSV protégé
  contre l'injection de formules ; `public/properties.js`). Vérifié en navigateur.
- **1.5.0, étape 3 « déploiement le plus simple possible »** — *secret de
  session* : sans `SESSION_SECRET`, généré une fois (48 octets) et conservé dans
  `DATA_DIR/.session-secret` (droits 600), relu ensuite ; l'avertissement S14 reste
  affiché au démarrage. Les sauvegardes `backup-*.json` ne le contiennent pas.
  *Dossier de données* : test d'écriture au démarrage, message clair et arrêt (code 1)
  au lieu d'une cascade d'EACCES. *Plus de chown* : `docker-compose.standalone.yml`
  passe à un volume nommé `osm-bdc-data` (le `/data` de l'image appartient à `node`,
  le volume en hérite) et à l'image `ghcr.io/onclesamu/osm-bdc:latest` (`build: .`
  conservé) ; `docker-compose.yml` (suite, montage lié §9) inchangé. *Image prête à
  l'emploi* : `.github/workflows/docker-publish.yml` (GHCR, amd64 et arm64, sur
  `master`, étiquettes `v*` et lancement manuel ; tests unitaires et conventions avant
  publication). *Assistant de premier lancement* (`public/setup.js`, client seul) :
  admin autonome au mot de passe par défaut, nom de la base et nouveau mot de passe en
  un écran, via `/api/me/password` et `/api/settings` ; « Plus tard » laisse le bandeau.
  Vérifié avec Docker (volume nommé, secret conservé au redémarrage, dossier hôte non
  inscriptible) et en navigateur.
- **1.5.0, fichiers (branche menée en parallèle)** — export et import complets en
  archive ZIP (`lib/zip.js`, voir la section dédiée), aperçu intégré des PDF liés dans
  un article, import Markdown avec ses images et dépôt de fichiers par glisser-déposer
  sur la liste. Fusionné dans la branche 1.5 : les intégrations `![[...]]` sont décorées
  d'abord, puis les PDF liés (`decoratePdfEmbeds`). Le bouton d'en-tête devient
  « Exporter » (l'en-tête d'un admin tenait sur deux lignes à 1400 px).
- **1.5.0, étape 4 « vérification finale »** — parcours complet en navigateur sur une
  instance neuve en mode autonome (assistant, arborescence, liens `[[ ]]` et lien à
  créer, intégration de section et de PDF, page à côté, exécution de procédure, graphe
  local, note du jour, note rapide, vue tableau, export ZIP) sans erreur console ;
  version portée à 1.5.0.
- **1.6.0 — synchronisation avec OSM Mobile** — `lib/sync.js` (suivi des changements,
  téléphones connectés), `lib/device-api.js` (routes `/api/device/*`), `public/devices.js`
  (Administration). Décisions : *numéro de changement par élément* déduit d'une
  empreinte comparée à chaque passage, car `updatedAt` ne bouge ni pour un commentaire,
  ni pour une étape cochée, ni pour une pièce jointe, et aucune route d'écriture n'a à y
  penser ; *suppressions gardées en registre* dans `sync.json` ; *fusion faite par le
  téléphone*, seul à garder la version commune, le serveur n'écrivant que si le numéro
  connu est encore le bon ; *clé d'appareil* de 256 bits en en-tête, jamais en cookie,
  dont seule l'empreinte est conservée ; *administrateur exigé*, le téléphone recevant
  toute la base. Import et restauration changent l'`epoch`, ce qui fait tout relire.

*Nota bene* : les versions v8.4 à v8.12 ne sont narrées qu'au paragraphe d'introduction
ci-dessus (et resynthétisées dans ce changelog), sans jamais avoir eu leur propre
entrée numérotée séparée au §6 en leur temps — signalé ici plutôt que comblé
rétroactivement : le détail exact des arbitrages et des décomptes de tests de cette
période n'est pas reconstituable avec certitude après coup. Les entrées §6
correspondantes existent bien pour tout le reste (v1 à v8.3, puis v8.13 et suivantes).

## 1. Position dans la suite et conformité

**Domaine** : articles, procédures, documents. OSM-BDC ne gère ni incidents, ni actifs,
ni conformité, ni risques (frontières fonctionnelles : voir `CONVENTIONS-SUITE-OSM.md`
§1.1). Port et état : voir le registre §1 du même document — **ne pas le recopier ici**,
c'est ainsi que les tableaux de ports ont divergé dans toute la suite.

**Positionnement produit** (décision du propriétaire, v7.1) : OSM-BDC est un **wiki
maison généraliste**, pas un outil réservé au RSSI — mais **sécurisé**, parce qu'il
héberge aussi des documents sensibles (PSSI, PCA, PRA). Conséquences à ne pas défaire :
vocabulaire, catégories créées au premier démarrage et modèles fournis sont **neutres** ;
le titre affiché est **propre à l'instance** (`APP_TITLE`, puis réglable par l'admin) ;
le niveau de sécurité, lui, reste celui d'un outil RSSI.

### 1.1 Conformité au socle de sécurité

OSM-BDC est **conforme aux dix-neuf exigences** du §6 de `CONVENTIONS-SUITE-OSM.md`.
Il sert d'implémentation de référence pour S9 (assainissement par parseur), S12
(en-têtes et CSP), S15 (bandeau de mot de passe par défaut), S16 (refus en 404), S18 et
S19 (fichiers déposés et contenu utilisateur).

**Écarts assumés, propres à cet outil** :

| Sujet | Écart | Motif |
|---|---|---|
| S17 anti-SSRF | non applicable **hors OIDC actif** | l'outil ne fait aucun appel sortant par construction — écart depuis la v8.7 (chantier 4 option C) **seulement si `OIDC_ISSUER` est défini** : `common/oidc.js` appelle alors l'émetteur (`OIDC_ISSUER`, une variable d'environnement fixée par l'exploitant, jamais une entrée utilisateur) pour la découverte, le JWKS et l'échange de code — cible fixe et de confiance, pas une surface SSRF exploitable par un tiers |
| S8 garde-fous admin | non applicable localement | gestion des comptes centralisée dans OSM-ANNUAIRE depuis le chantier 4 option A (v8) ; le garde-fou du dernier administrateur y est appliqué, plus ici |

**Écart soldé depuis la v8.17** (corrigé au passage à la 1.0, phase 6 : cette ligne
était restée dans le tableau ci-dessus après coup) : les sauvegardes automatiques,
manuelles et de sécurité **incluent désormais** les fichiers binaires (`attachments/`,
`documents/`, `doctext/`), copiés à côté de l'état JSON — voir §3 « Sauvegardes
périodiques automatiques » et l'historique §6 point 19
(`AUDIT-STABILITE-1.0.md`, point 1.1, priorité absolue de la phase 2a du brief 1.0).
Seul l'export/import JSON (admin, mécanisme distinct des sauvegardes internes) reste
volontairement métadonnées seules, signalé explicitement dans son propre message de
confirmation.

**Écart soldé depuis la v8.5** : `document.execCommand`, déprécié, portait toute la
mise en forme de l'éditeur riche (chantier alors commun avec OSM-GRC, voir §7).
Remplacé par un éditeur par blocs propre à OSM-BDC pour le format HTML (voir la
section « Éditeur par blocs » plus bas) — **le commentaire « chantier commun avec
OSM-GRC » ne s'applique plus qu'à OSM-GRC**, à vérifier avant de le supposer encore
partagé.

**Vérification** : `node tests/test-conventions.js` contrôle ces conventions par script
à chaque itération (§10 des conventions). Le manifeste propre à l'outil est
`osm-conventions.json`.

---

## 3. Fonctionnalités d'OSM-BDC

Base de connaissance : articles rédigés dans l'outil ou importés en Markdown, documents
déposés tels quels (PDF…), le tout rangé dans une arborescence de catégories dont
certaines branches sont à accès restreint.

### Onglets (dans l'ordre)
1. **Sommaire** — page d'accueil, point de départ plutôt que liste à plat depuis la
   v8.3 (voir « Page d'accueil et pages de lecture » plus bas) : bandeau avec totaux
   et actions rapides, trois panneaux de départ (Épinglés, Mes articles, Modifiés
   récemment), arborescence complète repliée dans un panneau « Parcourir par
   catégorie ».
2. **Articles et documents** — barre latérale : « Tout le contenu », « Articles
   épinglés », l'arborescence des catégories (avec compteurs contenu propre +
   descendants et marqueur `[R]`), « Sans catégorie » ; filtres statut et type
   (articles / documents) ; liste de droite en deux sections (Articles, Documents) ;
   sélectionner une catégorie affiche aussi le contenu de ses sous-catégories ;
   lecture d'article sous la liste ; boutons Nouvel article / Importer Markdown /
   Ajouter un document (rédacteur+) et Gérer les catégories.
3. **Graphe** (v8.4, chantier « circulation par les liens ») — carte des articles reliés
   par leurs liens internes `[[ART-xxxx]]`, voir plus bas.
4. **Historique** — audit log global (2000 dernières actions), filtré selon les accès.
5. **Utilisateurs et groupes** (admin) — comptes en **lecture seule** depuis le chantier
   4 (avec rappel des groupes de chacun ; création/modification/suppression dans
   OSM-ANNUAIRE) et groupes d'accès (nom + membres cochés, toujours gérés ici).

### Articles
- Référence `ART-xxxx` (compteur `meta.counterArt`, jamais réutilisée), titre,
  catégorie, tags, statut (`brouillon` / `publie` / `archive`), épinglage, pièces
  jointes 5 Mo, résumé automatique (200 caractères).
- **Deux formats au choix par article** (décision du propriétaire) : `html` (éditeur
  par blocs depuis la v8.5, voir plus bas — `execCommand`, alors comme OSM-GRC,
  abandonné) ou `markdown` (textarea ; rendu **côté serveur** par `marked`, tableaux
  GFM compris). Depuis la 1.6, la bascule **convertit** le contenu dans l'autre
  format (`htmlSourceToMarkdown` / `markdownSourceToHtml`, `editor.js` ; `/api/preview`
  avec `conversion: true`, liens `[[...]]` laissés en texte) ; si l'autre éditeur
  contient déjà un texte, l'utilisateur choisit entre le remplacer ou basculer sans
  convertir. Remplace la décision v2 « pas de conversion automatique ».
- **Confort d'écriture (1.6)** : éditeur Markdown façon Obsidian (Ctrl+B/I, listes et
  citations prolongées sur Entrée avec renumérotation, Tab/Maj+Tab, sélection entourée
  par `* _ \` ~ ( [ "`, URL collée sur une sélection = lien, annulation native
  conservée via `insertText`) ; éditeur riche façon Notion (`**gras**`, `*italique*`,
  `` `code` ``, `~~barré~~` à la frappe, Markdown collé découpé en blocs, URL collée
  sur une sélection = lien).
- **Import Markdown** : jusqu'à 50 fichiers d'un coup ; titre = premier `# titre` du
  fichier, sinon nom du fichier sans extension ; créés en brouillon dans la catégorie
  sélectionnée ; action `import_markdown` à l'historique.

### Rédaction : aperçu, typographie, liens internes (v4)
- **Aperçu Markdown** : panneau à côté du champ de saisie, alimenté par
  `POST /api/preview` — le rendu vient donc du **serveur**, avec la même chaîne
  `marked` + `sanitizeHtml()` qu'à l'enregistrement. Décision : ne pas embarquer de
  moteur Markdown côté client, qui donnerait un aperçu potentiellement différent du
  contenu réellement stocké. Appel temporisé (400 ms), aperçu repliable.
- **Typographie** (éditeur riche uniquement, historique — **retiré du format HTML
  depuis la v8.5**, différé jusqu'à nouvel ordre, voir « Éditeur par blocs » plus bas ;
  toujours d'actualité pour comprendre `ALLOWED_STYLES` côté serveur, inchangé) :
  police, taille, couleur du texte, surlignage, effacement de la mise en forme.
  `document.execCommand` était appelé après `styleWithCSS`, ce qui produisait des
  `<span style="...">` et non des `<font>` obsolètes.
  Côté serveur, `ALLOWED_STYLES` n'autorise que color, background-color, font-size,
  font-family, font-weight, font-style, text-align et text-decoration, avec des
  expressions de validation par propriété : `position`, `url(...)`, `expression(...)`
  et tout le reste sont supprimés par sanitize-html (analyse CSS via postcss).
- **Liens internes** : `[[ART-0007]]` ou `[[ART-0007|libellé]]` dans le contenu (les
  deux formats). `linkInternalRefs()` les transforme en `<a href="#ART-0007">` **avant**
  l'assainissement, en sautant les segments `<pre>` et `<code>` pour ne pas casser les
  exemples de code. Décision importante : le HTML stocké contient la **référence**, pas
  le titre ; c'est le client qui substitue le **titre actuel** de la cible à l'affichage
  (`decorateContent()`), ce qui évite des libellés périmés après renommage, et marque
  les liens morts. `GET /api/articles/:id` renvoie les **liens entrants** (`backlinks`),
  calculés en scannant `contenu` des articles visibles.

### Outils de rédaction (v6, historique — voir « Éditeur par blocs », v8.5, pour l'état actuel du format HTML)
- **Barre d'outils repensée** (demande du propriétaire : la précédente était trop
  chargée). Une seule ligne compacte, groupée par familles avec séparateurs, icônes
  **SVG inline** (aucune ressource externe, aucun emoji) et libellés courts. Ce qui
  était étalé passe dans trois menus déroulants : couleur/surlignage, police/taille,
  et « Insérer ». Un seul menu ouvert à la fois, fermeture au clic extérieur ou par
  Échap. Ajouts : annuler/rétablir, barré, retraits, alignement, encadrés
  d'information et d'avertissement, insertion de la date.
- **Tableaux** : insertion au format « colonnes x lignes » (bornes 12 x 50) avec
  ligne d'en-tête. Barre **contextuelle** affichée dès que le curseur est dans une
  cellule (suivi via `keyup`/`mouseup` et `closest('td, th')`) : ligne au-dessus ou en
  dessous, colonne à gauche ou à droite, suppression de ligne, de colonne ou du
  tableau, bascule de la ligne d'en-tête (`th` ↔ `td`), pleine largeur. Garde-fous :
  un tableau conserve toujours au moins une ligne et une colonne.
- **Placement des images** : barre contextuelle au clic sur une image — alignement
  (gauche, centre, droite), habillage du texte (`float`), taille en pourcentage,
  **déplacement** avant ou après le bloc voisin, retrait du texte (le fichier reste
  joint à l'article). Les styles nécessaires ont été ajoutés à `ALLOWED_STYLES` :
  `display`, `margin` (avec `auto`), `margin-left/right`, `float`, `width`,
  `border-left`, `border`, `border-radius`, `padding`, `vertical-align`,
  `border-collapse`.
- **Rédaction Markdown** : barre d'outils dédiée qui insère la syntaxe autour de la
  sélection (`mdInsert`) ou en bloc (`mdBlock`) — titres, gras, italique, barré, code,
  listes, **tâches à cocher**, citation, bloc de code, lien, lien interne, image,
  tableau, séparateur. Mémo repliable (`#md-help`) en trois colonnes avec exemples.

### Export PDF (v6)
`GET /api/articles/:id/print` renvoie une page HTML autonome et mise en page
(`printableHtml()`) : en-tête avec référence, chemin de catégories, statut, version et
auteur, tags, contenu, pied de page daté. Feuille de style dédiée à l'impression
(marges A4, `page-break-inside: avoid` sur images, tableaux et blocs, titres non
orphelins) et impression déclenchée automatiquement au chargement, sauf avec `?print=0`.
**Décision** : aucune bibliothèque de génération PDF n'est embarquée — le navigateur
fait le rendu via « Enregistrer au format PDF », ce qui respecte la règle « pas de
dépendance lourde ni d'étape de build » et donne un résultat imprimable identique à
l'écran. Même approche que le rapport annuel d'OSM-INCIDENT.

**v8.10 — export d'une branche entière** (catégorie + sous-catégories),
`GET /api/categories/:id/export-pdf`. Refactor préalable de `printableHtml()` : CSS et
petits utilitaires (`escHtml`, `fmtDateFr`, `STATUS_LABELS`) extraits au niveau module
(`PRINT_CSS`, plus `articleHeaderHtml()` pour l'en-tête d'article, réutilisé tel quel)
— comportement de l'export par article **inchangé**, juste réécrit pour partager ce
code avec la nouvelle fonction.

`catDescendantIds(id)` (nouveau, sous-arbre d'une catégorie) reproduit côté serveur ce
que `descendantIds()` fait déjà côté client (`public/index.html`) — jamais partagé
jusqu'ici, les deux implémentations restent indépendantes (l'une lit `state.categories`
côté serveur, l'autre le tableau `CATEGORIES` déjà chargé côté client). Articles
inclus : non supprimés, catégorie dans le sous-arbre, **et** individuellement
`canSeeCategory()` — une sous-catégorie plus profonde peut porter sa propre
restriction à un groupe, distincte de celle de la catégorie racine déjà vérifiée pour
l'accès à la route elle-même (défense en profondeur, pas une simple optimisation).
Triés par chemin de catégorie complet puis titre : `branchPrintableHtml()` insère un
bandeau `<h2 class="chapitre">` chaque fois que le chemin change par rapport à
l'article précédent — regroupe naturellement par sous-catégorie sans reconstruire
l'arbre complet côté serveur. Table des matières en tête (ancres `#art-<id>`), chaque
article gardant son propre en-tête (`articleHeaderHtml()`, identique à l'export
individuel) dans un bloc à saut de page (`page-break-before`). Documents/pièces
jointes hors périmètre, comme l'export par article. Branche sans article visible :
page « Aucun article dans cette branche. », pas d'erreur serveur.

Bouton « Exporter la branche en PDF » (`public/index.html`, panneau de liste),
visible uniquement quand un vrai filtre de catégorie est actif (pas « Tout le
contenu », « Sans catégorie » ni « Articles épinglés ») — condition alignée sur celle
déjà utilisée par `renderList()` pour afficher le chemin de catégorie en titre.
Action de lecture, jamais gated par `canWrite()` (même choix que le bouton d'export
d'un seul article) : un compte en lecture seule peut aussi exporter une branche.

Vérifié : `tests/test-api.sh` (branche à plusieurs sous-catégories, article hors
branche bien exclu, sous-catégorie restreinte filtrée mais branche par ailleurs
visible incluse, catégorie racine inaccessible -> 404, branche vide, catégorie
inexistante -> 404 — un cas existant a dû être mis à jour en conséquence, la nouvelle
sous-catégorie de test ajoutant un article désormais légitimement visible dans une
recherche qui n'en attendait aucun) ; navigateur (bouton visible/masqué selon le
filtre, export réel avec deux sous-catégories, chapitres et mise en forme confirmés).
Suites revérifiées : conventions (143/143), API (131/131), front (118/118).

### Modèles de page (v7)
Squelettes d'articles proposés à la création, sur le principe des modèles de page de
Confluence : ils gardent la base homogène quand plusieurs personnes rédigent. Stockés
dans `state.templates` (`{id, nom, description, format, contenu}`, compteur
`meta.counterTpl`). **Six modèles neutres** sont créés au premier démarrage et à la
migration (`defaultTemplates()`), tous en Markdown avec titres, tableaux et cases à
cocher : Note, Procédure, Compte rendu de réunion, Fiche de configuration,
**Document de référence (politique, plan)** — structure adaptée à une PSSI, un PCA ou
un PRA, avec rôles, mise en oeuvre, contrôle et tableau de cycle de vie — et
**Fiche de test ou d'exercice** — scénario, déroulé horodaté, écarts et actions
correctives, pour tracer un test de restauration ou un exercice de continuité.
Gestion par les **rédacteurs** (comme les modèles d'actifs d'OSM-ITAM) ; le contenu
d'un modèle HTML est assaini comme celui d'un article. Côté client : sélecteur
« Partir d'un modèle » visible **uniquement à la création**, bouton « Enregistrer comme
modèle » sur la page d'un article, et tableau de gestion dans l'onglet Administration.
Décision : appliquer un modèle bascule aussi le **format** de l'article sur celui du
modèle, et demande confirmation si du contenu a déjà été saisi.

### Recherche avancée (v7)
`GET /api/search` accepte désormais des **opérateurs** dans `q` et des **filtres** en
paramètres. `parseQuery()` extrait les expressions entre guillemets, les exclusions
préfixées d'un tiret et les mots simples ; la correspondance exige **tous** les termes
requis et rejette toute occurrence d'un terme exclu. Filtres : `categorie` (avec toute
sa branche via `categoryBranch()`), `tag`, `auteur`, `statut`, `format`, `jours`
(modifié depuis) et `type` (articles / documents). **Les filtres s'utilisent seuls**,
sans mot-clé — c'est le cas d'usage « tous les brouillons de telle branche ».
`GET /api/facets` fournit les tags et auteurs réellement présents, filtrés selon les
accès, pour alimenter les listes déroulantes sans inventer de valeurs.

### Rapport d'entretien (v7)
`GET /api/maintenance?jours=365` (rédacteur+) calcule à la demande, sur le contenu
**visible par le demandeur** et sans rien stocker : liens internes morts (référence
citée inexistante ou inaccessible), articles publiés non modifiés depuis la période,
brouillons sans modification depuis 30 jours, articles de moins de 40 caractères,
articles publiés que personne ne cite et non épinglés, contenu sans catégorie, articles
sans tag, images jointes jamais insérées dans le contenu, catégories vides. Le client
présente ces points en sections colorées par gravité, avec un compteur global ; chaque
ligne ouvre le contenu concerné. Inspiré des rapports d'entretien de DokuWiki : c'est
ce qui empêche une base de se dégrader silencieusement.

**v8.12 — date de revue par article.** Champ optionnel `dateRevue` (`YYYY-MM-DD`,
validé par expression régulière côté serveur, `null` sinon — `applyArticleFields()`),
posé par l'auteur dans le formulaire d'édition (`<input type="date">`), pour un rappel
de relecture **explicite**, à la différence du `aRevoir` déjà existant ci-dessus qui
détecte l'inactivité par `updatedAt` sans intention déclarée d'aucune sorte. Sur le
modèle des pastilles d'échéance d'OSM-INCIDENT, mais volontairement plus simple : un
seul indicateur passif par article (pas de moteur de délais multiples, pas de
notification active — cloche, bip sonore — OSM-BDC n'a pas ce genre de mécanisme et
n'en avait pas besoin ici, un badge visible suffit à l'usage demandé).

Nouvelle section « Date de revue dépassée » dans `/api/maintenance` (`revueDepassee`,
gravité `alerte` comme les liens morts — un rappel explicite désormais dépassé est
plus actionnable que la détection générique par inactivité), sans toucher aux
sections existantes. Pastille colorée (`revueBadge()`, `public/index.html`) sur la
ligne de liste et le titre de la fiche article : rouge si la date est dépassée,
orange si elle est dans les 30 prochains jours, grise/neutre sinon (juste
informative). `formSnapshot()`/l'autosauvegarde du brouillon (v8.9) et le
glisser-déposer entre catégories (v8.11, `moveArticleToCategory()`) ont été relus :
le premier inclut désormais le champ dans son empreinte de modifications non
enregistrées, le second n'a pas besoin d'y toucher — omettre `dateRevue` d'un `PUT`
laisse la valeur existante intacte (même garde `if (body.dateRevue !== undefined)`
que pour `categoryId`), donc rien à changer côté déplacement entre catégories.

Vérifié en navigateur (pastille dépassée affichée en liste et en fiche, section
dédiée du rapport d'entretien peuplée et son lien ouvrant le bon article) et par
5 nouveaux cas dans `tests/test-api.sh` (persistance, rejet d'une date malformée,
préservation par un `PUT` qui omet le champ, détection dans le rapport d'entretien
avec une échéance lointaine bien exclue). Un cas existant du front (nombre exact de
sections du rapport) mis à jour en conséquence. Suites revérifiées : conventions
(143/143), API (135/135), front (118/118).

### Recherche plein texte (v4)
`GET /api/search?q=` parcourt titre, référence, tags et **contenu textuel**
(`stripHtml(contenuHtml)`) des articles visibles et non supprimés, plus nom,
description et tags des documents. Renvoie le champ où la correspondance a été trouvée,
le nombre d'occurrences, un extrait centré sur le terme et un score (titre = 100 +
occurrences) qui ordonne les résultats. Le contrôle d'accès par groupes et l'exclusion
de la corbeille s'appliquent. Le client surligne le terme dans les extraits.
**Limite connue** : pas d'indexation du texte contenu dans les PDF déposés.

### Édition dans la page (v5)
Demande explicite du propriétaire : **plus de fenêtre modale pour rédiger**. Les
formulaires d'article et de document sont des panneaux à part entière
(`#edit-panel`, `#doc-edit-panel`) placés à côté de `#list-panel` et `#article-view` ;
`setView('liste' | 'page' | 'edition' | 'editionDoc')` n'en affiche qu'un à la fois.
Les modales `modal-article` et `modal-doc` ont été **supprimées** (celles qui restent
concernent les catégories, groupes, comptes et versions). Conséquences retenues :
- bouton « Modifier » en haut **et en bas** de chaque page d'article (utile sur une
  longue procédure), et « Modifier la fiche » sur une page de document ;
- barre d'actions **collante** en bas du formulaire (`.edit-actions`), toujours
  atteignable quelle que soit la longueur du contenu ;
- `formSnapshot()` mémorise l'état du formulaire à l'ouverture ; `leaveEditIfNeeded()`
  demande confirmation avant de quitter l'édition avec des modifications non
  enregistrées (annulation, changement d'onglet, changement de catégorie), et
  `beforeunload` protège la fermeture de l'onglet du navigateur ;
- après enregistrement, retour automatique sur la page du contenu enregistré ;
  l'enregistrement intermédiaire déclenché par l'insertion d'une image
  (`saveArticle(true)`) laisse au contraire l'utilisateur dans l'éditeur.
Piège rencontré et corrigé : `addEventListener('click', saveArticle)` transmettait
l'objet événement au paramètre `silencieux`, qui devenait toujours vrai — d'où un
enregistrement qui ne quittait jamais l'édition. Toujours envelopper dans une lambda
un gestionnaire dont la fonction prend des paramètres.

### Navigation : une page par contenu (v5)
Ouvrir un article ou un document masque le panneau de liste (`#list-panel`) et affiche
une **page dédiée** dans `#article-view`, avec un bouton « Retour à la liste » — mode
proche d'un wiki, au lieu du panneau affiché sous la liste jusqu'à la v4. Les documents
ont leur propre rendu de page (`renderDocumentPage()`), les articles conservent le leur
(`renderView()`). Le routage par adresse gère les deux préfixes : `#ART-0007` et
`#DOC-0001`, au chargement comme sur `hashchange`.

### Navigation (v4)
- Onglet **Sommaire** (`GET /api/summary`) : page d'accueil de l'outil — compteurs,
  articles épinglés, arborescence complète avec le contenu listé sous chaque catégorie,
  et les huit derniers articles modifiés. Tout est cliquable. **Mise en page reprise en
  v8.3**, voir plus bas ; le point d'entrée `GET /api/summary` et les identifiants
  `#summary-totals` / `#summary-pinned` / `#summary-tree` / `#summary-recent` n'ont pas
  changé, pour ne pas casser les tests de front existants.
- **Sommaire d'article** : construit côté client (`buildToc()`) à partir des h1-h4 du
  rendu, avec identifiants posés dans le DOM (et non dans le HTML stocké, puisque les
  attributs `id` ne sont pas dans la liste blanche). Affiché à partir de 3 titres.
  **Suit le défilement et surligne la section courante depuis la v8.3**, voir plus bas.
- **Fil d'Ariane** cliquable (Tout le contenu > Catégorie > Sous-catégorie).
- **Arborescence repliable** dans la barre latérale (état en mémoire, non persisté).
- **Adresse partageable** : `#ART-0007` ouvre directement l'article (au chargement et
  sur `hashchange`), ce qui rend les liens internes et les liens copiés fonctionnels.
- **Glisser-déposer un article vers une catégorie** (v8.11) : chaque `.article-row` de
  la liste porte `draggable="true"` uniquement si `canWrite()` (`articleRow()`), avec
  `dragstart`/`dragend` posés dans `renderList()` (`dragArticleId`, variable module,
  même principe que `dragSourceId` de l'éditeur par blocs mais pour un glisser entre
  deux panneaux distincts plutôt qu'au sein d'une même liste). Chaque `.cat-item` de
  la barre latérale (catégorie réelle ou « Sans catégorie » — « Tout le contenu » et
  « Articles épinglés » exclus, ce ne sont pas des cibles valides) devient une cible
  `dragover`/`drop` dans `renderSidebar()`, avec le même retour visuel que le
  glisser-déposer entre blocs (`.drag-over`, contour pointillé). `moveArticleToCategory()`
  (nouveau) construit un `PUT /api/articles/:id` minimal à partir de l'article déjà
  chargé (`ARTICLES.find()`), en ne changeant que `categoryId` — pas de nouveau champ
  ni de route serveur, le contrôle d'accès à la catégorie cible est déjà celui de la
  route `PUT` existante (404 si la catégorie est invalide ou inaccessible). Cliquer
  une ligne reste inchangé (`draggable` n'interfère pas avec le clic simple, seul un
  vrai geste de glissement déclenche `dragstart`).

### Page d'accueil et pages de lecture (v8.3, chantier « soin visuel »)
Premier des trois chantiers du plan de refonte visuelle d'OSM-BDC (« on y circule, on
n'y fouille pas », objectif de niveau Notion/Obsidian sans rien lâcher côté groupes
d'accès, refus en 404 et assainissement serveur). Périmètre strictement CSS et mise en
page côté client, aucune donnée ni route serveur modifiée.

- **Mode par défaut : sombre, plus aéré** (décision du propriétaire). Ne nécessite
  aucune nouvelle variable : la palette par défaut d'`osm-theme.css` (le fichier commun,
  identique dans les sept outils, §3.8 de `CLAUDE.md`) est déjà sombre — c'est le thème
  « Slate » qu'OSM-DASHBOARD utilise aussi comme valeur de départ avant surcharge par son
  sélecteur de seize thèmes (exception documentée, propre à cet outil indépendant,
  `osm-theme.css` en tête de fichier). Rien à synchroniser dans les sept outils pour ce
  chantier.
- **Sommaire transformé en point de départ** : bandeau d'accueil (totaux + actions
  rapides « Parcourir tout le contenu » / « Rechercher ») ; trois panneaux de départ
  côte à côte — Épinglés (inchangé), **Mes articles** (nouveau : `ARTICLES.filter(a =>
  a.createdBy === ME.displayName||ME.username)`, calculé côté client à partir de la
  liste déjà chargée par `loadAll()`, qui contient `createdBy` — `/api/summary` ne
  l'expose pas, allégé pour l'arborescence, donc pas la bonne source ici), Modifiés
  récemment (inchangé) ; arborescence complète repliée dans un `<details>` (« Parcourir
  par catégorie »), plus disponible mais plus discrète — le texte reste présent dans le
  DOM replié, donc invisible pour l'utilisateur non dépliant mais toujours vu par les
  tests qui lisent `textContent`.
- **Page article** : largeur de lecture limitée à 750px (`.article-layout`), interlignes
  et respiration typographique accrus (`.article-content`), temps de lecture estimé
  ajouté à la ligne de méta (`readingTime()`, calcul client, ~200 mots/minute, ne modifie
  aucune donnée stockée), sommaire d'article devenu une colonne latérale collante à
  partir de 980px de large (`position: sticky`, CSS seul — DOM inchangé, `#article-toc`
  garde son ordre dans le HTML mais passe visuellement à droite via `order` en grille
  CSS) qui surligne la section visible (`watchTocScroll()`, `IntersectionObserver`,
  ignoré silencieusement si absent — jsdom en test n'en fournit pas), articles liés
  (liens entrants) présentés en cartes plutôt qu'en liste plate, texte inchangé (« Cité
  par N article(s) », utilisé par un test).
- **Page document** : fiche resserrée dans un bandeau (`.doc-hero`) et aperçu dans son
  propre encart (`.doc-preview-card`), sans changer les éléments ni le texte utilisés
  par les tests (`.viewer-pdf`, lien de téléchargement, fil d'Ariane).
- **Non vérifié visuellement en navigateur** dans cette session (extension Chrome non
  connectée ici) — seules les trois suites de tests ont validé le comportement. À revoir
  à l'œil avant de considérer ce chantier définitivement clos, même si rien ne bloque.
- **Chantiers 2 (liens/graphe, fait en v8.4 ci-dessous) et 3 (éditeur par blocs, à
  faire)** du même plan, dans cet ordre, chacun sur sa propre session.

### Circulation par les liens (v8.4, chantier « apport Obsidian »)
Deuxième des trois chantiers du plan de refonte (voir la section précédente). S'appuie
entièrement sur l'existant (`[[ART-xxxx]]`, backlinks, résolution des titres) : **aucune
route serveur ajoutée**, tout est construit côté client à partir de `ARTICLES` (déjà
filtré selon les accès par `/api/articles`, `contenuHtml` compris) et de l'infrastructure
de recherche existante.

- **Autocomplétion des `[[`** (`wireLinkAutocomplete()`) : à la frappe de `[[` suivi de
  texte, dans l'éditeur riche (`#f-contenu`, via Selection/Range) comme dans l'éditeur
  Markdown (`#f-contenu-md`, via `selectionStart` et une mesure de la position du curseur
  par la technique du miroir — aucune API native ne donne les coordonnées d'un curseur
  dans un `<textarea>`), une liste filtrée (titre ou référence) apparaît et insère
  `[[ART-xxxx]]` au choix. Access control gratuit : la liste vient de `ARTICLES`, déjà
  restreinte. `Échap` ferme, `Entrée` choisit le premier candidat.
- **Vue graphe** (nouvel onglet « Graphe », `computeGraph()` / `layoutGraph()` /
  `renderGraph()`) : les arêtes sont extraites en reparsant `contenuHtml` de chaque
  article visible (`a[href^="#ART-"]`, déjà résolu côté serveur par `linkInternalRefs()`
  à l'affichage) — pas de nouvel endpoint, la même logique que `decorateContent()`.
  Disposition par un algorithme de forces (Fruchterman-Reingold simplifié, ~250
  itérations, O(n²) par itération — recalculé côté client à chaque ouverture de
  l'onglet, sans dépendance ; limite assumée : au-delà de quelques centaines d'articles,
  passer à moins d'itérations ou à un algorithme incrémental, pas fait ici). SVG pur,
  molette pour zoomer et glisser pour déplacer (manipulation du `viewBox`). Les articles
  isolés (degré 0, aucun lien entrant ni sortant résolu) ressortent en orange. Clic sur
  un article : ouvre sa fiche.
- **Page par tag** (`browseTag()`) : réutilise le panneau de recherche avancée existant
  (`#adv-search`, `/api/search?tag=...`, déjà filtré selon les accès) plutôt qu'une
  nouvelle vue — les étiquettes (`.tag-chip`) deviennent cliquables sur la page article
  et la page document (pas dans les listes, où elles sont déjà dans une ligne cliquable
  vers l'article ou le document lui-même : décision d'ampleur, pas de blocage).
- **Deux bogues réels trouvés et corrigés en écrivant les tests**, tous deux de la même
  famille — un appel qui change l'état de la *vue interne* (liste/page/édition) sans
  changer l'*onglet extérieur*, ou l'inverse, laissant un panneau ciblé par id dans un
  ancêtre resté masqué : `browseTag()` n'appelait que `goToTab('contenu')` sans
  `showList()`, alors que `#adv-search` vit dans `#list-panel` (masqué en mode page) ; le
  clic sur un nœud du graphe appelait `openArticle()` sans `goToTab('contenu')` d'abord,
  alors que `#article-view` vit dans `#tab-contenu` (masqué depuis l'onglet Graphe).
  Aucun des deux n'aurait été vu sans un test bout-en-bout cliquant réellement l'élément
  et vérifiant la visibilité réelle (`estVisible()`, qui remonte les ancêtres) plutôt que
  la seule présence du texte dans le DOM.
- **Non vérifié visuellement en navigateur** dans cette session, même limite qu'au
  chantier 1 ci-dessus — en particulier le rendu du graphe (disposition, lisibilité des
  étiquettes, zoom/glisser) mériterait un vrai regard avant de le considérer abouti.
- **Chantier 3 (éditeur par blocs)** du même plan reste à faire, sur sa propre session.

### Éditeur par blocs (v8.5, chantier « refonte de fond », dernier du plan)
Remplace `document.execCommand` (déprécié) pour le format HTML par un éditeur par
blocs façon Notion : chaque paragraphe/titre/liste/image/tableau/encadré/citation/code
est un bloc indépendant, poignée pour glisser-déposer, `/` pour insérer, Entrée pour
enchaîner, Retour arrière en début de bloc pour fusionner avec le précédent. Le format
Markdown (`#f-contenu-md`, textarea + aperçu serveur) **n'est pas concerné**, aucun
changement.

**Décision d'architecture, confrontée aux conventions comme demandé** : l'éditeur par
blocs reste une façon de composer la même chaîne HTML déjà stockée et déjà assainie —
`article.format` reste `'html'`, `article.contenu` reste une chaîne HTML,
`sanitizeHtml()` (`lib/common/sanitize.js`) **n'a pas changé**, aucun endpoint serveur
ajouté, aucune migration de schéma. Les suites XSS de `tests/test-api.sh` (script/
onclick/javascript:/onerror, HTML malformé) tapent `POST /api/articles` directement :
elles couvrent déjà n'importe quel client qui produit du HTML, bloc-éditeur compris,
sans qu'il faille les réétendre — **contrairement à l'anticipation du brief initial**
(« probable migration de schéma, cas XSS à réétendre »), qui supposait une
représentation stockée différente. Conséquence : tout ce qui lit `contenuHtml` en
aval (sommaire d'article, graphe, liens entrants, temps de lecture, recherche, export
PDF) continue de fonctionner sans changement, du moment que les blocs produisent le
même vocabulaire de balises qu'avant (`p`, `h2`-`h4`, `ul`/`ol`/`li`, `table`, `img`,
`blockquote`, `pre`/`code`, `div` de callout) — exactement la liste blanche déjà
autorisée par `sanitizeHtml()`.

**Bascule progressive (ne pas casser les articles existants)** : `htmlToBlocks()`
découpe les nœuds de premier niveau du HTML stocké par balise reconnue ; tout nœud non
reconnu devient un bloc « Contenu existant » (`html-brut`) — contenu original préservé
au caractère près, déplaçable et supprimable mais pas décomposé en champs de bloc.
Aucun article existant ne peut donc être tronqué ou corrompu à l'ouverture, quelle que
soit sa forme d'origine. Testé (`tests/test-front.js`) sur un article HTML représentatif
(titre, paragraphe avec lien externe, liste, tableau, encadré) : aller-retour blocs →
HTML → blocs sans perte.

**Portée v1, volontairement réduite par rapport à l'ancienne barre d'outils** (celle-ci
avait fini par accumuler, au fil des chantiers 6 et suivants : couleurs de texte/
surlignage, choix de police/taille, indentation libre, annuler/rétablir document
entier, alignement). Repêchables plus tard si le besoin se confirme, sans remettre en
cause l'architecture :
- **Blocs** : paragraphe, titre (1-3, mappés sur h2-h4 comme l'ancienne barre),
  liste à puces/numérotée (chaque item est son propre bloc, les puces/numéros
  regroupent visuellement les blocs consécutifs de même type — la sérialisation les
  réunit en un seul `<ul>`/`<ol>`), citation, code, encadré info/avertissement (même
  rendu que l'ancien `insertCallout()`), séparateur, image (réutilise
  `pickAndInsertImage()`/`uploadImage()`/`ensureArticleSaved()` inchangés), tableau
  (cellules éditables individuellement, lignes/colonnes ajoutables/supprimables,
  en-tête basculable).
- **Mise en forme en ligne** : gras/italique/souligné/code/lien, sur une mini-barre
  flottante apparaissant à la sélection, reconstruits à la main via l'API Selection/
  Range (`toggleMark()` : enveloppe ou désenveloppe la sélection dans la balise
  correspondante, fusion des balises adjacentes non traitée en v1).
- **Différé, non implémenté** : couleurs de texte/surlignage, police/taille
  **(réintroduites en v8.8, voir plus bas — barre d'outils permanente)**, indentation
  libre, alignement, annuler/rétablir personnalisé (repli sur l'annulation native du
  navigateur, disponible **par bloc** puisque chaque bloc est sa propre petite zone
  `contenteditable` — moins puissant que l'ancien Ctrl+Z document entier, limite
  assumée). Changer le type d'un bloc déjà rempli n'est pas possible directement (il
  faut le vider puis retaper `/`) : pas de menu de conversion a posteriori en v1,
  **toujours vrai en v8.8** malgré le nouveau sélecteur de type dans la barre d'outils
  (même fonction `applySlashChoice()`, même comportement).
- **Mise en forme dans les cellules de tableau** : les cellules sont directement
  `contenteditable`, pas des blocs — texte brut, pas de mini-barre flottante dedans
  (elle ne se déclenche que dans `.block-content`). Écart mineur non documenté au
  départ, découvert en écrivant cette section : accepté sans changement pour ce v1.
- **Deux bogues réels trouvés et corrigés en cours de route**, tous deux dans du code
  déjà en place, révélés par la restructuration : `wireLinkAutocomplete()` (chantier 2)
  fermait son menu au `blur` du champ — non-bulle par nature, ça ne fonctionnait plus
  une fois `#f-contenu` devenu un conteneur de blocs imbriqués plutôt que la zone
  `contenteditable` elle-même ; corrigé en `focusout`, qui bulle. Le contrôle de
  conventions §10 (balises `<div>` équilibrées, régression réelle d'OSM-BDC v6, compte
  les occurrences dans le texte source du fichier, pas au rendu) a signalé un faux
  déséquilibre : une `<div>` ouverte dans une fonction commune (`blockOuterOpen()`,
  poignée + suppression, partagée par les cinq gabarits de bloc) puis fermée par une
  chaîne littérale éparpillée dans chacun des cinq gabarits ne compte qu'une fois côté
  ouverture pour cinq côté fermeture ; corrigé en ajoutant une `blockOuterClose()`
  symétrique et en équilibrant chaque gabarit localement.
- **`document.execCommand` totalement abandonné pour le format HTML** — l'objectif du
  chantier. Le commentaire historique « chantier commun avec OSM-GRC » (le choix de
  garder `execCommand` était partagé entre les deux outils) **n'est plus vrai pour
  OSM-BDC** : à signaler à qui reprendra OSM-GRC, ne pas supposer que les deux outils
  sont encore alignés sur ce point sans vérifier.
- **Nettoyage** : CSS de l'ancienne barre d'outils (`.tb-menu`, `.tb-panel*`,
  `.swatch`, `.tb-color`, `.tb-context*`, `.rich-editor`, `.tb-select`, etc.) retiré de
  `public/style.css`, plus aucune référence dans `public/index.html`.
- **Vérifié visuellement en navigateur le 17/08/2026** (session suivante, extension
  Chrome connectée) : sommaire/page d'accueil, page article (largeur de lecture, temps
  de lecture), tableau, encadré, autocomplétion `[[`, graphe (nœuds/arêtes/isolés,
  clic pour ouvrir, backlinks), lien mort affiché en rouge après suppression de la
  cible — tout conforme, sur un conteneur Docker reconstruit (`docker compose up -d
  --build`) pour charger le code du jour. **Glisser-déposer confirmé le 18/08/2026** :
  premier essai automatisé non concluant (coordonnées imprécises sur la poignée, pas
  une limite de l'outil ni du code) ; réordonnancement testé et validé (3 blocs, l'un
  glissé en tête de liste, ordre stable après relâchement) une fois la poignée visée
  précisément.
- **Un vrai bogue trouvé et corrigé** pendant cette vérification, absent des tests
  jsdom (aucun d'eux ne combinait exactement cette séquence) : taper du texte dans un
  bloc puis déclencher le rendu d'un **autre** bloc (bouton « + Ajouter un bloc »,
  suppression, glisser-déposer, redimensionnement d'image, édition de tableau...)
  effaçait le texte tapé. Cause : `b.content` (le modèle) n'était mis à jour qu'aux
  frontières structurelles (Entrée, fusion, choix du menu `/`), jamais à chaque frappe
  ; `renderBlockList()` reconstruit tout le DOM depuis ce modèle, donc tout texte
  tapé mais pas encore synchronisé disparaissait au rendu suivant, même si ce rendu
  était déclenché par un bloc totalement différent. Corrigé par une fonction
  `syncLiveBlocksIntoModel()` appelée avant chaque rendu déclenché ailleurs que par le
  bloc lui-même, plus une synchronisation systématique à chaque frappe (filet de
  sécurité) ; `mergeWithPrevious()` corrigée au passage pour fusionner directement
  dans le DOM (comme `splitBlockAtCaret()` le fait déjà par extraction) plutôt que
  dans le modèle seul, pour ne pas être elle-même écrasée par cette synchronisation.
  Test de non-régression ajouté (`tests/test-front.js`, 118 cas désormais).
- **Chantier 3, donc le plan de refonte visuelle d'OSM-BDC, est maintenant soldé sur
  son périmètre v1** — reste ouvert : vérification visuelle des trois chantiers,
  fonctionnalités différées ci-dessus si le besoin se confirme.

**v8.8 — barre d'outils permanente, typographie riche réintroduite sans
`document.execCommand`.** Répond à deux demandes du propriétaire : ne plus imposer `/`
pour changer le type de bloc, et retrouver la richesse typographique de l'ancienne
barre (polices, tailles, couleur de texte, surlignage) — deux des points explicitement
« différés » à la v8.5 ci-dessus (voir la liste plus haut). **Décision d'architecture
actée avant tout code** : deux options ont été présentées au propriétaire (repartir sur
un éditeur classique à une seule zone, ou garder les blocs et leur ajouter une barre
permanente) ; après lui avoir signalé que la première réintroduirait, sans
`execCommand`, tout ce que l'isolement par bloc gère aujourd'hui par construction
(Entrée qui coupe un bloc, Retour arrière qui fusionne), il a confirmé garder
l'architecture par blocs.

Barre `.tb`/`.tb-group`/`.tb-btn`/`.tb-sep` (mêmes classes que la barre Markdown
existante, `#md-toolbar`) insérée au-dessus de la liste de blocs :
- **Type de bloc** — `<select>` listant `TEXT_TYPES`, appelle `applySlashChoice()`
  **inchangée** (même fonction que le menu `/`) : la limite déjà actée à la v8.5 reste
  vraie, changer le type d'un bloc déjà rempli vide toujours son contenu (pas de
  conversion a posteriori) — la barre ne fait que dispenser de taper `/`, elle ne
  change pas ce comportement.
- **Gras/Italique/Souligné/Code/Lien/Effacer** — les cinq premiers appellent
  `toggleMark()`/`makeLink()` **inchangées** (les mêmes que la mini-barre flottante,
  conservée telle quelle en plus). Effacer la mise en forme est nouveau
  (`clearFormatting()`) : remplace la sélection par un nœud texte brut, retire tout
  marquage sans dépliage DOM plus fin.
- **Police/Taille/Couleur/Surlignage** — nouveaux, via `applyInlineStyle(cssProp,
  value)`, même patron que `toggleMark()` (`Range.surroundContents`, repli
  `extractContents`+`insertNode`). Polices système uniquement (Arial, Georgia, Times
  New Roman, Courier New, Verdana, Trebuchet MS — aucune ressource externe, S19),
  tailles en `pt`. **Aucun changement serveur** : `ALLOWED_STYLES`
  (`lib/common/sanitize.js`) autorisait déjà `color`/`background-color`/`font-size`/
  `font-family` dans l'attribut `style`, hérité de l'ancienne barre pré-v8.5 et jamais
  retiré.
- **Image/Tableau/Séparateur** — appellent `applySlashChoice()`/`pickAndInsertImage()`
  **inchangées**, mêmes fonctions que le menu `/`.

**Piège technique** : `currentFocusedBlockId()` lit `document.activeElement`, qui
quitte le bloc dès qu'un contrôle de la barre reçoit le focus. Les boutons simples
utilisent `mousedown`+`preventDefault()` (même pattern que le menu `/` et la mini-barre
flottante) pour ne jamais laisser le focus quitter le bloc — sans changement de
comportement par rapport à l'existant. Les `<select>`/`<input type=color>` ne
peuvent **pas** faire ça sans empêcher leur propre ouverture : deux variables de suivi
ajoutées (`lastFocusedBlockId`, mis à jour par un `focusin` sur `#f-contenu` ;
`lastSelectionRange`, mis à jour dans `maybeShowInlineBar()` — chemin déjà emprunté à
chaque changement de sélection valide) permettent d'agir après coup, une fois le focus
revenu du contrôle natif.

**Différé, toujours pas implémenté** (inchangé depuis la v8.5) : indentation libre,
alignement, annuler/rétablir personnalisé, conversion de type sans perte de contenu,
mise en forme dans les cellules de tableau (toujours du texte brut).

**Vérifié en navigateur le 18/08/2026** (conteneur Docker reconstruit) : sélecteur de
type de bloc fonctionnel sans taper `/`, `/` toujours opérationnel en parallèle (non-
régression confirmée avec `/citation`), gras appliqué et visible depuis le nouveau
bouton, **Effacer la mise en forme** confirmé retirer correctement le marquage sur une
vraie sélection utilisateur (un premier test avec une sélection construite par script
donnait un faux négatif — `Range.selectNodeContents()` sur l'élément produit des bornes
différentes d'une sélection réelle par double-clic, à ne pas reproduire pour ce genre de
vérification), police et couleur appliqués et confirmés dans le DOM
(`span[style]`), Tableau et Séparateur insérés depuis la barre, article enregistré puis
rechargé avec une couleur de texte appliquée : confirmée présente dans la réponse de
`GET /api/articles/:id` après passage par `sanitizeHtml()`.

Suites revérifiées sans modification : conventions (143/143, 1 avertissement
préexistant sans lien), API (124/124), front (118/118).

**v8.9 — sauvegarde automatique du brouillon.** Purement client, `localStorage`,
jamais envoyée au serveur avant un `Enregistrer` explicite. Un seul emplacement
global (`localStorage['osm-bdc-draft']`) : cohérent avec le fait qu'on ne peut éditer
qu'un seul article à la fois dans cette interface — protège contre la fermeture
accidentelle d'un onglet ou un crash du navigateur, pas contre un changement de
machine. Réutilise intégralement `formSnapshot()`/`formInitial`, déjà en place pour
la détection de modifications non enregistrées (`beforeunload`, `leaveEditIfNeeded()`)
: `autosaveTick()` (nouveau, `setInterval` de 4 s démarré à la fin de
`startArticleEdit()`) écrit le brouillon dans `localStorage` seulement si
`formSnapshot() !== formInitial` (formulaire réellement modifié), et s'auto-arrête
dès que `formInitial` redevient `null` (plus besoin de traquer tous les points de
sortie de l'édition pour couper l'intervalle). À l'ouverture d'un article (nouveau ou
existant), si un brouillon correspondant existe et diffère de ce qui vient d'être
chargé, une confirmation propose de le restaurer (les huit champs du formulaire,
dont le HTML de l'éditeur par blocs via `BlockEditor.mount()`) ; refuser l'efface.
Le brouillon est aussi effacé après un enregistrement réussi (silencieux ou non) et
après un abandon confirmé (bouton Annuler, `leaveEditIfNeeded()`). Repli silencieux
si `localStorage` est indisponible (navigation privée, quota dépassé) : l'échec de
l'autosauvegarde ne doit jamais interrompre l'édition.

**v8.9 — mise en forme dans les cellules de tableau.** Jusqu'ici texte brut
uniquement, alors que le reste du contenu a désormais police/taille/couleur/
surlignage (v8.8). Plus simple que prévu en creusant le code existant : les cellules
stockaient déjà `innerHTML` (pas `textContent`) dans `tableNodeToBlock()`/
`tableLiveRows()`, et `toggleMark()`/`applyInlineStyle()`/`clearFormatting()`
opèrent déjà sur `window.getSelection()`/`Range` sans rien présumer de leur
conteneur — tout fonctionnait déjà **sauf** que `maybeShowInlineBar()` n'acceptait
qu'une sélection dans `.block-content` (jamais dans un `<td>`/`<th>`), ce qui
bloquait à la fois l'apparition de la mini-barre flottante et le remplissage de
`lastSelectionRange` (dont dépendent police/taille/couleur/surlignage/Effacer de la
barre permanente). Deux changements chirurgicaux : nouvelle fonction
`isEditableBoundary(n)` (vraie pour `.block-content` **ou** `TD`/`TH`), utilisée
dans `ancestorMark()` (frontière de remontée du DOM, pour ne pas désenvelopper une
balise hors de la cellule) et dans le sélecteur de `maybeShowInlineBar()`
(`.block-content` → `.block-content, td, th`). Aucun autre fichier touché, aucun
changement serveur. Le sélecteur de type de bloc et les boutons Image/Tableau/
Séparateur restent scopés au bloc entier (comportement inchangé, pas une régression
de ce chantier).

Vérifié en navigateur (les deux) : brouillon écrit après 4 s d'inactivité avec
modification réelle, proposition de restauration avec horodatage correct, contenu
restauré fidèlement en acceptant, brouillon écarté en refusant, brouillon effacé
après enregistrement et après abandon confirmé ; cellule de tableau — mini-barre
flottante apparaît désormais dedans, gras et couleur appliqués et confirmés dans le
DOM (`<strong>`, `span[style]`), persistance confirmée après enregistrement et
rechargement via `GET /api/articles/:id`. Suites revérifiées sans modification :
conventions (143/143), API (124/124), front (118/118).

### Images dans les articles (v5)
Une image est une **pièce jointe de l'article** insérée dans le contenu par une balise
`<img src="/api/attachments/...">` (ou `![alt](/api/attachments/...)` en Markdown).
Conséquence voulue : elle hérite automatiquement du contrôle d'accès de la catégorie de
son article, et disparaît avec lui à la purge.
**Décision structurante** : `INTERNAL_IMG_RE` n'autorise que des sources internes
(`/api/attachments/<fichier>` ou `/api/documents/<id>/file`). Toute image externe perd
son `src` puis est retirée par `exclusiveFilter` — pas de fuite de navigation vers un
tiers, pas d'image qui disparaît un jour, cohérent avec le choix auto-hébergé de la
suite. Les styles `width`, `max-width`, `height`, `float` et `margin` sont autorisés
pour permettre la mise en page.
Côté client : bouton « Image » (téléversement puis insertion), bouton « Images jointes »
(réutiliser une image déjà attachée), **collage** et **glisser-déposer** dans les deux
éditeurs. Si l'article n'est pas encore enregistré, `ensureArticleSaved()` l'enregistre
d'abord de façon transparente (une pièce jointe a besoin d'un article existant), la
modale restant ouverte. Un clic sur une image du contenu l'ouvre en taille réelle.

### Consultation des fichiers dans le navigateur (v5)
`fileKind()` classe chaque fichier par extension et `sendFile()` l'envoie avec le bon
type MIME, `X-Content-Type-Options: nosniff` et `Content-Disposition: inline` ou
`attachment`. Le paramètre `?download=1` force toujours le téléchargement.
Modes d'affichage (`vue`) : `pdf` (visionneuse native dans une iframe), `image`,
`texte` (txt, md, csv, log, json, conf — le client récupère le fichier et l'affiche
échappé dans un `<pre>`, jamais interprété), `video`, `audio`, sinon `telechargement`.
**Décision de sécurité, à ne pas assouplir** : `NEVER_INLINE` (html, htm, xhtml, svg,
xml, js, mhtml, xsl) n'est jamais servi en ligne, quel que soit le paramètre — ces
formats exécuteraient du script dans notre origine. Ils sont servis en
`application/octet-stream` + `attachment`. Les formats bureautiques ne sont pas
prévisualisés (cela demanderait une conversion lourde) : ils restent téléchargeables.

### Bibliothèque documentaire
Documents déposés tels quels : référence `DOC-xxxx` (compteur `meta.counterDoc`), nom
affiché, fichier (20 Mo maximum, stocké dans `documents/`), taille, catégorie,
description, tags, déposant et dates. Téléchargement authentifié et soumis au contrôle
d'accès. Modification des métadonnées (rédacteur+), suppression (admin).
Depuis la v5, chaque document a **sa propre page** (métadonnées, visionneuse, boutons
Télécharger / Ouvrir dans un onglet / Modifier / Corbeille).

### Catégories, sous-catégories et groupes d'accès (cœur de la v2)
- Les catégories sont des **entités** `{id, name, parentId, groupIds[]}` en
  arborescence libre (cycle parent/enfant refusé en 400 ; suppression admin uniquement
  et uniquement si la catégorie est vide).
- Rédacteur+ peut créer / renommer / déplacer ; **seul l'admin définit les
  restrictions** `groupIds`.
- Les **groupes** (`groups.json`) sont des listes de comptes gérées par l'admin,
  indépendantes des rôles : le rôle dit ce qu'on peut faire, le groupe dit ce qu'on
  peut voir.
- **Règle d'accès** : un utilisateur voit une catégorie si, pour CHAQUE niveau
  restreint de sa chaîne d'ancêtres, il appartient à au moins un des groupes
  autorisés. Les admins voient tout. Un contenu sans catégorie est visible par tous.
  Exemple d'usage : « Sécurité > PSSI » restreinte au groupe « RSSI ».
- **Application côté serveur** sur tout : listes d'articles, de documents et de
  catégories filtrées ; accès direct, téléchargement de document, pièce jointe
  (qui suit la catégorie de son article), écriture dans une catégorie restreinte et
  entrées d'historique. **Tout refus est un 404** (décision : ne pas révéler
  l'existence d'un contenu restreint), y compris à l'écriture (`checkBodyCategory()` :
  refus explicite plutôt que dépôt silencieux hors catégorie).

### Corbeille (soft-delete, v3)
La suppression d'un article ou d'un document ne détruit rien : elle pose `deleted`,
`deletedAt`, `deletedBy`. L'élément disparaît des listes, des accès directs, des
téléchargements, des pièces jointes et des compteurs (404 comme pour un contenu
restreint), et apparaît dans l'onglet **Corbeille** (admin) avec son auteur de
suppression. Restauration en un clic ; **purge définitive** explicite (détruit les
fichiers sur disque et les versions) ; **purge automatique** au-delà de
`TRASH_RETENTION_DAYS` (30 jours par défaut, 0 = jamais), exécutée au démarrage puis
toutes les heures, et tracée dans l'audit log sous `purge_auto`.
Une catégorie ne peut être supprimée que si elle est vide **y compris de ses éléments
en corbeille** (message explicite).

### Versions d'articles (journal de modification, v3)
Chaque `PUT` qui change le **titre ou le contenu** archive l'état précédent dans
`<OSM_DATA_DIR>/revisions/<articleId>.json` (30 dernières versions par article, la plus
récente en tête). Un changement de seul statut, de catégorie ou de tags **ne crée pas**
de version. L'entrée d'audit correspondante mentionne le numéro de version archivée.
La fiche article expose un bouton « Versions » : liste des versions, **comparaison ligne
à ligne** (algorithme LCS côté client, ajouts en vert / retraits en rouge) avec la
version actuelle, et restauration — laquelle archive d'abord la version courante, donc
rien n'est jamais perdu. Les versions sont détruites avec la purge de l'article.

### Sauvegardes périodiques automatiques (v3, binaires inclus depuis v8.17)
`<OSM_DATA_DIR>/backups/backup-<horodatage>.json` contenant `{state, groups, history,
users}`, **accompagné depuis v8.17** d'un répertoire jumeau
`backup-<horodatage>-fichiers/` (copie de `attachments/` et `documents/` au moment de
la sauvegarde — `makeFullBackup()`, `server.js`). Déclenchement : au démarrage si la
dernière sauvegarde date de plus de 24 h, puis vérification horaire
(`scheduledMaintenance()`). Rotation : `BACKUP_KEEP` fichiers (14 par défaut, gérée par
`common/backup.js` pour le JSON ; le répertoire jumeau devenu orphelin après rotation
est supprimé côté OSM-BDC, `pruneOrphanFileSnapshots()`). Sauvegarde manuelle et
restauration depuis l'onglet Administration ; toute restauration ou tout import crée
d'abord une **sauvegarde de sécurité complète** (fichiers compris) de l'état courant, et
le nom de fichier est validé (anti-traversal).

Restauration des binaires **non destructive** : ajoute ou remplace par nom, n'efface
jamais un fichier présent sur le disque absent de la sauvegarde restaurée. Sauvegardes
antérieures à v8.17 (sans répertoire jumeau) : restaurables pour leurs métadonnées
seulement, signalé au client (`avecFichiers` / `filesRestored`) plutôt que silencieux.
Voir `AUDIT-STABILITE-1.0.md` (point 1.1) pour le détail du risque qui a motivé cette
correction et l'historique §6 point 19 (v8.17) pour son détail technique.

### Historique (audit log)
`history.json`, 2000 dernières entrées `{date, user, action, itemId, ref, titre,
categoryId, details}`. `categoryId` (depuis v8.18) gèle la catégorie de l'article ou
du document au moment de l'action — sert à filtrer `GET /api/history` par accès même
après purge de l'élément, quand il n'est plus retrouvable dans `state` (voir
« Contrôle d'accès » plus bas et `AUDIT-STABILITE-1.0.md` 2.1) ; absent (`null`) sur
les entrées sans élément (catégorie, groupe, paramètres, import) et sur celles écrites
avant v8.18. Actions : creation, modification (avec liste des champs), suppression,
import_markdown, piece_jointe, retrait_piece_jointe, doc_ajout, doc_modification,
doc_suppression, categorie_creation/modification/suppression,
groupe_creation/modification/suppression, import, compte_creation/modification/
suppression, et depuis la v3 : mise_corbeille, restauration, purge, doc_mise_corbeille,
doc_restauration, doc_purge, purge_auto, restauration_version, sauvegarde,
restauration_sauvegarde. Le versionnage du **contenu** est assuré à part par les
révisions (voir ci-dessus) ; l'audit log ne trace que le fait qu'une modification a eu
lieu et quels champs.

### Export / import complet en archive ZIP (admin, 1.5.0)
Constat : l'export JSON (ci-dessous) ne contient aucun fichier ; réimporté sur une autre
instance, images et PDF y étaient introuvables. `GET /api/export-archive` produit une
archive ZIP : `osm-bdc-export.json` (même contenu que `/api/export`), `attachments/`,
`documents/`, `doctext/`, `revisions/` et un `LISEZMOI.txt`. `POST /api/import-archive`
(corps `application/zip` brut, reçu en flux dans `data/tmp/`, plafond
`IMPORT_ARCHIVE_MAX_MB`, 2048 par défaut) vérifie le CRC de **toutes** les entrées avant
la moindre écriture, puis suit exactement le chemin de l'import JSON (`applyImport` :
sauvegarde de sécurité complète, migration, ré-assainissement) en déposant les fichiers
entre la sauvegarde et le remplacement de l'état. Fichiers jamais effacés, noms limités
à `[\w.-]` (anti-traversée). Lecture et écriture ZIP par `lib/zip.js`, sans dépendance
(stored à l'écriture, stored + deflate à la lecture pour une archive refaite à la main,
pas de ZIP64 : 4 Go et 65 535 entrées au plus, erreur explicite sinon). Les deux imports
signalent les fichiers référencés mais absents du disque (`manquants`).

Dans le même lot : import Markdown avec ses fichiers (`assets` dans
`/api/articles/import-markdown`, liens relatifs réécrits par
`rewriteLocalMarkdownRefs`, `lib/text.js`), insertion de tout fichier dans l'éditeur
(bouton « Image / PDF », glisser-déposer, collage ; le glisser-déposer d'un PDF faisait
auparavant quitter la page), aperçu intégré des PDF à la lecture
(`decoratePdfEmbeds`, côté client : `![nom](x.pdf)` ou lien seul sur sa ligne vers un
fichier de l'outil — aucun changement du filtre HTML serveur ni du schéma), et
glisser-déposer de fichiers sur la liste (documents, ou articles pour les `.md`).

### Export / import JSON (admin)
Export complet `{exportedAt, state, groups, history}` — **métadonnées uniquement**,
jamais les fichiers déposés (voir « Sauvegardes » ci-dessus) ; l'interface et la
confirmation d'import le rappellent explicitement depuis v8.17. À l'import : sauvegarde
de sécurité complète (fichiers compris, même mécanisme que la restauration — plus
l'ancien `bdc-avant-import-<ts>.json`, métadonnées seules et hors rotation),
ré-assainissement et re-rendu de tous les contenus, restrictions conservées.

---

## 4. Architecture technique

```
osm-bdc/
├── server.js              Express : auth (comptes lus depuis OSM-ANNUAIRE), sessions
│                          fichier, CSRF, categories/groupes et controle d'acces,
│                          articles (HTML/Markdown), documents, pieces jointes,
│                          historique, export/import
├── package.json           deps : express, express-session, marked, sanitize-html,
│                          pdf-parse (depuis v8.20) ; script "start"
├── Dockerfile             node:lts-alpine, npm install --omit=dev, utilisateur non-root,
│                          PORT=3000, OSM_DATA_DIR=/data, HEALTHCHECK (wget login.html)
├── docker-compose.yml     port 3005:3000, montage ./data:/data (bind mount)
├── .dockerignore / .gitignore
├── README.md              doc utilisateur
├── CONTEXTE-PROJET_OSM-BDC.md   ce document
├── tests/
│   └── test-api.sh        37 cas rejouables (voir §8)
├── public/
│   ├── login.html         page de connexion (seule page publique)
│   ├── index.html         l'application (page unique, JS inline)
│   └── style.css          charte de la suite + composants BDC
└── <OSM_DATA_DIR>/        PERSISTANCE (./data par défaut, /data en Docker)
    ├── bdc.json           état : meta, categories, articles, documents
    ├── groups.json        groupes {id, name, members[usernames]}
    ├── history.json       audit log (2000 dernières entrées)
    ├── attachments/       pièces jointes d'articles (<articleId>-<ts>-<nom_assaini>)
    ├── documents/         fichiers de la bibliothèque (<docId>-<ts>-<nom_assaini>)
    ├── revisions/         versions d'articles (<articleId>.json, 30 dernières)
    ├── doctext/           texte extrait des documents PDF (<docId>.txt, depuis v8.20)
    ├── backups/           backup-<horodatage>.json + backup-<horodatage>-fichiers/
    │                      (copie de attachments/, documents/ et doctext/, depuis v8.17)
    └── sessions/          sessions persistantes (session-file-store)
```

- Architecture imposée par la suite (Express, pas de framework front, pas d'étape de
  build, pas de dépendance native) : voir `CONVENTIONS-SUITE-OSM.md` §4. Mise en œuvre
  locale : CSS dans `public/style.css`, JS inline dans `index.html`, rendu par
  concaténation de chaînes avec `esc()`.
- Node >= 18. Port : env `PORT` (défaut 3005). Données : env `OSM_DATA_DIR`
  (défaut `./data`).
- Comptes : lus depuis l'annuaire partagé de la suite, env `OSM_ANNUAIRE_FILE`
  (défaut `../osm-annuaire/data/annuaire.json`) — voir OSM-ANNUAIRE pour le compte
  initial et sa gestion.
- **Dépendance `marked`** (rendu Markdown côté serveur) : JS pur, **aucune dépendance
  native ni étape de build** (leçon `better-sqlite3` d'OSM-INCIDENT respectée).
  Le HTML produit par `marked` passe ensuite par `sanitizeHtml()` : du HTML brut
  inclus dans un fichier Markdown est donc assaini comme le reste.
- **Stockage fichiers JSON** (décision v1) : faible concurrence d'écriture attendue
  sur une base de connaissance ; écritures atomiques tmp + rename, endpoints
  granulaires (pas de verrou `__rev`, dernière écriture gagnante par élément, comme
  OSM-ITAM). Passage à SQLite envisageable si l'usage devient concurrent (voir §7).
- **Docker : montage lié `./data:/data`** (décision du propriétaire, au lieu du volume
  nommé) : les données sont visibles à côté du `docker-compose.yml`. Le conteneur
  étant non-root (uid 1000), prévoir `mkdir -p data && sudo chown -R 1000:1000 data`
  avant le premier lancement (documenté dans le compose et le README).

### Sécurité implémentée (testée)
Les exigences communes sont numérotées S1 à S19 dans `CONVENTIONS-SUITE-OSM.md` §6.
Ne sont détaillées ici que les mises en œuvre **spécifiques à OSM-BDC**.

- **S1 — Mots de passe** : vérification par `scrypt` du module `crypto` de Node
  (N=16384, r=8, p=1, clé 64 octets), format commun `<sel hex>:<hash hex>`, comparaison
  `timingSafeEqual`. Depuis la v8, OSM-BDC ne **produit** plus aucun hachage : les
  comptes sont créés et modifiés dans OSM-ANNUAIRE, OSM-BDC se contente de vérifier le
  mot de passe soumis contre le hachage lu dans l'annuaire à chaque connexion.
  `scryptSync` bloque la boucle d'événements environ 60 ms, ce qui est sans risque ici :
  le verrouillage anti-bruteforce répond 429 **avant** toute vérification.
- **S3 — CSRF** : jeton par session exposé par `GET /api/me`, exigé en `X-CSRF-Token` sur
  tout POST/PUT/DELETE de l'API.
- **S8 — Garde-fous** : le dernier `annuaireAdmin` est protégé dans OSM-ANNUAIRE, plus
  ici (voir §1.1).
- **S6 — Anti-bruteforce** : 5 échecs par IP → verrouillage 15 min (en mémoire, purge
  périodique) ; pendant le verrouillage, même le bon mot de passe est refusé (429).
- **S5, S13 — Sessions** : `session-file-store`, cookie `osm.bdc.sid`. À remplacer par
  le store commun quand `osm-common` existera (voir le plan de socle, chantier 1).
- **S9 — Anti-XSS stocké** : `sanitizeHtml()` côté serveur sur tout contenu (éditeur riche
  ET rendu Markdown, import compris). Depuis la v3, l'assainissement s'appuie sur
  **`sanitize-html` (parseur `htmlparser2`, JS pur)** et non plus sur des expressions
  régulières : l'ancienne implémentation était contournable par du HTML malformé
  (`<scr<script>ipt>`). **Ne pas revenir à une approche regex.** Liste blanche sans
  attribut : b, strong, i, em, u, p, br, ul, ol, li, div, span, h1-h6, pre, code,
  blockquote, hr, del, table, thead, tbody, tr, th, td, et `a` dont le `href` est validé
  (`https?://` | `mailto:` | `/` | `#`, sinon `#`) et forcé en `target="_blank"
  rel="noopener noreferrer"`. `nonTextTags` supprime aussi le **contenu** des balises
  script, style, textarea, noscript, iframe, object, embed.
- **Contrôle d'accès serveur** par groupes (voir §3) ; tout refus = 404.
- **Écritures atomiques** (tmp + rename) sur tous les fichiers JSON.
- **Fichiers** : noms assainis (`[^a-zA-Z0-9._-]` remplacés), lecture par
  `path.basename` (anti-traversal), téléchargements authentifiés ; pièces jointes
  5 Mo, documents 20 Mo (limite JSON du serveur : 30 Mo pour le base64).

### Rôles et permissions

| Action | lecture | redacteur | admin |
|---|---|---|---|
| Consulter (selon ses groupes) : articles, documents, historique | oui | oui | oui |
| Créer / modifier des articles, importer du Markdown | non | oui | oui |
| Gérer les modèles de page | non | oui | oui |
| Modifier le titre de l'instance | non | non | oui |
| Consulter le rapport d'entretien | non | oui | oui |
| Déposer / modifier documents et pièces jointes | non | oui | oui |
| Créer / renommer / déplacer des catégories (visibles) | non | oui | oui |
| Restreindre une catégorie à des groupes | non | non | oui |
| Restaurer une version d'article | non | oui | oui |
| Supprimer une pièce jointe | non | oui | oui |
| Mettre à la corbeille / restaurer / purger un article ou un document | non | non | oui |
| Supprimer une catégorie vide | non | non | oui |
| Créer et restaurer une sauvegarde | non | non | oui |
| Gérer les groupes, export / import JSON | non | non | oui |

Gestion des comptes (création, mot de passe, rôle, désactivation) : dans OSM-ANNUAIRE,
plus ici (chantier 4 option A, v8).

### Authentification déléguée à OSM-ANNUAIRE par OIDC (v8.7, chantier 4 option C, pilote)
OSM-BDC est le premier (et pour l'instant seul) client OIDC de la suite — implémentation
de référence, comme pour les chantiers 1 et 4 option B avant lui. Décision d'architecture
actée avec le propriétaire avant tout code : OSM-ANNUAIRE devient lui-même le fournisseur
OIDC plutôt que d'ouvrir un huitième service « OSM-AUTH » (voir
`CONTEXTE-PROJET_OSM-ANNUAIRE.md` §7 point 5 et `PLAN-SOCLE-SUITE-OSM.md`, chantier 4).

- **Désactivé par défaut** : `OIDC_ISSUER` (+ `OIDC_CLIENT_ID`, `OIDC_REDIRECT_URI`) non
  définis ⇒ aucun changement de comportement, authentification locale par mot de passe
  contre l'annuaire comme depuis le chantier 4 option A. Même principe que
  `COOKIE_DOMAIN` pour le chantier 4 option B.
- **`OIDC_ISSUER` défini** ⇒ `POST /login` (mot de passe local) répond 404 — un seul
  mécanisme d'authentification actif à la fois, pas de confusion entre les deux. `GET
  /oidc/login` construit l'URL d'autorisation (PKCE S256, `state`/`nonce` mémorisés en
  session le temps du round-trip) et redirige vers OSM-ANNUAIRE. `GET /oidc/callback`
  échange le code, vérifie la signature RS256 de l'`id_token` (JWKS de l'émetteur) et ses
  claims (`iss`, `aud`, `exp`, `nonce`), puis établit la session **locale** exactement
  comme le faisait `/login` (`req.session.regenerate()`, `csrfTokenFor`, etc.) — seule la
  façon dont l'identité est établie change, pas la session, le CSRF ni l'anti-bruteforce.
- **Le rôle ne voyage jamais dans le jeton.** `utilisateurAnnuaire()` (inchangée depuis le
  chantier 4 option A) reste l'unique source du rôle OSM-BDC d'un compte, appelée après
  vérification du jeton exactement comme elle l'était après vérification du mot de passe
  local — OIDC ne remplace que la vérification du mot de passe, jamais la résolution des
  droits. Cohérent avec la règle déjà actée pour le cookie de session partagé
  (`common/sso.js`, chantier 4 option B) : le rôle ne doit jamais voyager entre outils.
  Ici il ne voyage simplement pas du tout — OSM-BDC lit `annuaire.json` lui-même, comme
  toujours.
- **`common/oidc.js` (nouveau module commun)** : implémentation de référence du client
  OIDC serveur à serveur (PKCE, échange de code, vérification JWKS), copiée dans
  `lib/common/oidc.js` par `sync-common.sh` comme les neuf autres modules communs. Pas de
  dépendance nouvelle : signature/vérification RS256 par `crypto` natif de Node
  (`crypto.sign`/`crypto.verify`, import de clé JWK par `crypto.createPublicKey`), appels
  serveur à serveur par `fetch` natif.
- **Testé bout en bout avec un vrai serveur OSM-ANNUAIRE** (`tests/test-oidc.sh`, 8 cas) :
  le round-trip complet (autorisation, PKCE, échange de code, vérification de signature
  entre deux processus réels) ne peut pas être simulé de façon crédible sans un
  fournisseur réel en face — contrairement à `tests/test-api.sh`, qui écrit directement un
  `annuaire.json` jetable pour ses propres besoins, insuffisant ici.
- **Hors de portée pour ce v1**, à documenter comme tel plutôt que silencieux : jetons de
  rafraîchissement, écran de consentement, fédération avec un fournisseur d'identité
  externe, secrets client / clients confidentiels, déconnexion unique (`/logout`
  ne déconnecte toujours que cet outil, comme pour le chantier 4 option B). Les cinq
  autres outils métier et OSM-DASHBOARD restent sur l'authentification locale ; leur
  conversion serait une itération ultérieure, vague par vague.

### API (toutes JSON, préfixe /api sauf login/logout ; écriture = CSRF requis)

| Méthode | Route | Accès | Rôle |
|---|---|---|---|
| POST | /login | public (rate-limité) | connexion (JSON) — **404 si `OIDC_ISSUER` est défini** (chantier 4 option C, voir plus bas) |
| GET | /oidc/login | public | actif seulement si `OIDC_ISSUER` défini : démarre le round-trip vers OSM-ANNUAIRE (PKCE) |
| GET | /oidc/callback | public | actif seulement si `OIDC_ISSUER` défini : échange le code, établit la session locale |
| GET | /logout | session | déconnexion |
| GET | /api/me | session | {username, displayName, role, csrf} |
| GET | /api/categories | session | catégories visibles (+ `restricted` ; `groupIds` admin seulement) |
| POST/PUT | /api/categories[/:id] | redacteur+ | création / renommage / déplacement (groupIds : admin) |
| DELETE | /api/categories/:id | admin | suppression (400 si non vide) |
| GET/POST/PUT/DELETE | /api/groups[/:id] | admin | groupes d'accès |
| GET | /api/articles[/:id] | session | articles visibles / fiche (+ `backlinks`) |
| POST | /api/preview | redacteur+ | rendu d'un contenu sans écriture (aperçu) |
| GET | /api/settings | session | titre de l'instance |
| PUT | /api/settings | admin | modification du titre |
| GET | /api/templates | session | modèles de page disponibles |
| POST/PUT/DELETE | /api/templates[/:id] | redacteur+ | gestion des modèles |
| GET | /api/facets | session | tags et auteurs présents (listes de filtres) |
| GET | /api/maintenance?jours= | redacteur+ | rapport d'entretien de la base |
| GET | /api/search?q=&categorie=&tag=&auteur=&statut=&format=&jours=&type= | session | recherche plein texte + filtres |
| GET | /api/summary | session | sommaire général (arborescence + contenu + totaux) |
| POST | /api/articles | redacteur+ | création (404 si catégorie inaccessible) |
| POST | /api/articles/import-markdown | redacteur+ | {files:[{name,content}], assets:[{name,dataBase64}], categoryId} → articles (fichiers cités rattachés, liens réécrits) |
| PUT | /api/articles/:id | redacteur+ | modification (champs modifiés à l'historique) |
| DELETE | /api/articles/:id | admin | **mise à la corbeille** (soft-delete) |
| POST | /api/articles/:id/attachments | redacteur+ | upload base64 (5 Mo) |
| GET | /api/attachments/:file[?download=1] | session | consultation ou téléchargement (suit l'accès de l'article) |
| DELETE | /api/articles/:id/attachments/:file | redacteur+ | retrait |
| GET | /api/documents | session | documents visibles (+ `vue`) |
| GET | /api/documents/:id | session | fiche d'un document (+ `vue`, `mime`, `extension`) |
| GET | /api/articles/:id/images | session | images jointes réutilisables dans le contenu |
| POST | /api/documents | redacteur+ | dépôt base64 (20 Mo) |
| GET | /api/documents/:id/file[?download=1] | session | consultation en ligne ou téléchargement |
| PUT | /api/documents/:id | redacteur+ | métadonnées / déplacement |
| DELETE | /api/documents/:id | admin | **mise à la corbeille** (soft-delete) |
| GET | /api/articles/:id/print[?print=0] | session | version imprimable HTML (export PDF navigateur) |
| GET | /api/articles/:id/revisions | session | liste des versions (métadonnées) |
| GET | /api/articles/:id/revisions/:rev | session | contenu d'une version |
| POST | /api/articles/:id/revisions/:rev/restore | redacteur+ | restaure (archive la version courante avant) |
| GET | /api/trash | admin | contenu de la corbeille (articles et documents) |
| POST | /api/trash/articles/:id/restore · /documents/:id/restore | admin | restauration |
| DELETE | /api/trash/articles/:id · /documents/:id | admin | purge définitive (irréversible) |
| GET | /api/backups | admin | liste des sauvegardes + politique |
| POST | /api/backups | admin | sauvegarde manuelle |
| POST | /api/backups/restore | admin | restauration {file} (sauvegarde de sécurité avant) |
| GET | /api/history?limit=&itemId= | session | audit log filtré selon les accès |
| GET | /api/export | admin | export complet {state, groups, history} |
| GET | /api/export-archive | admin | archive ZIP complète (JSON + images, pièces jointes, documents, versions) |
| POST | /api/import-archive | admin | corps application/zip → remplace l'état et restaure les fichiers |
| POST | /api/import | admin | import complet (sauvegarde de sécurité avant) |
| GET · POST /code · DELETE /:id | /api/devices | admin | téléphones connectés, code de connexion, révocation |
| POST | /api/device/pair | code à usage unique (rate-limité) | échange un code contre une clé d'appareil |
| GET | /api/device/hello · /changes?since=&epoch= · /articles/:id/revisions | clé d'appareil | état, changements depuis un numéro, versions |
| POST | /api/device/push | clé d'appareil | écritures {epoch, ops:[{op:put\|del, k, id, base, data}]}, résultat par élément (ok, conflict, refused) |
| GET/PUT | /api/device/files/:dossier/:fichier | clé d'appareil | pièces jointes et documents (corps brut) |
| GET | /api/users | admin | roster **en lecture seule** (comptes ayant un rôle sur OSM-BDC, lu depuis OSM-ANNUAIRE) |

Pages : `/` et `/index.html` (session), `/login.html` (public).

---

### Durcissement HTTP (v7.2)
- `app.disable('x-powered-by')` : la signature Express n'est plus envoyée.
- Middleware global : `X-Content-Type-Options: nosniff`, `Referrer-Policy:
  no-referrer`, `X-Frame-Options: SAMEORIGIN`, `Permissions-Policy` minimale.
- **Content-Security-Policy** sur les pages HTML uniquement (connexion, application,
  version imprimable) : `default-src 'self'`, `object-src 'none'`, `frame-ancestors
  'self'`, `frame-src 'self'` (visionneuse PDF interne). `'unsafe-inline'` est requis
  pour script et style : l'application est en JS embarqué sans étape de build —
  assumé, la CSP bloque malgré tout toute ressource et toute exfiltration externes.
  **Décision** : les routes `/api/` ne portent pas de CSP (réponses JSON ou fichiers ;
  une CSP sur un PDF peut gêner le lecteur intégré du navigateur), sauf la version
  imprimable qui est une page HTML servie sous `/api/` et la reçoit explicitement.
- **Alerte de mot de passe par défaut** : à la connexion, si le mot de passe soumis
  est `ChangeMoi123!`, la session porte `defaultPassword`, exposé par `/api/me` ;
  le client affiche un bandeau rouge tant que le mot de passe n'est pas changé.
- Image Docker épinglée sur `node:22-alpine` (plus de `lts-alpine` flottant).

## 5. Modèle de données

### bdc.json (v2)

```jsonc
{
  "meta": { "title": "Wiki interne", "version": 4, "counterArt": 12, "counterDoc": 3, "counterTpl": 6,
            "commentsEnabled": false },
  // meta.title = titre affiche, propre a l'instance (defaut : env APP_TITLE ou OSM-BDC)
  // meta.commentsEnabled (v8.23, absent = false) : bascule globale du fil de
  // discussion, reglee dans l'onglet Administration ; simple champ optionnel,
  // aucune migration necessaire (meme raisonnement que article.dateRevue).
  "templates": [
    { "id": 1, "nom": "Procédure d'exploitation", "description": "Mode opératoire pas à pas",
      "format": "markdown", "contenu": "## Objet\n\n..." }
  ],
  "categories": [
    { "id": 1753034000001, "name": "Sécurité", "parentId": null, "groupIds": [] },
    { "id": 1753034000002, "name": "PSSI", "parentId": 1753034000001,
      "groupIds": [1753034000009] }        // restreinte au(x) groupe(s) listé(s)
  ],
  "articles": [{
    "id": 1753034000005, "ref": "ART-0001",
    "titre": "PSSI de l'organisation",
    "categoryId": 1753034000002,           // null = sans catégorie (visible par tous)
    "tags": ["pssi", "gouvernance"],
    "statut": "publie",                    // brouillon | publie | archive
    "epingle": false,
    "format": "markdown",                  // html | markdown
    "contenu": "# PSSI\n\n...",            // SOURCE : Markdown brut OU HTML assaini
    "contenuHtml": "<h1>PSSI</h1>...",     // rendu final assaini (toujours affiché)
    "resume": "PSSI ...",                  // 200 caractères, calculé serveur
    "createdAt": "...", "createdBy": "Administrateur",
    "updatedAt": "...", "updatedBy": "Administrateur",
    "deleted": false, "deletedAt": null, "deletedBy": null,   // corbeille (v3)
    "attachments": [{ "file": "<id>-<ts>-annexe.pdf", "name": "annexe.pdf",
                      "size": 12345, "by": "...", "at": "..." }],
    "comments": [{ "id": 1758000000001, "username": "lecteur", "by": "Lecteur",
                   "at": "...", "texte": "Procédure périmée, à revoir." }]
    // comments (v8.23) : absent ou [] si aucun commentaire ou fonctionnalite
    // desactivee. username sert au controle "auteur ou admin" a la suppression,
    // by est le nom affiche. Purges avec l'article (purgeArticle), pas de
    // fichier annexe a gerer - contrairement aux pieces jointes.
  }],
  "documents": [{
    "id": 1753034000007, "ref": "DOC-0001",
    "name": "PSSI signée.pdf", "file": "<id>-<ts>-PSSI_signee.pdf", "size": 245000,
    "categoryId": 1753034000002, "description": "Version signée 2026",
    "tags": ["pssi"], "by": "...", "at": "...", "updatedAt": "...", "updatedBy": "...",
    "deleted": false, "deletedAt": null, "deletedBy": null    // corbeille (v3)
  }]
}
```

`revisions/<articleId>.json` : `[{ rev, at, by, titre, format, contenu, contenuHtml }]`,
la plus récente en tête, 30 conservées ; `rev` est incrémental et jamais réutilisé.
`backups/backup-<ts>.json` : `{ createdAt, reason, state, groups, history }`, accompagné
depuis v8.17 de `backups/backup-<ts>-fichiers/{attachments,documents}/` (copie des
binaires au moment de la sauvegarde).
`groups.json` : `[{ "id": 1753034000009, "name": "RSSI", "members": ["rssi1"] }]`.
Les comptes ne sont plus stockés ici depuis la v8 : voir OSM-ANNUAIRE
(`annuaire.json`, champ `roles["osm-bdc"]`).
`history.json` : voir §3.

Règles : `contenuHtml` est TOUJOURS ce qui est affiché (jamais `contenu` directement,
sauf dans l'éditeur) ; il est recalculé par le serveur à chaque écriture et à l'import.
Les références `ART-` / `DOC-` ne sont jamais réutilisées.

### Garantie de migration, format gelé pour la 1.0 (depuis v8.19)
`SCHEMA_VERSION = 4` (`server.js`) : version de schéma que **ce** code sait lire et
migrer. `meta.version` supérieure = fichier ou import écrit par une version plus
récente d'OSM-BDC ; démarrage refusé (fichier) ou import rejeté à 400 (`POST
/api/import`) plutôt que de charger une forme non comprise — symétrique du refus déjà
en place pour un `bdc.json` illisible (voir « Sauvegardes » plus haut). Les trois
migrations ci-dessous vivent dans une seule paire de fonctions pures,
`migrateStateObject()` / `migrateHistoryEntries()` (aucun `saveState`/`saveHistory` à
l'intérieur) : le **même** chemin est emprunté au démarrage (sur `bdc.json` chargé) et
par `POST /api/import` (sur le `state` reçu), pour qu'un état marqué « v4 » le soit
réellement dans les deux cas — avant v8.19, l'import forçait `meta.version = 4` sans
exécuter la chaîne, un JSON v1/v2/v3 importé se retrouvait étiqueté v4 sans en avoir la
forme (`AUDIT-STABILITE-1.0.md`, points 1.4 et 3). Règle pour la suite : ne jamais
modifier une migration déjà livrée ci-dessous, ajouter le palier suivant
(`SCHEMA_VERSION` → `+1`) le jour où le schéma change encore.

### Promesse de compatibilité 1.x (depuis v8.28, brief « OSM-BDC 1.0 », phase 5)

Engagement formel envers quiconque exploite une instance OSM-BDC 1.x : ce qui suit ne
casse jamais silencieusement d'une version 1.x à l'autre.

- **`SCHEMA_VERSION = 4` est le plancher garanti de la ligne 1.x.** Toute évolution de
  forme après la 1.0 est une migration explicite `v4 → v5`, jamais une modification
  rétroactive de la forme v4 elle-même (voir « Garantie de migration » ci-dessus).
  Testé : `tests/test-api.sh` vérifie qu'un `bdc.json` v4 minimal écrit à la main
  démarre sans la moindre migration et se recharge sans perte.
- **La chaîne de migrations reste toujours cumulative et rejouée automatiquement au
  démarrage.** Une base 1.0 abandonnée puis reprise sur une version 1.x ultérieure
  démarre sans intervention manuelle, quel que soit le nombre de versions d'écart —
  `/api/import` emprunte le même chemin que le démarrage (v8.19), aucun raccourci.
- **La forme contractuelle documentée ci-dessus** (article, document, catégorie,
  groupe) reste stable : un champ peut être **ajouté** (toujours optionnel, absent =
  comportement par défaut inchangé — même discipline que `dateRevue`, `comments`,
  `meta.commentsEnabled`), jamais renommé ni retiré sans migration dédiée et sans
  franchir une version majeure (2.0).
- **Les routes `/api/*` et leurs contrats de réponse documentés en §4** restent
  stables pour toute la ligne 1.x, avec la même règle qu'au point précédent : ajout
  possible, jamais de renommage ni de retrait silencieux d'un champ déjà exposé.
- **Un `bdc.json` d'un schéma plus récent que le code qui le lit fait refuser le
  démarrage** (message explicite dans le journal), plutôt que de charger une forme
  partiellement comprise — symétrique du refus déjà en place pour un fichier illisible
  (`AUDIT-STABILITE-1.0.md`, point 1.2 ; `tests/test-api.sh` couvre les deux refus).

**Hors promesse**, explicitement : les détails d'implémentation interne (noms de
fonctions, organisation des fichiers, contenu des modules `lib/common/`, qui suivent
leur propre cycle décrit dans `CLAUDE.md` de la suite) ; tout comportement non
documenté dans ce fichier ; les non-buts assumés de la 1.0 (§7 bis).

### Migration v3 → v4 (automatique au démarrage, testée)
Détection : `meta.version < 4`. Ajout de `state.templates` avec les trois modèles
fournis et de `meta.counterTpl`, puis `meta.version = 4`. Aucun article ni document
n'est touché.

### Migration v2 → v3 (automatique au démarrage, testée)
Détection : `meta.version < 3`. Ajout de `deleted: false`, `deletedAt: null`,
`deletedBy: null` sur tous les articles et documents existants, puis `meta.version = 3`.
Aucune donnée n'est touchée par ailleurs. Les répertoires `revisions/` et `backups/`
sont créés au démarrage ; les articles existants n'ont simplement aucune version
archivée tant qu'ils n'ont pas été modifiés.

### Migration v1 → v2 (automatique au démarrage, testée)
Détection : `meta.version` absent ou < 2. Transformations : `meta.categories`
(chaînes) → entités `categories` racines ; `articles[].categorie` (chaîne) →
`categoryId` (les catégories inconnues sont créées) ; `meta.counter` → `counterArt` ;
ajout `counterDoc: 0` et `documents: []` ; chaque article reçoit `format: "html"` et
`contenuHtml = contenu` ; entrées d'historique `articleId` → `itemId` ;
`meta.version = 2`. Les restrictions de groupes sont à poser ensuite à la main.

---

## 6. Historique des décisions (pour ne pas régresser)

1. **v1** : base de connaissance minimale. Choix du propriétaire : éditeur riche
   (comme OSM-GRC), stockage fichiers JSON (faible concurrence, pas de SQLite),
   audit log simple sans versionnage, port 3005. Articles `ART-xxxx`, catégories
   simples (liste de chaînes), tags, épinglage, statuts, pièces jointes, recherche,
   rôles admin/redacteur/lecture, export/import JSON. Sécurité d'emblée au niveau
   OSM-GRC + sessions persistantes d'OSM-ITAM (CSRF, bcrypt, mdp 8 min,
   régénération de session, anti-bruteforce, garde-fous admin, sanitizeHtml,
   écritures atomiques, anti-traversal).
2. **v2** : demandes du propriétaire — rédaction **Markdown**, import
   de fichiers **.md**, import de **documentation** (PDF…), **catégories et
   sous-catégories** avec tri/rangement, **accès par section** (ex. PSSI réservée
   au RSSI). Arbitrages rendus par le propriétaire :
   - **les deux formats** (HTML et Markdown) coexistent, au choix par article
     (pas de remplacement de l'éditeur riche) ;
   - accès restreints par **groupes d'utilisateurs personnalisés** (pas par rôles,
     pas par listes d'utilisateurs par catégorie) ;
   - Docker en **montage lié `./data`** à côté du compose (plus de volume nommé).
   Décisions d'implémentation à conserver :
   - rendu Markdown **côté serveur** (`marked`, JS pur) puis `sanitizeHtml()` dans
     tous les cas — jamais de rendu Markdown non assaini ;
   - contrôle d'accès **côté serveur** sur toutes les routes, refus = **404**
     (ne pas révéler l'existence), y compris à l'écriture (`checkBodyCategory()` :
     refus explicite plutôt que rangement silencieux hors catégorie) ;
   - la restriction s'évalue sur **toute la chaîne d'ancêtres** (chaque niveau
     restreint doit être satisfait) ;
   - restrictions définies par l'**admin uniquement** ; rédacteur peut créer /
     renommer / déplacer des catégories visibles ;
   - suppression de catégorie : admin et **uniquement si vide** ;
   - conversion automatique HTML ↔ Markdown à la bascule de format (depuis 1.6) ;
   - liste blanche HTML étendue (titres, code, tableaux…) pour couvrir la sortie
     de `marked` — tout ajout de balise doit rester sans attribut.

3. **v3** : durcissement « protection du contenu », demandé après revue
   de la v2 — le risque principal d'une base de connaissance n'est pas l'intrusion mais
   la perte de contenu.
   - **Corbeille** : la suppression d'articles et de documents devient réversible
     (soft-delete `deleted` / `deletedAt` / `deletedBy`), sur le modèle d'OSM-INCIDENT.
     Purge définitive explicite et purge automatique après rétention.
   - **Versions d'articles** : instantané du contenu avant chaque modification de titre
     ou de texte, dans `revisions/`, avec comparaison ligne à ligne et restauration.
     Décision : fichiers séparés par article (pas un fichier global) pour éviter de
     charger tout l'historique de contenu à chaque écriture ; 30 versions conservées.
     Décision : un changement de statut, de catégorie ou de tags **ne crée pas** de
     version (elles resteraient inexploitables, noyées dans le bruit).
   - **Sauvegardes périodiques automatiques** sur le modèle d'OSM-ITAM (24 h, rotation
     `BACKUP_KEEP`, sauvegarde de sécurité avant toute restauration).
   - **`sanitizeHtml()` réécrit avec `sanitize-html`** (parseur `htmlparser2`, JS pur) :
     l'implémentation par expressions régulières de la v1 était contournable par du HTML
     malformé. **Décision structurante : ne jamais revenir à un assainissement regex.**
   Arbitrages conservés : la mise à la corbeille et la purge restent réservées à l'admin
   (pas d'élargissement des droits de suppression) ; la restauration d'une version est
   ouverte au rédacteur, puisqu'elle n'est jamais destructive.

4. **v4** : confort de rédaction et navigation, demandés après la v3.
   - **Aperçu Markdown** rendu par le serveur (`POST /api/preview`) et non par un
     moteur client : garantie que l'aperçu est exactement le contenu stocké.
   - **Recherche plein texte** côté serveur avec extraits et classement, en respectant
     les groupes d'accès et la corbeille.
   - **Liens internes `[[ART-xxxx]]`** : la référence est stockée, le titre est résolu
     à l'affichage (pas de libellé périmé), liens morts signalés, liens entrants
     calculés et affichés sur la fiche citée.
   - **Typographie** (police, taille, couleur, surlignage) via `styleWithCSS`, avec une
     liste blanche stricte de propriétés CSS côté serveur. Décision : autoriser le
     `style` mais **uniquement des propriétés typographiques** — jamais `position`,
     `url()` ni rien qui permette de sortir du flux ou de charger une ressource.
   - **Navigation** : onglet Sommaire (nouvelle page d'accueil), sommaire d'article,
     fil d'Ariane, arborescence repliable, adresses partageables `#ART-xxxx`.
   - **Tests frontend jsdom** (`tests/test-front.js`), chantier n°3 de la v2 traité.

5. **v5** : « faire de vraies procédures », demandé après la v4.
   - **Images dans les articles**, uniquement hébergées par l'outil (décision de
     sécurité et de pérennité, voir §3). Téléversement par bouton, collage ou
     glisser-déposer ; enregistrement automatique de l'article si nécessaire.
   - **Consultation des documents dans le navigateur** (PDF, images, texte, audio,
     vidéo) avec une liste blanche de types affichables en ligne et une liste noire
     stricte de types qui ne le seront jamais (HTML, SVG, XML, JS).
   - **Une page par article et par document**, avec adresses `#ART-` et `#DOC-`.
   Décision d'implémentation : aucune bibliothèque de rendu PDF n'est embarquée (pas de
   dépendance lourde ni d'étape de build) — on s'appuie sur la visionneuse native du
   navigateur via une iframe, avec repli explicite vers le téléchargement.

6. **v6** : outils de rédaction, à la suite d'une remarque du
   propriétaire sur la barre d'outils devenue brouillonne.
   - **Barre d'outils réorganisée** : groupes, séparateurs, icônes SVG inline et menus
     déroulants (couleur, police, insertion). Règle à conserver : tout nouvel outil
     rejoint un menu existant plutôt que d'allonger la barre.
   - **Tableaux personnalisables** et **placement des images** par barres contextuelles
     qui n'apparaissent que sur l'élément concerné.
   - **Aide Markdown** : barre d'insertion de syntaxe + mémo détaillé repliable.
   - **Export PDF** par version imprimable côté serveur, sans bibliothèque PDF.

7. **v6.1 (correctifs)** : deux régressions introduites par la refonte de la barre
   d'outils, signalées par le propriétaire.
   - **Le formulaire document était imbriqué dans le panneau d'édition d'article**
     (fermeture de balise manquante lors de l'extraction des modales en v5) : comme le
     panneau parent est masqué, le bouton « Ajouter un document » semblait sans effet.
     Corrigé, et couvert par un test de structure (panneaux frères) plus des contrôles
     de visibilité réelle.
   - **Le gestionnaire de changement de format avait été supprimé** avec l'ancienne
     barre d'outils : choisir « Markdown » n'affichait plus la zone de saisie
     correspondante. Restauré, avec masquage des barres contextuelles de l'éditeur
     riche en mode Markdown.
   Leçon à retenir : après toute réécriture d'un bloc de balisage, vérifier
   **l'équilibre des balises** et la **visibilité effective** des éléments, pas
   seulement leur style en ligne.

8. **v7 (état actuel)** : entretien et productivité, choisis parmi dix propositions
   inspirées de Confluence, DokuWiki et EasyRedmine.
   - **Modèles de page** (Confluence) : la régularité de rédaction ne se décrète pas,
     elle s'outille. Décision : modèles modifiables et supprimables, y compris ceux
     fournis — rien n'est figé dans le code.
   - **Recherche avancée** : opérateurs `"expression"` et `-exclusion`, filtres
     combinables et utilisables **sans mot-clé**, facettes alimentées par le contenu
     réel et filtrées par les droits.
   - **Rapport d'entretien** (DokuWiki) : calcul à la demande, aucune donnée stockée,
     et restriction au contenu visible du demandeur — un rédacteur ne doit pas
     découvrir l'existence d'un article restreint par le biais du rapport.

9. **v7.1 (positionnement)** : deux arbitrages du propriétaire.
   - **Port 3005 confirmé** — reste à reporter dans les autres outils de la suite.
   - **Wiki généraliste mais sécurisé** : neutralisation du vocabulaire (catégories
     par défaut Procédures / Documentation / Comptes rendus, modèles génériques),
     titre d'instance configurable, et ajout de deux modèles couvrant les documents
     normatifs et les tests d'exercice, pour servir les usages PSSI / PCA / PRA sans
     spécialiser l'outil. Le niveau de sécurité, lui, ne bouge pas.

10. **v7.2 (durcissement final et installation)** : demande du propriétaire d'une
    version « finale » côté sécurité et installation, prête à être reliée au reste
    de la suite. Contenu : en-têtes HTTP durcis (voir §4), alerte de mot de passe
    par défaut, image épinglée `node:22-alpine`, et README d'exploitation complet
    (liste de mise en service, exemple nginx, sauvegarde/restauration par archive du
    dossier `data`, procédure de mise à jour, synthèse de ce qui est couvert et de
    ce qui ne l'est pas : pas de HTTPS intégré, pas de double facteur, pas
    d'antivirus sur les dépôts). Les fonctionnalités reprendront après le
    raccordement à la suite.

11. **v8 (retrofit OSM-ANNUAIRE, chantier 4 option A)** : la gestion des comptes
    devient centralisée dans un nouvel outil transverse, OSM-ANNUAIRE (port 3007).
    OSM-BDC ne stocke plus aucun compte localement : `GET /api/users` lit désormais
    `annuaire.json` (chemin `OSM_ANNUAIRE_FILE`, repli sur `../osm-annuaire/data/`) et
    devient une **route en lecture seule** ; `POST/PUT/DELETE /api/users[/:username]`
    sont retirées. L'ancien `users.json` local, s'il subsiste d'un démarrage
    antérieur, est archivé (`users.json.pre-annuaire`) au démarrage plutôt que
    supprimé. Conséquence directe : la migration bcrypt → scrypt (v7.3) n'a plus de
    raison d'être dans OSM-BDC — plus aucun hachage n'y est ni produit ni stocké — et
    `bcryptjs` est retiré des dépendances. Les groupes d'accès, eux, restent gérés ici
    (ils ne portent qu'une liste de noms d'utilisateur, validée contre le roster de
    l'annuaire).
12. **v8.1 (chantier 2, `osm-theme.css`, implémentation de référence)** : les variables
    de charte (`--bg-color`, `--card-bg`, `--text-main`, `--text-muted`,
    `--primary-color`, `--success`, `--warning`, `--alert`, `--danger`, `--neutral`,
    police, rayon) et les composants à faible risque (`.btn` et ses variantes, `.panel`,
    `.tab-btn`, champs de formulaire génériques) sortent de `public/style.css` vers un
    fichier unique et versionné, `/srv/osm_suite/osm-theme.css`, copié à l'identique
    dans `public/osm-theme.css` et chargé **avant** `style.css` dans `login.html` et
    `index.html`. OSM-BDC devient l'implémentation de référence (conventions §11) :
    les valeurs pixel du fichier commun (rayon de bouton 6 px, de panneau 10 px) sont
    reprises de son propre CSS, qui était déjà le plus proche de la charte documentée.
    Alias conservés (`--text-color`, `--green`/`--yellow`/`--orange`/`--red`/`--gray`)
    pour que le CSS propre à chaque outil continue de fonctionner sans réécriture.
    `.modal`, `.badge` et `.tag`/`.tag-chip` restent locaux à chaque outil pour cette
    itération (structure trop divergente d'un outil à l'autre pour converger sans
    vérification visuelle en navigateur, dont je ne dispose pas ici) — reliquat
    documenté au §7, pas oublié.
13. **v8.2 (chantier 1, `osm-common`, vague 1/3, implémentation de référence pour le
    comportement)** : `server.js` adopte les dix modules communs de
    `/srv/osm_suite/common/` (copiés dans `lib/common/`, voir CLAUDE.md pour la règle
    de recopie) : `auth.js` (vérification scrypt), `session.js` (store de sessions
    sans dépendance, **remplace `session-file-store`**, retiré de `package.json` —
    17 paquets en moins avec ses dépendances transitives), `csrf.js` (comparaison à
    temps constant — **la comparaison locale précédente utilisait `!==`, pas
    `crypto.timingSafeEqual`**, corrigé par cette migration), `ratelimit.js`
    (`LoginLimiter`, généralise la `Map` IP → compteur déjà en place),
    `atomic.js` (`readJSON`/`writeJSON`, identique à l'existant), `http.js`
    (en-têtes de durcissement, CSP par défaut identique à l'ancienne `PAGE_CSP` —
    un second point d'usage de `PAGE_CSP`, sur la route d'impression d'article,
    avait été oublié dans une première passe et faisait planter cette route ;
    trouvé par la suite de tests d'API, corrigé en pointant vers
    `DEFAULT_CSP` exporté par `http.js`), `sanitize.js` (liste blanche identique,
    `INTERNAL_IMG_RE` reste propre à l'outil et passé en option), `backup.js`
    (rotation `BACKUP_KEEP`, identique), `exchange.js` (uniquement l'en-tête
    `Content-Disposition` de l'export — la sauvegarde de sécurité `bdc-avant-import-
    *.json` avant un import reste **locale**, testée par son nom de fichier exact
    dans `tests/test-api.sh`, donc non déplacée vers `backup.js`). `audit.js` existe
    dans `common/` mais n'est **pas** consommé ici : OSM-BDC n'a jamais eu de journal
    d'audit append-only, seulement un historique de versions par article
    (`history`, tableau capé à 2000 entrées, réécrit en entier à chaque
    modification) — un concept différent, resté local.

    Effet de bord découvert et corrigé en cours de migration : le script partagé
    `tests/test-conventions.js` cherchait certains motifs de sécurité (S6, S12)
    uniquement dans `server.js`, jamais dans `lib/`, ratant désormais ce qui vit
    dans `lib/common/`. Corrigé dans `test-conventions.reference.js` (recopié dans
    les sept outils dans la même itération) : `collecteDir('lib')` devient
    récursif (il ignorait déjà `lib/common/` comme sous-dossier), et les
    contrôles S6/S12 concernés lisent désormais `corpusSecurite` au lieu de
    `serveur` seul.

    Suites revérifiées : conventions (140/140), API (124/124), front (101/101).
    Vérification manuelle en plus des suites automatisées : connexion, jeton CSRF
    exposé et vérifié, session persistante après redémarrage, verrouillage au
    6e échec, CSP présente sur les pages HTML et absente sur `/api/`.

14. **v8.3 (chantier 4 option B, cookie de session partagé, pilote)** : `server.js`
    adopte le nouveau module commun `common/sso.js` (onzième module, voir CLAUDE.md).
    Désactivé par défaut — comportement inchangé tant que `COOKIE_DOMAIN` n'est pas
    défini, vérifié sans aucune modification des suites de tests existantes.

    Principe retenu : `req.session.identity = { username }` est la seule donnée
    partagée entre outils ; le rôle reste **toujours résolu localement**, dans
    `req.session.rolesByTool['osm-bdc']`. Motif : avec un cookie/store/secret
    réellement communs, un champ plat `session.user` serait le même objet pour tous
    les outils qui l'écrivent sous ce nom — un rôle décidé par un autre outil serait
    alors visible tel quel ici sans jamais être revalidé, une élévation de privilège
    inter-outils. `req.session.user` (les ~60 lectures existantes dans `server.js`)
    n'a **pas changé** : `resolveSsoIdentity` (avant `requireAuth`) se contente de le
    peupler en miroir de `rolesByTool['osm-bdc']` quand la session arrive d'un login
    fait sur un autre outil.

    Nom de cookie conditionnel : `osm.sso.sid` si `COOKIE_DOMAIN` défini, sinon
    `osm.bdc.sid` inchangé — les deux littéraux restent écrits dans `server.js`, donc
    le test de convention §8 reste vert (légèrement assoupli pour tolérer la forme
    conditionnelle, voir `CONVENTIONS-SUITE-OSM.md`). `cookie.domain` positionné
    seulement si `COOKIE_DOMAIN` défini. Store de sessions pointable sur un répertoire
    partagé via `OSM_SESSIONS_DIR` (optionnel, replié sur le répertoire local sinon).

    Déconnexion **locale uniquement** (choix explicite de l'utilisateur, pas une
    évidence technique) : `/logout` en mode SSO efface `session.user` et range `null`
    (jamais `delete`) dans `session.rolesByTool['osm-bdc']`, sans détruire toute la
    session. Le `null` explicite est nécessaire : avec un simple `delete`, la
    middleware `resolveSsoIdentity` retrouvait la clé absente dès la requête suivante
    et la traitait comme « jamais résolu », ressuscitant le rôle depuis l'annuaire —
    la déconnexion locale ne durait alors qu'une seule requête. Trouvé et corrigé en
    cours de vérification manuelle, avant tout commit.

    **Bogue structurel trouvé et corrigé dans `common/session.js` (fichier partagé,
    chargé par les sept outils, pas seulement OSM-BDC)** : `FileSessionStore` ne
    relisait son fichier qu'une fois, dans son constructeur — deux processus
    distincts pointés sur le même fichier ne se voyaient jamais l'un l'autre après
    leur propre démarrage. Sans correction, le partage de session entre outils
    n'aurait fonctionné dans **aucun** déploiement réel (les outils sont toujours des
    processus/conteneurs séparés, jamais redémarrés en synchronisation). Corrigé par
    un repli disque ciblé sur un seul identifiant en cas de miss mémoire (`_readOne`),
    qui ne coûte une lecture disque que sur un miss — rare hors partage entre
    processus. Propagé aux sept outils, revérifié : zéro régression sur les six
    suites de tests des outils métier.

    Vérification manuelle (pas de vraie infrastructure DNS/sous-domaines dans cet
    environnement, donc `curl --resolve` vers deux sous-domaines simulés) : deux
    processus OSM-BDC réels partageant `SESSION_SECRET`/`OSM_SESSIONS_DIR`/
    `COOKIE_DOMAIN` — connexion sur l'un reconnue silencieusement sur l'autre (rôle
    résolu localement), `Set-Cookie` avec `Domain=.exemple.test` confirmé, déconnexion
    locale à l'un sans effet sur l'autre. Suites automatisées revérifiées sans
    modification, `COOKIE_DOMAIN` non défini : conventions (141/141, un module de
    plus qu'en v8.2), API (124/124), front (101/101).

    **Amendement (voir `CONTEXTE-PROJET_OSM-GRC.md` v8.4 pour le détail complet)** :
    la vérification ci-dessus utilisait deux processus **OSM-BDC**, donc ne pouvait
    pas révéler un bogue qui ne se manifeste qu'entre deux outils réellement
    différents. En câblant OSM-GRC ensuite, un vrai test à deux outils (OSM-BDC +
    OSM-GRC, rôles différents sur l'annuaire) a montré que `session.user` — champ
    plat, écrit directement par chaque `/login` sous le même nom — pouvait rester
    porteur du rôle du dernier outil visité directement au lieu du rôle propre à
    l'outil courant. Corrigé dans `common/sso.js` (resynchronisation à chaque
    requête, pas seulement si absent), republié et revérifié ici : conventions
    (141/141), API (124/124), front (101/101), sans aucune régression.

15. **v8.13 (« OSM-ANNUAIRE gère les autres », pilote — premier jet).** Demande explicite
    du propriétaire : au-delà des comptes, un endroit pour couper l'accès à un outil et
    partager un thème visuel. OSM-BDC est le pilote (implémentation de référence de
    la suite, même méthode que les chantiers 4A/4B/4C).

    Garde d'activation : nouveau module `common/toolgate.js` (chantier 1), une fonction
    `estActif()` locale (relit `annuaire.json`, déjà lu pour les comptes ; absent ou
    illisible = actif, échoue toujours ouvert) injectée dans `requireToolEnabled`,
    branchée en tout premier dans la chaîne de middlewares — avant session, CSRF et
    fichiers statiques, pour qu'un outil désactivé ne serve ni page de connexion ni API.
    Page 503 minimale auto-suffisante (aucune dépendance à `osm-theme.css`, qui serait
    elle-même bloquée si la garde s'appliquait aux fichiers statiques).

    Premier jet du thème, réduit à un accent de couleur (`--primary-color`) seul :
    `theme.primary`, lu dans la même lecture d'`annuaire.json`, exposé dans `/api/me`
    et appliqué côté client — corrigé dès l'itération suivante (v8.14), voir plus bas :
    ce n'était pas ce que le propriétaire avait demandé.

    Tests : `tests/test-api.sh` étendu (outil désactivé -> 503 sur page et API,
    réactivation, accent exposé/absent — 7 cas), `npm test` : 144 conventions
    (inchangé), 142 API (contre 133), 118 front (inchangé), 8 OIDC (inchangé). Vérifié
    en navigateur bout en bout : désactivation depuis OSM-ANNUAIRE → page 503 réelle,
    réactivation → normal, accent rouge → visible dans toute l'interface après
    connexion.

16. **v8.14 (état actuel, thème visuel complet corrigé).** Le premier jet (v8.13)
    réduisait « thème visuel partagé » à `--primary-color` seul ; le propriétaire a
    précisé vouloir **les 16 thèmes nommés d'OSM-DASHBOARD** (Nord, Dracula,
    Catppuccin...), palette complète (fond, carte, texte, texte atténué, accent) +
    police + arrondi. Corrigé dans la foulée.

    `themePartage()` remplace `accentPartage()` : renvoie l'objet `theme` entier
    d'`annuaire.json` (déjà résolu côté OSM-ANNUAIRE — couleurs hexa, police en pile
    CSS complète, arrondi en px), exposé tel quel dans `/api/me`. Le client applique
    chaque variable présente (`--bg-color`, `--card-bg`, `--text-main`, `--text-muted`,
    `--primary-color`, `--font-family`, `--card-radius`) via
    `document.documentElement.style.setProperty(...)` — toujours la même technique que
    `applyThemeVars` d'OSM-DASHBOARD, étendue aux sept variables au lieu d'une seule ;
    aucun nouvel appel réseau, aucune table de thèmes/polices à dupliquer côté OSM-BDC
    (résolution entièrement faite par OSM-ANNUAIRE).

    Tests : `tests/test-api.sh` réécrit pour le nouveau contrat (`theme` objet complet
    au lieu de `primary` seul — 5 cas). `npm test` : 144 conventions (1 avertissement
    non bloquant préexistant, sans lien), 145 API, 118 front, 8 OIDC. Vérifié en
    navigateur bout en bout : thème « Nord » appliqué depuis OSM-ANNUAIRE → palette
    complète visible dans toute l'interface après connexion, confirmée variable par
    variable via `getComputedStyle`. GRC, ITAM, INFRA, INCIDENT restent à convertir,
    vague par vague, dans une itération séparée — voir `PLAN-SOCLE-SUITE-OSM.md`.

17. **v8.15 (état actuel) — intégration du contrat suite OSM (widgets
    OSM-DASHBOARD).** `GET /api/osm-summary`, jeton dédié (`SUMMARY_TOKEN`, en-tête
    `X-OSM-Token`), implémente le contrat de `osm-dashboard/lib/osm-suite.js`. Jeton
    obligatoire : sans `SUMMARY_TOKEN` configuré, l'endpoint refuse toujours (posture
    de la suite — les compteurs restent privés par défaut, même agrégés, même sans
    PII). 3 indicateurs : Articles (total non supprimés), Brouillons, Documents.

    **Chemin `/api/osm-summary`, pas `/api/summary`** : ce dernier existe déjà plus
    bas dans `server.js` (page « Sommaire » du client, authentifiée par session, sans
    rapport) — bogue réel trouvé en lançant les tests (la nouvelle route masquait
    silencieusement l'ancienne, `Express` retient le premier gestionnaire qui répond).
    Corrigé en choisissant un chemin distinct plutôt qu'en renommant la fonctionnalité
    existante ; le contrat lui-même (`lib/osm-suite.js` côté OSM-DASHBOARD) a été
    ajusté en conséquence, `/api/summary` → `/api/osm-summary`, plus spécifique à la
    suite pour éviter ce type de collision sur un futur outil aussi.

    Placée **avant** le middleware global `app.use('/api', requireAuth, csrfProtection)` :
    ce n'est pas un compte humain qui appelle cette route, l'authentification par
    jeton le remplace entièrement.

    Tests : `tests/test-api.sh` étendu (401 sans jeton, 401 mauvais jeton, 200 bon
    jeton, forme de la réponse — 6 cas). `npm test` : 144 conventions (1 avertissement
    non bloquant préexistant, sans lien), 151 API (contre 145, dont la correction du
    conflit de route qui faisait échouer le test « sommaire : totaux et filtrage par
    accès »), 118 front, 8 OIDC. Vérifié bout en bout via le vrai proxy d'OSM-DASHBOARD
    (`GET /api/osm-summary` côté dashboard, `ALLOW_PRIVATE_NET` et jeton activés
    temporairement pour la vérification puis retirés) : indicateurs live corrects.

18. **v8.16 — remise à niveau, correctif du chevauchement des étiquettes du graphe.**
    Reçu comme correctif de référence (`osm-bdc-REFERENCE.zip`, brief « OSM-BDC 1.0 »),
    aligné ici (`public/index.html`, `public/style.css`, `tests/test-front.js`) après
    vérification (nombre d'occurrences des quatre marqueurs du correctif dans
    `index.html`, présence du test dédié). `graphNodeHalfW` calcule désormais la
    demi-largeur réelle de chaque étiquette (au lieu d'une valeur fixe) ; une passe
    finale de désempilement déterministe (balayages successifs, jusqu'à 140 pour les
    graphes de plus de 100 nœuds) sépare les étiquettes qui se touchent encore après
    la simulation par forces ; `graphFullView` détecte un dézoom important et masque
    les étiquettes des nœuds trop tassés (`labels-caches`), qui reviennent au zoom ou
    au survol.

    Tests : nouveau cas front « graphe : aucune etiquette ne se chevauche ». `npm test` :
    145 conventions (1 avertissement non bloquant préexistant, sans lien), 151 API,
    119 front.

19. **v8.17 — chantier « OSM-BDC 1.0 », phase 2a : sauvegarde et restauration
    intègres (priorité absolue de `AUDIT-STABILITE-1.0.md`, phase 1 du même
    chantier).** Jusqu'ici, l'export JSON et les sauvegardes/restaurations internes ne
    portaient jamais les pièces jointes ni les documents déposés — documenté dans
    `common/backup.js` mais jamais dans l'interface. Une restauration plus ancienne
    que l'état courant pouvait donc orpheliner des fichiers déjà déposés, ou
    réintroduire une référence vers un fichier qui n'existait plus sur le disque :
    c'est le mécanisme exact de la perte réelle de PDF et d'images qui a motivé
    l'audit.

    Sauvegarde et restauration (manuelles, automatiques toutes les 24 h, et sécurité
    avant restauration ou import) copient désormais aussi `attachments/` et
    `documents/` dans un répertoire jumeau `backup-<horodatage>-fichiers/`
    (`makeFullBackup`, `server.js`), avec une rotation alignée sur celle des
    sauvegardes JSON (`common/backup.js`, **non modifié** : la rotation des binaires
    se fait côté OSM-BDC, en repérant les répertoires jumeaux devenus orphelins après
    rotation du JSON). La restauration des binaires est **non destructive** : elle
    ajoute ou remplace par nom, n'efface jamais un fichier déjà présent sur le disque
    qui ne serait pas dans la sauvegarde restaurée. Les sauvegardes antérieures à
    cette version (sans répertoire jumeau) restent restaurables pour leurs
    métadonnées ; le client en est informé (`avecFichiers` dans `GET /api/backups`,
    `filesRestored` dans la réponse de restauration) plutôt que de laisser croire à
    une restauration complète qui ne le serait pas.

    Deux corrections opportunistes de la même famille, faible coût, incluses dans
    cette itération (voir `AUDIT-STABILITE-1.0.md` 1.2 et 1.3) : un `bdc.json`
    présent mais illisible (JSON corrompu — copie de disque interrompue, restauration
    partielle) fait désormais **refuser le démarrage** avec un message explicite, au
    lieu de réinitialiser silencieusement une base vide en laissant tous les fichiers
    déposés orphelins et invisibles ; l'écriture des pièces jointes et des documents
    passe désormais par un fichier temporaire puis `rename` (`writeBinaryAtomic`),
    même principe que `common/atomic.js` pour le JSON.

    Hors périmètre de cette phase, renvoyé à la phase 2c (voir l'audit, points 1.4 et
    3) : `/api/import` continue de forcer `meta.version = 4` sans repasser par la
    chaîne de migration du démarrage. L'import JSON lui-même reste volontairement
    limité aux métadonnées (l'export ne portera les fichiers que si une phase
    ultérieure y ajoute une vraie archive), mais bénéficie désormais lui aussi d'une
    sauvegarde de sécurité complète (fichiers compris) avant d'écraser l'état courant,
    au lieu de l'ancien fichier `bdc-avant-import-<ts>.json` (métadonnées seules,
    hors rotation).

    Tests : cycle complet ajouté à `tests/test-api.sh` — sauvegarde complète, perte
    simulée des répertoires `attachments/`/`documents/`, restauration, vérification
    du contenu binaire retrouvé (9 cas), plus la sauvegarde de sécurité de l'import
    vérifiée fichiers compris (1 cas, remplace l'ancien test sur
    `bdc-avant-import-*.json`). `npm test` : 146 conventions (1 avertissement non
    bloquant préexistant, sans lien), 160 API, 119 front. Non vérifié en navigateur :
    les textes de confirmation et le tableau des sauvegardes ont changé côté client,
    mais `tests/test-front.js` ne couvre pas l'onglet d'administration.

20. **v8.18 — chantier « OSM-BDC 1.0 », phase 2b : fermer la fuite de titres des
    éléments purgés (`AUDIT-STABILITE-1.0.md`, point 2.1).** `GET /api/history`
    filtrait par accès en retrouvant l'article ou le document dans `state` — une fois
    purgé, il n'y était plus, et le filtre retombait sur « visible par tous » (le code
    le documentait lui-même : `// contenu supprime : limite connue`). Dès qu'un
    élément restreint à un groupe était purgé — manuellement ou automatiquement après
    `TRASH_RETENTION_DAYS` — son titre devenait lisible par n'importe quel compte
    authentifié.

    Chaque entrée d'historique gèle désormais la `categoryId` de l'article ou du
    document au moment de l'action (`addHistory`, tous les appels avec un élément non
    nul — pas seulement au moment de la purge), au lieu de ne la connaître que par une
    recherche live dans `state`. `GET /api/history` s'appuie sur cette valeur gelée
    quand l'élément n'est plus retrouvable (purgé) ; tant qu'il l'est encore (corbeille
    ou contenu vivant), le comportement live existant est inchangé. Limite résiduelle
    assumée, non corrigible rétroactivement : les entrées écrites avant cette version
    n'ont pas de `categoryId` gelé et restent visibles pour un élément déjà purgé à
    cette date — seules les purges **postérieures** à v8.18 sont protégées. Périmètre
    volontairement limité à ce que le brief demandait (éléments purgés) : le nom d'une
    catégorie restreinte mais vide, elle, supprimable et déjà non filtré dans
    l'historique aujourd'hui, est une fuite voisine mais distincte, non traitée ici —
    signalée pour une itération future plutôt que corrigée hors périmètre.

    Tests : 5 cas ajoutés à `tests/test-api.sh` (article et document, restreints au
    groupe RSSI comme le reste de la suite de contrôle d'accès, purgés puis vérifiés
    absents de l'historique pour un non-membre, toujours visibles pour un membre et
    pour l'admin). `npm test` : 146 conventions (1 avertissement non bloquant
    préexistant, sans lien), 165 API, 119 front.

21. **v8.19 — chantier « OSM-BDC 1.0 », phase 2c : garantie de migration, format
    gelé pour la 1.0 (`AUDIT-STABILITE-1.0.md`, points 1.4 et 3).** Deux failles dans
    la chaîne de migration v1→v2→v3→v4, existante et testée depuis longtemps mais
    jamais formalisée comme un engagement : `POST /api/import` forçait
    `meta.version = 4` sans jamais exécuter cette chaîne — un export ancien importé se
    retrouvait étiqueté « v4 » sans en avoir la forme (catégories en chaînes non
    converties, pas de corbeille, pas de modèles) ; et rien n'empêchait de charger ou
    d'importer un schéma **plus récent** que ce que ce code sait comprendre, risquant
    de mal interpréter silencieusement une forme inconnue.

    Les trois migrations, jusqu'ici trois blocs `if` en tête de fichier agissant
    directement sur les variables globales `state`/`history`, sont devenues deux
    fonctions pures `migrateStateObject()` / `migrateHistoryEntries()` (sans
    `saveState`/`saveHistory` à l'intérieur), appelées à la fois au démarrage (sur
    `bdc.json` chargé) et par `/api/import` (sur le `state` reçu) — un seul chemin de
    vérité au lieu de deux implémentations qui auraient pu diverger. Nouvelle
    constante `SCHEMA_VERSION = 4` : un `bdc.json` ou un import avec `meta.version`
    supérieure fait désormais refuser le démarrage (même mécanisme que le refus déjà
    en place pour un fichier illisible, v8.17) ou rejeter l'import à 400, plutôt que
    de charger une forme non comprise par ce code.

    Tests : `tests/test-api.sh` étendu — import v1 (catégorie en chaîne, sans version)
    vérifié effectivement migré (catégorie recréée, article rattaché, modèles de page
    par défaut posés) plutôt que simplement accepté (4 cas) ; import d'un schéma futur
    rejeté à 400 (1 cas) ; **test explicite demandé par l'audit** — un `bdc.json` v4
    minimal écrit à la main (pas produit par le code) démarre sans la moindre
    migration et retrouve son contenu intact, sur un serveur jetable dédié (2 cas) ;
    un `bdc.json` de schéma futur (`meta.version: 99`) fait refuser le démarrage,
    vérifié par sondage du journal plutôt qu'un délai fixe (2 cas, la première version
    avec un délai fixe s'est révélée intermittente sous charge — juste après le
    serveur jetable précédent de la même suite — et corrigée avant d'être considérée
    fiable). `npm test` : 146 conventions (1 avertissement non bloquant préexistant,
    sans lien), 174 API, 119 front.

22. **v8.20 — chantier « OSM-BDC 1.0 », phase 3a : navigation (refonte) et
    recherche plein texte dans les PDF déposés.** Deux volets indépendants du
    brief, tous deux dans l'onglet « Articles et documents ».

    **Navigation.** L'arborescence de catégories (barre latérale) et la zone de
    contenu étaient fonctionnelles mais frustes : indentation seule pour marquer
    la hiérarchie, bascule de dépliage en texte brut (`+`/`-`), titre de liste en
    une ligne sans fil d'Ariane cliquable, aucune façon de voir ou d'atteindre les
    sous-catégories depuis la zone de contenu. Refonte visuelle et de navigation,
    sans toucher au modèle de données :
    - Chevron de dépliage en SVG inline (`currentColor`, toléré par les
      conventions §2.1 — un triangle qui tourne de 90°, pas un caractère `+`/`-`)
      à la place du texte, avec un vrai bouton (zone cliquable ronde, retour au
      survol). Un second bloc CSS `.branch-toggle`/`.branch-spacer` dupliqué et
      obsolète, plus bas dans `style.css`, court-circuitait silencieusement le
      premier par ordre de cascade — supprimé au passage (dette trouvée en
      écrivant le style, pas demandée par le brief).
    - Fil d'Ariane cliquable dans la zone de contenu (`selectCategory()`, point
      d'entrée commun à la barre latérale, au fil d'Ariane et aux nouvelles
      vignettes, pour que les trois restent synchronisés plutôt que de risquer
      de diverger) : chaque ancêtre navigue directement, le niveau courant reste
      en texte non cliquable.
    - Vignettes de sous-catégories directes affichées en haut de la zone de
      contenu quand une catégorie réelle est sélectionnée (équivalent des
      sous-pages listées par Notion) : une seconde façon de descendre dans
      l'arborescence sans repasser par la colonne de gauche.
    - Espacement et retour visuel au survol affinés sur les lignes d'article et
      de document (`.article-row`, `.doc-row`) et sur les lignes de catégorie
      (`.cat-item`), troncature avec points de suite sur les noms de catégorie
      trop longs.

    Vérifié en navigateur : arborescence à trois niveaux (Sécurité >
    PSSI > Charte utilisateur), dépliage/repliage, clic sur une vignette de
    sous-catégorie, clic sur chaque niveau du fil d'Ariane, ouverture d'un
    article — tout synchronisé entre barre latérale et zone de contenu.

    **Recherche plein texte dans les PDF.** Jusqu'ici `GET /api/search` ne
    portait, pour un document, que sur son nom, sa référence, sa description et
    ses tags — jamais le texte du PDF lui-même. Extraction à l'import
    (`POST /api/documents`, PDF uniquement) via `pdf-parse@1.1.4` — bibliothèque
    JS pure : seule version de `pdf-parse` sans dépendance native (les 2.x
    entraînent `@napi-rs/canvas`, un module natif, exclu par les conventions ;
    la ligne 1.x reste à une seule dépendance transitive, `node-ensure`, elle
    aussi pure JS, aucun `binding.gyp` ni artefact `.node`, vérifié
    explicitement avant l'ajout). Extraction tolérante à l'échec : un PDF
    scanné en image, protégé ou corrompu reste déposé normalement, seule sa
    recherche en texte intégral est indisponible pour lui — jamais de blocage
    du dépôt pour cette seule raison.

    Texte extrait stocké **hors** de `bdc.json`, dans `<OSM_DATA_DIR>/doctext/
    <docId>.txt` (un fichier par document, écriture atomique comme le reste des
    binaires depuis v8.17) : même raisonnement que `revisions/`, un contenu
    potentiellement volumineux par élément n'a rien à faire dans l'état relu et
    réécrit en entier à chaque sauvegarde. `doc.texteExtrait` (booléen, dans
    `bdc.json`) indique seulement si l'extraction a réussi, pour éviter une
    lecture disque sur les documents qui ne sont pas des PDF ou dont
    l'extraction a échoué. `doctext/` rejoint `attachments/` et `documents/`
    dans les sauvegardes complètes (`makeFullBackup`, v8.17) et leur
    restauration ; purgé avec le document (`purgeDocument`).

    `GET /api/search` : la recherche documentaire suit désormais exactement le
    même schéma « champs + `correspond()` + `trouve` » que la recherche
    d'articles (déjà en place), au lieu d'un simple filtre sur une liste de
    champs concaténés — un champ `contenu` (texte extrait) s'ajoute à
    `nom`/`référence`/`description`/`tags`, et la réponse porte désormais
    `champ` (quel champ a matché) comme pour les articles. Contrôle d'accès
    inchangé : le filtre par catégorie s'applique **avant** la lecture du texte
    extrait, un document restreint reste invisible même si son contenu
    correspond à la recherche. Côté client, la ligne de résultat affiche
    « trouvé dans le texte du document » quand c'est le cas (`runSearch()`),
    et l'ancien avertissement statique « la recherche ne couvre pas le texte
    des PDF » — devenu faux — est retiré.

    Tests : `tests/test-api.sh` étendu — PDF réel (généré hors ligne via
    LibreOffice puis Ghostscript essayé sans succès sur cette version ancienne
    de pdf.js embarquée par `pdf-parse`, LibreOffice retenu ; encodé en base64,
    embarqué dans le script comme les autres fixtures binaires) déposé dans la
    catégorie restreinte PSSI existante, recherché par un mot présent
    uniquement dans son texte (jamais dans son nom, pour ne pas fausser le test
    — premier essai découvert en échec pour cette raison précise, corrigé) :
    extraction confirmée, `champ: 'contenu'` confirmé, invisible au non-membre,
    visible au membre (4 cas) ; PDF illisible (fixture existante, pas un vrai
    PDF) toujours accepté au dépôt, extraction non marquée réussie (2 cas).
    `npm test` : 146 conventions (1 avertissement non bloquant préexistant,
    sans lien), 180 API, 119 front. Vérifié en navigateur bout en bout : dépôt
    d'un PDF réel, recherche d'un terme présent uniquement dans son
    texte, résultat affiché avec l'extrait et la mention « trouvé dans le texte
    du document ».

23. **v8.21 — chantier « OSM-BDC 1.0 », phase 3b : rendre l'éditeur riche
    désirable.** Diagnostic du brief confirmé en lisant le code : l'éditeur par
    blocs était déjà fonctionnellement riche (13 types de blocs) mais sans soin
    visuel — encadrés et citation réduits à un simple filet de couleur,
    placeholders limités au nom du type de bloc, aucune donnée de placement
    d'image, aucune protection contre le collage de HTML source. Quatre volets,
    tous côté client (`public/index.html`, `public/style.css`), aucun n'a
    nécessité de toucher `lib/common/sanitize.js` : `figure`/`figcaption` et
    l'ensemble des propriétés CSS utilisées (`width`, `float`, `margin`,
    `text-align`) étaient déjà dans la liste blanche du sanitizer — préparé à
    l'avance, jamais exploité jusqu'ici.

    **Soin visuel.** Encadrés info/avertissement : fond teinté de la couleur
    sémantique (au lieu du fond neutre commun à toute la page) et pastille SVG
    en `::before` (cercle bleu ou triangle orange, en data URI CSS — jamais
    dans le DOM éditable, donc jamais enregistrée avec l'article : la lecture
    publiée garde le style existant, inchangé). Citation : grand guillemet
    décoratif en filigrane (`\201C`, signe typographique ordinaire, pas une
    icône au sens des conventions §2.1), fond teinté, coin arrondi — porté
    aussi dans `.article-content blockquote` (lecture publiée) puisque c'est du
    CSS pur, sans risque, pour ne pas laisser un écart entre ce qui s'écrit et
    ce qui se lit. Bloc de code : filet de couleur, interlignage resserré.
    Placeholders : phrase engageante propre à chaque type de bloc
    (`BLOCK_PLACEHOLDERS`) plutôt que le seul nom du type, déjà utilisé par le
    menu `/` (`BLOCK_LABELS`, inchangé, un menu de commandes reste court).
    Glisser-déposer : le bloc soulevé s'atténue (`opacity`) pendant le
    déplacement.

    **Images : taille, placement, légende — stockés sur le bloc, pas dans une
    chaîne de style opaque.** `b.data` gagne trois champs (`width`, `align`,
    `caption`) ; le style CSS final (`imageFigureStyle()`) est toujours
    *recalculé* à partir d'eux, jamais conservé tel quel. Rendu final en
    `<figure style="…"><img …><figcaption>…</figcaption></figure>` — le
    couple largeur/alignement porte sur le `<figure>` englobant, l'`<img>`
    remplit toujours son cadre à 100 %. Trois tailles nommées (petite 25 %,
    moyenne 50 %, pleine largeur 100 %, pas un pourcentage libre — demande
    explicite du brief) et quatre placements (aucun, gauche, centre, droite),
    en groupes de boutons segmentés. `htmlToBlocks()` relit aussi bien cette
    forme que l'ancienne (`<img style="…">` nu ou dans un `<p>`, sans
    `<figure>`) via `parseImageStyle()` : aucune perte à l'ouverture d'un
    article déjà déposé avant ce chantier.

    **Collage propre : jamais le HTML source dans l'éditeur.** Un
    `paste` délégué sur `#f-contenu` intercepte tout collage dans un bloc de
    texte, une légende d'image ou une cellule de tableau, et n'accepte que
    `text/plain` du presse-papiers — jamais `text/html` (balises `<o:p>`,
    styles `mso-*`, polices imposées d'un copier-coller Word ou d'une page
    web). Insertion à la main via l'API Selection/Range (`range.deleteContents()`
    puis `range.insertNode()`), **jamais `document.execCommand`** — dette
    déjà soldée par le chantier 3 de la refonte visuelle (v8.5-v8.6, voir
    plus haut) et qu'il ne s'agissait pas de rouvrir. Un bloc de code garde
    les retours à la ligne du texte collé tels quels (`white-space: pre-wrap`
    les respecte) ; un bloc de texte ordinaire les traduit en `<br>` — un
    document multi-paragraphes collé reste un seul bloc, choix assumé plutôt
    que de tenter une découpe automatique en plusieurs blocs (hors périmètre
    du brief).

    Tests : `tests/test-front.js` étendu — redimensionnement et placement
    d'une image (le style attendu est désormais sur le `<figure>`, pas sur
    l'`<img>` : le test existant, écrit avant ce chantier, a dû être corrigé
    en conséquence plutôt que simplement complété), légende éditée puis relue,
    bascule progressive d'une image existante en `<figure>` avec taille/
    alignement/légende reconnus (2 cas ajoutés à la suite de fixtures « Article
    existant riche » déjà en place), collage propre dans un bloc de texte
    (aucune balise du presse-papiers, retours à la ligne traduits en `<br>`)
    et dans un bloc de code (retours à la ligne conservés tels quels) — 8 cas
    au total. `npm test` : 146 conventions (1 avertissement non bloquant
    préexistant, sans lien), 180 API (inchangé, aucune route serveur
    modifiée), 123 front. Vérifié en navigateur bout en bout : citation,
    encadrés info/avertissement et bloc de code affichés avec leur nouveau
    soin visuel ; image déposée puis redimensionnée (petite), centrée, puis
    alignée à gauche avec légende — habillage de texte confirmé jusque dans
    la page publiée de l'article, citation elle aussi confirmée avec son
    guillemet décoratif dans la même page.

24. **v8.22 — chantier « OSM-BDC 1.0 », phase 3c : export Markdown d'un
    article (anti-enfermement).** L'export ne portait jusqu'ici que sur le PDF
    et le JSON complet (admin) ; l'import Markdown existait, pas l'export.
    Nouveau bouton « Exporter en Markdown » sur la fiche d'un article, à côté
    de « Exporter en PDF ». **Purement côté client, aucune route serveur** :
    tout ce qu'il faut est déjà dans le navigateur au moment où l'article est
    ouvert.

    Format Markdown source (`article.contenu`) : passe-plat direct, seules les
    références internes `[[ART-0007]]`/`[[ART-0007|libellé]]` sont résolues en
    lien lisible hors de l'outil (`[libellé](#ART-0007)`) — jusqu'ici cette
    résolution n'existait qu'à l'affichage (`contenuHtml`), jamais dans le
    texte source exporté.

    Format éditeur riche : conversion du DOM **réellement affiché à l'écran**
    (`#article-body`, après `decorateContent()` — liens internes déjà résolus
    vers le titre actuel de leur cible, exactement ce que lit l'utilisateur),
    jamais une ré-analyse d'une chaîne HTML : même principe que
    `htmlToBlocks()`, un vrai parcours DOM plutôt qu'une regex sur du HTML —
    leçon déjà retenue par le sanitizer serveur, pas question de la perdre à
    l'export. Couverture : titres, gras/italique/souligné/barré/code en ligne,
    liens, listes, citations (`>`), tableaux Markdown, blocs de code
    (```` ``` ````), images avec légende (`![alt](src)` + légende en italique
    sous l'image). Encadrés info/avertissement : aucun équivalent Markdown
    natif pour un bloc coloré — rendus en citation avec un intitulé en gras
    (`> **Avertissement :** …`), seule représentation lisible sans perte totale
    de l'information « ceci est mis en avant ». Le titre de l'article est
    toujours ajouté en tête (`# Titre`) : un fichier `.md` exporté doit rester
    un document complet et autonome hors de l'outil, pas un fragment.

    Tests : `tests/test-front.js` étendu — 9 cas sur l'article « Article
    existant riche » déjà utilisé par la bascule progressive (titre, niveau de
    titre, gras/lien, liste, tableau, image+légende, encadré en citation) et
    sur un article Markdown construit pour le test (référence interne résolue,
    avec et sans libellé explicite). `npm test` : 146 conventions (1
    avertissement non bloquant préexistant, sans lien), 180 API (inchangé),
    132 front. Vérifié en navigateur sur un article réellement rédigé pendant
    la phase 3b (citation, deux encadrés, bloc de code, image alignée avec
    légende, paragraphe de suite) : conversion fidèle confirmée dans la
    console, bouton d'export cliqué sans erreur applicative.

25. **v8.23 — chantier « OSM-BDC 1.0 », phase 3d : commentaires (activables).**
    Fil de discussion simple, append-only, horodaté avec auteur, en bas de
    chaque article. Désactivé par défaut, bascule globale dans l'onglet
    Administration (`state.meta.commentsEnabled`, nouveau réglage à côté du
    titre — un simple champ optionnel, absent = faux, aucune migration de
    schéma nécessaire, même raisonnement que `article.dateRevue` en v8.12).

    Stockage directement sur l'article (`article.comments[]`, dans `bdc.json`)
    plutôt qu'un fichier séparé : ce sont de petits enregistrements texte, pas
    des fichiers — même famille que les métadonnées de pièces jointes déjà en
    ligne, à la différence de `revisions/`/`doctext/` (contenu potentiellement
    volumineux par élément, hors de `bdc.json` depuis les phases précédentes).
    Purgés automatiquement avec l'article (`purgeArticle` filtre déjà tout
    l'objet), déjà couverts par les sauvegardes complètes (v8.17) sans aucun
    changement à `makeFullBackup`.

    **Ouverture délibérée de l'écriture, garde-fous en contrepartie** (brief) :
    tout compte authentifié peut commenter, y compris en lecture seule — un
    lecteur d'astreinte doit pouvoir signaler une procédure périmée sans
    attendre un rédacteur. Le commentaire hérite du contrôle d'accès de
    l'article (`findArticle()`, déjà en place, réutilisé tel quel : invisible
    à qui ne voit pas l'article, sur le même critère `canSeeCategory`).
    Assainissement dédié (`sanitizeCommentText`) : un commentaire est toujours
    du texte brut, jamais du HTML — les chevrons sont retirés à l'écriture
    (défense en profondeur ; l'affichage échappe de toute façon systématiquement
    via `esc()`), jamais une regex de détection de balises, même leçon déjà
    retenue par `sanitizeHtml()`. Suppression réservée à l'auteur (comparaison
    sur `username`, pas sur le nom affiché) ou à un administrateur.
    `addHistory()` et l'écriture atomique déjà en place sont réutilisées telles
    quelles (`commentaire_ajout`/`commentaire_suppression`), aucun mécanisme
    nouveau.

    Tests : `tests/test-api.sh` étendu — 14 cas : désactivé par défaut et
    404 sur les trois routes, activation par l'admin, un compte en lecture
    seule commente un article non restreint (assainissement du texte vérifié),
    un membre commente un article restreint, un non-membre reçoit 404 en
    lecture et en écriture, suppression refusée à un tiers non admin (403),
    acceptée pour l'auteur puis pour un admin sur un autre commentaire,
    entrées d'historique tracées. `tests/test-front.js` étendu — 9 cas :
    case à cocher décochée par défaut dans l'onglet Administration, activation
    via l'interface, apparition de la section commentaires sur un article,
    publication (auteur/texte affichés, champ vidé après envoi), bouton de
    suppression proposé à l'auteur, retrait effectif, disparition de la
    section une fois désactivée. `npm test` : 146 conventions (1 avertissement
    non bloquant préexistant, sans lien), 194 API, 141 front. Vérifié en
    navigateur : case à cocher et bandeau explicatif dans Réglages, section
    « Commentaires » affichée sur un article réel avec auteur et horodatage
    corrects après publication — la suppression elle-même passe par un
    `confirm()` natif (même convention que toutes les autres actions
    destructrices de l'outil), qui bloque l'automatisation du navigateur comme
    n'importe quel autre bouton de suppression déjà présent ; sa mécanique est
    déjà entièrement vérifiée par les tests automatisés ci-dessus.

26. **v8.24 — chantier « OSM-BDC 1.0 », phase 3e : favoris personnels et
    récemment consultés.** Bouton « Ajouter aux favoris » / « Retirer des
    favoris » dans la barre d'actions de chaque article et de chaque document,
    et deux nouveaux panneaux dans le Sommaire (« Mes favoris »,
    « Récemment consultés ») qui affichent les libellés réels en résolvant
    l'identifiant contre les listes déjà chargées côté client.

    Nouveau fichier `data/prefs.json`, un enregistrement par utilisateur
    (`{favoris: [{type, id}], recents: [{type, id}]}`), lu/écrit avec
    `readJSON`/`writeJSON` (mêmes primitives atomiques que `state.json` et
    `history.json`). **Délibérément hors de `addHistory()`** : consulter ou
    marquer un article n'est pas un acte de rédaction ni de sécurité, et le
    journal d'audit est visible des administrateurs — y faire apparaître les
    habitudes de lecture de chacun serait une fuite de vie privée sans aucune
    utilité pour la traçabilité que le journal sert par ailleurs (même logique
    que le choix, en v8.17, de ne pas mêler sauvegardes et audit). Couvert par
    les sauvegardes complètes (`makeFullBackup`/`getSnapshot`) sans changement
    à leur mécanique, comme tout fichier `data/*.json` déjà en place.

    Accès contrôlé par un nouveau `canAccessContent(user, type, id)`, qui
    délègue à `canSeeCategory()` déjà en place : impossible de mettre en
    favori ou de faire apparaître dans les « récents » un contenu auquel on
    n'a pas accès (404, même convention que le reste de l'outil). Ajout de
    favori idempotent ; retrait silencieux si l'entrée est déjà absente.
    « Récemment consulté » s'enregistre automatiquement à l'ouverture d'une
    fiche article ou document, sans action explicite de l'utilisateur — c'est
    le sens même de la fonctionnalité — plafonné à 15 entrées les plus
    récentes, dédupliquées (une réouverture remonte l'entrée en tête plutôt
    que de la dupliquer).

    Tests : `tests/test-api.sh` étendu — 13 cas : listes vides par défaut,
    type invalide (400), contenu inexistant (404), article restreint refusé à
    un non-membre, favori ajouté par un compte en lecture seule sur un
    contenu non restreint, idempotence, favori d'un document par un membre du
    groupe restreint, favoris bien privés (invisibles à un autre compte),
    retrait, absence de doublon sur une page revisitée, contrôle d'accès
    hérité sur les « récents », puis un aller-retour sauvegarde/restauration
    confirmant que `prefs.json` fait bien partie de l'instantané. `tests/
    test-front.js` étendu — 6 cas : bouton présent et proposant l'ajout au
    départ, bascule après clic, apparition dans les deux panneaux du
    Sommaire, enregistrement automatique du « récent » sans bouton dédié,
    état du bouton correct après rechargement de la fiche, retrait de la
    liste après bascule inverse. `npm test` : 146 conventions, 207 API,
    147 front, tous au vert. Vérifié en navigateur : connexion réelle,
    bouton « Ajouter aux favoris » basculé sans déclencher de fenêtre
    native, article retrouvé dans « Mes favoris » et « Récemment consultés »
    sur le Sommaire.

27. **v8.25 — chantier « OSM-BDC 1.0 », phase 3f : raccourcis clavier
    (confort d'écriture).** Portée du brief : au minimum Ctrl+S (enregistrer),
    Ctrl+B/Ctrl+I (gras/italique), et une navigation clavier de base — le
    code n'avait jusque-là qu'Entrée (scission de bloc) et le menu `/`.

    Ctrl+B/Ctrl+I délégués sur `#f-contenu` (même point d'écoute que le
    collage propre de la phase 3b), pour couvrir en un seul endroit un bloc
    de texte et une cellule de tableau (`td`/`th`, contenteditable
    individuellement) sans dupliquer l'écoute — réutilisent `toggleMark()`
    tel quel (v8.5), donc les mêmes exclusions qu'elle : sans effet dans un
    bloc de code, sans effet sur un curseur simple sans texte sélectionné.
    Navigation clavier de base : flèche Haut en tout début de bloc déplace le
    focus en fin du bloc précédent, flèche Bas en toute fin de bloc le
    déplace en début du bloc suivant — nouveau `isCaretAtEnd()`, symétrique
    d'`isCaretAtStart()` déjà en place (v8.5, utilisé par la fusion au Retour
    arrière), et mêmes `focusBlockStart()`/`focusBlockEnd()` déjà en place.
    Comme la fusion au Retour arrière, ne s'applique qu'aux blocs de texte
    voisins (`isTextType()`) : un bloc image ou tableau n'a pas de zone de
    texte à focaliser, la flèche n'y fait alors rien de plus que son
    comportement natif (déjà le cas avant ce chantier).

    Ctrl+S global (`document`, pas un champ précis) plutôt que scopé à un
    élément : le focus au moment de l'appui peut être n'importe où dans le
    formulaire (bloc, cellule, champ simple, zone Markdown), et seul un
    `preventDefault()` avant que le navigateur n'agisse empêche sa propre
    boîte de dialogue « Enregistrer sous ». Un seul panneau d'édition visible
    à la fois (`setView()`, v5) : le gestionnaire regarde lequel des deux
    (`edit-panel` article, `doc-edit-panel` document) est affiché et appelle
    la même fonction que le bouton correspondant (`saveArticle`/`saveDoc`),
    aucun chemin nouveau.

    Tests : `tests/test-front.js` étendu — 5 cas : navigation flèche Haut,
    flèche Bas, Ctrl+B sur une sélection, Ctrl+I sur une sélection déjà en
    gras, Ctrl+S suivi du retour sur la page de l'article comme avec le
    bouton. Piège rencontré en écrivant ces tests, sans rapport avec le code
    de production : jsdom n'implémente pas `Range.prototype.
    getBoundingClientRect` (pas de moteur de mise en page) — une vraie
    sélection laissée en place après le raccourci fait planter, 60 ms plus
    tard, le debounce `selectionchange` de la mini-barre flottante (v8.5) qui
    tente de calculer sa position d'affichage ; les tests précédents
    l'évitaient par effet de bord (un `renderBlockList()` qui suit de près
    détruit les nœuds sélectionnés, ce qui collabe la sélection). Corrigé
    dans les tests en vidant explicitement la sélection après le raccourci —
    sans effet en navigateur réel, où `getBoundingClientRect` existe. `npm
    test` : 146 conventions, 207 API, 152 front, tous au vert. Vérifié en
    navigateur réel : Ctrl+B puis Ctrl+I appliqués au clavier sur une
    sélection dans l'éditeur riche, flèche Haut/Bas déplaçant le focus entre
    deux blocs de texte, Ctrl+S enregistrant et revenant sur la page de
    l'article sans déclencher la boîte de dialogue native du navigateur.

28. **v8.26 — chantier « OSM-BDC 1.0 », phase 3g : cohérence des deux
    éditeurs.** Portée du brief : vérifier qu'un article Markdown et un
    article éditeur riche rendent aussi bien, et que le passage de l'un à
    l'autre reste sûr. Un vrai défaut trouvé en auditant, pas seulement une
    vérification à vide.

    **Défaut trouvé : doublon de `<h1>` et sommaire d'article mal indenté
    pour les fiches Markdown.** La page d'un article a déjà son propre
    `<h1>` (le titre de la fiche, v5). L'éditeur riche le savait déjà :
    « Titre 1 » n'y descend jamais plus bas que `<h2>` (`HEADING_TAG`, v8.5),
    précisément pour ne jamais produire un second `<h1>` dans `#article-body`.
    Le format Markdown, lui, laissait `# ` produire un vrai `<h1>` via
    `marked` — un doublon sémantique sur la page, et une indentation du
    sommaire d'article (`.toc-l1`/`.toc-l2`, `style.css`) différente entre
    les deux formats pour un même niveau logique de titre (le « Titre 1 » de
    l'éditeur riche atterrissait au même niveau que le « `## ` » Markdown,
    pas son « `# ` »). Corrigé en décalant d'un niveau tout titre Markdown au
    rendu (`marked.use({renderer:{heading}})`, `server.js`, capé à `<h6>`) :
    `# ` devient `<h2>`, `###### ` reste `<h6>`. Seul `contenuHtml` est
    concerné, jamais `article.contenu` (le Markdown source de l'auteur, ni
    l'extraction du titre à l'import — `import-markdown` — qui lit `contenu`
    directement, pas le rendu). Même défaut, même correction du côté de
    l'export inverse : « Exporter en Markdown » (v8.22) préfixe déjà le
    fichier exporté par `# ` + le titre de la fiche — un `# ` du corps d'un
    article Markdown y créait le même doublon, cette fois dans le fichier
    exporté plutôt que sur la page. Corrigé par un `shiftMarkdownHeadings()`
    dédié côté client (public/index.html), qui décale les lignes de titre du
    texte source avant export — jamais à l'intérieur d'un bloc de code
    (\`\`\`). La branche éditeur riche de l'export n'était pas concernée :
    elle convertit déjà `<h2>` en `## ` (un niveau sous le `# ` du titre de
    fiche qu'elle ajoute elle-même), correcte depuis son origine.

    **Vérification de la parité, sans autre défaut trouvé** : nouvelle fiche
    éditeur riche (« Guide riche ») construite avec exactement la même
    structure logique de titres, le même lien interne et la même étiquette
    que la fiche Markdown de référence (« Guide de sauvegarde ») déjà
    présente dans les fixtures de test — sommaire, ancres, résolution du
    lien interne, étiquette cliquable et recherche plein texte comparés un à
    un entre les deux, tous identiques. Confirme que le reste du pipeline de
    lecture (`buildToc()`, `linkInternalRefs()`, recherche, étiquettes) est
    déjà agnostique du format d'origine — seul le niveau de titre en sortie
    de `marked` ne l'était pas.

    **Bascule entre formats : déjà sûre, vérifiée explicitement.** Décision
    v2 déjà actée (aucune conversion automatique HTML ↔ Markdown à la
    bascule) : confirmé que l'avertissement s'affiche bien à chaque bascule
    où l'autre format porte du contenu, et que rien n'est perdu côté serveur
    tant que l'édition n'est pas explicitement enregistrée — `Annuler`
    referme le formulaire sans qu'aucun `PUT` n'ait jamais été émis, format
    et contenu d'origine intacts. Aucun changement de code necessaire ici,
    seulement un test qui le prouve.

    Tests : `tests/test-api.sh`/`tests/test-front.js` — 3 assertions
    existantes mises à jour (`<h1>` → `<h2>` sur le rendu Markdown, l'aperçu
    et le sommaire d'un article) ; `tests/test-front.js` étendu de 11 cas :
    2 sur le décalage à l'export (corps décalé, `#` intact dans un bloc de
    code), 8 comparant « Guide riche » à « Guide de sauvegarde » (sommaire,
    niveaux d'indentation identiques, ancres, lien interne, étiquette,
    recherche) et 1 sur la bascule de format (avertissement affiché,
    contenu serveur inchangé après annulation) ; 3 assertions de comptage
    ajustées pour la nouvelle fiche de fixture (totaux du sommaire,
    « modifiés récemment », liens entrants sur la cible partagée). `npm
    test` : 146 conventions, 207 API, 163 front, tous au vert. Vérifié en
    navigateur réel : les deux fiches (Markdown et éditeur riche, même
    structure de titres) affichent un sommaire d'article visuellement
    identique, indentation comprise, et le même lien interne résolu.

29. **v8.27 — chantier « OSM-BDC 1.0 », phase 4 : non-buts assumés.** Phase
    documentaire pure, aucun changement de code. Les quatre non-buts du brief
    écrits noir sur blanc au §7 bis : collaboration lourde au-delà du fil de
    commentaires, annotations ancrées façon Google Docs, prévisualisation
    bureautique (reclassée depuis le §7, où elle figurait à tort comme un
    simple report), mode hors ligne/PWA. Contradiction trouvée en vérifiant
    le cinquième point du brief (« recherche dans les PDF, uniquement si
    aucune solution JS pure n'est trouvée ») : le §7 point 5 le listait
    encore comme non fait, alors qu'une solution (`pdf-parse`) avait déjà été
    retenue et livrée en phase 3a (v8.20) — corrigé au passage, ce n'était
    donc pas un non-but à documenter mais un oubli de mise à jour du §7.
    Aucun test à écrire ni à faire tourner (rien n'a changé dans le
    comportement de l'outil) ; `npm test` revérifié malgré tout par prudence,
    inchangé : 146 conventions, 207 API, 163 front.

30. **v8.28 — chantier « OSM-BDC 1.0 », phase 5 : durcissement de finition.
    OSM-BDC entre en version stable 1.0.** Trois volets du brief.

    **Couverture de test ciblée sur l'audit de phase 1** (`AUDIT-STABILITE-1.0.md`),
    trois lacunes réelles trouvées et comblées, aucun changement de code applicatif :
    (1) le refus de démarrage sur un `bdc.json` illisible (point 1.2, corrigé en
    v8.17) n'avait jamais eu son propre test — seul le refus symétrique « schéma trop
    récent » l'avait ; (2) le scénario précis du point 1.1 où une restauration plus
    ancienne rend un fichier déposé depuis invisible côté application sans jamais le
    détruire sur disque (copie non destructive) n'était pas exercé, seul le scénario
    de perte totale + restauration complète l'était ; (3) le déclencheur
    **automatique** de la fuite de titres (point 2.1) — la purge planifiée
    (`purgeOldTrash()`, sans action humaine, au démarrage et chaque heure) — n'avait
    jamais été exercé, seule la purge manuelle l'avait été : vérifié que la même
    protection s'applique, et que seul un élément réellement au-delà du délai de
    rétention est purgé. `tests/test-api.sh` : +10 cas (3 serveurs jetables
    supplémentaires, même patron que les tests de migration déjà en place).

    **Revue des confirmations sur les opérations destructrices** (restauration,
    purge, suppression de catégorie) : aucun défaut trouvé, les trois étaient déjà
    exactes et à jour — la confirmation de restauration distingue déjà sauvegarde
    avec/sans binaires (v8.17), celle d'import précise déjà son périmètre
    métadonnées-seules (v8.17), les confirmations de purge citent déjà ce qui est
    détruit, la politique de rétention de la corbeille est déjà affichée en tête de
    l'onglet. Une revue qui confirme plutôt qu'elle ne corrige reste une revue,
    conservée ici pour mémoire plutôt que silencieusement refaite au prochain
    chantier.

    **Documentation transformée en version stable + changelog + promesse de
    compatibilité 1.x** : nouveau §0 (changelog condensé, une ligne par version, de
    v1 à v8.28 — le §6 ci-dessous garde le détail complet, rôle inchangé) et nouvelle
    section « Promesse de compatibilité 1.x » au §5, qui formalise ce que
    `AUDIT-STABILITE-1.0.md` (§3.2) appelait déjà de ses vœux : schéma gelé à 4,
    migrations toujours cumulatives et automatiques, forme contractuelle et contrat
    d'API stables pour toute la ligne 1.x (ajout possible, jamais de renommage ni de
    retrait silencieux). Contradiction interne trouvée et signalée en écrivant le
    changelog, non comblée rétroactivement : les versions v8.4 à v8.12 n'ont jamais eu
    leur propre entrée numérotée au §6, narrées seulement dans le paragraphe
    d'introduction — le détail exact de leurs arbitrages n'est pas reconstituable avec
    certitude après coup (voir la note en fin de §0).

    `npm test` : 146 conventions, 218 API, 163 front, tous au vert.

31. **1.0.0 — chantier « OSM-BDC 1.0 », phase 6 : gel de version. OSM-BDC est en
    version stable 1.0.0.** Dernière phase du brief.

    **Découplage du mouvement de la suite vérifié** : `test-conventions.js` et
    `osm-theme.css` identiques octet pour octet à la référence de la suite
    (`md5sum`), `common/*.js` et `public/osm-core.js` synchronisés
    (`sync-common.sh osm-bdc --check`), aucune modification en cours dans
    OSM-ANNUAIRE ni dans les autres outils qui imposerait une v1.1 corrective
    immédiate (dépôts propres, derniers commits sans rapport avec le couplage
    OIDC/annuaire/socle commun). Rien à geler qui ne le soit déjà.

    **Cohérence documentaire, deux catégories de trouvailles.** Obsolescences
    pures dans `CONTEXTE-PROJET_OSM-BDC.md`, comblées : §7 point « chantier 1
    (osm-common), vague 1/3 » (en réalité soldé 6/6 depuis plusieurs chantiers
    de la suite) ; §7 point « convergence CSS complète... à reprendre » (en
    réalité une décision **définitive** du propriétaire, pas un blocage
    temporaire) ; §7 point « raccordement à la suite OSM, prochain chantier »
    (en réalité soldé, chantier 6, v8.15) ; numérotation dupliquée de deux
    entrées « 8. » au passage. §1.1 : une ligne du tableau des écarts de
    sécurité assumés (« sauvegardes automatiques ne contiennent pas les
    fichiers binaires ») décrivait encore l'état **antérieur à la v8.17** —
    jamais mise à jour après la correction de la phase 2a, retirée. `README.md`
    entièrement remis à niveau : comptes locaux (§Sécurité, liste de mise en
    service, variables d'environnement `ADMIN_USER`/`ADMIN_PASS`) alors que les
    comptes sont centralisés dans OSM-ANNUAIRE depuis la v8 ; recherche PDF
    donnée comme non couverte alors que livrée en v8.20 ; sauvegardes données
    comme sans les binaires alors que corrigé en v8.17 ; fonctionnalités
    entières absentes de la liste (commentaires, favoris/récents, export
    Markdown, raccourcis clavier, phases 3d à 3f) ; variables d'environnement
    réelles non documentées (`OSM_ANNUAIRE_FILE`, `OIDC_*`, `COOKIE_DOMAIN`,
    `OSM_SESSIONS_DIR`, `SUMMARY_TOKEN`) ; journal de démarrage d'exemple
    fabriqué (une ligne « Compte initial créé » qu'aucune version du code
    n'a jamais écrite, le compte étant depuis la v8 entièrement géré par
    OSM-ANNUAIRE) ; décompte de tests figé (40/126/101) remplacé par une
    description sans chiffre, pour ne plus se désynchroniser à chaque
    itération future.

    **Un vrai bogue trouvé et corrigé, pas seulement documentaire** : le
    bandeau « mot de passe par défaut » (`public/index.html`, affiché à
    chaque connexion tant que le mot de passe initial n'est pas changé)
    renvoyait vers « onglet Administration, section Comptes, bouton « Mot de
    passe » sur votre compte » — un bouton qui n'existe plus dans OSM-BDC
    depuis le retrofit vers OSM-ANNUAIRE (chantier 4 option A, v8). Le panneau
    Administration lui-même dit pourtant déjà la vérité (« Gestion des comptes
    centralisée... se gèrent désormais dans OSM-ANNUAIRE ») : seul le bandeau,
    écrit avant le retrofit, n'avait jamais été mis à jour. Un administrateur
    suivant l'instruction du bandeau à la lettre ne trouvait donc rien à
    cliquer. Corrigé pour renvoyer vers OSM-ANNUAIRE (port 3007), vérifié en
    navigateur : bandeau et panneau Administration disent désormais la même
    chose. Aucun test ne portait sur le contenu exact de ce texte au-delà de
    la présence du bandeau (`/Changez-le sans attendre/`) : resté vert avant
    comme après, la régression n'aurait donc pas été détectée par la suite
    automatisée — signalé pour information, pas comblé par un test dédié au
    seul libellé d'un message (la présence du bandeau et son déclenchement
    restent, eux, couverts).

    **Bascule en 1.0.0** : `package.json` portait déjà cette valeur (jamais
    incrémentée en parallèle du compteur `vN.M` de ce document, à la
    différence d'autres outils de la suite qui font correspondre les deux) —
    désormais intentionnel plutôt qu'accidentel. À partir d'ici, la
    numérotation de ce document suit le semver de `package.json` et la
    promesse de compatibilité du §5 (patch `1.0.x`, mineure `1.x.0`, majeure
    à la prochaine rupture volontaire de compatibilité) ; la série `v1` à
    `v8.28` ne continue pas, elle reste le repère historique de la
    construction de l'outil jusqu'à ce gel.

    Aucun test nouveau requis par cette phase au-delà de ce qui a déjà changé
    (la correction du bandeau étant un simple texte, déjà couverte comme
    ci-dessus) ; `npm test` : 146 conventions, 218 API, 163 front, tous au
    vert, inchangé. Vérifié en navigateur réel : bandeau de mot de passe par
    défaut et panneau Administration cohérents entre eux, pointant tous deux
    vers OSM-ANNUAIRE.

Les décisions transverses (dépendances, emojis, accents, architecture) ne sont plus
consignées ici : elles vivent dans `CONVENTIONS-SUITE-OSM.md`, avec leur date et leur
motif. Une décision propre à OSM-BDC qui **s'écarte** d'une convention doit figurer au
§1.1 ci-dessus, pas se perdre dans cet historique.

---

## 7. Travaux restants identifiés (non faits, par ordre conseillé)

1. ~~Reporter le port 3005 dans le reste de la suite~~ — **fait** côté OSM-GRC : son
   onglet « Base de connaissance » lit désormais `OSM_BDC_URL` (variable
   d'environnement, plus d'URL codée en dur), voir `CONTEXTE-PROJET_OSM-GRC.md` v8.1.
2. ~~**Convergence CSS complète**~~ — **clos par décision définitive du propriétaire**
   (chantier 2, soldé sept outils sur sept, voir `CLAUDE.md` de la suite) :
   `.modal`, `.badge`, `.tag`/`.tag-chip` et la page de connexion restent locaux à
   OSM-BDC, vérifié à l'écran (sept outils lancés et parcourus en navigateur) —
   vraies divergences de design par outil assumées, pas un reliquat en attente
   d'outillage. Corrigé au passage : cette entrée le présentait à tort comme
   temporairement bloqué faute de vérification visuelle disponible.
2 bis. ~~**Chantier 1 (`osm-common`), vague 1/3 seulement**~~ — **soldé, 6 outils sur
   6** (OSM-DASHBOARD, OSM-BDC, OSM-ITAM, OSM-INFRA, OSM-GRC, OSM-INCIDENT ; voir
   `CLAUDE.md` de la suite) : corrigé au passage, cette entrée datait d'avant les
   vagues 2 et 3. `common/audit.js` a désormais un vrai consommateur (OSM-GRC, seul
   journal d'audit append-only de la suite) ; OSM-BDC garde son historique de
   versions par article, concept différent, resté local par choix motivé.
3. **Déploiement Docker : VALIDÉ le 21/07/2026** (chantier clos). `docker compose
   up -d --build` a été exécuté avec succès par le propriétaire sur WSL2 / Ubuntu :
   construction de l'image, montage lié, publication `3005:3000` et démarrage
   confirmés. Ce point n'est donc plus une inconnue. Deux pièges rencontrés à
   l'installation, à ressortir pour les autres outils de la suite :
   - **Droits sur le socket Docker** : `permission denied ... /var/run/docker.sock`.
     Sous Docker Desktop, activer l'intégration WSL de la distribution ; sous Docker
     installé dans WSL, `sudo usermod -aG docker $USER` puis rouvrir la session.
   - **Emplacement du projet** : ne jamais le placer sous `/mnt/c/...`, a fortiori
     dans un dossier synchronisé (OneDrive). Les permissions Linux n'y sont pas
     réelles (le `chown 1000:1000` du dossier `data` est sans effet), les écritures
     atomiques se comportent mal, la synchronisation cloud peut corrompre une base
     en cours d'écriture et exfiltre les données. Le projet doit vivre dans le
     système de fichiers Linux (`~/osm/osm-bdc`), ce qui est aussi bien plus rapide.

4. ~~**Prévisualisation des formats bureautiques**~~ (Word, Excel, PowerPoint) —
   **reclassé non-but assumé de la 1.0** (brief, phase 4, v8.27) : voir §7 bis.
   Les fichiers restent téléchargeables.
5. ~~**Recherche dans les PDF**~~ — **fait en v8.20** (phase 3a du brief 1.0) :
   extraction du texte à l'import (`pdf-parse`, bibliothèque JS pure, aucune
   dépendance native — voir §3 « Recherche plein texte »), la recherche plein
   texte couvre désormais aussi le contenu des documents déposés. Ce point du
   brief 1.0 (phase 4) était conditionnel — « uniquement si aucune solution JS
   pure n'est trouvée » — la condition ne s'est pas réalisée, ce n'est donc pas
   un non-but : voir §7 bis.
6. ~~**Sauvegarde des fichiers binaires**~~ — **fait en v8.17** : les sauvegardes
   (automatiques, manuelles, de sécurité) incluent désormais une copie de
   `attachments/` et `documents/` ; voir §3 « Sauvegardes périodiques automatiques »
   et l'historique §6 point 19. L'export/import JSON (admin, distinct des sauvegardes
   internes) reste volontairement métadonnées seules — signalé explicitement dans
   l'interface plutôt que corrigé, faute de format d'archive dans le périmètre de
   cette phase.
7. ~~Limite connue du filtrage d'historique~~ — **fait en v8.18** : chaque entrée
   d'historique gèle désormais la `categoryId` de l'article/document concerné au
   moment de l'action (`addHistory`), pas seulement au moment de la purge. `GET
   /api/history` s'appuie sur cette valeur gelée quand l'élément n'est plus
   retrouvable dans `state` (purgé), au lieu de considérer l'entrée visible par
   défaut. Limite résiduelle assumée, non corrigible rétroactivement : les entrées
   déjà écrites avant cette version n'ont pas de `categoryId` gelé et restent
   filtrées comme avant (visibles) pour un élément déjà purgé à cette date — seules
   les purges **postérieures** à v8.18 sont protégées. Voir `AUDIT-STABILITE-1.0.md`
   (point 2.1) et l'historique §6 point 20.
8. ~~**Raccordement à la suite OSM**~~ — **fait, chantier 6 soldé (4 outils sur 4** :
   OSM-ITAM, OSM-INCIDENT, OSM-GRC, OSM-BDC ; voir `CLAUDE.md` de la suite**)** :
   corrigé au passage, cette entrée l'annonçait encore comme un chantier futur. Widgets
   OSM-DASHBOARD câblés via `GET /api/osm-summary` (v8.15, entrée §6 point 17). L'API
   de lecture à jeton pour des procédures liées depuis OSM-INCIDENT/OSM-GRC, évoquée
   ici comme étape suivante possible, n'a pas été redemandée depuis — reste non
   engagée, pas un oubli.
9. **Confort restant : liste soldée** (v8.12 — date de revue par article, dernier
   point restant). Historique de la liste, pour mémoire :
   **Faits depuis la rédaction de cette liste** : page des tags (v8.4, `browseTag()`
   via la recherche avancée) ; remplacement de `document.execCommand` pour le format
   HTML (v8.5, éditeur par blocs — reste vrai pour OSM-GRC, à vérifier séparément) ;
   sauvegarde automatique du brouillon et mise en forme dans les cellules de tableau
   (v8.9) ; export PDF d'une branche entière (v8.10 — l'export d'un seul article
   était déjà fait depuis la v6, la formulation d'origine de ce point était ambiguë
   sur ce qui restait réellement à faire) ; glisser-déposer des articles entre
   catégories (v8.11, différent du glisser-déposer entre blocs d'un même article,
   fait en v8.5) ; date de revue par article (v8.12, indicateur de contenu périmé
   posé explicitement par l'auteur, sur le modèle simplifié des pastilles
   d'échéance d'OSM-INCIDENT).

## 7 bis. Non-buts assumés de la 1.0 (brief « OSM-BDC 1.0 », phase 4)

Décisions délibérées de ne **pas** implémenter, pas un oubli ni un report implicite —
à ne pas réintroduire sans une décision explicite du propriétaire. Distinct du §7
ci-dessus (travaux réels, non faits, dans un ordre conseillé) : ici, rien n'est prévu.

1. **Collaboration lourde au-delà du fil de commentaires** : notifications, suivi de
   lecture, mentions (`@utilisateur`). Le fil de commentaires (v8.23, activable) couvre
   le besoin identifié — signaler, discuter, corriger. Tout le reste relèverait d'une
   éventuelle 2.0, pas d'un correctif de stabilisation.
2. **Annotations ancrées dans le texte** (façon Google Docs — sélection commentée en
   marge, liée à une plage précise du contenu) : plus complexe et plus fragile que le
   fil de commentaires par article (ancrage à maintenir à travers les modifications du
   texte, les deux formats Markdown/éditeur riche, les exports) pour un usage principal
   — une base de connaissance consultée et corrigée, pas un traitement de texte
   collaboratif en temps réel.
3. **Prévisualisation des formats bureautiques** (Word, Excel, PowerPoint) — reclassé
   depuis le §7 (v8.27) : aucune bibliothèque JS pure de rendu fiable pour ces formats
   sans dépendance lourde ni service externe. Les fichiers déposés restent
   téléchargeables, comme n'importe quel autre document de la bibliothèque.
4. **Mode hors ligne / PWA** : aucun service worker, aucun cache applicatif. L'outil
   suppose une connexion au serveur pour toute lecture comme pour toute écriture,
   cohérent avec le reste de la suite OSM (aucun autre outil n'est hors-ligne) et avec
   son modèle de contrôle d'accès évalué côté serveur à chaque requête.

Un cinquième point du brief était conditionnel, pas un non-but à proprement parler :
« recherche dans les PDF, uniquement si aucune solution JS pure n'est trouvée ». Une
solution existait (`pdf-parse`) et a été retenue dès la phase 3a (v8.20) — voir §7
point 5 (corrigé) et §3 « Recherche plein texte ».

---

## 8. Comment tester

**Conventions — `node tests/test-conventions.js`** (143 contrôles au 2026-08-18, un
avertissement non bloquant préexistant (§2.2, clé technique « export ») ; chantier 0 bis :
version réconciliée, union des six variantes qui avaient divergé) : analyse statique de
la conformité à `CONVENTIONS-SUITE-OSM.md`, sans serveur ni dépendance. Script **commun
à la suite**, identique octet pour octet dans les sept outils ; seul `osm-conventions.json`
change. À lancer en premier, c'est le plus rapide. `npm run test:all` enchaîne les quatre
suites (conventions, API, front, OIDC).

**API — `bash tests/test-api.sh`** (124 cas, serveur jetable sur un port et un dossier
temporaires ; contrainte d'environnement de développement : le serveur ne survit pas
entre deux commandes, le script démarre/teste/arrête donc en une seule exécution ;
penser à `export no_proxy=127.0.0.1` pour curl en local). Depuis la v8, le script écrit
directement un `annuaire.json` jetable (fonction `seed_compte`) au lieu de créer les
comptes par l'API, désormais retirée. Couverture :
- Auth : 302 pages / 401 API sans session, login KO/OK, CSRF absent → 403.
- **XSS (critique)** : article HTML avec script/onclick/javascript:/img onerror →
  tout retiré, lien https conservé avec `noopener` ; article **Markdown** avec HTML
  hostile inclus → rendu (h1, strong, liste, tableau, lien) assaini.
- Import Markdown : 2 fichiers → 2 brouillons, titres depuis `# titre` ou nom de
  fichier.
- Documents : dépôt (`DOC-0001`), téléchargement.
- **Contrôle d'accès (critique, ne pas supprimer)** : arborescence
  « Sécurité > PSSI » restreinte au groupe RSSI ; membre → 200 partout ;
  non-membre → contenu absent des listes (articles, catégories) et **404** sur
  l'accès direct à l'article, au document, à la pièce jointe, à l'écriture dans la
  catégorie, et historique filtré ; cycle parent/enfant → 400 ; suppression de
  catégorie non vide → 400 ; `/api/groups` hors admin → 403.
- Rôles : écriture en lecture → 403, suppression en rédacteur → 403, export hors
  admin → 403.
- **Comptes retirés (v8, cas critique)** : roster `/api/users` en lecture seule
  (rôle exposé, jamais le hachage) ; `POST/PUT/DELETE /api/users[/:username]` → 404
  (routes retirées, gestion centralisée dans OSM-ANNUAIRE).
- **Archivage de l'ancien fichier de comptes (v8)** : serveur jetable distinct amorcé
  avec un `users.json` local préexistant — renommé `users.json.pre-annuaire` au
  démarrage, jamais supprimé.
- **Durcissement (v7.2)** : CSP et en-têtes présents sur les pages, absents des
  réponses API et des fichiers, présents sur la version imprimable ; signature
  Express retirée ; `defaultPassword` vrai avec le mot de passe livré, faux après
  changement (vérifié bout en bout) ; bandeau affiché côté client.
- **Réglages et modèles (v7.1)** : titre par défaut exposé, modification réservée à
  l'admin (403 pour un rédacteur), titre repris dans la version imprimable ; six
  modèles neutres fournis, dont le document de référence (cycle de vie, rôles) adapté
  aux PSSI / PCA / PRA.
- **Modèles, recherche avancée et entretien (v7)** : trois modèles fournis au premier
  démarrage et contenu exploitable ; création, renommage, suppression, assainissement
  d'un modèle HTML, refus en lecture seule ; expression exacte, exclusion par tiret,
  plusieurs mots tous exigés, filtres statut / tag / catégorie (branche entière) /
  type, filtres seuls sans mot-clé, contrôle d'accès conservé sur la recherche et les
  facettes ; rapport d'entretien (lien mort détecté, article vide, sans tag, sans
  catégorie, catégories vides, période paramétrable, filtrage par accès, 403 en
  lecture seule, 200 pour un rédacteur).
- **Export PDF et mise en page (v6)** : version imprimable (structure, `@media print`,
  chemin de catégories, impression automatique, `?print=0`, contrôle d'accès, type
  `text/html`) ; styles de placement conservés (`width`, `margin-left:auto`,
  `border-left`, `vertical-align`) et `position` retiré.
- **Images et service de fichiers (critique, v5)** : image interne conservée avec son
  style, image externe et `src="javascript:"` retirées ; image en Markdown ; liste des
  images jointes ; en-têtes de service (`image/png` + `inline` + `nosniff`, puis
  `attachment` + `octet-stream` avec `?download=1`) ; PDF servi en `application/pdf`
  inline ; **fichier HTML et fichier SVG jamais servis en ligne** ; fiche document
  soumise au contrôle d'accès.
- **HTML malformé (critique, v3)** : `<scr<script>ipt>`, `<img onerror>`,
  `javascript:` obfusqué par entité, `onmouseover`, `<svg/onload>` → tout neutralisé,
  `<div>ok</div>` conservé. Ce cas échouait avec l'assainisseur par regex.
- **Versions** : 2 modifications → 2 versions ; la version 1 contient bien le texte
  d'origine ; restauration → contenu d'origine rétabli **et** version courante archivée
  (3 versions) ; une modification de statut seul n'ajoute **pas** de version.
- **Corbeille** : suppression → absent des listes et 404 en accès direct, présent dans
  `/api/trash` avec `deletedBy` ; `/api/trash` hors admin → 403 ; restauration → 200 ;
  purge → disparu de la corbeille ; purge d'un élément non mis en corbeille → 400 ;
  document en corbeille → téléchargement 404, puis 200 après restauration.
- **Sauvegardes** : sauvegarde créée au démarrage, sauvegarde manuelle, `/api/backups`
  hors admin → 403, nom de fichier de restauration invalide (`../users.json`) → 400,
  restauration → sauvegarde de sécurité créée et état intact.
- Anti-traversal → 404 ; export → import (sauvegarde de sécurité créée, comptes et
  restrictions conservés) ; anti-bruteforce en dernier (verrouille l'IP) : 6e
  tentative → 429, bon mot de passe refusé pendant le verrouillage.

**Purge automatique et sauvegarde au démarrage** (vérifié à la main, à rejouer après
modification de `scheduledMaintenance()`) : mettre un article à la corbeille, vieillir
son `deletedAt` dans `bdc.json`, redémarrer avec `TRASH_RETENTION_DAYS=30` → l'article
est purgé, l'action `purge_auto` apparaît dans l'audit log, et une sauvegarde est créée
dans `backups/`.

**Migration** : démarrer sur un `bdc.json` v3 (sans `templates`) → migration loguée,
trois modèles ajoutés, `meta.counterTpl` posé, `meta.version: 4`, articles intacts.
Puis sur un `bdc.json` v1 (meta.counter, meta.categories en
chaînes, articles.categorie) → migration loguée, catégories converties en entités
(orphelines créées), articles en `format: html` avec `contenuHtml`, `meta.version: 2`.
Validé à la main ; à rejouer après toute modification de `migrateFromJSON`/du schéma.

**Persistance** : validée à la main — redémarrage sur le même `OSM_DATA_DIR` : session
encore valide (cookie), articles/documents/pièces jointes retrouvés.

**Frontend — `node tests/test-front.js`** (118 cas, jsdom branché sur un vrai serveur
jetable, méthode reprise d'OSM-ITAM). Piège à connaître : le `fetch` proxifié doit être
injecté dans `beforeParse`, car l'application s'initialise dès l'analyse du document ;
et les clics simulés doivent être `cancelable: true`, sinon `preventDefault()` est
ignoré et jsdom suit les `href="#"`. Couverture : absence d'erreur JavaScript au
chargement, onglet Sommaire (totaux, arborescence, épinglés, récents), navigation
depuis le sommaire, fil d'Ariane, sommaire d'article et ancres, liens internes résolus
avec le titre actuel, liens entrants, adresse partageable, recherche plein texte
(panneau, extrait, surlignage, effacement), arborescence repliable, aperçu Markdown
(rendu et assainissement, masquage), palettes et sélecteurs de typographie.
**Piège majeur à connaître (corrigé en v6.1)** : vérifier la visibilité d'un élément
par son seul `style.display` est insuffisant — un panneau **imbriqué par erreur** dans
un panneau masqué passe le test alors qu'il est invisible dans un vrai navigateur
(jsdom ne calcule pas la mise en page). Les tests utilisent désormais `estVisible()`,
qui remonte toute la chaîne des ancêtres avec `getComputedStyle`, et un cas vérifie que
`#list-panel`, `#article-view`, `#edit-panel` et `#doc-edit-panel` sont bien **frères**.
Depuis la v5 : mode page (liste masquée, retour à la liste, adresse nettoyée), page
d'un document PDF (visionneuse intégrée, téléchargement, fil d'Ariane), page d'un
document texte affiché en clair, adresse `#DOC-0001`, téléversement d'une image avec
enregistrement automatique de l'article, insertion de la balise Markdown et image
visible dans l'aperçu, **édition dans la page** (absence de modale d'édition, boutons
Modifier en haut et en bas, formulaire affiché à la place de la liste et de la fiche,
champs pré-remplis, enregistrement puis retour sur la page, annulation, édition et
enregistrement de la fiche d'un document). Depuis la v6 : menus déroulants de la barre
d'outils (ouverture, exclusivité, fermeture au clic extérieur), mémo Markdown
(affichage, contenu, fermeture), insertions Markdown (titre, tâches, tableau),
barre contextuelle de tableau (ajout de ligne et de colonne, bascule d'en-tête),
barre contextuelle d'image (centrage, redimensionnement, déplacement), bouton d'export
PDF et URL ouverte, et depuis la v6.1 : structure en panneaux frères, parcours complet
d'ajout d'un document (formulaire réellement visible, champ fichier, nom pré-rempli,
création puis ouverture de la page) et bascule du format éditeur riche ↔ Markdown dans
les deux sens. Depuis la v7 : sélecteur de modèle (présent à la création, absent en
modification), application d'un modèle (contenu, format et description), enregistrement
de l'article issu du modèle, panneau de recherche avancée (ouverture, facettes chargées,
filtre seul sans mot-clé, réinitialisation), onglet Entretien (indicateurs, neuf
sections, ouverture directe de l'article concerné).
Limites de jsdom : impression, rendu CSS réel, rendu réel du PDF dans l'iframe et,
depuis la v8.5 (éditeur par blocs), le glisser-déposer entre blocs, le positionnement
écran réel du menu `/` et de la mini-barre de mise en forme (`position: fixed`,
coordonnées calculées à la main), et le rendu visuel des styles obtenus par
`document.execCommand` en format Markdown/aperçu — l'exécution des fonctions
(`toggleMark`, `splitBlockAtCaret`, `htmlToBlocks`...) est bien couverte, leur rendu
visuel reste à vérifier dans un navigateur.

**Frontend (vérifications manuelles complémentaires)** : rendu des onglets,
arborescence et compteurs, marqueur `[R]`, bascule éditeur riche ↔ Markdown dans la
modale d'article, rendu d'un article Markdown (titres, tableaux), import de fichiers
.md, modale document, gestion des catégories (restriction par groupes en admin),
gestion des groupes, historique, export/import.

**OIDC — `bash tests/test-oidc.sh`** (8 cas, chantier 4 option C) : à la différence des
trois suites ci-dessus, démarre **deux vrais serveurs** — un OSM-ANNUAIRE (fournisseur)
et un OSM-BDC (client, `OIDC_ISSUER` pointé sur le premier) — le round-trip OIDC complet
(autorisation, PKCE, échange de code, vérification de signature RS256 via JWKS) n'a de
sens qu'entre deux processus réels. Couverture : authentification sur l'annuaire,
redirection BDC → annuaire → BDC avec un code, échange du code et établissement de la
session locale, rôle résolu localement (pas dans le jeton), authentification locale BDC
refusée (404) tant qu'OIDC est actif, callback avec un `state` inconnu refusé (400). Les
21 cas côté fournisseur (découverte, JWKS, PKCE invalide, code rejoué, `redirect_uri`
incohérente, claim de rôle absent) sont dans `tests/test-api.sh` d'OSM-ANNUAIRE, pas ici.

**Rappel** : `node --check server.js` et l'extraction du script inline
d'`index.html` vers `node --check` détectent la majorité des régressions de syntaxe.
