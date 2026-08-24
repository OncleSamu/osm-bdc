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
> **État actuel : v8.15.** Étapes : v1 base minimale ; v2 Markdown, documents,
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
| Sauvegardes automatiques | ne contiennent pas les fichiers binaires | contournement documenté : la sauvegarde de référence est l'archive du dossier `data` complet (voir README) |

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
  GFM compris). Pas de conversion automatique entre formats à la bascule : le client
  prévient et l'utilisateur copie lui-même.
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

### Sauvegardes périodiques automatiques (v3)
`<OSM_DATA_DIR>/backups/backup-<horodatage>.json` contenant `{state, groups, history,
users}`. Déclenchement : au démarrage si la dernière sauvegarde date de plus de 24 h,
puis vérification horaire (`scheduledMaintenance()`). Rotation : `BACKUP_KEEP` fichiers
(14 par défaut). Sauvegarde manuelle et restauration depuis l'onglet Administration ;
toute restauration crée d'abord une **sauvegarde de sécurité** de l'état courant et le
nom de fichier est validé (anti-traversal).
**Limite assumée et documentée** : les fichiers binaires (pièces jointes, documents
déposés) ne sont **pas** dans la sauvegarde JSON — ils restent dans `attachments/` et
`documents/`. Une restauration seule peut donc laisser des références vers des fichiers
absents si le répertoire de données a été perdu ; la sauvegarde du répertoire complet
reste nécessaire (voir §7).

### Historique (audit log)
`history.json`, 2000 dernières entrées `{date, user, action, itemId, ref, titre,
details}`. Actions : creation, modification (avec liste des champs), suppression,
import_markdown, piece_jointe, retrait_piece_jointe, doc_ajout, doc_modification,
doc_suppression, categorie_creation/modification/suppression,
groupe_creation/modification/suppression, import, compte_creation/modification/
suppression, et depuis la v3 : mise_corbeille, restauration, purge, doc_mise_corbeille,
doc_restauration, doc_purge, purge_auto, restauration_version, sauvegarde,
restauration_sauvegarde. Le versionnage du **contenu** est assuré à part par les
révisions (voir ci-dessus) ; l'audit log ne trace que le fait qu'une modification a eu
lieu et quels champs.

### Export / import JSON (admin)
Export complet `{exportedAt, state, groups, history}`. À l'import : sauvegarde de
sécurité `bdc-avant-import-<ts>.json`, ré-assainissement et re-rendu de tous les
contenus, restrictions conservées.

---

## 4. Architecture technique

```
osm-bdc/
├── server.js              Express : auth (comptes lus depuis OSM-ANNUAIRE), sessions
│                          fichier, CSRF, categories/groupes et controle d'acces,
│                          articles (HTML/Markdown), documents, pieces jointes,
│                          historique, export/import
├── package.json           deps : express, express-session, session-file-store,
│                          marked, sanitize-html ; script "start"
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
    ├── backups/           sauvegardes automatiques backup-<horodatage>.json
    ├── sessions/          sessions persistantes (session-file-store)
    └── bdc-avant-import-<ts>.json   sauvegardes de sécurité avant import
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
| POST | /api/articles/import-markdown | redacteur+ | {files:[{name,content}], categoryId} → articles |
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
| POST | /api/import | admin | import complet (sauvegarde de sécurité avant) |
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
  "meta": { "title": "Wiki interne", "version": 4, "counterArt": 12, "counterDoc": 3, "counterTpl": 6 },
  // meta.title = titre affiche, propre a l'instance (defaut : env APP_TITLE ou OSM-BDC)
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
                      "size": 12345, "by": "...", "at": "..." }]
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
`backups/backup-<ts>.json` : `{ createdAt, reason, state, groups, history }`.
`groups.json` : `[{ "id": 1753034000009, "name": "RSSI", "members": ["rssi1"] }]`.
Les comptes ne sont plus stockés ici depuis la v8 : voir OSM-ANNUAIRE
(`annuaire.json`, champ `roles["osm-bdc"]`).
`history.json` : voir §3.

Règles : `contenuHtml` est TOUJOURS ce qui est affiché (jamais `contenu` directement,
sauf dans l'éditeur) ; il est recalculé par le serveur à chaque écriture et à l'import.
Les références `ART-` / `DOC-` ne sont jamais réutilisées.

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
   - pas de conversion automatique HTML ↔ Markdown à la bascule de format ;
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

Les décisions transverses (dépendances, emojis, accents, architecture) ne sont plus
consignées ici : elles vivent dans `CONVENTIONS-SUITE-OSM.md`, avec leur date et leur
motif. Une décision propre à OSM-BDC qui **s'écarte** d'une convention doit figurer au
§1.1 ci-dessus, pas se perdre dans cet historique.

---

## 7. Travaux restants identifiés (non faits, par ordre conseillé)

1. ~~Reporter le port 3005 dans le reste de la suite~~ — **fait** côté OSM-GRC : son
   onglet « Base de connaissance » lit désormais `OSM_BDC_URL` (variable
   d'environnement, plus d'URL codée en dur), voir `CONTEXTE-PROJET_OSM-GRC.md` v8.1.
2. **Convergence CSS complète** : `.modal`, `.badge` et `.tag`/`.tag-chip` sont restés
   locaux à OSM-BDC au chantier 2 (v8.1) — leur structure diverge trop des six autres
   outils pour converger sans vérification visuelle en navigateur. À reprendre si
   l'outil de vérification devient disponible.
2 bis. **Chantier 1 (`osm-common`), vague 1/3 seulement.** OSM-BDC et OSM-DASHBOARD
   sont migrés (v8.2) ; OSM-ITAM, OSM-INFRA, OSM-GRC (vague 2), puis OSM-INCIDENT
   (vague 3, le plus d'écarts) restent à faire — voir `PLAN-SOCLE-SUITE-OSM.md`.
   `common/audit.js` existe mais n'a pas encore de consommateur réel : OSM-BDC n'a
   qu'un historique de versions par article (concept différent, resté local), pas
   un journal d'audit append-only ; son premier consommateur réel sera un outil de
   la vague 2 (OSM-GRC en a un).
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

4. **Prévisualisation des formats bureautiques** (Word, Excel, PowerPoint) : non
   traitée, faute d'une solution sans dépendance lourde. Les fichiers restent
   téléchargeables. À réexaminer si le besoin se confirme.
5. **Recherche dans les PDF** : la recherche plein texte couvre les articles mais pas
   le texte contenu dans les documents déposés. Nécessiterait une extraction à
   l'import (bibliothèque JS pure à évaluer, pas de dépendance native).
6. **Sauvegarde des fichiers binaires** : les sauvegardes automatiques ne contiennent
   que le JSON (contenus et métadonnées). Les pièces jointes et documents déposés
   restent uniquement dans `attachments/` et `documents/`. Prévoir soit une archive
   incluant les fichiers, soit une consigne de sauvegarde du répertoire complet
   (documentée dans le README, mais non automatisée).
7. Limite connue du filtrage d'historique : les entrées d'éléments **purgés**
   ne peuvent plus être rattachées à une catégorie et restent visibles (titre
   compris) pour tous les utilisateurs authentifiés. Les éléments en corbeille, eux,
   restent correctement filtrés (ils existent encore avec leur `categoryId`).
8. **Raccordement à la suite OSM (prochain chantier annoncé par le propriétaire)** :
   commencer par les liens croisés (OSM-BDC dans l'objet `OUTILS` d'OSM-GRC, lien
   retour vers le tableau de bord dans l'en-tête d'OSM-BDC, port 3005 reporté dans
   les CONTEXTE-PROJET des autres outils). L'étape d'après — API de lecture à jeton
   pour afficher des procédures liées depuis OSM-INCIDENT ou OSM-GRC — se décidera
   à ce moment-là ; ne rien implémenter d'ici là.
8. **Confort restant : liste soldée** (v8.12 — date de revue par article, dernier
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
