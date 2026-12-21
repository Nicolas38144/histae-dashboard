# Administrer Histae

La **Vue d’ensemble** présente les compteurs d’activité, les files à traiter et la dernière exécution des
maintenances de matchs, photos, confidentialité et Outbox. Un traitement signalé en retard ou à reprendre mérite
une vérification côté service concerné. Le dashboard affiche la progression publiée par l’API.

## Accès et comptes utilisateurs

Les comptes `admin` et `superadmin` accèdent à la console avec une clé d’accès. L’API vérifie les habilitations
sur le compte cible.

| Action | Admin | Superadmin |
| --- | --- | --- |
| Consulter une fiche ou le détail d’un dossier de modération | Motif de consultation | Accès audité avec motif serveur par défaut |
| Bannir ou débannir | Comptes `user`. Motif obligatoire pour le bannissement. | Comptes `user` et `admin`, hors compte courant |
| Attribuer ou retirer le rôle `admin` | Indisponible | Promotion d’un compte `user` non banni ou retrait sur un autre compte `admin` |
| Corriger les données d’identité | Comptes `user` | Accès étendu aux comptes privilégiés. Motif obligatoire pour les deux rôles. |
| Modifier le Premium offert, importer un rapport financier, suspendre globalement les SMS ou ouvrir la supervision | Indisponible | Actions réservées au superadmin |

L’écran **Utilisateurs** recherche les comptes par prénom ou UUID exact et les filtre par statut et rôle.
`GET /api/admin/users/:id` alimente la fiche, notamment les crédits de continuation dans `continuation_quota`.
Les quantités affichées proviennent du catalogue et du dossier courant. Le bannissement révoque les sessions. Le
retrait du rôle admin conserve le compte utilisateur et retire les accès administratifs.

Dans **Premium offert par Histae**, le superadmin peut attribuer une offre sans expiration à un compte non
banni, ou retirer une offre existante. Le Premium automatique des comptes de revue est affiché en lecture seule.
La commande envoie `{ enabled: boolean }` à `PATCH /api/admin/users/:id/complimentary-premium`. Une souscription
payante encore valide continue de déterminer les droits après le retrait de l’offre.

## Documents légaux

Dans **Modération → Documents légaux**, le superadmin retrouve quatre documents qui demandent
une réponse et deux politiques informatives. Chaque fiche donne accès au texte, à son historique
et à son éditeur. Une date de publication inconnue reste vide. La date du document peut être différente.
La mention « Empreinte vérifiée » concerne le contenu archivé. Un ancien identifiant comme `v1`
reste distinct de l’édition de texte importée. Les écritures exigent une authentification récente par clé d’accès.

Le menu **⋮ Actions avancées** des quatre documents de consentement regroupe les réglages
du document publié et, si une édition est disponible, la publication depuis les archives.

### Corriger uniquement la référence juridique

Sur la carte d’un document publié, choisir **⋮ → Modifier la référence**. Vérifier la
version affichée, saisir la référence de validation et cliquer sur **Enregistrer**.
Cette action permet aussi de compléter une référence manquante. Elle conserve le
texte, la version, la date et les consentements existants. L’ancienne référence,
la nouvelle, l’auteur et la date de correction sont enregistrés dans le journal privé.

Le dashboard envoie la version et la référence précédentes à
`PATCH /api/admin/legal/documents/review-reference`. Si l’une des deux valeurs
a changé, fermer la fenêtre et actualiser la liste avant de décider à nouveau.

### Publier une nouvelle édition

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

Les quatre documents de consentement suivent leur mode d'accord. Une nouvelle édition
en mode strict peut exiger un nouvel accord. Les deux politiques informatives ne créent
aucune demande de consentement. Les preuves existantes sont conservées.

Un **brouillon à reprendre** repose sur une version remplacée. Copier les modifications utiles,
supprimer le brouillon puis repartir du texte courant.

**⋮ → Publier une édition archivée** permet de choisir une édition encore inutilisée via `PATCH /api/admin/legal/documents`. Pour initialiser un document, choisir **⋮ → Première publication**. Publier les quatre documents pour ouvrir le catalogue public.
Ne pas republier les textes à l'occasion de la migration 012.

### Consulter les historiques

Ouvrir **Historique** sur une fiche pour consulter ses éditions archivées dans les quatre langues.
Pour les documents de consentement, les autres listes retracent les publications, les corrections de
références et les changements du mode strict avec leur justification. La référence d’origine figure dans les publications. Les réservations sans publication sont
exclues par le serveur. Un tiret indique une valeur inconnue. Chaque liste possède son propre bouton
**Actualiser** et sa propre pagination de 20 éléments. Si un curseur est refusé, choisir **Recharger depuis le début**
dans la liste concernée. Les références et les identifiants des auteurs restent internes.

### Modifier le mode strict

Une première publication impose la confirmation explicite de la version. Une republication conserve le mode
existant. Sur une édition publiée, choisir **⋮ → Modifier le mode strict**. Vérifier la version et les conséquences
sur les clients mobiles. Saisir un motif de 3 à 1 000 caractères sans caractère de contrôle. Pour désactiver
le mode, cocher également la confirmation distincte. Modifier le motif efface cette confirmation.

Le dashboard relit la ressource et transmet le mode et la version attendus. L’API journalise l’opération sans
republier ni convertir les preuves. Seul un retour 204 confirme le changement. En cas de conflit, examiner
le catalogue actualisé et confirmer à nouveau. Si une authentification récente est requise, utiliser la passkey
et recommencer la décision dans la nouvelle session. Aucune soumission automatique.

## Signalements et modération

**Signalements** filtre les dossiers par statut `pending`, `reviewed` ou `dismissed`. Le sélecteur modifie le
statut via `PATCH /api/admin/reports/:id`. **Répondre et clôturer** enregistre une décision et un texte public
sur un signalement en attente via `PATCH /api/admin/reports/:id/decision`. L’écran propose la conversation
uniquement si le signalement comporte un `match_id`.

L’ouverture depuis la fiche utilisateur nécessite `can_view_messages: true` dans la liste
`GET /api/matches/:userId`. Pour les deux rôles, l’API exige un signalement conservé rattaché à ce match et à
ses participants. Un signalement de profil ou lié à un autre match ne donne pas accès. La règle est vérifiée à
chaque appel `GET /api/admin/matches/:matchId/messages`. Un match absent ou non autorisé est traité comme
introuvable. L’admin justifie l’ouverture. Les pages de messages sont présentées dans l’ordre chronologique.

**Modération** présente une file de contenus sans afficher le contenu dans la liste. Ouvrir un détail pour
examiner les éléments autorisés, y compris les photos signées et la grille de contrôle photo quand elle est
applicable. Une décision d’approbation ou de rejet transmet la version du dossier. L’admin saisit un motif de 3
à 500 caractères. Si l’API signale un conflit de version, actualiser le détail avant de décider.

**Traits** et **Questions de profil** gèrent le catalogue éditable. Le français est canonique. Les champs
anglais, espagnol et italien ont un indicateur de couverture. Vider une traduction rétablit le repli français.
L’aperçu utilise des données fictives et peut montrer les saisies avant enregistrement dans une langue distincte
de celle de l’interface.

## Demandes RGPD et assistance

**Demandes RGPD** suit les demandes d’accès, de portabilité, de rectification et d’effacement. Les anciennes
demandes de limitation ou d’opposition sont consultables en lecture seule. La colonne **Notes internes**
contient les éléments réservés au traitement administratif. La colonne **Action** propose les transitions
disponibles à partir de l’état courant. `PATCH /api/admin/data-subject-requests/:id` distingue `notes` (interne)
de `response` (publique). Un admin renseigne une note interne pour un refus et un motif de 3 à 500 caractères
pour une reprise d’effacement.

Consulter le message initial et les réponses dans **Échanges** ou **Historique des échanges**. Le fil reste
consultable après clôture, avec les réponses déjà envoyées. La saisie de nouveaux messages est limitée aux
demandes ouvertes et aux comptes encore disponibles, avant le démarrage de l’effacement. Lorsqu’un compte est
identifié comme supprimé, son nom est remplacé par **Compte supprimé** et le lien vers la fiche disparaît. Pour
ouvrir l’historique, l’API demande une authentification récente et l’admin doit justifier la consultation.

Pour une **rectification**, ouvrir **Corriger le profil** depuis la demande. Le formulaire de la fiche
enregistre le prénom, la date de naissance et le sexe via `PATCH /api/admin/users/:id/profile-identity`. Il faut
un motif de 3 à 500 caractères pour les deux rôles et une authentification récente. L’API vérifie la majorité,
les droits sur le compte et le consentement applicable. Vérifier l’enregistrement avant de revenir à la demande
et de la résoudre avec une réponse publique. La résolution et le refus d’une rectification exigent une réponse
publique même si une réponse a déjà été envoyée dans le fil. Les rectifications hors de ces trois champs se
traitent avant la clôture selon les actions effectivement disponibles.

Pour un **effacement**, la prise en charge précède **Démarrer l’effacement**, qui programme un traitement
irréversible. L’écran suit les étapes, tentatives et erreurs remontées par l’API. En échec définitif, utiliser
**Réessayer** si une tâche reprenable est disponible. La reprise relance le traitement au point enregistré par
l’API. Pour une demande d’accès ou de portabilité en cours ou terminée, le fil propose l’autorisation temporaire
de l’export assisté, selon les droits et l’état validés par le serveur. Le dashboard affiche l’expiration de
l’autorisation. Le téléchargement est destiné au demandeur.

**Assistance** affiche la demande et la réponse enregistrée pour chaque dossier de support, y compris ceux
déposés sans compte. Sur un dossier ouvert, envoyer une réponse publique en choisissant **En cours** ou
**Terminé** via `PATCH /api/admin/support-cases/:id`. Une authentification récente est requise pour répondre.
Les textes adressés au demandeur dans ces parcours sont en texte brut et la saisie est limitée à 1 000
caractères.

## Exploitation et journaux

**Maintenance des photos** distingue les envois incomplets depuis au moins 30 minutes des suppressions à
relancer. Nettoyer un envoi abandonné vise son fichier temporaire et conserve la photo actuelle. Relancer une
suppression remet le nettoyage en file. Chaque commande appelle `POST /api/admin/photo-reconciliation/:id/retry`
après confirmation et, pour l’admin, avec un motif de 3 à 500 caractères. La maintenance automatique peut
traiter les objets sans tâche Outbox active.

**Outbox** liste les événements en échec définitif. La reprise remet l’événement en file et son résultat est
asynchrone. L’API autorise l’abandon d’une notification push, ou celui d’une suppression lorsque la photo
n’existe plus en base. Les routes POST `/api/admin/outbox/:id/retry` et `/api/admin/outbox/:id/discard`
requièrent une authentification récente. Un admin saisit un motif de 3 à 500 caractères.

**SMS Sweego** affiche les limites OTP par numéro, les compteurs agrégés, l’état de suspension et l’alerte de
pic. Utiliser **Actualiser** pour relire le statut. Le superadmin peut suspendre ou reprendre les envois après
confirmation et avec une authentification récente. La mutation transmet la version affichée. Une suspension
imposée par la configuration serveur reste prioritaire.

Dans **Numéros publics et exceptions**, les numéros sont masqués. Une observation active entraîne un blocage
automatique pendant sa période de validité (90 jours après la dernière observation). Pour examiner un numéro
précis, saisir le numéro français complet au format `+33…`. Au bout de 400 ms sans saisie, le dashboard effectue
un `POST /api/admin/sms-safety/phone-blocklist/lookup` avec le numéro dans le corps. Cliquer sur **Examiner**
dans le résultat pour appliquer une exception. L’admin peut autoriser temporairement avec un motif de 3 à 500
caractères. Le superadmin peut aussi bloquer temporairement, y compris un numéro sans observation, ou revenir à
la politique automatique. Une exception dure de 1 à 90 jours et les quotas SMS continuent de s’appliquer. Les
modifications requièrent la version lue et une authentification récente. Après une réponse perdue, l’écran relit
l’état du blocage.

**Journal d’accès** recherche les traces par UUID de compte et permet de consulter ou d’exporter les journaux
depuis la liste des administrateurs. L’export CSV est borné à 5 000 entrées, 100 pages, 5 Mio de texte UTF-8 et
60 secondes. Au-delà d’une limite, le téléchargement est refusé en entier. Quitter l’écran ou verrouiller la
session annule un export en cours. Les champs du CSV sont protégés contre l’interprétation comme formules.
L’écran ne propose pas de filtre de période.

**Supervision** ouvre Grafana, Prometheus et Alertmanager dans un nouvel onglet. La session du superadmin est
vérifiée sur chaque requête à ces outils via le proxy. Voir le
[routage de supervision](deploiement.md#supervision) pour la mise en service.

## Plans, rapports financiers et prévisions

**Plans** présente le catalogue en lecture seule. `GET /api/plans` doit fournir `plans` et `offers`. Le prix et
la période viennent de l’offre, les droits du plan désigné par `plan_code`. Une liste d’offres vide est valide.
Une liste absente ou une offre sans plan correspondant provoque une erreur. La **Vue d’ensemble** exige quatre
entrées distinctes dans `subscription_offers` de `GET /api/admin/metrics`, avec un compteur `users` entier par
offre. Les codes sont `free`, `premium_monthly`, `premium_annual` et `premium_unspecified`. Les paiements sont
gérés par l’App Store et Google Play.

**Abonnements stores** présente les états App Store et Google Play et les rapports financiers importés, ventilés
par fournisseur et devise. Le montant net est affiché comme inconnu si le rapport ne le renseigne pas. Pour
importer, le superadmin se reconnecte si nécessaire, choisit le fournisseur, saisit l’identifiant du rapport,
charge le CSV normalisé, vérifie l’aperçu et confirme. L’appel `POST /api/admin/store-billing/finance` transmet
`provider`, `report_id` et `rows`. Conserver le même identifiant lors d’une reprise du même rapport. Si l’API
indique un conflit, vérifier le rapport déjà importé avant tout nouvel envoi.

Le [modèle CSV](../public/store-finance-template.csv) contient l’en-tête attendu. Le fichier accepte 1 à 1 000
lignes de données et au plus 512 Kio. Les identifiants de rapport et de ligne utilisent 1 à 128 caractères parmi
`A–Z`, `a–z`, `0–9`, `_`, `.`, `:` et `-`. Chaque `row_id` est unique dans le fichier. `paid_at` contient une
date et une heure avec fuseau, `currency` trois lettres majuscules et les montants des entiers signés en
centimes. Une cellule `net_cents` vide représente un net inconnu.

**Prévisions** simule les revenus et les charges à 1, 3, 6 et 12 mois. Les hypothèses portent sur les
abonnements, la publicité, les commissions des stores, les SMS et l’hébergement. Le tableau compare les
scénarios de conversion Premium et permet d’appliquer leur taux. Les résultats découlent du
[modèle local](../src/features/forecast/model.ts). Les données financières réelles se consultent dans
**Abonnements stores**. Les hypothèses numériques et l’état du programme Apple sont sauvegardés dans le profil
du navigateur. **Réinitialiser les hypothèses** efface cette sauvegarde et restaure les valeurs par défaut.
