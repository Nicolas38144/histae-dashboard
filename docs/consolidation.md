# Consolidation du dashboard Histae

État du 18 décembre 2026. La revue porte sur le dashboard `c30aefb` et les sources locales de l’API Rust `19632a7`. Les changements concernent uniquement le dashboard.

## 1. État des cinq défauts

| Défaut | État | Comportement livré |
| --- | --- | --- |
| DASH-01 | Partiel, contrat passif manquant | Verrou persistant, échéances locale et serveur, coordination des onglets et reprise explicite. Aucun appel périodique authentifié par défaut. |
| DASH-02 | Implémenté côté client | Masquage immédiat, conservation en mémoire des éditeurs enregistrés et double vérification de leur ressource. |
| DASH-03 | Implémenté côté client et proxy | Générations de requêtes, annulation des lectures, isolation des caches, traitement des réponses tardives et des écritures ambiguës. La garantie de bout en bout dépend du serveur. |
| DASH-04 | Partiel, contrats de lecture et de modification manquants | Interface d’historique superadmin traduite en français, anglais, espagnol et italien. Indisponibilité explicite et mode strict inconnu si les informations manquent. |
| DASH-05 | Workflow créé, exécution GitHub et Docker à confirmer | Trois contrôles indépendants. Aucun déploiement automatique. |

## 2. Corrections et fonctionnement

La limite locale de quinze minutes tient compte des interactions réelles entre onglets. Un minuteur, un événement synthétique, un retour au premier plan ou une vérification passive ne constituent pas une activité. La date d’expiration communiquée par l’API borne cette durée. Le stockage navigateur contient seulement deux nouvelles valeurs, un repère local aléatoire ou la valeur de verrouillage et un horodatage. Ces valeurs ne confèrent aucun droit. Un déverrouillage exige une cérémonie WebAuthn réussie.

La perte de visibilité, la mise en cache de la page ou une interruption réseau masquent immédiatement la racine et les portails Material UI. À la reprise, le dashboard compare le compte, la date d’authentification, le rôle et la génération locale. Le changement de l’un de ces éléments détruit les anciens formulaires. Une panne temporaire laisse le masque en place et permet de réessayer.

Les éditeurs de publication, de référence, d’identité, de modération, de signalement, d’assistance et de demandes RGPD enregistrent leurs contrôles en mémoire. Ils relisent la ressource à la reprise puis avant envoi du brouillon repris. Les contrôles portent selon le cas sur la version, les champs sensibles, le statut, le dernier message ou la ligne d’origine. Un élément introuvable dans les dix premières pages entraîne l’abandon du brouillon. Une lecture nécessitant un motif réutilise le motif initial et peut générer un nouvel audit.

Axios capture la génération au départ, annule les lectures à sa rotation et écarte les réponses obsolètes, y compris les refus 401. Le changement de session reconstruit les fournisseurs React et invalide les noms en cache. Les opérations de connexion, d’enrôlement initial et de déconnexion sont sérialisées avec Web Locks quand disponible. Les proxys Caddy et Vite suppriment les en-têtes `Set-Cookie` des réponses 401.

En cas d’écriture sans réponse fiable, le dashboard avertit l’administrateur et recharge l’écran courant. Il ne rejoue aucune mutation. Vérifier l’état observé et, si nécessaire, le journal serveur avant toute nouvelle tentative. Un abandon HTTP ne prouve pas l’annulation de l’écriture.

## 3. Fichiers concernés

| Zone | Fichiers |
| --- | --- |
| Session, transport et navigation | `src/auth/{session,useAdminSession,drafts}.ts`, `src/api/{auth,client}.ts`, `src/utils/userNames.ts`, `src/routes/AppRoutes.tsx`, `src/main.tsx`, `src/main.css` |
| Métier | `src/components/SmsSafetyPanel.tsx`, `src/pages/{ContentModeration,LegalDocuments,Reports,StoreBilling,SupportCases,UserDetails}.tsx`, `src/features/users/identity-correction-button.tsx`, `src/features/privacy-requests/rights-conversation.tsx`, `src/features/privacy-requests/use-request-action.ts` |
| Juridique et traductions | `src/api/legal-documents.ts`, `src/features/legal/LegalHistory.tsx`, `src/features/legal/history.ts`, `src/i18n/messages/{en,es,fr,it}.json` |
| Tests | `tests/{fixtures,setup}.ts`, `tests/components/{critical-actions,legal-documents,security,session,session-lifecycle}.spec.tsx`, `tests/unit/{auth,security-hygiene,session-generation,user-names-cache}.spec.ts`, `tests/e2e/{start,webauthn.spec}.ts`, `tests/deployment/{cache-policy,check-files}.mjs` |
| Production, CI et dépendances | `Caddyfile`, `vite.config.ts`, `playwright.config.ts`, `.github/workflows/dashboard.yml`, `package.json`, `pnpm-lock.yaml`, `pnpm-workspace.yaml`, `THIRD_PARTY_LICENSES.json` |
| Documentation | `SECURITY.md`, `test.md`, `docs/administration.md`, `docs/consolidation.md` |

## 4. Validation locale

Une première installation dans le magasin Windows par défaut a échoué. Les contrôles ont ensuite été exécutés dans une copie isolée du projet avec Node.js 26.15.0, pnpm 12.11.2, un magasin dédié et le mode de liaison `hoisted`. Le workflow Linux utilise Node.js 24 et le mode de liaison du projet.

| Contrôle | Résultat observé |
| --- | --- |
| `pnpm install --frozen-lockfile` | Réussi dans la copie isolée |
| `pnpm run typecheck`, `pnpm run lint` | Réussis |
| `pnpm run build` | Réussi avec avertissement Vite sur la taille de certains fichiers de plus de 500 ko |
| `pnpm test` | 233 tests réussis dans 45 fichiers sur l’installation isolée |
| `pnpm run test:webauthn` | 2 scénarios Chromium réussis, avec authentificateur virtuel et API simulée |
| `pnpm run security:audit` | Aucune vulnérabilité connue signalée après mise à jour de React Router et de follow-redirects |
| Caddy 2.11.7 | Configuration valide, 11 réponses privées ou erreurs et 8 réponses d’assets versionnés vérifiées |
| Fichiers sensibles | Analyse locale des fichiers suivis et de la sortie Vite réussie. Trois essais négatifs ont bien été rejetés. |
| Construction de l’image Docker | Tentée, exécutable Docker absent de la machine |
| `pnpm run test:e2e:real` | Scénario ignoré faute d’API locale isolée configurée |
| GitHub Actions | Syntaxe YAML lue localement. Aucune exécution sur GitHub depuis cet environnement. |

Une première exécution dans le dépôt, lancée pendant les modifications, a échoué sur la déconnexion concurrente. La suite complète a ensuite réussi deux fois dans la copie isolée. Après ajout des réponses MSW manquantes aux tests des journaux et des passkeys, les 49 tests des cinq fichiers relancés sont passés sans requête non traitée. TypeScript, ESLint et le build ont également été relancés avec succès.

Les régressions couvrent l’inactivité, le rechargement, les événements synthétiques, le retour d’onglet, le réseau, les changements de compte, de rôle et d’authentification, les modifications concurrentes, les anciens 401, l’annulation des lectures, le cache et le résultat incertain d’une mutation. L’historique vide, paginé, indisponible ou interdit et le mode strict en lecture sont testés avec des données de test. L’adaptateur passif de test permet de vérifier le cycle périodique sans prétendre qu’il existe déjà une route serveur.

## 5. GitHub Actions

Le workflow [dashboard.yml](../.github/workflows/dashboard.yml) se déclenche sur push, pull request et lancement manuel. Il limite les permissions à la lecture du contenu, épingle les actions par SHA, invalide le cache selon les manifestes et le fichier de verrouillage, limite chaque tâche à 30 minutes et annule les exécutions remplacées. Aucun secret de production, aucune publication d’image, de trace, de capture ou de rapport HTML. Seul le nom du contrôle et son état figurent dans le résumé produit par le workflow.

### Protections de branche

Sur la branche principale, exiger une pull request et la réussite des trois contrôles suivants après leur première exécution. Sélectionner la source GitHub Actions dans la règle de protection. Faire relire les changements de workflow, de proxy et de sécurité.

- **Dashboard / quality** couvre installation gelée, TypeScript, ESLint, build, fichiers publiables, Vitest et audit de production.
- **Dashboard / webauthn** couvre Chromium et l’authentificateur virtuel.
- **Dashboard / production** construit l’image, valide Caddy sans réseau, inspecte le contenu de `/srv` et utilise le binaire Caddy de l’image pour les tests locaux de cache et d’en-têtes.

Les trois tâches inspectent les fichiers suivis. Le contrôle par motifs est préventif et ne garantit pas la détection de tout secret. Activer également la protection des envois et la détection de secrets GitHub si disponibles.

### Parcours séparé avec API réelle

Démarrer une API de recette et ses services avec une base jetable, des données fictives et une écoute limitée à la boucle locale. Exclure les identifiants réels, les tunnels vers une cible partagée et toute base de production. Lancer `HISTAE_REAL_API_URL=http://127.0.0.1:8080 pnpm run test:e2e:real` depuis cette machine isolée et vérifier qu’un test a été exécuté. Détruire l’environnement de recette après le test. Le scénario vérifie la disponibilité et deux refus anonymes. Les parcours authentifiés demandent encore une recette distincte.

## 6. Dépendances et consigne pour Codex côté API

Dans le dépôt API, partir du comportement réel de `src/identity/admin/http.rs`, `src/identity/admin/pg.rs`, `src/profiles/publication.rs` et des migrations 005, 007 et 008. Conserver les routes existantes, WebAuthn, les cookies HttpOnly, l’origine contrôlée, la révocation et les audits. Documenter les contrats livrés et fournir leurs tests d’intégration.

1. Fournir une lecture administrative passive. Le garde actuel de `GET /api/admin/auth/session` actualise `last_seen_at` et `idle_expires_at`. La nouvelle lecture doit contrôler l’inactivité, l’expiration absolue, le compte, le rôle et la révocation sans aucune prolongation ni modification du cookie. Exposer la date limite effective et un identifiant non secret stable de la session courante. Prouver par test que des lectures périodiques seules aboutissent à l’expiration. Raccorder ensuite `sessionChecks.passive` dans le dashboard. Vérifier les lectures automatiques SMS et facturation avant de rétablir leur actualisation périodique.
2. Éviter la suppression du cookie par un refus tardif du garde d’authentification. Définir les effets sur le cookie des réponses de connexion et déconnexion concurrentes. Vérifier les inversions d’ordre de réponse et les délais dépassés. Documenter les contrôles de concurrence, d’idempotence et de rapprochement disponibles pour les écritures sensibles.
3. Exposer au seul superadmin un historique paginé, ordonné de façon stable, distinguant réservation de version, publication et correction de référence. Transmettre uniquement les métadonnées établies, dont type, version, précédente, date du document, instant, auteur, référence et référence antérieure si connus. Préserver les valeurs inconnues et les éditions sans publication attestée. Tester les refus, les curseurs et les métadonnées absentes. Adapter la réponse réelle au modèle de présentation `legalCapabilities.history`.
4. Exposer la valeur réelle de `require_explicit` par document dans le catalogue administratif. Pour sa modification, exiger superadmin, authentification récente, contrôle de l’état attendu, justification, confirmation explicite et audit avant/après. Tester les valeurs concurrentes, les refus et les conséquences sur les preuves de consentement. Raccorder la commande dans le dashboard seulement après publication de ce contrat.

L’API examinée permet déjà la lecture et la publication sur `/api/admin/legal/documents` et la correction sur `/api/admin/legal/documents/review-reference`. Aucun appel à une route supposée n’a été ajouté.

## 7. Recette manuelle

- Tester deux onglets et deux comptes de recette, une révocation, une perte réseau, une restauration depuis le cache du navigateur et une session laissée inactive. Comparer les échéances en base.
- Vérifier avec une clé physique les origines HTTPS, les cookies sécurisés et les réponses tardives derrière le proxy réel. Vérifier en particulier qu’une réponse 401 n’efface pas la nouvelle session.
- Vérifier les dialogues d’identité, de modération et de traitement des demandes avec des ressources modifiées dans un autre onglet. Contrôler les motifs et les journaux d’accès.
- Exécuter le workflow sur GitHub, constater la réussite Docker et activer les protections de branche. Une fois l’API disponible, vérifier l’historique et le mode strict avec les deux rôles et les quatre langues.

## 8. Déploiement

Suivre le [guide de déploiement](deploiement.md). Vérifier que l’API et sa migration 008 sont en place. Construire depuis les sources validées avec `docker build --target production -t histae-dashboard:ci .`. Valider l’image et le proxy en recette. Préserver `VITE_API_URL=/api`, définir `HISTAE_API_UPSTREAM` sur le réseau privé et vérifier l’origine et le RP ID. Après autorisation, utiliser `bash reset-dashboard.sh --production` depuis `histae-scripts` sur la cible. Vérifier `/healthz` à 204, les en-têtes, le refus anonyme et WebAuthn. Conserver l’image précédente pour le retour arrière. Ne jamais publier un document réel pour tester. Aucun déploiement n’a été lancé.

## 9. Risques résiduels

Sans lecture passive, une révocation distante peut être détectée seulement à la prochaine requête ou échéance connue. L’échéance mémorisée peut aussi fermer l’écran avant une prolongation serveur non communiquée. Le contrôle local ne remplace jamais l’autorisation serveur. Les brouillons restent en mémoire dans l’arbre React masqué et disparaissent au rechargement. L’identité de session disponible repose sur le compte, l’instant d’authentification, le rôle et le repère local. Un identifiant stable retourné directement avec la session permettrait une comparaison plus forte.

Sans Web Locks, la file de connexion protège uniquement l’onglet courant. Axios ne peut pas annuler un cookie déjà appliqué par le navigateur. Les proxys couvrent les 401, mais une réponse tardive de connexion ou de déconnexion exige encore des garanties serveur. Une relecture peut précéder la fin effective d’une mutation et ne garantit pas à elle seule une exécution unique.
