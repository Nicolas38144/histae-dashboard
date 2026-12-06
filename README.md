# Histae Dashboard

Console d’administration, de modération et d’exploitation de Histae. Le navigateur exécute une application React
qui appelle l’API Histae en HTTP sous le préfixe `/api`. L’API vérifie les sessions et les droits, applique les
règles métier et enregistre les audits.

## Démarrage local

Installer Node.js 22.13 ou supérieur et la version de pnpm indiquée dans [package.json](package.json). Le build
Docker utilise Node.js 24.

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

## Organisation du code

Les routes chargent les pages à la demande. `AppShell` gère la mise en page et la mémoire de navigation de la
session. Le menu regroupe les écrans par activité et propose une recherche avec Ctrl/Cmd+K.

| Emplacement | Responsabilité |
| --- | --- |
| `src/routes/`, `src/navigation/` | Routage, accès à la session et visibilité du menu selon le rôle. |
| `src/pages/`, `src/features/` | Écrans, formulaires, validations et traitements propres à chaque domaine. |
| `src/components/`, `src/hooks/`, `src/utils/` | Composants partagés, chargements, pagination, formatage et export. |
| `src/api/`, `src/auth/` | Client HTTP, types consommés, validation de certaines réponses, WebAuthn et cycle de vie de la session. |
| `src/i18n/` | Catalogues d’interface, formatage par langue et libellés des codes métier. |

Les pages coordonnent les chargements et les mutations. Les hooks ignorent les réponses obsolètes et
dédupliquent les pages par identifiant. Les filtres et positions des listes sont gardés en mémoire pendant la
session affichée. Un rechargement complet repart de la première page.

## Contrat HTTP et erreurs

Le client [Axios](src/api/client.ts) transmet les cookies et `Accept-Language`, avec un délai de 15 secondes.
Les réponses paginées utilisent généralement `next_cursor`, opaque pour le dashboard. Le blocage téléphonique
utilise une pagination par décalage. Les types et appels de [src/api/](src/api/) délimitent le contrat consommé.
Le [guide d’administration](docs/administration.md) en précise les champs et opérations sensibles.

L’API expose ses erreurs sous la forme `{ error: { code, message } }`. Le client traduit les codes connus. Pour
les autres, il affiche le code ou le statut HTTP sans reprendre le message brut de l’API. Une réponse manquante
produit une erreur réseau. Une réponse incompatible peut aussi provoquer une erreur locale, notamment pour le
catalogue, les compteurs d’offres, la protection SMS ou les rapports financiers.

| Situation | Suite dans le dashboard |
| --- | --- |
| `admin_session_invalid` sur un appel protégé | L’interface verrouille la session. Se reconnecter avec une clé d’accès. |
| `admin_reauthentication_required` | Refaire la connexion WebAuthn avant de revenir à l’action. |
| `invalid_admin_request_origin` | Comparer l’origine réellement ouverte avec celle configurée sur l’API. |
| Version devenue obsolète ou transition refusée | Actualiser la ressource et vérifier son état avant de décider à nouveau. |
| Réponse perdue après une mutation | Relire l’état avant tout nouvel envoi. Le client ne rejoue pas automatiquement les mutations. |

## Langues

L’interface est disponible en français, anglais, espagnol et italien. Un changement de langue retraduit
l’affichage et relance les lectures concernées. Les réponses de l’ancienne langue sont ignorées et les saisies
en cours sont conservées.

Les textes d’interface utilisent `t()` et les quatre catalogues [src/i18n/messages/](src/i18n/messages/). Une
nouvelle clé conserve les mêmes paramètres dans chaque langue. Les composants qui traduisent ou formatent
s’abonnent à la langue avec `useLocale()`. Les dates, nombres et devises passent par
[utils/format.ts](src/utils/format.ts) et les erreurs locales utilisent `LocalizedError`. Les contenus saisis,
codes API et colonnes CSV gardent leur forme d’origine.

## Guides

- [Administrer le dashboard](docs/administration.md) couvre les usages, restrictions et contrats par écran.
- [Sécurité](SECURITY.md) décrit les clés d’accès, la session, les données sensibles et la conduite à tenir en
  cas d’incident.
- [Déploiement](docs/deploiement.md) couvre l’image, le routage, la supervision et les contrôles sur la cible.
- [Tests](test.md) décrit les commandes locales et leurs limites.

Les conditions d’accès au code sont dans [LICENSE.md](LICENSE.md). Les composants tiers sont couverts par leurs
propres licences, recensées dans [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
