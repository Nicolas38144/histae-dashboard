# Feuille de route — Dashboard

Point du 29 décembre 2026 sur la base de `8db67ef`. Les cases ouvertes distinguent les vérifications qui restent à faire sur une base migrée, avec une clé physique ou sur la cible.

## Changements récents

- [x] **30 décembre 2026** — La page Supervision donne accès uniquement à Grafana et Prometheus pour le superadmin. Les quatre catalogues et le test des liens suivent cette liste. Validation locale sur une copie de travail avec Node.js 22.22.1 et pnpm 12.11.2. TypeScript, ESLint, build et 257 tests Vitest réussis.

- [x] **27 décembre · `e4d469c`, `f7b8eea`** — Mise en cache des couches Docker en CI et réorganisation des guides de publication, de permissions et de déploiement.
- [x] **26 décembre · `9936e9e`, `6ac1ed1`** — Maintien du suivi d’activité pendant le chargement différé des routes, stabilisation des tests WebAuthn à deux onglets et corrections ESLint et React Hooks.
- [x] **20–21 décembre · `db03895`, `0ff29cc`, `c4bddcc`** — Édition et publication versionnée des quatre traductions par le superadmin. Gestion des conflits de révision lors des corrections d’identité.

## Corrections et ajouts proposés

- [x] **Renouvellement sans Web Locks.** Deux frappes simultanées dans deux onglets lisant le même horodatage déclenchaient deux POST. La [réservation IndexedDB](src/auth/session.ts) limite les tentatives à une par minute sur interaction humaine. Voir les [limites](docs/consolidation.md#7-limites).
- [x] **Stockage indisponible.** Les [scénarios Chromium](tests/e2e/webauthn.spec.ts) couvrent le refus de lecture et le refus d’écriture. Après rechargement, une nouvelle authentification est exigée avant toute lecture privée.
- [x] **Recette authentifiée.** La [commande séparée](test.md#accès-authentifié-aux-fiches-légales) compare les accès admin et superadmin par le menu, par URL directe et par appel du catalogue. Le [scénario anonyme](tests/deployment/real-api.smoke.mjs) reste indépendant.

## Tests à effectuer

- [x] **Sessions en local** — Une frappe renouvelle la session pendant le chargement ralenti du module protégé. Une révocation ferme les deux onglets malgré une lecture antérieure retardée.
- [x] **Accès et publication simulés** — Menu et URL directe selon le rôle, six fiches, brouillon ouvert dans deux onglets, rejet de l’ancienne révision, revue des quatre traductions et confirmation. Le lecteur du site distingue les éditions courantes et archivées.
- [x] **Correction d’identité** — Après un conflit `profile_identity_conflict` ou une réponse perdue, les [tests MSW](tests/components/identity-correction.spec.tsx) vérifient la relecture de la fiche, la consultation du journal et l’absence de second PATCH.
- [x] **Cache en local** — `node tests/deployment/cache-policy.mjs` vérifie onze réponses privées ou en erreur et huit réponses de fichiers versionnés.
- [x] **API isolée** — Exécuter `pnpm run test:e2e:real` puis `pnpm run test:e2e:roles` sur une API Rust avec base jetable migrée et comptes fictifs.
- [x] **Clé physique** — Sur l’origine HTTPS de recette derrière le proxy, vérifier enrôlement, connexion, demande de réauthentification et déconnexion avec un compte dédié. Vérifier les attributs du cookie sans en consigner la valeur.
- [x] **Publication** — Sur une base de recette migrée, relire les six [fiches légales](docs/documents-legaux.md). Ouvrir un brouillon à deux, enregistrer une révision concurrente et vérifier que l’ancienne ne peut pas écraser la nouvelle. Après confirmation sur une édition de test, vérifier les quatre langues et l’archive côté site.
- [x] **Déploiement** — Suivre les [contrôles sur la cible](docs/deploiement.md#contrôles-sur-la-cible) pour les réponses privées et les fichiers versionnés derrière le proxy.

## Validation locale du 29 décembre 2026

Windows, Node.js 24.24.0, pnpm 12.11.2, Chromium 161 avec authentificateur virtuel et Caddy 2.11.9.

- `pnpm run validate` a réussi pour TypeScript, ESLint, le build et les 257 tests Vitest dans 46 fichiers. Vite signale un fichier principal de 887 ko après minification.
- `pnpm run test:webauthn` a réussi pour les dix scénarios Chromium avec API simulée.
- Les 19 contrôles Caddy passent. Les exemples JSON de profil du dashboard, de l’API et de l’application sont identiques.
- L’export local de `histae-site` a été lu dans Chromium avec une API publique simulée. Les 48 lectures correspondent à six fiches, quatre langues et deux éditions.
- Le script authentifié a été exercé avec un serveur HTTP fictif sur la boucle locale. Faute d’API isolée configurée, les commandes sur API réelle sont signalées comme ignorées. Aucune requête vers la production.
