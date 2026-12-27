# Développer une fonctionnalité du dashboard

[Démarrer le projet](../README.md#démarrage-local) · [Vérifier le résultat](../test.md)

Avant de modifier une page, retrouver sa route et le rôle attendu dans le menu. Vérifier ensuite les
droits côté API avec le guide `docs/api/admin-permissions.md` de `histae-api-rust`. Pour une mutation,
prévoir les cas de session verrouillée, de conflit et de réponse perdue.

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

Le client [Axios](../src/api/client.ts) transmet les cookies et `Accept-Language`, avec un délai de 15 secondes.
Les réponses paginées utilisent généralement `next_cursor`, opaque pour le dashboard. Le blocage téléphonique
utilise une pagination par décalage. Les types et appels de [src/api/](../src/api/) délimitent le contrat consommé.
Le [guide d’administration](administration.md) en précise les champs et opérations sensibles.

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

Les textes d’interface utilisent `t()` et les quatre catalogues [src/i18n/messages/](../src/i18n/messages/). Une
nouvelle clé conserve les mêmes paramètres dans chaque langue. Les composants qui traduisent ou formatent
s’abonnent à la langue avec `useLocale()`. Les dates, nombres et devises passent par
[utils/format.ts](../src/utils/format.ts) et les erreurs locales utilisent `LocalizedError`. Les contenus saisis,
codes API et colonnes CSV gardent leur forme d’origine.


## Valider un changement

1. Vérifier la page avec un rôle autorisé et un rôle restreint. Tester aussi l’ouverture par URL directe.
2. Couvrir les réponses attendues avec les jeux de données de `tests/`. Inclure une liste vide, un refus
   et une réponse incompatible. Ne jamais copier de dossiers utilisateurs réels dans les tests.
3. Vérifier les quatre langues, la navigation au clavier et le verrouillage en cours de saisie.
4. Lancer `pnpm run validate`. Pour une modification de session, ajouter les [scénarios Chromium](../test.md#clé-daccès-dans-chromium).
