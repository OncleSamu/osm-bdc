/**
 * Suite OSM — helpers purs partagés navigateur / Node (chantier 1).
 *
 * Chargé comme script classique dans le navigateur (les fonctions deviennent
 * globales, à charger avant le script applicatif — même schéma que
 * osm-theme.css) et requérable depuis Node pour les tests. Aucune dépendance
 * au DOM ici : c'est ce qui les rend testables des deux côtés.
 *
 * Origine : osm-dashboard/public/osm-core.js (implémentation de référence).
 * Seuls `esc` et `safeUrl` sont communs à la suite ; le reste de ce fichier
 * chez OSM-DASHBOARD (widgets, kanban, calendrier...) est sa propre logique
 * métier et reste local, n'est pas recopié ici.
 *
 * common/ — copie de référence, voir CLAUDE.md pour la règle de recopie.
 */

/** Échappe toute valeur destinée à être injectée dans du HTML. */
function esc(v) {
    return String(v ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

/** N'autorise que http(s) : neutralise javascript:, data:, vbscript:… */
function safeUrl(raw, base) {
    const s = String(raw ?? '').trim();
    if (!s) return '#';
    const origin = base || (typeof window !== 'undefined' ? window.location.origin : 'http://localhost');
    try {
        const u = new URL(s, origin);
        return (u.protocol === 'http:' || u.protocol === 'https:') ? u.href : '#';
    } catch {
        return '#';
    }
}

// Export Node (tests) — inerte dans le navigateur.
if (typeof module !== 'undefined' && module.exports) {
    module.exports = { esc, safeUrl };
}
