# Sécurité du dashboard Histae

L’API constitue la frontière d’autorisation. Le menu, les protections de route et les boutons conditionnels du
dashboard guident l’utilisation. Sur les routes administratives protégées, l’API contrôle l’identité, le rôle
et les droits sur la ressource. Le tunnel et les restrictions réseau complètent ces contrôles.

## Clés d’accès et session

La connexion utilise des clés d’accès WebAuthn découvrables avec vérification de l’utilisateur. L’origine
ouverte doit correspondre exactement à `ADMIN_WEBAUTHN_ORIGIN` dans l’API, et son hôte à `ADMIN_WEBAUTHN_RP_ID`.
L’interface propose la connexion et l’enrôlement par jeton temporaire.

La connexion et l’enrôlement se font chacun en deux requêtes POST sous `/api/admin/auth/`. La route `options`
fournit `challenge_id` et les options WebAuthn. La route `verify` reçoit ce même identifiant et la réponse du
navigateur. L’enrôlement transmet aussi le jeton et le nom de la clé. Après vérification, l’API fournit
l’identité administrative à l’interface et pose son cookie de session `HttpOnly; SameSite=Strict`. Pour une
origine HTTPS, le cookie est `__Host-histae_admin_session`, avec `Secure`, `Path=/` et sans attribut `Domain`.
En HTTP local, il s’appelle `histae_admin_session`. Le secret de session reste inaccessible à JavaScript.

L’API vérifie l’origine des mutations et peut demander une authentification récente. La fenêtre côté API est
réglable par `ADMIN_RECENT_AUTH_TTL` et vaut 10 minutes par défaut. Dans ce cas, se déconnecter et se
reconnecter avec une clé d’accès avant de reprendre l’action. Les durées d’inactivité et de validité absolue du
cookie côté API sont distinctes du verrou local.

`GET /api/admin/auth/session` est passif.
Le dashboard vérifie la session au chargement, au retour au premier plan et toutes les 60 secondes
dans un onglet visible. En cas de panne réseau, les données restent masquées jusqu’à vérification.
Le retour en ligne relance la lecture. **Reprendre la session** permet de réessayer manuellement.

Seuls les événements de saisie, de pointage, de défilement ou de toucher reconnus par le navigateur
comme authentiques, dans un onglet visible et déverrouillé, peuvent entraîner un
`POST /api/admin/auth/session/activity` sans corps. Les onglets réservent une tentative par minute avec
Web Locks ou, à défaut, une transaction IndexedDB. Si les repères sont partagés mais que les deux
mécanismes sont indisponibles, le dashboard conserve l’échéance serveur sans envoyer de POST.
Le minuteur, le focus et la reprise passive ne renouvellent rien. L’API borne `expires_at` par l’échéance
absolue. Une activité ne renouvelle pas l’ancienneté de la preuve WebAuthn.

Le verrouillage intervient après 15 minutes sans interaction ou à l’échéance annoncée par le serveur si elle
est plus proche. Un rechargement conserve le verrou. Pour déverrouiller, utiliser WebAuthn. Les onglets
partagent un repère local, l’heure de dernière activité et celle de la dernière tentative de renouvellement.
Quand le stockage local est refusé, une connexion WebAuthn permet de travailler dans le document courant.
Les repères restent en mémoire et le rechargement exige une nouvelle connexion.
BroadcastChannel transmet en mémoire les échéances confirmées entre onglets de la même session.
Un changement de session annule
les lectures, invalide les réponses tardives et vide les données en mémoire. Le proxy retire les
`Set-Cookie` des réponses 401 pour éviter qu’un refus tardif efface un cookie plus récent.

Pendant une suspension, le masque couvre aussi les dialogues. Seuls les écrans avec un éditeur enregistré
peuvent rester montés. Avant la reprise, l’identité, la date d’authentification, le rôle et la ressource doivent
correspondre. Une nouvelle lecture précède l’envoi du brouillon repris. Consulter les
[contrôles de déploiement](docs/deploiement.md#contrôles-sur-la-cible) avant mise en service.

Lors d’une déconnexion, les données privées disparaissent avant la réponse de `POST /api/admin/auth/logout`. En
cas d’échec, l’écran affiche un avertissement et permet de refaire la déconnexion. Tant que l’API n’a pas
confirmé la révocation, le cookie peut encore fonctionner.

## Enrôlement et récupération

Le compte doit déjà être actif, non banni et avoir le rôle `admin` ou `superadmin`. L’opérateur autorisé à
accéder au serveur émet le jeton avec le binaire `admin-bootstrap` dans le service API. Depuis le dossier de la
pile API, reprendre le fichier d’environnement et les fichiers Compose du service démarré. Pour la pile de
développement locale, définir `ADMIN_USER_ID` dans le terminal avec l’UUID du compte concerné puis exécuter la
commande suivante.

```bash
docker compose --env-file .env -f compose.yaml -f compose.dev.yaml \
  exec -T api /app/bin/admin-bootstrap "$ADMIN_USER_ID"
```

Pour la pile de production décrite dans le [guide de déploiement](docs/deploiement.md), utiliser les fichiers
`compose.yaml`, `compose.production.yaml` et `compose.production-observability.yaml`. Le binaire écrit le jeton
une seule fois dans la sortie de la commande. Le transmettre par un canal privé à l’administrateur concerné, qui
le saisit dans **Enregistrer la première passkey** sur l’origine cible. Le jeton est à usage unique et expire
après 15 minutes par défaut. Émettre un nouveau jeton invalide ceux précédemment émis pour ce compte.

L’écran **Sécurité** permet de nommer, ajouter et révoquer ses propres clés, de consulter l’historique de
sécurité et de révoquer ses sessions. Il est utile d’enregistrer une seconde clé sur un support distinct et de
vérifier qu’elle permet de se reconnecter. L’API refuse la révocation de la dernière clé active. En cas de
perte, utiliser la clé de secours si elle est accessible. À défaut, l’opérateur habilité peut réémettre un jeton
d’enrôlement après vérification de l’identité. Le jeton ajoute une clé et ouvre une session. Révoquer ensuite la
clé perdue ou compromise et les sessions concernées depuis **Sécurité**.

## Données sensibles

Les listes montrent les informations nécessaires au tri. Réserver les photos aux détails autorisés, qui
utilisent des URL signées de courte durée. Écarter des réponses les coordonnées précises, les clés d’objets,
les reçus d’achat bruts et les secrets de validation. Les lectures sensibles et les décisions sont auditées
côté API.
Les règles de motif et de visibilité dépendent de l’action, notamment pour les
[conversations et les demandes RGPD](docs/administration.md). Les notes internes restent dans le dossier
administratif. Les champs de réponse publique et d’échange sont destinés à la personne concernée.

`localStorage` conserve le thème (`histae_theme`), la langue (`histae_locale`) et les hypothèses numériques de
simulation avec le réglage Apple (`histae_forecast`), ainsi que trois valeurs sans pouvoir d’authentification
(`histae.session.epoch`, `histae.session.activity` et `histae.session.renewal`). Sans Web Locks, la base
IndexedDB `histae-admin-activity` conserve une seule réservation avec le repère de génération et l’heure
de tentative. Une nouvelle génération ignore la réservation précédente. Le dashboard efface les anciennes clés de session
présentes dans le stockage navigateur. Le cache de prénoms est limité à 1 000 entrées en mémoire. Un prénom
expire après cinq minutes et l’absence de prénom après 30 secondes.

Les secrets de session, jetons d’enrôlement, numéros complets, contenus de modération et rapports financiers ne
doivent pas être recopiés dans des logs, des tickets ou des fixtures. Le
[guide de déploiement](docs/deploiement.md#cache-en-têtes-et-journaux) décrit les règles de publication des
fichiers et les journaux expurgés du serveur HTTP.

## Signalement et incident

Signaler les vulnérabilités en privé aux mainteneurs. Pour un incident lié à un compte administratif,
restreindre l’accès sur la cible, révoquer les sessions et clés concernées et conserver les audits nécessaires à
l’investigation. Vérifier ensuite que les accès révoqués sont refusés et que la connexion fonctionne avec une
clé autorisée avant de rétablir l’accès.
