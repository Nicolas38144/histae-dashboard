# Consignes pour histae-dashboard

Ces consignes couvrent la console d’administration React, TypeScript, Vite et MUI. Exécuter les commandes depuis la racine.
Consulter les guides de [développement](docs/developpement.md), d’[administration](docs/administration.md) et de [sécurité](SECURITY.md).

## Démarrer

- Utiliser Node.js 24 comme dans la [CI](.github/workflows/dashboard.yml) et pnpm 12.11.2 selon [package.json](package.json). Le minimum déclaré est Node.js 22.13 et le build Docker utilise Node.js 26.
- Lancer `pnpm install --frozen-lockfile`. Si `.env.development` manque, le créer à partir de `.env.example`. Conserver les réglages locaux hors Git. Les variables `VITE_*` exposées au client sont publiques.
- Lancer `pnpm run dev` puis ouvrir `http://localhost:5173`. Garder `VITE_API_URL=/api` et orienter `VITE_API_PROXY_TARGET` vers l’API de développement. Pour WebAuthn, vérifier l’origine exacte, port inclus, et le RP ID `localhost` côté API.

## Modifier un écran

- Partir de [AppRoutes.tsx](src/routes/AppRoutes.tsx) et de [la navigation](src/navigation/). Aligner accès direct, menu et actions visibles sur le rôle. Vérifier les autorisations dans `docs/api/admin-permissions.md` du dépôt API. Le serveur décide de chaque accès.
- Garder les écrans dans `src/pages/`, le code métier dans `src/features/`, les composants et hooks partagés dans `src/components/` et `src/hooks/`. Centraliser les appels et types HTTP dans `src/api/`. Traiter les curseurs comme opaques et dédupliquer les lignes par identifiant.
- Utiliser `t()`, `useLocale()`, les [quatre catalogues](src/i18n/messages/) et [les formats communs](src/utils/format.ts). Traduire les codes connus. Préserver les données saisies et ignorer les réponses d’une ancienne langue.

## Sessions et opérations sensibles

- Conserver le cookie HttpOnly et le [client Axios partagé](src/api/client.ts). Garder les jetons, données privées et brouillons hors des stockages persistants, des journaux et des jeux de test.
- Préserver [la gestion de session](src/auth/useAdminSession.ts) pendant le chargement différé des pages. Distinguer vérification passive et activité humaine. Masquer les données et dialogues en arrière-plan, contrôler la session avant reprise et ignorer les réponses d’une ancienne génération.
- Après une écriture dont le résultat est incertain, relire la ressource et vérifier le journal avant toute nouvelle tentative. Éviter tout rejeu automatique. Traiter les conflits de révision et les demandes de réauthentification.
- Pour les [documents légaux](docs/documents-legaux.md), réserver l’éditeur au superadmin. Séparer sauvegarde du brouillon, revue des quatre langues, confirmation de publication et correction de référence.

## Vérifier

- Exécuter `pnpm run validate` pour TypeScript, ESLint, build et Vitest. Cibler une suite avec `pnpm run test:unit tests/components/session.spec.tsx`. Utiliser des données fictives et des réponses MSW explicites.
- Pour une page, vérifier rôle autorisé, rôle restreint, URL directe, liste vide, refus, erreur de format et navigation clavier. Pour les profils, comparer [tests-contract.json](tests-contract.json) aux exemples de l’API et de l’app.
- Pour WebAuthn ou la session, installer Chromium si nécessaire avec `pnpm exec playwright install chromium`, puis lancer `pnpm run test:webauthn`. Le serveur est simulé. Le [guide des tests](test.md) détaille les essais sur API isolée et les contrôles Caddy.

## Fin de tâche

- Si les commandes, les contrats ou les parcours changent, actualiser les guides concernés et la [feuille de route](ROADMAP.md). Dater les validations et préciser leur environnement.
- Résumer les modifications, les vérifications effectuées et les limites restantes. Terminer chaque réponse par une proposition de message de commit en anglais pour chaque projet concerné.
