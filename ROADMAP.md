# Feuille de route — Dashboard

Point du 28 décembre 2026 sur la révision `1b5f832`. Les éléments cochés figurent dans le dépôt. Les cases ouvertes proposent des travaux ou des vérifications pour la prochaine livraison.

## Changements récents

- [x] **27 décembre · `e4d469c`, `f7b8eea`** — Mise en cache des couches Docker en CI et réorganisation des guides de publication, de permissions et de déploiement.
- [x] **26 décembre · `9936e9e`, `6ac1ed1`** — Maintien du suivi d’activité pendant le chargement différé des routes, stabilisation des tests WebAuthn à deux onglets et corrections ESLint et React Hooks.
- [x] **20–21 décembre · `db03895`, `0ff29cc`, `c4bddcc`** — Édition et publication versionnée des quatre traductions par le superadmin. Gestion des conflits de révision lors des corrections d’identité.

## Corrections et ajouts proposés

- [ ] **Fiabiliser le renouvellement sans Web Locks.** Reproduire deux interactions simultanées dans deux onglets dépourvus de `navigator.locks`. Évaluer les doublons du POST d’activité et adapter [la coordination](src/auth/session.ts) si nécessaire. Conserver le délai commun et le renouvellement sur interaction humaine uniquement. Voir les [limites connues](docs/consolidation.md).
- [ ] **Compléter les scénarios avec stockage indisponible.** Simuler un navigateur refusant le stockage local. Après une connexion réussie puis un rechargement, vérifier que les écrans privés restent masqués jusqu’à une nouvelle authentification.
- [ ] **Étendre la recette authentifiée.** Le [test sur API locale](tests/deployment/real-api.smoke.mjs) couvre la disponibilité et les refus anonymes. Ajouter un scénario séparé sur base jetable qui compare les accès admin et superadmin aux fiches légales, par le menu et par URL directe.

## Tests à effectuer

- [ ] **Sessions** — Lancer `pnpm run validate` puis `pnpm run test:webauthn`. Ralentir le chargement d’une page protégée et vérifier le maintien du suivi d’activité. Révoquer la session dans un onglet et contrôler le masquage dans les deux, y compris si un ancien contrôle aboutit tardivement.
- [ ] **Clé physique** — Sur l’origine HTTPS de recette derrière le proxy, vérifier enrôlement, connexion, demande de réauthentification et déconnexion avec un compte dédié. Vérifier les attributs du cookie sans en consigner la valeur.
- [ ] **Publication** — Sur une base de recette migrée, relire les six [fiches légales](docs/documents-legaux.md). Ouvrir un brouillon à deux, enregistrer une révision concurrente et vérifier que l’ancienne ne peut pas écraser la nouvelle. Après confirmation sur une édition de test, vérifier les quatre langues et l’archive côté site.
- [ ] **Correction d’identité** — Simuler une modification concurrente et une réponse perdue. Vérifier le traitement de `profile_identity_conflict`, puis relire l’état et l’audit. Aucune seconde écriture ne doit partir automatiquement.
- [ ] **Déploiement** — Avec Caddy disponible, lancer `node tests/deployment/cache-policy.mjs`, puis suivre les [contrôles sur la cible](docs/deploiement.md) pour les réponses privées et les fichiers versionnés.
