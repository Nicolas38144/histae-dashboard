# Déployer et exploiter le dashboard

Le [Dockerfile](../Dockerfile) construit `dist/` avec Node.js 26 et le sert avec Caddy 2.11.9, dont l’image est
épinglée par digest. Le build fixe `VITE_API_URL=/api`, n’inclut pas les fichiers `.env` locaux et ne produit
pas de source maps. Pour examiner le build hors conteneur, utiliser `pnpm run build` puis
`pnpm exec vite preview --host 127.0.0.1`.

## Activer la publication des documents légaux

1. Déployer l’API avec les migrations jusqu’à `013_legal_dashboard.sql`. Pour une base 011, suivre
   d’abord `docs/database/legal-content-012.md` dans le dépôt API. Conserver les versions déjà publiées.
2. Vérifier que le site et son proxy servent les textes courants et les liens versionnés dans les quatre
   langues. La lecture anonyme utilise `/api/public/legal` sur le domaine du site.
3. Déployer le dashboard. Le build utilise le préfixe habituel `/api`. Aucun réglage Vite supplémentaire.
4. Avec une session superadmin, vérifier `GET /api/admin/legal/documents`. La réponse doit contenir
   quatre entrées dans `documents` et six dans `overview`. Une API limitée à la migration 012 ne suffit
   pas pour cette interface.
5. Ouvrir l’historique d’une fiche. Sous `/api/admin/legal/documents/history`, la requête GET fournit
   `slug` et `section`. Toutes les fiches ont des éditions. Seuls les documents de consentement
   ont aussi les sections `publications`, `references` et `modes`.

En production, limiter ce contrôle à la lecture. En recette, vérifier l’enregistrement d’un brouillon
(`GET` et `PATCH /api/admin/legal/content`), sa publication et la lecture de l’ancienne édition.
Contrôler les écritures `PATCH` sous `/api/admin/legal/documents`, à la racine pour une édition
archivée et sur `/review-reference` et `/explicit-mode` pour les réglages. Vérifier le refus sans
authentification récente et les effets sur le mobile avec le [guide de publication](documents-legaux.md).

## Prérequis de la cible

La pile de production sert `https://dashboard.histae.com` par Cloudflare Tunnel. Le nom doit résoudre vers le
tunnel, et l’entrée du tunnel doit envoyer ce nom au proxy edge sur `http://reverse-proxy:80`. Ce proxy route
l’hôte du dashboard vers `dashboard:80` sur le réseau Docker privé. Le conteneur du dashboard n’a pas de port
publié sur l’hôte.

Le [Caddyfile](../Caddyfile) du dashboard relaie `/api/*` vers `HISTAE_API_UPSTREAM`, avec le préfixe, la chaîne
de requête, le corps, l’origine et les cookies. Réserver `/api` à l’intégration HTTP de la console. L’image
utilise `http://api:8080` par défaut. La pile de production fournit `http://histae-api-production:8080`, un
alias DNS interne joignable depuis le dashboard. L’API doit être prête avant la mise en service et compatible
avec les appels décrits dans le [guide d’administration](administration.md). Configurer son origine WebAuthn sur
`https://dashboard.histae.com` et son RP ID sur `dashboard.histae.com`.

Le Caddy du dashboard reconnaît le proxy edge uniquement à `172.30.0.4`. Cette adresse est déclarée dans la
configuration du réseau edge. Caddy utilise cette relation pour traiter l’IP cliente et le protocole HTTPS
transmis. Le runtime de la pile fonctionne sous UID/GID 1000 avec racine en lecture seule, un `/tmp` temporaire
et la capacité `NET_BIND_SERVICE` pour le port 80. L’administration, HTTPS automatique et la persistance de la
configuration de Caddy sont désactivés dans le conteneur.

## Mettre à jour le service

Sur un serveur où le tunnel, le proxy et l’API sont déjà configurés, utiliser le script de déploiement ciblé. Il
attend Bash, Python 3, Docker Engine 25 ou supérieur, Docker Compose 2.24.4 ou supérieur et un accès Docker. Le
dossier parent commun des projets peut être défini par `HISTAE_ROOT`. La configuration utilisée est celle de
`histae-reverse-proxy/docker-compose.yml`, avec son `.env` ou celui désigné par `HISTAE_PROXY_ENV_FILE`.

Depuis le dossier `histae-scripts` de la cible, lancer la mise à jour après avoir placé les sources à livrer dans
le contexte de build du service.

```bash
bash reset-dashboard.sh --production
```

Le script construit et valide l’image, puis attend le démarrage du service `dashboard`. `--full` force sa
recréation. `--check` valide la configuration sans reconstruire ni redémarrer, à partir de l’image déjà
disponible localement. Le contrôle `/healthz` dans le conteneur doit retourner 204. Il vérifie Caddy et doit
être complété par un appel à l’API.

Avant une mise à jour, conserver une référence locale vers l’image du dashboard actuellement validée. Pour un
retour arrière, rétablir l’image retenue sous le tag du service Compose (`histae-dashboard:production`), puis
relancer le service sans reconstruire. Exécuter la commande depuis le dossier Compose du proxy en reprenant
le fichier d’environnement de la cible.

```bash
docker compose --env-file .env up -d --no-deps --no-build --force-recreate --wait dashboard
```

Vérifier que l’image restaurée accepte le contrat de l’API en service. Les opérations du dashboard n’exigent pas
de réinitialiser une base de données ou de supprimer des volumes.

## Cache, en-têtes et journaux

Caddy renvoie `index.html` pour les routes de l’interface. Les fichiers absents, les sources et les fichiers
privés renvoient 404. Les erreurs API conservent leur statut et restent en dehors du repli React.

Le HTML, les erreurs et toutes les réponses sous `/api/*` portent `Cache-Control: no-store`. Caddy retire les
directives de cache fournies par l’API, y compris les directives CDN. Seules les réponses GET ou HEAD 200, 206
et 304 des fichiers JS et CSS versionnés sous `/assets/` reçoivent `public, max-age=31536000, immutable`. La clé
de cache change avec le nom du fichier. Le CDN doit respecter cette politique pour les réponses administratives.

Le [Caddyfile](../Caddyfile) définit la CSP, notamment `script-src 'self'`, `connect-src 'self'`,
`form-action 'self'` et `frame-ancestors 'none'`. Les images peuvent provenir d’une URL HTTPS signée. Le serveur
fixe aussi `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer` et
désactive la caméra, le micro et la géolocalisation via `Permissions-Policy`. HSTS est ajouté pour une requête
HTTPS reconnue, notamment via l’indication du proxy approuvé.

Les journaux d’accès JSON contiennent le statut, la durée, la méthode normalisée, la catégorie de route et, si
l’API l’a fourni, un `X-Request-Id` au format UUID v4. L’URL brute, les paramètres, les IP, les cookies, les
en-têtes et les identifiants utilisateur sont exclus. `/healthz` n’est pas journalisé par Caddy. La pile Compose
conserve au plus cinq fichiers de 10 Mo par conteneur. [caddy-common.caddy](../caddy-common.caddy) fixe
également la limite du corps HTTP à 1 Mio.

## Supervision

L’écran **Supervision** ouvre `/monitoring/grafana/`, `/monitoring/prometheus/` et `/monitoring/alertmanager/`
sur l’origine du dashboard. Ces chemins relèvent du proxy edge et demandent des services de supervision
joignables depuis ce proxy. Vite seul ne les sert pas.

Pour chaque requête, le proxy consulte `/api/admin/auth/monitoring` avec la session existante. L’API autorise
uniquement les superadmins actifs et contrôle l’origine des mutations. Les services de supervision sont joints
sur le réseau interne sans relayer le cookie administratif. `HISTAE_MONITORING_ENABLED=false` sur le proxy rend
ces chemins indisponibles.

## Maintenance planifiée

Sur les hôtes qui utilisent les unités systemd livrées avec les scripts Histae, `histae-maintenance.timer`
lance une passe de maintenance toutes les cinq minutes. `histae-phone-blocklist.timer` actualise chaque jour
les observations des numéros publics. Si la **Vue d’ensemble** signale un traitement en retard ou si la page
**SMS Sweego** affiche une source en échec, vérifier l’état des unités et leurs derniers journaux sur l’hôte.

```bash
systemctl list-timers --all histae-maintenance.timer histae-phone-blocklist.timer
sudo journalctl -u histae-maintenance.service -u histae-phone-blocklist.service -n 50 --no-pager
```

Les unités lisent `HISTAE_ROOT` et `HISTAE_DEPLOYMENT_MODE` dans `/etc/histae/maintenance.env`. Vérifier ces
valeurs avant de relancer une unité sur demande. Le dashboard relit les états publiés par l’API après exécution.

## Contrôles sur la cible

Après déploiement ou retour arrière, vérifier le démarrage du conteneur, la résolution DNS et le certificat du
dashboard. Une requête anonyme vers la session doit retourner 401 avec `Cache-Control: no-store`, et `/login`
doit servir le HTML.

```bash
dashboard_origin=https://dashboard.histae.com
curl -fsSI "$dashboard_origin/login"
curl -sS -D - -o /dev/null "$dashboard_origin/api/admin/auth/session"
```

Se connecter avec une clé autorisée depuis cette origine, vérifier les attributs du cookie et ouvrir la Vue
d’ensemble. Effectuer un contrôle de rôle avec des comptes habilités à cet usage. Si la supervision est
déployée, vérifier le refus pour un admin et l’accès pour un superadmin. Sur les réponses hébergées, contrôler
les en-têtes d’une page, d’un fichier versionné et d’une erreur.

| Symptôme | Vérification à effectuer |
| --- | --- |
| Le nom est introuvable | Vérifier le DNS et le nom déclaré dans le tunnel avant le conteneur. |
| Le HTML est disponible, mais la route de session renvoie 404 ou du HTML | Vérifier le routage edge, `HISTAE_API_UPSTREAM`, la conservation de `/api` et les routes d’authentification de l’API. |
| Le HTML est disponible, mais l’API renvoie 502 | Vérifier la résolution de l’alias API, la connectivité du réseau Docker et la disponibilité du service. |
| La clé d’accès échoue après redéploiement | Examiner les requêtes `POST …/login/options` et `POST …/login/verify`, puis comparer l’origine et le RP ID. Une navigation directe vers `verify` fait un GET et ne teste pas la connexion. |
| Une réponse authentifiée présente des traces de cache partagé | Vérifier les règles du CDN sur `/api/*` et les en-têtes réellement transmis. |

Pour valider la politique de cache hors hébergement, utiliser le
[test Caddy local](../test.md#politique-de-cache-caddy).
