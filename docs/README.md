# Documentation du dashboard

| Tâche | Guide |
| --- | --- |
| Préparer le poste et connecter l’API locale | [Démarrage](../README.md#démarrage-local) |
| Enrôler une clé, récupérer un accès, traiter un incident | [Sécurité](../SECURITY.md) |
| Gérer un compte, un signalement, une demande RGPD ou un ticket | [Administration](administration.md) |
| Relire, corriger ou publier une édition | [Documents légaux](documents-legaux.md) |
| Suivre la supervision, les abonnements et les rapports | [Exploitation](administration.md#exploitation-et-journaux) et [paiements](administration.md#plans-rapports-financiers-et-prévisions) |
| Modifier une page, une traduction ou un appel HTTP | [Développement](developpement.md) |
| Vérifier le build, les contrats et les clés d’accès | [Tests](../test.md) |
| Mettre en ligne et contrôler le service | [Déploiement](deploiement.md) |

## En cas de problème

- **Session verrouillée** — se reconnecter, relire la ressource et vérifier si la dernière opération a abouti.
- **Écran absent** — comparer le rôle du compte aux droits du domaine dans l’API.
- **Données incompatibles** — comparer les versions déployées et le [contrat HTTP](developpement.md#contrat-http-et-erreurs).
  Pour les documents légaux, vérifier aussi la migration 013.
- **Échec après déploiement** — contrôler le routage, la réponse de l’API et la politique de cache
  avec les [contrôles sur la cible](deploiement.md#contrôles-sur-la-cible).

Le [bilan de consolidation](consolidation.md) conserve les résultats des anciennes campagnes et les
décisions qui les ont motivées.
