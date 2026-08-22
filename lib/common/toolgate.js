/**
 * Activation/désactivation d'un outil (OSM-ANNUAIRE « gère les autres »,
 * PLAN-SOCLE-SUITE-OSM.md). Drapeau doux : chaque outil vérifie un état
 * partagé à CHAQUE requête et refuse tout si désactivé. Pas de contrôle
 * Docker : OSM-ANNUAIRE est déjà le composant le plus sensible de la suite,
 * lui donner la main sur l'hôte en cas de compromission a été écarté.
 *
 * Échoue TOUJOURS ouvert : une panne (fichier illisible, absent, aucune
 * entrée pour cet outil) laisse passer la requête normalement — la décision
 * de sécurité par défaut vit chez l'appelant (estActif), jamais ici. Une
 * panne réseau/fichier ne doit jamais devenir un blocage silencieux de tout
 * un outil.
 *
 * common/ — copie de référence, voir CLAUDE.md pour la règle de recopie.
 */

'use strict';

const pageDesactive = (nomAffiche) => `<!doctype html><html lang="fr"><head><meta charset="utf-8">
<title>${nomAffiche} — Indisponible</title></head>
<body style="font-family:system-ui,sans-serif;background:#0f172a;color:#f8fafc;
display:flex;align-items:center;justify-content:center;height:100vh;margin:0">
<div style="text-align:center;max-width:420px">
<h1 style="font-size:1.3rem">${nomAffiche} est désactivé</h1>
<p style="color:#94a3b8">Cet outil a été désactivé par un administrateur de la suite.
Contactez-le pour le réactiver.</p>
</div></body></html>`;

/**
 * Construit la middleware de garde. À insérer TOUT AU DÉBUT de la chaîne
 * (avant session, CSRF, fichiers statiques) : un outil désactivé ne doit
 * servir ni page de connexion ni API — aucune dépendance à osm-theme.css ou
 * tout autre fichier statique, qui serait lui-même bloqué s'il était servi
 * après cette middleware.
 * - nomAffiche : nom pour le message ('OSM-BDC').
 * - estActif() : fournie par l'outil (relit son annuaire.json local, même
 *   fichier déjà lu pour les comptes) -> booléen. Doit renvoyer true si
 *   l'information est indisponible (échoue ouvert).
 */
function requireToolEnabled({ nomAffiche, estActif }) {
    const page = pageDesactive(nomAffiche);
    return function toolGate(req, res, next) {
        if (estActif()) return next();
        res.status(503);
        if (req.path.startsWith('/api/')) return res.json({ error: nomAffiche + ' est désactivé.' });
        res.type('html').send(page);
    };
}

module.exports = { requireToolEnabled };
