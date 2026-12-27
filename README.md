# Histae Dashboard

Console d’administration, de modération et d’exploitation de Histae. Le navigateur exécute une application React
qui appelle l’API Histae en HTTP sous le préfixe `/api`. L’API vérifie les sessions et les droits, applique les
règles métier et enregistre les audits.

## Démarrage local

Le [projet](package.json) exige Node.js 22.13 ou supérieur. La [CI](.github/workflows/dashboard.yml)
utilise Node.js 24 et le [build Docker](Dockerfile) utilise Node.js 26. Installer la version de pnpm
indiquée dans `packageManager`.

```bash
npm install --global pnpm@12.11.2
pnpm install --frozen-lockfile
cp .env.example .env.development
pnpm run dev
```

Sous PowerShell, copier le fichier avec `Copy-Item .env.example .env.development`. Si un shim Corepack prend la
priorité sur pnpm, le désactiver avec `corepack disable pnpm` avant de réinstaller pnpm.

Ouvrir `http://localhost:5173`. Pour une vraie connexion, il faut une API compatible, un compte administratif
actif et un navigateur compatible WebAuthn. Vérifier la disponibilité de l’API locale avec
`curl -fsS http://localhost:8080/health/ready`. L’API doit reconnaître exactement `http://localhost:5173` comme
origine WebAuthn et `localhost` comme RP ID. Si Vite choisit un autre port parce que 5173 est occupé, libérer ce
port avant de tester la connexion.

| Variable | Usage |
| --- | --- |
| `VITE_API_URL=/api` | Préfixe HTTP utilisé par Axios dans le navigateur. Le build Docker fixe cette valeur. |
| `VITE_API_PROXY_TARGET=http://localhost:8080` | Cible du proxy Vite en développement. Le proxy transmet le préfixe `/api` à l’API. |
| `HISTAE_API_UPSTREAM` | Cible de Caddy à l’exécution du conteneur. Voir le [guide de déploiement](docs/deploiement.md). |

Les fichiers d’environnement locaux restent hors Git. Toute valeur `VITE_*` utilisée par le code client est
publique. Le [guide de sécurité](SECURITY.md#enrôlement-et-récupération) décrit l’enrôlement de la première clé
d’accès.

Si Vite tourne sur une machine distante, transférer le port 5173 par SSH et ouvrir la même adresse `localhost`
depuis le navigateur. Pour les photos signées émises par le stockage de développement, transférer aussi le port
8333 si le navigateur doit joindre `storage.histae.localhost:8333`.

```bash
ssh -L 5173:127.0.0.1:5173 -L 8333:127.0.0.1:8333 utilisateur@serveur
```

## Guides

- [Index du dashboard](docs/README.md) pour retrouver une procédure par tâche.
- [Opérations et droits](docs/administration.md) et [publication des documents légaux](docs/documents-legaux.md).
- [Enrôlement, récupération et incidents](SECURITY.md).
- [Développement](docs/developpement.md), [tests](test.md) et [déploiement](docs/deploiement.md).

Les conditions d’accès au code sont dans [LICENSE.md](LICENSE.md). Les composants tiers sont couverts par leurs
propres licences, recensées dans [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
