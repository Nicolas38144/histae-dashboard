# Historique de la consolidation du dashboard Histae

> Ces résultats décrivent la révision indiquée ci-dessous. Les écrans juridiques et leurs contrats
> ont évolué depuis. Pour une installation actuelle, suivre le [déploiement](deploiement.md),
> les [tests](../test.md) et le [guide de publication](documents-legaux.md).

Le dashboard à partir de `f1cb367` utilisait les contrats du dépôt `histae-api-rust` au commit `0ba1b42` avec la migration PostgreSQL `009_authorization.sql`. Les références côté API sont `docs/api/admin-permissions.md`, `src/identity/admin/{http,pg}.rs`, `src/profiles/{publication,pg}.rs` et la migration 009.

## 1. État des cinq défauts

| Défaut | État côté dashboard | Contrôle principal |
| --- | --- | --- |
| DASH-01 | Raccordé | Lecture passive, activité sur interaction, échéances et coordination des onglets |
| DASH-02 | Préservé et étendu au mode strict | Brouillons vérifiés en mémoire et masquage immédiat |
| DASH-03 | Préservé | Isolation par génération, annulation des lectures et rejet des réponses tardives |
| DASH-04 | Raccordé | Deux historiques superadmin et modification du mode strict dans les quatre langues |
| DASH-05 | Préservé | Workflow GitHub Actions inchangé, sans publication automatique |

## 2. Sessions et confidentialité

Le dashboard lance `GET /api/admin/auth/session` au chargement, au retour au premier plan et toutes les 60 secondes dans un onglet visible. La garde Rust effectue une consultation passive. Les vérifications ne modifient ni `last_seen_at` ni `idle_expires_at`.

Un événement authentique de pointage, de clavier, de toucher ou de défilement dans un écran actif peut déclencher `POST /api/admin/auth/session/activity` sans corps. La limite d’un envoi par minute est partagée avec les autres onglets. Web Locks évite deux réservations simultanées lorsqu’il est disponible. La tentative compte même en cas d’échec réseau. Il n’existe aucun renouvellement différé sur simple minuteur.

Le dashboard utilise `expires_at` renvoyé par le serveur, qui applique la plus proche des échéances inactive et absolue. Un renouvellement confirmé peut être communiqué en mémoire aux autres onglets par BroadcastChannel. Il ne déverrouille aucun écran et ne change pas la date d’authentification WebAuthn. Le verrou local intervient après quinze minutes sans interaction, y compris si le navigateur a suspendu les minuteurs. Un rechargement ne supprime pas le verrou.

Les seules valeurs locales propres à la coordination de session sont un repère de génération sans droit d’accès, l’heure de dernière interaction et l’heure de dernière tentative de renouvellement. Ni cookie, ni jeton, ni preuve WebAuthn, ni brouillon ne sont persistés par le dashboard.

La perte de visibilité masque immédiatement la racine et les portails Material UI. Une coupure réseau laisse le masque en place. La reprise exige une lecture valide. Pour restaurer un brouillon, le compte, le rôle, la date d’authentification, la génération et la ressource doivent correspondre. Le dashboard contrôle à nouveau la ressource avant l’envoi. Les formulaires de publication, de référence, de mode strict, d’identité, de modération, d’assistance, de signalement et de demandes RGPD utilisent ce mécanisme.

Axios associe chaque requête à la génération active. La rotation annule les lectures et invalide les réponses tardives, y compris les anciens 401. Une déconnexion ou un changement de session détruit les anciennes données privées et les caches. Le serveur ne supprime le cookie que lors d’une déconnexion réussie. Les protections complémentaires de Caddy et Vite sur les réponses 401 restent en place.

Une écriture métier au résultat incertain impose une relecture et une vérification avant toute nouvelle tentative. Le POST d’activité relève du cycle de session. Sa défaillance réseau ne déclenche pas la destruction des brouillons au titre d’une mutation métier.

## 3. Documents légaux

Le catalogue administratif exige un booléen `require_explicit` par document. Une première publication est stricte et la republication conserve le mode. Le dashboard affiche le mode et propose sa modification uniquement sur une édition publiée. Le serveur contrôle les droits de superadmin.

| Sous-route de `/api/admin/legal/documents` | Comportement |
| --- | --- |
| `GET /publications` | Publications effectives avec référence initiale. La migration 009 exclut les versions réservées sans publication. |
| `GET /review-references` | Corrections avec leur identifiant, les références précédente et nouvelle, la date et l’auteur disponibles. |
| `PATCH /explicit-mode` | Changement motivé de la politique de confirmation de version, soumis à une authentification récente. |

Les deux listes valident les réponses HTTP à l’exécution et disposent de curseurs indépendants. Chaque requête demande 20 lignes et renvoie le curseur opaque de la même liste au chargement suivant. Une valeur nulle arrête la pagination. Une erreur de curseur propose de repartir de la première page de la liste concernée. Les champs historiques facultatifs restent inconnus lorsqu’ils sont nuls.

Le formulaire contrôle le motif après suppression des espaces périphériques, de 3 à 1 000 caractères Unicode sans caractère de contrôle. Pour une désactivation, une case dédiée conditionne l’envoi de `confirm_disable: true`. La modification du motif annule cette confirmation. Le dashboard relit la ressource avant envoi et transmet la version et le mode attendus. Après un 409, il ferme le formulaire et recharge le catalogue pour une nouvelle décision. Un 401 `admin_reauthentication_required` propose la connexion par passkey. Seul un 204 entraîne une notification de réussite. Aucune soumission automatique ne suit une reconnexion.

## 4. Validation

Depuis le dépôt, installer la version de pnpm indiquée dans `package.json`, puis exécuter les contrôles suivants.

```bash
pnpm install --frozen-lockfile
pnpm run typecheck
pnpm run lint
VITE_API_URL=/api pnpm run build
pnpm test
pnpm exec playwright install chromium
VITE_API_URL=/api pnpm run test:webauthn
pnpm run security:audit
```

Vitest vérifie les contrats HTTP avec MSW, y compris les réponses tardives d’activité, les conflits de mode et les deux historiques. Playwright utilise Chromium avec une clé virtuelle, des interactions du navigateur et deux onglets. La procédure de [recette avec API isolée](#parcours-séparé-avec-api-réelle) complète ces tests.

Le 18 décembre 2026, la validation locale sur une copie de travail isolée avec les dépendances du fichier de verrouillage a donné les résultats suivants.

| Contrôle | Résultat |
| --- | --- |
| TypeScript et ESLint | Réussis |
| Build Vite | Réussi avec avertissement sur la taille de certains fichiers après minification |
| Vitest | 243 tests réussis dans 45 fichiers |
| Playwright Chromium | 3 scénarios réussis |
| Audit de production | Aucune vulnérabilité connue signalée |
| Caddy | Configuration valide et 19 contrôles de cache et d’en-têtes réussis |
| API réelle et migration 009 | Test de disponibilité ignoré faute d’API isolée configurée. Recette authentifiée à effectuer en environnement de test. |

## 5. GitHub Actions

Le workflow [dashboard.yml](../.github/workflows/dashboard.yml) se déclenche sur push, pull request et lancement manuel. Il limite les permissions à la lecture du contenu, épingle les actions par SHA, invalide le cache selon les manifestes et le fichier de verrouillage, limite chaque tâche à 30 minutes et annule les exécutions remplacées. Aucun secret de production, aucune publication d’image, de trace, de capture ou de rapport HTML. Seul le nom du contrôle et son état figurent dans le résumé produit par le workflow.

### Protections de branche

Sur la branche principale, exiger une pull request et la réussite des trois contrôles suivants après leur première exécution. Sélectionner la source GitHub Actions dans la règle de protection. Faire relire les changements de workflow, de proxy et de sécurité.

- **Dashboard / quality** couvre installation gelée, TypeScript, ESLint, build, fichiers publiables, Vitest et audit de production.
- **Dashboard / webauthn** couvre Chromium et l’authentificateur virtuel.
- **Dashboard / production** construit l’image, valide Caddy sans réseau, inspecte le contenu de `/srv` et utilise le binaire Caddy de l’image pour les tests locaux de cache et d’en-têtes.

Les trois tâches inspectent les fichiers suivis. Le contrôle par motifs est préventif et ne garantit pas la détection de tout secret. Activer également la protection des envois et la détection de secrets GitHub si disponibles.

### Parcours séparé avec API réelle

Démarrer une API de recette et ses services avec une base jetable, des données fictives et une écoute limitée à la boucle locale. Exclure les identifiants réels, les tunnels vers une cible partagée et toute base de production. Lancer `HISTAE_REAL_API_URL=http://127.0.0.1:8080 pnpm run test:e2e:real` pour la disponibilité et les deux refus anonymes. Suivre la [recette des rôles](../test.md#accès-authentifié-aux-fiches-légales) pour comparer les accès admin et superadmin, puis détruire l’environnement de recette.

## 6. Recette et déploiement

1. Déployer l’API compatible et vérifier la migration 009 dans une base de recette isolée. Ne pas activer les lectures périodiques de ce dashboard contre une API antérieure.
2. Comparer les échéances en base avant et après plusieurs GET passifs, puis après une interaction. Contrôler le plafond absolu, la révocation distante, une coupure réseau, le basculement entre onglets et la disparition des brouillons après changement de rôle.
3. Avec des données fictives, vérifier les deux historiques paginés, les droits des deux rôles et les métadonnées nulles. Activer et désactiver le mode strict, contrôler la justification dans le journal privé et provoquer un conflit dans un second onglet. Vérifier la demande de nouvelle passkey lorsque la preuve est trop ancienne.
4. Suivre le [guide de déploiement](deploiement.md) après réussite de la CI et autorisation. Vérifier l’image Docker, l’origine HTTPS, le RP ID, les cookies, les en-têtes et le proxy de même origine `/api`. Conserver l’image précédente. Ne pas publier de document réel pour un test.

## 7. Limites

Une recette avec la base migrée, des clés physiques et le proxy cible reste nécessaire. Une relecture après une mutation incertaine peut précéder la fin effective de l’écriture. Vérifier le journal avant de la répéter.

Le 29 décembre 2026, deux onglets sans Web Locks lisant le même horodatage initial ont émis deux POST
d’activité. La [coordination](../src/auth/session.ts) utilise désormais une transaction IndexedDB pour
réserver la minute avant l’envoi. Le scénario Chromium vérifie un seul POST, puis un nouvel envoi
sur interaction après le délai commun. Une réservation arrivée après une seconde est abandonnée.
Quand le navigateur refuse le stockage local, les repères ne sont plus partagés et une nouvelle
authentification est requise après rechargement. Voir les [limites de session](../SECURITY.md#clés-daccès-et-session).


## Corrections de consolidation

La dernière échéance de la session serveur peut être ancienne dans un onglet suspendu.
Le navigateur masque alors les informations et déclenche une vérification passive lorsque
l'onglet est visible. Un renouvellement reçu par BroadcastChannel pendant une lecture
passive est conservé si l'identité, le rôle et la date d'authentification correspondent.
La vérification passive ne prolonge pas l'inactivité. Un refus serveur invalide la session.
Le délai commun de quinze minutes et le marqueur de déconnexion restent appliqués.

La publication exige désormais un candidat archivé fourni par l'API. L'opérateur peut lire
les quatre URL immuables et leurs empreintes avant confirmation. Une édition historique sans
archive est signalée. Le mode strict et les références de vérification gardent leurs propres
actions et historiques.

Une correction d'identité utilise la révision opaque `identity_revision` de la fiche et
transmet `expected_identity_revision`. Une correction ou suppression sensible concurrente
peut changer cette révision. Un conflit HTTP 409 impose de relire la fiche. Une réactivation
après retrait du consentement nécessite un accord sensible courant, le contrôle du dossier par
l'administrateur, un motif et une authentification récente. L'ancienne valeur supprimée
ne peut pas être récupérée depuis ce mécanisme.
