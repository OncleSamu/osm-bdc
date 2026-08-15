# OSM-BDC — Base de connaissance

Base de connaissance de la suite OSM : articles rédigés dans l'application (éditeur riche
ou **Markdown**, au choix par article), import de fichiers Markdown, **bibliothèque
documentaire** (PDF et autres), le tout rangé dans une **arborescence de catégories et
sous-catégories** dont l'accès peut être **restreint à des groupes d'utilisateurs**
(exemple : la branche « Sécurité > PSSI » réservée au groupe « RSSI »).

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
  fichier), rangé dans la catégorie sélectionnée.
- **Images dans les articles** : téléversez une image (bouton, glisser-déposer ou
  simple collage dans l'éditeur), elle est rattachée à l'article comme pièce jointe et
  insérée dans le texte. Indispensable pour rédiger de vraies procédures illustrées.
  Un clic sur une image de l'article l'ouvre en taille réelle. Seules les images
  **hébergées par l'outil** sont acceptées : aucune image externe n'est chargée.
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
  Ne couvre pas le texte à l'intérieur des fichiers PDF déposés.
- **Rapport d'entretien** : un onglet dédié signale ce qui se dégrade avec le temps —
  liens internes morts, articles publiés non relus depuis la période choisie, brouillons
  oubliés, articles quasiment vides, articles que personne ne cite, contenu sans
  catégorie ou sans tag, images jointes jamais insérées, catégories vides. Chaque ligne
  ouvre directement le contenu concerné.
- **Liens internes** : écrivez `[[ART-0007]]` (ou `[[ART-0007|autre libellé]]`) pour
  lier un autre article. Le libellé affiché est le **titre actuel** de la cible, donc
  jamais périmé ; un lien mort est signalé en rouge. Chaque fiche liste les articles
  qui la citent (« Cité par »). Bouton « Lien interne » dans l'éditeur riche.
- **Une page par article et par document** : ouvrir un contenu affiche sa propre page
  (la liste s'efface, un bouton ramène à la liste), avec fil d'Ariane, sommaire des
  titres, métadonnées, pièces jointes et liens entrants. Chaque page a son adresse
  partageable : `.../#ART-0007` pour un article, `.../#DOC-0001` pour un document.
- **Édition dans la page** : le bouton « Modifier » (en haut et en bas de chaque page)
  ouvre le formulaire à la place de la page, sans fenêtre modale — même principe pour la
  fiche d'un document. La barre Enregistrer / Annuler reste visible en bas d'écran même
  sur un long article, et quitter l'édition avec des modifications non enregistrées
  demande confirmation. Après enregistrement, on revient directement sur la page.
- **Navigation** : onglet **Sommaire** (vue d'ensemble : épinglés, arborescence complète
  avec le contenu de chaque catégorie, modifiés récemment), **sommaire automatique**
  des titres à l'intérieur d'un article, **fil d'Ariane** cliquable, arborescence des
  catégories **repliable**.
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
  si la dernière date de plus de 24 h), 14 fichiers conservés par défaut. Sauvegarde
  manuelle et restauration en un clic depuis l'onglet Administration ; toute restauration
  crée d'abord une sauvegarde de sécurité de l'état courant.
- **Export / import JSON** complet (admin), avec sauvegarde de sécurité avant import.

## Lancement

### Node.js direct (Node >= 18)

```bash
npm install
npm start          # http://localhost:3005
```

### Docker (recommandé)

**Sous Windows avec WSL** : placez le projet dans le système de fichiers Linux
(`~/osm/osm-bdc`), **jamais** sous `/mnt/c/...` ni dans un dossier synchronisé
(OneDrive, Dropbox). Les permissions Linux n'y sont pas réelles, les écritures
atomiques s'y comportent mal, et une synchronisation cloud peut corrompre la base en
cours d'écriture.

```bash
# 1. Préparer le dossier de données (une seule fois)
#    Le conteneur tourne en utilisateur non-root (uid 1000) : sans ce chown,
#    le serveur ne pourra pas écrire dans ./data.
mkdir -p data && sudo chown -R 1000:1000 data

# 2. Construire et démarrer
docker compose up -d --build

# 3. Vérifier
docker compose ps          # l'état doit passer à "healthy" au bout de ~15 s
docker compose logs -f     # journal de démarrage, Ctrl+C pour quitter
```

L'application est ensuite sur `http://localhost:3005` (ou l'adresse de la machine
hôte). Le journal attendu au premier démarrage :

```
[OSM-BDC] Compte initial cree : admin (changez le mot de passe immediatement)
[OSM-BDC] Serveur demarre sur le port 3000
[OSM-BDC] Donnees : /data
[OSM-BDC] Sauvegardes automatiques toutes les 24 h, 14 conservees
[OSM-BDC] Retention de la corbeille : 30 jours
[OSM-BDC] Sauvegarde automatique : backup-....json
```

Commandes utiles :

```bash
docker compose restart              # redémarrer
docker compose down                 # arrêter (les données restent dans ./data)
docker compose up -d --build        # reconstruire après une mise à jour du code
docker compose exec osm-bdc sh      # ouvrir un terminal dans le conteneur
```

**Si quelque chose ne va pas** :

| Symptôme | Cause probable | Correction |
|---|---|---|
| `EACCES` / `permission denied` dans les journaux | dossier `./data` non accessible à l'uid 1000 | `sudo chown -R 1000:1000 data` puis `docker compose restart` |
| `port is already allocated` | le port 3005 est déjà pris | changer `3005:3000` en `3006:3000` dans `docker-compose.yml` |
| état `unhealthy` | le serveur n'a pas démarré | `docker compose logs` pour voir l'erreur |
| page inaccessible depuis une autre machine | pare-feu de l'hôte | ouvrir le port, ou passer par un reverse proxy |
| `npm ci` échoue au build | `package-lock.json` désynchronisé | `npm install --package-lock-only` puis reconstruire |
| `permission denied ... docker.sock` | utilisateur sans accès au démon Docker | Docker Desktop : activer l'intégration WSL de la distribution. Docker dans WSL : `sudo usermod -aG docker $USER` puis rouvrir la session |
| `EACCES` persistant malgré le `chown` | projet placé sous `/mnt/c/...` (Windows/WSL) | déplacer le projet dans le système de fichiers Linux, par exemple `~/osm/osm-bdc` |

**Avant une mise en service réelle**, décommentez dans `docker-compose.yml` :
`SESSION_SECRET` (une longue chaîne aléatoire, sinon les sessions ne survivent pas à un
redémarrage), `ADMIN_PASS`, et `TRUST_PROXY=1` si vous êtes derrière un reverse proxy
HTTPS. Ces variables ne s'appliquent qu'au **premier** démarrage pour le compte initial.

### Liste de mise en service

À dérouler dans l'ordre avant d'ouvrir l'outil à d'autres personnes.

1. **Secret de session** : générez-le puis décommentez la ligne dans
   `docker-compose.yml` :
   ```bash
   openssl rand -hex 32
   ```
   Sans secret fixe, chaque redémarrage du conteneur déconnecte tout le monde.
2. **Mot de passe administrateur** : connectez-vous et changez-le immédiatement
   (Administration, section Comptes). Tant qu'il n'est pas changé, un bandeau rouge
   le rappelle à chaque connexion. La variable `ADMIN_PASS` ne sert qu'au tout
   premier démarrage, avant la création du compte.
3. **Titre de l'instance** : Administration, section Réglages (ou variable
   `APP_TITLE` au premier démarrage).
4. **Comptes et groupes** : créez les comptes nominatifs (pas de compte partagé),
   attribuez le rôle minimal nécessaire, puis créez les groupes et restreignez les
   branches sensibles.
5. **Sauvegarde côté hôte** : voir la section suivante — les sauvegardes internes ne
   couvrent pas les fichiers déposés.
6. **HTTPS** : l'outil parle HTTP ; en dehors d'un usage strictement local, placez-le
   derrière un reverse proxy TLS et activez `TRUST_PROXY=1` et `COOKIE_SECURE=1`.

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

Les sauvegardes automatiques internes (`data/backups/`, une par jour, 14 conservées)
couvrent les articles, catégories, documents (métadonnées), modèles et groupes — mais
**pas les fichiers binaires** (pièces jointes et documents déposés). La sauvegarde de
référence est donc la copie du dossier `./data` complet :

```bash
# Sauvegarde (le serveur peut rester en marche : écritures atomiques)
tar czf osm-bdc-$(date +%F).tar.gz data

# Restauration
docker compose down
rm -rf data && tar xzf osm-bdc-2026-07-21.tar.gz
sudo chown -R 1000:1000 data
docker compose up -d
```

Placez la commande de sauvegarde dans une crontab de l'hôte et copiez l'archive hors
de la machine. Testez une restauration au moins une fois : une sauvegarde jamais
restaurée n'est pas une sauvegarde.

### Mise à jour

```bash
tar czf avant-maj-$(date +%F).tar.gz data    # toujours une sauvegarde avant
docker compose up -d --build                  # reconstruit l'image et redémarre
docker compose logs -f                        # une éventuelle migration s'affiche ici
```

Les migrations de données sont automatiques et journalisées au démarrage
(`[OSM-BDC] Migration du modele vN vers vN+1`). Elles ne suppriment jamais rien.

### Sécurité : ce qui est en place

- Comptes avec mots de passe hachés en **scrypt** (module `crypto` de Node, fonction
  mémoire-dure, comparaison en temps constant, 8 caractères minimum), rôles lecture /
  rédacteur / admin, garde-fous sur le dernier administrateur. Les comptes créés avant
  la v7.3 sont migrés automatiquement à leur prochaine connexion, sans réinitialisation.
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
- En-têtes durcis sur les pages : Content-Security-Policy, X-Frame-Options,
  Referrer-Policy, Permissions-Policy ; signature du serveur retirée.
- Conteneur **non-root**, port interne non exposé directement, journal d'audit des
  2000 dernières actions, corbeille et versions d'articles, sauvegardes quotidiennes.

Ce que l'outil ne fait **pas** : HTTPS (à déléguer au reverse proxy), double facteur,
et antivirus sur les fichiers déposés — les documents sont stockés et servis tels
quels, en téléchargement forcé pour les types à risque.


Compte initial : `admin` / `ChangeMoi123!` (à changer immédiatement), personnalisable via
`ADMIN_USER` / `ADMIN_PASS` au premier démarrage.

### Variables d'environnement

| Variable | Défaut | Rôle |
|---|---|---|
| `PORT` | 3005 (3000 dans l'image Docker) | port d'écoute |
| `APP_TITLE` | `OSM-BDC` | titre affiché au premier démarrage (modifiable ensuite dans Administration) |
| `OSM_DATA_DIR` | `./data` (`/data` en Docker) | répertoire des données |
| `SESSION_SECRET` | aléatoire | secret de session (à définir en production) |
| `ADMIN_USER` / `ADMIN_PASS` | `admin` / `ChangeMoi123!` | compte initial (premier démarrage) |
| `BACKUP_KEEP` | 14 | nombre de sauvegardes automatiques conservées |
| `TRASH_RETENTION_DAYS` | 30 | jours avant purge automatique de la corbeille (0 = jamais) |
| `TRUST_PROXY` | désactivé | `1` derrière un reverse proxy (active aussi le cookie Secure) |
| `COOKIE_SECURE` | désactivé | `1` pour forcer le cookie Secure |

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
| Gérer les comptes et les groupes, export / import JSON | non | non | oui |

Les **rôles** définissent ce qu'on peut faire, les **groupes** définissent ce qu'on peut
voir : un rédacteur ne voit et ne modifie que les branches auxquelles ses groupes lui
donnent accès.

## Données et sauvegarde

Tout est dans `OSM_DATA_DIR` (jamais dans le code de l'application) :
`bdc.json` (articles, documents, catégories), `users.json`, `groups.json`,
`history.json`, `attachments/` (pièces jointes), `documents/` (bibliothèque),
`revisions/` (versions d'articles), `backups/` (sauvegardes automatiques),
`sessions/` (sessions persistantes). Une base d'une version antérieure est migrée
automatiquement au démarrage.

**Important** : les sauvegardes automatiques contiennent les contenus, métadonnées,
catégories, groupes, comptes et historique — mais **pas les fichiers binaires**
(pièces jointes et documents déposés), qui restent dans `attachments/` et `documents/`.
Pour une sauvegarde complète, copiez tout le répertoire de données.

## Tests

```bash
node tests/test-conventions.js   # 40 contrôles de conformité aux conventions de la suite
bash tests/test-api.sh    # 126 cas : auth, CSRF, XSS, Markdown, groupes, corbeille,
                          # versions, sauvegardes, liens internes, recherche, aperçu,
                          # images, service des fichiers
node tests/test-front.js  # 101 cas d'interface (jsdom : npm install avant, voir ci-dessous)
```

`jsdom` est une dépendance de développement (`devDependencies`) : elle est installée
par `npm install` mais exclue de l'image Docker (`npm install --omit=dev`), le serveur n'en
a pas besoin pour tourner. Le contrôle de conventions est une analyse statique : il ne démarre rien et ne demande
aucune dépendance. Il vérifie la conformité au document `CONVENTIONS-SUITE-OSM.md`
commun à la suite (absence d'emoji, accents, ports, variables d'environnement, socle de
sécurité, conteneurisation, intégrité du balisage). Le manifeste propre à cet outil est
`osm-conventions.json`. `npm run test:all` enchaîne les trois suites.

Les deux autres scripts démarrent leur propre serveur jetable sur un port et un répertoire
temporaires, puis s'arrêtent. En local, `export no_proxy=127.0.0.1` peut être nécessaire.
