# Carte de fidélité Wallet pour commerces de proximité

## 1. Le produit à vendre

Un commerce indépendant crée sa carte, l’imprime sous forme de QR d’inscription et commence à fidéliser ses clients avec le téléphone de son équipe. Le client garde sa carte dans Apple Wallet ou Google Wallet. À chaque achat éligible, il présente le même QR. Le gérant peut ensuite voir quels membres ont effectué une deuxième visite et contacter les habitués qui l’ont autorisé.

**Offre de lancement proposée** — 30 € HT par an et par établissement. Un programme actif, les comptes de l’équipe, les deux Wallet, le scanner, la reprise des cartons, les statistiques de retour et les campagnes e-mail. Pour le pilote, budgéter 100 e-mails marketing par mois, quota paramétrable. Les e-mails de récupération de carte sont des messages de service. Les SMS de campagne sont une option prépayée, avec le coût affiché avant l’envoi. Ce tarif et ce quota sont des hypothèses commerciales à tester.

**La démo de vente** — Un barbier présente un carton à six tampons. Son vendeur reprend les six, crédite la coupe du jour et lui montre la carte à 7/9 sur son téléphone. Au neuvième achat, le message devient « Votre prochaine coupe est offerte ». Le gérant voit ensuite comment retrouver ses habitués et préparer une relance avec son lien de réservation.

## 2. Les quatre espaces

| Utilisateur | Actions disponibles |
| --- | --- |
| Administrateur plateforme | Créer un établissement, inviter son premier gérant, consulter l’état de l’abonnement et des intégrations, suspendre ou réactiver un compte. Journaliser les opérations d’administration. |
| Gérant | Créer lui-même son espace sur le web ou accepter une invitation. Choisir le modèle, le logo, la couleur, la récompense, le seuil et le fuseau horaire. Inviter ou retirer un vendeur. Imprimer le QR, consulter les clients, corriger une opération, envoyer une campagne et gérer l’abonnement. |
| Vendeur | Scanner, rechercher un membre, valider un passage ou un cadeau, consulter le compteur et l’historique utile à la caisse. La reprise papier et l’envoi de campagnes nécessitent chacun une habilitation du gérant. |
| Client | Scanner le QR public du commerce, saisir prénom, nom, e-mail et téléphone, choisir ses préférences et ajouter la carte à son Wallet. Retrouver une carte ou se désinscrire via un lien. Aucun mot de passe à retenir. |

**Périmètre pilote** — Un établissement par espace commercial. Une personne peut être membre de plusieurs commerces avec des cartes, des soldes et des accords indépendants. Un employé appartenant à plusieurs équipes choisit explicitement le commerce dans lequel il travaille.

## 3. Les parcours à dessiner

### Le gérant ouvre son commerce

Un assistant lui demande son activité, son enseigne, son logo, le nombre d’achats payants et la récompense. Deux modèles suffisent pour démarrer : « 9 coupes payées, la 10e offerte » et « 5 plats du jour payés, le 6e offert ». Il peut aussi choisir un autre cadeau, comme un dessert. Afficher en direct la phrase que lira le client et l’aperçu des deux Wallet. Dernière étape : télécharger l’affichette A5 avec un grand QR, une adresse courte et la règle en toutes lettres.

### Le client scanne pour la première fois

Le QR public ouvre la page de l’enseigne. Placer les champs sur une seule page mobile, avec autoremplissage et préfixe téléphonique international. Expliquer l’usage des coordonnées et présenter deux accords facultatifs, décochés, un pour les offres e-mail et un pour les offres SMS. La carte reste accessible si les deux sont refusés. Prévoir la récupération par lien e-mail temporaire. Une nouvelle demande avec une adresse déjà inscrite ne révèle aucune donnée du titulaire et ne livre sa carte existante qu’après vérification.

Le client choisit le Wallet de son appareil. L’écran de confirmation explique « Présentez votre carte au vendeur pour compter l’achat d’aujourd’hui ». Une inscription seule démarre à zéro. Pour le pilote, conserver les quatre champs demandés et mesurer les abandons avant de décider s’il faut décaler une partie du formulaire.

### Le vendeur sert un habitué

L’accueil s’ouvre sur **Scanner une carte**, avec recherche manuelle accessible au pouce. Après le scan, afficher le prénom, le solde serveur et une action principale : **Valider le passage** ou **Remettre le cadeau**. La confirmation indique le nouveau solde puis rend le scanner disponible. Une lecture du QR seule ne modifie rien. Si le client a oublié son téléphone, le vendeur peut rechercher sa fiche. Si la caméra du vendeur est indisponible, il peut saisir le code court figurant sur la carte. En cas de réseau indisponible, afficher l’état et permettre de réessayer la même opération au retour de la connexion.

### Le gérant constate un résultat

Vue compacte du jour : passages payés, nouveaux membres, cadeaux remis. Vue de suivi : deuxième visite, habitués absents, récompenses disponibles. Sur mobile, présenter une liste compacte, sur ordinateur un tableau filtrable. Le détail d’une carte affiche ses mouvements, le vendeur, la date et un motif pour les corrections. Navigation mobile proposée : **Caisse · Clients · Activité · Plus**. Dans « Plus », ranger équipe, programme, campagnes et abonnement selon les permissions.

## 4. La carte inspirée de la capture

Pour le modèle coiffeur, conserver le logo et le nom du salon, un fond à sa couleur, deux rangées de cinq emplacements, le prénom, le libellé de la récompense et un grand QR personnel avec code lisible. Les neuf premiers emplacements représentent des achats payés. Le dixième est un cadeau. La carte compte donc 9 achats payés et 1 cadeau, même si le visuel comporte 10 cases. Pour les autres seuils, adapter le nombre de cases et garder le compteur texte lisible.

| État d’exemple | Texte prioritaire | Action en caisse |
| --- | --- | --- |
| 0/9 | « Après 9 coupes payées, la suivante est offerte » | Valider la première coupe payée |
| 7/9 | « Encore 2 coupes payées pour débloquer votre cadeau » | Valider un passage |
| 9/9 | « Votre prochaine coupe est offerte » | Remettre la coupe offerte |
| Cadeau remis | « Coupe offerte utilisée · nouveau cycle 0/9 » | Revenir au scanner |

Générer une bande d’image de tampons pour chaque état du programme et conserver le compteur et la récompense en texte natif. Tester la lisibilité avec une grande police et sur petit écran. Sur Apple, exploiter le format de carte de magasin et sa bande illustrée. Sur Google, utiliser les champs du modèle de fidélité et l’image de progression. Chaque plateforme décide du placement final du QR et des champs. Utiliser la capture comme référence de composition, avec la marque et les visuels propres à chaque commerce.

## 5. Règles métier à implémenter une seule fois

1. **Un achat éligible confirmé donne un passage.** Une prestation hors programme laisse la carte inchangée. L’éligibilité est confirmée par le vendeur dans la V1 autonome.
2. **Le seuil X se compte en achats payés.** Le Xe achat débloque une récompense identifiée. Sa remise au prochain achat éligible est une opération distincte. Le cadeau n’ajoute aucun passage payé. Le cycle suivant démarre à zéro. Pour le pilote, une carte pleine garde un seul cadeau disponible jusqu’à sa remise. Les visites hors programme ne le consomment pas.
3. **Reprise papier.** Le vendeur habilité saisit une seule fois le nombre de tampons visibles, de 0 à X, et indique « Reprise papier ». Un carton plein ouvre droit au cadeau. L’achat du jour est une opération séparée. Un import de six tampons crée un mouvement d’ouverture et zéro nouvelle visite dans les statistiques.
4. **Changement de seuil.** Le gérant crée une version du programme. Les nouveaux inscrits l’utilisent immédiatement. Les clients en cours terminent leur cycle selon la promesse initiale, y compris le libellé du cadeau. La version courante s’applique au cycle suivant.
5. **Correction.** Le gérant annule le dernier mouvement applicable avec un motif et une écriture inverse. Annuler une remise restaure le même droit disponible. Annuler le passage déclencheur retire le droit encore inutilisé. S’il existe des mouvements dépendants, les corriger du plus récent au plus ancien. Conserver l’historique.
6. **Double scan et concurrence.** À la confirmation, l’API vérifie les droits et la version de la carte. Une clé d’idempotence identifie l’action : une requête répétée restitue son résultat. Si deux appareils confirment le même état, une seule opération réussit et l’autre relit l’état courant. Une deuxième vente réellement distincte reste possible.

## 6. Architecture proposée

**Web** — Next.js App Router, React et TypeScript pour le site d’inscription, la caisse responsive et l’administration. PWA installable côté vendeur. Prévoir un scanner web avec solution de repli sur les appareils où la lecture native du QR est indisponible. Tester Safari iOS et Chrome Android sur HTTPS.

**Données et authentification** — PostgreSQL avec migrations versionnées. Supabase Postgres et Auth constituent un choix adapté à ton environnement. Une base héberge plusieurs commerces. Chaque table métier contient un identifiant de commerce, avec clés étrangères cohérentes et règles d’accès au niveau des lignes (RLS). Le serveur déduit le périmètre autorisé de la session. Secrets Apple, Google, paiement et messagerie restent côté serveur. Le QR personnel contient un identifiant aléatoire révocable, indépendant des coordonnées du client et des liens de récupération.

**Écritures et synchronisation** — Dans une transaction PostgreSQL, enregistrer le mouvement, le nouveau solde, le changement d’état de la récompense et une tâche de mise à jour Wallet. Un traitement en arrière-plan reprend les tâches interrompues et publie l’état le plus récent. Les tentatives répétées ou arrivées dans le désordre doivent converger vers le solde courant. La caisse indique le succès dès la validation en base.

**Apple Wallet** — Créer l’identifiant de pass et son certificat. Générer un fichier .pkpass signé par carte. Mettre en place les routes d’enregistrement et de retrait des appareils, de recherche des mises à jour et de téléchargement du pass actualisé. Signaler les mises à jour via APNs et surveiller l’expiration du certificat.

**Google Wallet** — Configurer le compte émetteur, le compte de service et l’accès de publication. Créer une classe par programme selon les besoins de versionnement et un objet individuel par carte. Distribuer le lien signé « Ajouter à Google Wallet ». Mettre à jour l’objet et la bande de tampons après les changements. Les identifiants restent stables au fil des passages.

**Mobile ultérieur** — Réutiliser les composants de caisse et le client API dans une application vendeur Capacitor. Embarquer des écrans client compilés, conserver API, Auth et PostgreSQL hébergés. Prévoir caméra native, vibration de confirmation, retour au scanner et gestion des permissions. Un projet mobile multi-commerce couvre toutes les enseignes.

### Données nécessaires

| Entité | Contenu essentiel |
| --- | --- |
| Établissements, équipes, invitations | Identité, fuseau, appartenance, rôle, habilitations et révocation |
| Programmes et versions | Seuil payé, achat éligible, récompense, design et date de prise d’effet |
| Membres, cartes et cycles | Identité propre au commerce, moyen de récupération vérifié, jeton de scan, version du solde et programme du cycle |
| Mouvements et récompenses | Type, auteur, instant, identifiant de l’opération, solde avant/après, cycle et éventuelle opération compensée |
| Passes et synchronisation | Identifiants Apple/Google, inscriptions des appareils, version à diffuser, état des tentatives |
| Consentements, campagnes, envois | Canal, preuve de l’accord ou du retrait, segment, message, destinataire, statut fournisseur |
| Abonnements et crédits SMS | Identifiants fournisseur, période payée, statut, packs, réservations et consommation de crédits |

## 7. Campagnes, abonnement et confidentialité

**Campagnes.** Livrer trois segments : membres à un achat du cadeau, récompense disponible, habitués absents depuis une durée réglable. Prévisualiser le message, afficher les destinataires éligibles et vérifier à nouveau l’accord juste avant envoi. Inclure le nom du commerce, un lien de désinscription e-mail et le mécanisme de retrait SMS adapté au prestataire et à la destination. Un retrait marketing conserve la carte et son solde. Le gérant peut configurer un lien de réservation ou de commande. Retours et plaintes de délivrabilité alimentent les exclusions.

**Paiement.** Prévoir une souscription annuelle web, par exemple avec Stripe Checkout et portail client. Une notification serveur authentifiée confirme le paiement, le renouvellement ou la fin de la période. Dédupliquer les notifications. Une résiliation conserve l’accès jusqu’à la date payée. Proposition à valider avant commercialisation : à échéance, arrêter nouvelles inscriptions, crédits et campagnes, garder les données selon la politique définie et proposer au gérant la consultation et la remise des cadeaux déjà acquis pendant une période annoncée. Une réactivation retrouve l’espace et les soldes conservés.

**SMS.** Le gérant achète les crédits avant envoi. Afficher la destination, le nombre de segments facturables et le total. Réserver les crédits de façon atomique, confirmer ou libérer selon le statut du prestataire. En cas de réponse incertaine, rapprocher l’envoi avant une nouvelle tentative. Le même paiement ou le même envoi ne doit jamais créditer ou débiter le solde deux fois. Tarifs à paramétrer pour les zones réellement desservies, notamment si le pilote s’étend à Mayotte.

**Vie privée.** Limiter les accès par rôle, expliquer les finalités de collecte, enregistrer la date et le texte du consentement par commerce et par canal. Prévoir accès, rectification, export et suppression sur demande vérifiée, ainsi qu’une politique de conservation publiée. Éviter les données personnelles dans les journaux techniques. Définir l’hébergement, les sous-traitants et les durées avant l’ouverture commerciale.

## 8. Mesurer la valeur sans intégration de caisse

| Indicateur | Définition |
| --- | --- |
| Activation du commerce | Délai entre création de l’espace et premier passage réel crédité |
| Deuxième visite à 45 jours | Parmi les membres ayant un premier passage payé et 45 jours complets de recul, part ayant un autre passage payé à une date locale ultérieure dans les 45 jours suivants |
| Cadeaux utilisés | Nombre de remises confirmées, après corrections. Présenter séparément les cadeaux encore disponibles |
| Retour après campagne | Destinataires ayant un passage enregistré dans les 30 jours après envoi, rapportés aux destinataires effectivement servis ayant 30 jours de recul. Ce chiffre mesure un retour observé |
| Adoption au comptoir | Médiane du temps du scan à la confirmation et nombre de commerces enregistrant 10 premiers membres actifs dans les 15 jours |

Utiliser les dates locales de l’établissement et exclure les données de démonstration, reprises papier et opérations annulées des visites commerciales. Les chiffres d’affaires et marges exigeraient des montants réels de caisse. Les promotions « double tampon le mardi » pourront suivre après le pilote.

## 9. Ordre de réalisation

Les semaines ci-dessous représentent un ordre de grandeur pour un développeur à temps plein. La validation des comptes émetteurs, les tests sur appareils, l’intégration SMS et les reviews des stores peuvent allonger le calendrier.

| Lot | Livraison | Démonstration attendue |
| --- | --- | --- |
| 1 · Semaine 1 | Dépôt, environnement local, PostgreSQL, migrations, maquette de carte et premier essai Wallet sur chaque OS. Amorcer les démarches émetteur | Ajouter une carte de test sur iPhone et Android si les accès sont prêts. Présenter les deux aperçus et marquer ce qui attend une validation physique |
| 2 · Semaine 2 | Auth, deux commerces de démonstration, rôles, configuration, affichette, inscription et récupération | Créer une enseigne, inscrire une personne depuis le QR et retrouver la même carte après vérification |
| 3 · Semaine 3 | Caisse, reprise papier, journal, déblocage de la récompense au seuil, remise, correction et mises à jour des deux Wallet | Deux vendeurs tentent de remettre le même cadeau. Un seul mouvement est compté. Les Wallet finissent au même solde |
| 4 · Semaines 4–5 | Statistiques, campagnes e-mail, retraits, abonnement web, option de crédits SMS et environnement de test des prestataires | Faire une campagne fictive, désinscrire un destinataire en attente, renouveler/résilier en test et rapprocher les crédits |
| 5 · Semaine 6 et observations terrain | Pilote chez un coiffeur et un snack, documentation ciblée, sauvegarde et restauration vérifiée, alertes de tâches bloquées, mise en service web | Observer un service chargé, la reprise des cartons et le chiffre des deuxièmes visites dès que la période est complète |
| 6 · Après validation du pilote | Application vendeur Capacitor, tests physiques et dossiers des stores | APK Android de test, AAB signé pour Google Play, build iOS sur macOS/Xcode, TestFlight et soumission App Store |

Préparer pour le lancement mobile : comptes éditeurs, signatures, captures, politique de confidentialité, déclarations de collecte, instructions de review, compte gérant démo et QR de test. Vérifier le parcours d’abonnement applicable au moment de la soumission. La distribution des cartes Wallet et la publication de l’application vendeur suivent deux procédures indépendantes.

## 10. Recette avant d’ouvrir les ventes

- **Parcours réel** — Sur Safari iPhone et Chrome Android, ouvrir le QR d’enseigne, s’inscrire, ajouter le pass, le scanner sur un autre appareil, atteindre le seuil, remettre le cadeau et constater le retour à zéro sur la même carte.
- **Caisse** — Tester trois passages successifs de clients distincts, la caméra refusée, la recherche, le réseau coupé au moment de confirmer, la répétition d’une requête et deux vendeurs en concurrence.
- **Métier** — Tester un seuil de 1, un carton partiel et un carton plein, une modification de seuil à mi-cycle, la correction d’une remise et la conservation d’un cadeau sur une visite hors programme.
- **Cloisonnement** — Un vendeur du salon ne voit, ne scanne et ne modifie aucune fiche du snack. La même adresse peut appartenir aux deux établissements. Une invitation révoquée ou un vendeur retiré perd l’accès correspondant.
- **Données clients** — Une deuxième inscription ne crée pas de doublon après vérification. Un tiers connaissant une adresse ne peut ni récupérer le QR ni lire les passages. Une désinscription en attente bloque le prochain envoi sur le canal concerné.
- **Facturation** — Rejouer le même événement de paiement et une réponse fournisseur en retard. Vérifier les droits ouverts, les dates, le solde SMS, les retraits et la résiliation à échéance.
- **Exploitation** — Installer sur une base vide, migrer une base existante en préproduction, restaurer une sauvegarde et rejouer une mise à jour Wallet échouée. Documenter les commandes réellement exécutées et les vérifications sur appareils encore nécessaires.

## Références pour l’intégration

- [Apple Wallet — création, distribution et mise à jour des passes](https://developer.apple.com/documentation/walletpasses) · [service de mise à jour](https://developer.apple.com/documentation/walletpasses/adding-a-web-service-to-update-passes)
- [Google Wallet — modèle de carte fidélité](https://developers.google.com/wallet/retail/loyalty-cards/resources/template) · [mise à jour des objets](https://developers.google.com/wallet/retail/loyalty-cards/use-cases/updates) · [accès de publication](https://developers.google.com/wallet/retail/loyalty-cards/getting-started/request-publishing-access)
- [PostgreSQL et politiques RLS avec Supabase](https://supabase.com/docs/guides/database/postgres/row-level-security) · [Next.js et export statique](https://nextjs.org/docs/app/guides/static-exports) · [Capacitor et application web existante](https://capacitorjs.com/docs/getting-started)
- [CNIL — prospection commerciale par e-mail et SMS](https://www.cnil.fr/fr/la-prospection-commerciale-par-courrier-electronique) · [Apple — règles de review](https://developer.apple.com/app-store/review/guidelines/) · [Google Play — règles de paiement](https://support.google.com/googleplay/android-developer/answer/9858738)
