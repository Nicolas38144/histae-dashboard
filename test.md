# Vérifier le dashboard

## Contrôles habituels

`pnpm run check` vérifie TypeScript, ESLint et le build de production. `pnpm test` lance `test:unit` avec
Vitest. `pnpm run validate` enchaîne les deux. `pnpm run security:audit` contrôle les dépendances de production
et utilise le registre configuré.

Vitest découvre les fichiers `*.spec.ts` et `*.spec.tsx` sous `tests/unit/` et `tests/components/`. Les
composants tournent dans jsdom avec Testing Library. MSW intercepte les appels HTTP et traite toute requête non
déclarée comme une erreur. La commande habituelle exécute les fichiers avec un seul worker. Après chaque test,
le montage React, les handlers, la langue, les stockages et le verrou de session local sont réinitialisés.

```bash
pnpm run validate
pnpm run test:unit tests/components/privacy-requests.spec.tsx
```

Les scénarios couvrent le cycle de session, les autorisations affichées, l’accès aux conversations signalées, la
rectification et la clôture des dossiers, ainsi que l’absence de rejeu des mutations après une réponse perdue.
Ils couvrent aussi la validation du catalogue, les imports financiers, les exports CSV, la pagination, les
langues et la persistance des prévisions. Les fixtures utilisent des comptes et des contenus fictifs. L’analyse
de [ui-text.spec.ts](tests/unit/ui-text.spec.ts) signale les libellés probablement non traduits dans les
sources, en complément des tests d’interface.

## Documents légaux

```bash
pnpm exec vitest run tests/components/legal-documents.spec.tsx tests/unit/shared-contract.spec.ts tests/unit/ui-text.spec.ts
pnpm exec playwright test tests/e2e/webauthn.spec.ts --grep "open legal editor"
```

Le premier contrôle couvre l’interface et ses contrats simulés. Le second vérifie la confidentialité
d’un éditeur ouvert pendant le verrouillage de session. Préparer Chromium comme indiqué ci-dessous.
Pour vérifier le contrat réellement déployé, suivre la [recette des six fiches](docs/deploiement.md#activer-la-publication-des-documents-légaux).

## Clé d’accès dans Chromium

Après une modification de la connexion ou de l’enrôlement WebAuthn, lancer le parcours Playwright dédié.

```bash
pnpm exec playwright install chromium
pnpm run test:webauthn
```

Sur Debian, `pnpm exec playwright install --with-deps chromium` installe aussi les bibliothèques nécessaires.
Playwright démarre Vite sur `http://localhost:4173` (port réglable avec `PLAYWRIGHT_PORT`) et simule l’API. Le test enregistre une clé d’accès
découvrable, la réutilise pour se connecter et vérifie que le stockage navigateur ne reçoit pas de jeton. Traces
et captures sont conservées en cas d’échec. La validation sur la cible couvre séparément le cookie réel,
l’origine HTTPS, la vérification serveur et les clés physiques.

Les scénarios vérifient aussi les accès aux six fiches selon le rôle, la reprise d’un dialogue masqué
et le refus d’écraser un brouillon modifié dans un autre onglet. Ils couvrent le chargement ralenti
d’une page protégée, le GET périodique, la révocation pendant une lecture et le rechargement avec
stockage refusé ou en lecture seule. Sans Web Locks, les deux onglets lisent le même horodatage
initial et reçoivent simultanément une frappe. Un seul POST doit partir dans la minute.

La CI ne publie ni traces ni captures. Le [workflow du dashboard](.github/workflows/dashboard.yml)
définit les trois tâches **Quality**, **WebAuthn** et **Production**. La dernière vérifie aussi l’image
et la configuration Caddy.

## Vérification de l’API locale

Utiliser une API isolée, une base jetable et des données fictives. Ne jamais relayer une API de production
via la boucle locale. Exécuter cette vérification séparément de la CI des pull requests.

```bash
HISTAE_REAL_API_URL=http://127.0.0.1:8080 pnpm run test:e2e:real
```

Sous PowerShell, définir `$env:HISTAE_REAL_API_URL = 'http://127.0.0.1:8080'` avant `pnpm run test:e2e:real`. Le
script Node.js n’accepte que les hôtes de boucle locale. Il lit `/health/ready`, attend 401 pour la session
anonyme et vérifie qu’une fiche d’UUID fictif est également refusée. Sans variable, le scénario est ignoré.

### Accès authentifié aux fiches légales

Utiliser Node.js 24 et Chromium installé par Playwright. Préparer une base locale jetable migrée avec
les six fiches et deux comptes fictifs actifs, un `admin` et un `superadmin`. Configurer l’API avec
`ADMIN_WEBAUTHN_ORIGIN=http://localhost:4173` et `ADMIN_WEBAUTHN_RP_ID=localhost`. Libérer le port 4173.

1. Vérifier la cible avec `pnpm run test:e2e:real` et conserver `HISTAE_REAL_API_URL` dans le terminal.
2. Générer un jeton temporaire distinct par compte avec `admin-bootstrap` sur l’API jetable.
   Injecter les jetons dans `HISTAE_ADMIN_BOOTSTRAP` et `HISTAE_SUPERADMIN_BOOTSTRAP` pour le processus
   de test uniquement. Éviter les fichiers, les arguments de commande, les variables `VITE_*` et les journaux.
3. Après avoir vérifié l’isolation de la base, définir `HISTAE_DISPOSABLE_DB=1` et lancer
   `pnpm run test:e2e:roles`. Ce marqueur confirme le choix de l’opérateur. Le script ne peut pas
   déterminer quelle base se trouve derrière l’API. Vérifier que les deux rôles ont été exécutés.
4. Supprimer les variables temporaires et détruire la base de test, y compris les clés virtuelles enrôlées.

Le [scénario](tests/deployment/real-roles.smoke.mjs) ouvre un contexte Chromium distinct par rôle, sans
traces ni captures. Il contrôle les attributs du cookie HTTP local, le rôle de la session, le menu, l’URL
directe et la réponse du catalogue (403 ou 200). Le superadmin ouvre l’éditeur au clavier. Chaque
parcours se termine par une déconnexion. Aucune écriture juridique n’est effectuée.

## Politique de cache Caddy

```bash
node tests/deployment/cache-policy.mjs
```

Ce contrôle distinct demande un exécutable Caddy dans le PATH, ou indiqué via `CADDY_BIN`. Il utilise le
Caddyfile du dashboard, des fichiers factices et une API simulée sur la boucle locale. Il vérifie les réponses
privées et les erreurs, le retrait des en-têtes de cache de l’API, puis les réponses GET, HEAD, 206 et 304 pour
les fichiers versionnés. Les [contrôles sur la cible](docs/deploiement.md#contrôles-sur-la-cible) valident le
comportement derrière le proxy et le tunnel.
