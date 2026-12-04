// OSM-BDC - Schema de donnees, modeles par defaut et migrations cumulatives
// SCHEMA_VERSION = 4 est le plancher garanti de la ligne 1.x (voir §5 de
// CONTEXTE-PROJET_OSM-BDC.md). Ne jamais modifier une migration deja livree :
// toute evolution future s'ajoute comme palier SCHEMA_VERSION -> +1.

'use strict';

const SCHEMA_VERSION = 4;

// Modeles de page fournis au premier demarrage : squelettes neutres destines a
// garder une base homogene quand plusieurs personnes redigent. Modifiables et
// supprimables par les redacteurs.
function defaultTemplates() {
  return [
    {
      id: 1, nom: 'Note',
      description: 'Article court : une information, une explication, une astuce.',
      format: 'markdown',
      contenu: [
        '## En bref', '', 'Résumer en deux phrases ce qu\'il faut retenir.', '',
        '## Détail', '', 'Développer ici.', '',
        '## À retenir', '', '- Point 1', '- Point 2'
      ].join('\n')
    },
    {
      id: 2, nom: 'Procédure',
      description: 'Mode opératoire pas à pas, avec prérequis et points de contrôle.',
      format: 'markdown',
      contenu: [
        '## Objet', '', 'Décrire en une phrase ce que permet cette procédure.', '',
        '## Périmètre et prérequis', '', '- Concerne :', '- Droits nécessaires :',
        '- Outils requis :', '', '## Étapes', '',
        '| Étape | Action | Résultat attendu |', '|---|---|---|',
        '| 1 |  |  |', '| 2 |  |  |', '',
        '## Points de contrôle', '', '- [ ] Vérification 1', '- [ ] Vérification 2', '',
        '## En cas de problème', '', 'Conduite à tenir, personne à prévenir.', '',
        '## Références', '', '- Documents liés :'
      ].join('\n')
    },
    {
      id: 3, nom: 'Compte rendu de réunion',
      description: 'Participants, points abordés, décisions et actions à suivre.',
      format: 'markdown',
      contenu: [
        '## Cadre', '', '- Date :', '- Participants :', '- Objet :', '',
        '## Points abordés', '', '### Point 1', '', 'Éléments présentés et échanges.', '',
        '## Décisions', '', '| Décision | Responsable | Échéance |', '|---|---|---|',
        '|  |  |  |', '',
        '## Actions à suivre', '', '- [ ] Action 1 — responsable — échéance', '',
        '## Prochaine réunion', '', 'Date prévisionnelle :'
      ].join('\n')
    },
    {
      id: 4, nom: 'Fiche de configuration',
      description: 'Paramétrage d\'un service ou d\'un équipement, en vue d\'une reconstruction.',
      format: 'markdown',
      contenu: [
        '## Identification', '', '- Service ou équipement :', '- Version :',
        '- Responsable :', '- Criticité :', '',
        '## Architecture', '', 'Schéma ou description des flux et dépendances.', '',
        '## Paramétrage', '', '```', 'configuration à reporter ici', '```', '',
        '## Comptes et accès', '', 'Ne jamais consigner de mot de passe ici : indiquer où il est stocké.', '',
        '## Sauvegarde et restauration', '', '- Ce qui est sauvegardé :',
        '- Fréquence :', '- Procédure de restauration :', '',
        '## Journalisation et supervision', '', '- Journaux produits :', '- Alertes configurées :'
      ].join('\n')
    },
    {
      id: 5, nom: 'Document de référence (politique, plan)',
      description: 'Document normatif à cycle de vie : politique, plan, charte. Adapté à une PSSI, un PCA ou un PRA.',
      format: 'markdown',
      contenu: [
        '## Objet et portée', '', 'Ce que couvre ce document, et ce qu\'il ne couvre pas.', '',
        '## Documents de référence', '', '- Textes, normes ou documents internes applicables :', '',
        '## Rôles et responsabilités', '',
        '| Rôle | Responsabilité |', '|---|---|', '|  |  |', '',
        '## Contenu', '', '### Chapitre 1', '', 'Règles, exigences ou dispositions.', '',
        '## Mise en oeuvre', '', '- Moyens :', '- Échéances :', '',
        '## Contrôle et mesure', '', 'Comment vérifier que le document est appliqué.', '',
        '## Cycle de vie', '',
        '| Version | Date | Auteur | Nature de la modification | Validé par |',
        '|---|---|---|---|---|', '| 1.0 |  |  | Création |  |', '',
        'Périodicité de revue : à préciser (annuelle par défaut).'
      ].join('\n')
    },
    {
      id: 6, nom: 'Fiche de test ou d\'exercice',
      description: 'Trace d\'un test ou d\'un exercice : scénario, déroulé, écarts constatés, suites.',
      format: 'markdown',
      contenu: [
        '## Cadre du test', '', '- Date :', '- Type (test technique, exercice, simulation) :',
        '- Participants :', '- Objectif :', '',
        '## Scénario', '', 'Situation simulée et hypothèses retenues.', '',
        '## Déroulé', '',
        '| Heure | Événement ou action | Observation |', '|---|---|---|', '|  |  |  |', '',
        '## Résultats', '', '- Objectif atteint : oui / non / partiellement',
        '- Durée constatée :', '- Écart par rapport à la cible :', '',
        '## Écarts et points à corriger', '',
        '| Écart | Gravité | Action corrective | Responsable | Échéance |',
        '|---|---|---|---|---|', '|  |  |  |  |  |', '',
        '## Conclusion', '', 'Ce qui a fonctionné, ce qui doit être revu avant le prochain test.'
      ].join('\n')
    }
  ];
}

function migrateHistoryEntries(list) {
  (list || []).forEach(h => {
    // v1 : champ articleId, remplace par itemId (generalise a tout element).
    if (h.articleId !== undefined) { h.itemId = h.articleId; delete h.articleId; }
  });
  return list;
}

// Fonctions pures (aucun saveState/saveHistory) : meme chemin au demarrage,
// a l'import JSON (/api/import) et a la restauration (/api/backups/restore).
function migrateStateObject(s, historyList, newIdFn, logFn) {
  let fallbackId = Date.now();
  const mkId = newIdFn || (() => ++fallbackId);
  const log = logFn || ((msg) => console.log(msg));
  s.meta = s.meta || {};

  // v1 -> v2 : meta.counter + meta.categories (chaines) + articles.categorie
  // (chaine), pas de documents, pas de format, historique avec champ articleId.
  if (!s.meta.version || s.meta.version < 2) {
    log('[OSM-BDC] Migration du modèle v1 vers v2');
    const map = {};
    s.categories = (s.meta.categories || []).map(name => {
      const cat = { id: mkId(), name, parentId: null, groupIds: [] };
      map[name] = cat.id;
      return cat;
    });
    delete s.meta.categories;
    s.meta.counterArt = s.meta.counter || 0;
    delete s.meta.counter;
    s.meta.counterDoc = 0;
    s.documents = Array.isArray(s.documents) ? s.documents : [];
    (s.articles || []).forEach(a => {
      if (a.categorie && !map[a.categorie]) {
        const cat = { id: mkId(), name: a.categorie, parentId: null, groupIds: [] };
        map[a.categorie] = cat.id;
        s.categories.push(cat);
      }
      a.categoryId = a.categorie ? map[a.categorie] : null;
      delete a.categorie;
      a.format = 'html';
      a.contenuHtml = a.contenu || '';
    });
    migrateHistoryEntries(historyList);
    s.meta.version = 2;
  }

  // v2 -> v3 : corbeille (soft-delete).
  if (s.meta.version < 3) {
    log('[OSM-BDC] Migration du modèle v2 vers v3 (corbeille)');
    (s.articles || []).forEach(a => {
      if (a.deleted === undefined) { a.deleted = false; a.deletedAt = null; a.deletedBy = null; }
    });
    (s.documents || []).forEach(d => {
      if (d.deleted === undefined) { d.deleted = false; d.deletedAt = null; d.deletedBy = null; }
    });
    s.meta.version = 3;
  }

  // v3 -> v4 : modeles de page.
  if (s.meta.version < 4) {
    log('[OSM-BDC] Migration du modèle v3 vers v4 (modèles de page)');
    if (!Array.isArray(s.templates)) s.templates = defaultTemplates();
    s.meta.counterTpl = s.templates.length;
    s.meta.version = 4;
  }

  return s;
}

module.exports = {
  SCHEMA_VERSION,
  defaultTemplates,
  migrateHistoryEntries,
  migrateStateObject
};
