# Gérer les documents légaux

Dans **Modération → Documents légaux**, le superadmin retrouve quatre documents qui demandent
une réponse et deux politiques informatives. Chaque fiche donne accès au texte, à son historique
et à son éditeur. Une date de publication inconnue reste vide. La date du document peut être différente.
La mention « Empreinte vérifiée » concerne le contenu archivé. Un ancien identifiant comme `v1`
reste distinct de l’édition de texte importée. Les écritures exigent une authentification récente par clé d’accès.

## Choisir une action

| Objectif | Commande | Effet pour les utilisateurs |
| --- | --- | --- |
| Relire la version publiée ou une ancienne édition | Lire ou consulter l’historique | Aucun |
| Préparer les traductions | Modifier puis enregistrer le brouillon | Le texte public reste inchangé |
| Rendre une modification visible | Vérifier et publier | Les quatre langues passent ensemble à la nouvelle édition |
| Rectifier le numéro du dossier de validation | Modifier la référence | Aucun changement de texte ou de preuve |
| Changer la règle de confirmation | Modifier le mode strict | L’API réévalue les accords selon la règle en vigueur |
| Activer une édition déjà enregistrée et encore inutilisée | Première publication ou publication depuis les archives | La version sélectionnée devient active |

Le menu **⋮ Actions avancées** des quatre documents de consentement regroupe les réglages
du document publié et, si une édition est disponible, la publication depuis les archives.

## Corriger uniquement la référence juridique

Sur la carte d’un document publié, choisir **⋮ → Modifier la référence**. Vérifier la
version affichée, saisir la référence de validation et cliquer sur **Enregistrer**.
Cette action permet aussi de compléter une référence manquante. Elle conserve le
texte, la version, la date et les consentements existants. L’ancienne référence,
la nouvelle, l’auteur et la date de correction sont enregistrés dans le journal privé.

Le dashboard envoie la version et la référence précédentes à
`PATCH /api/admin/legal/documents/review-reference`. Si l’une des deux valeurs
a changé, fermer la fenêtre et actualiser la liste avant de décider à nouveau.

## Publier une nouvelle édition

1. Choisir **Modifier** sur la fiche concernée. L'éditeur utilise
   `GET` et `PATCH /api/admin/legal/content`. Sélectionner la langue avec les onglets.
2. Préparer les quatre traductions Markdown, chacune avec un titre de niveau 1 et au
   maximum 65 536 octets. Vérifier l'aperçu et le comparer au texte publié. Un brouillon
   enregistré est privé. Toute modification demande une nouvelle validation.
3. Choisir **Vérifier et publier** pour enregistrer la révision à relire. Contrôler chaque traduction et saisir la référence
   de validation juridique. La date commune est facultative.
4. Confirmer puis choisir **Publier la version**. Le serveur calcule la version et les
   empreintes. Vérifier le lien de la nouvelle édition et la disponibilité de l'ancienne.
   Si le texte ou le brouillon a changé ailleurs, relire la version courante avant de poursuivre.

Les quatre documents de consentement suivent leur mode d'accord. Après un changement de version,
l’API compare la version acceptée à celle demandée. Les conditions et la confidentialité conditionnent
le parcours obligatoire. Les deux autorisations facultatives concernent les fonctionnalités associées.
Le mode strict impose de fournir la version et la langue lors d’un nouvel accord. Les deux politiques informatives ne créent
aucune demande de consentement. Les preuves existantes sont conservées.

Un **brouillon à reprendre** repose sur une version remplacée. Copier les modifications utiles,
supprimer le brouillon puis repartir du texte courant.

**⋮ → Publier une édition archivée** permet de choisir une édition encore inutilisée via `PATCH /api/admin/legal/documents`. Pour initialiser un document, choisir **⋮ → Première publication**. Publier les quatre documents pour ouvrir le catalogue public.
Les migrations 012 et 013 conservent les publications existantes. Vérifier les fiches avant toute première publication.

## Consulter les historiques

Ouvrir **Historique** sur une fiche pour consulter ses éditions archivées dans les quatre langues.
Pour les documents de consentement, les autres listes retracent les publications, les corrections de
références et les changements du mode strict avec leur justification. La référence d’origine figure dans les publications. Les réservations sans publication sont
exclues par le serveur. Un tiret indique une valeur inconnue. Chaque liste possède son propre bouton
**Actualiser** et sa propre pagination de 20 éléments. Si un curseur est refusé, choisir **Recharger depuis le début**
dans la liste concernée. Les références et les identifiants des auteurs restent internes.

## Modifier le mode strict

Une première publication impose la confirmation explicite de la version. Une republication conserve le mode
existant. Sur une édition publiée, choisir **⋮ → Modifier le mode strict**. Vérifier la version et les conséquences
sur les clients mobiles. Saisir un motif de 3 à 1 000 caractères sans caractère de contrôle. Pour désactiver
le mode, cocher également la confirmation distincte. Modifier le motif efface cette confirmation.

Le dashboard relit la ressource et transmet le mode et la version attendus. L’API journalise l’opération sans
republier ni convertir les preuves. Seul un retour 204 confirme le changement. En cas de conflit, examiner
le catalogue actualisé et confirmer à nouveau. Si une authentification récente est requise, utiliser la passkey
et recommencer la décision dans la nouvelle session. Aucune soumission automatique.


## Vérifier le résultat

- Relire la fiche, puis ouvrir le texte public dans chaque langue. Vérifier aussi un ancien lien versionné.
- Pour les conditions, la confidentialité, les données sensibles et la localisation, contrôler la version
  affichée dans le catalogue mobile. Les deux politiques informatives restent consultables sur le site.
- Si l’écran refuse la réponse de l’API, vérifier la [compatibilité du déploiement](deploiement.md#activer-la-publication-des-documents-légaux).
  Si seule une traduction est inaccessible, contrôler son adresse et la réponse du lecteur public.
- Après une coupure, consulter l’historique avant de confirmer à nouveau une publication.

[Retour aux opérations du dashboard](administration.md)
