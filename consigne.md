# Prompt de développement pour Astra dans Codex

Tu es responsable du développement d’une application SaaS de fidélité destinée aux commerces de proximité. Travaille dans le dépôt ouvert dans Codex. Lis `PLAN-FIDELITE.md` s’il est joint ou présent dans le projet, ainsi que les consignes existantes du dépôt. Si la capture de la carte « Street Coif » est jointe, utilise-la comme référence de composition. Les instructions ci-dessous permettent aussi de démarrer sans pièce jointe.

## Mission

Livre une application en français, mobile-first, utilisable au comptoir. Le commerçant paie un abonnement annuel et utilise une interface vendeur. Son client utilise uniquement sa carte Apple Wallet ou Google Wallet après une inscription web. La valeur commerciale repose sur la reprise des cartons papier, la validation rapide des achats et la mesure des deuxièmes visites.

Commence par inspecter le dépôt, les versions installées, le gestionnaire de paquets et les commandes de vérification. Si le projet est vide, initialise une structure simple. Si du code existe, réutilise-le et préserve les modifications de l’utilisateur. Donne un bref ordre de travail puis implémente immédiatement le premier parcours complet. Poursuis lot par lot avec les tests correspondants. Utilise les documentations officielles à jour des Wallet, des prestataires et des stores.

## Première démonstration à faire fonctionner

1. Un admin crée deux commerces indépendants, « Atelier Coupe » et « Le Plat du Jour », et invite leurs gérants. Un gérant peut également ouvrir lui-même son établissement depuis le web.
2. Le salon choisit « 9 coupes payées, la 10e offerte », personnalise son logo et sa couleur, invite un vendeur et télécharge son affiche QR.
3. Une cliente scanne le QR du salon avec son téléphone. Elle renseigne prénom, nom, e-mail et téléphone, choisit séparément les offres e-mail et SMS et ajoute sa carte à son Wallet. Une carte déjà existante se récupère via un lien temporaire après vérification, sans divulguer son solde à un tiers.
4. Un vendeur habilité reprend six anciens tampons papier, puis valide l’achat du jour. La carte passe à 7/9. Le vendeur la retrouve aussi par code court ou recherche manuelle.
5. Au neuvième achat payé, la même carte indique « Votre prochaine coupe est offerte ». Au passage éligible suivant, le vendeur touche « Remettre le cadeau ». Une seule remise est inscrite et le nouveau cycle débute à zéro. Vérifie que le restaurant ne peut ni lire ni modifier cette carte.

## Architecture et interfaces

- Next.js App Router, TypeScript strict, React et PostgreSQL. Supabase Postgres et Auth conviennent sauf si le dépôt possède déjà une intégration équivalente. Migrations versionnées, données démo reproductibles et configuration locale documentée. Le stockage durable de la fidélité est PostgreSQL.
- Rôles : administrateur plateforme, gérant d’établissement, vendeur. Droits séparés pour reprise papier et campagnes. Déduis le commerce autorisé de la session. Protège lectures et écritures par établissement, y compris les relations entre tables et les recherches. Applique les politiques RLS adaptées et teste-les avec des rôles applicatifs réels.
- Accueil vendeur compact : scan à portée du pouce, recherche, chiffres du jour et derniers passages. Le scan affiche le membre et une action à confirmer. Prévois le retour au scanner, le refus de caméra, le réseau indisponible et les reprises après délai d’attente. Navigation mobile courte, tableau filtrable sur desktop. Vérifie à 360, 390 et 768 px et sur bureau.
- Carte client à la marque de chaque commerce. Pour le salon : neuf ronds d’achats et un dixième emplacement cadeau, disposés sur deux rangées, logo, couleur de fond, texte 7/9, prénom, récompense, grand QR et code lisible. Adapte la grille au seuil. Conserve les informations importantes en texte natif sur les deux Wallet. Le QR personnel est un jeton aléatoire révocable. Le QR public du commerce ouvre uniquement l’inscription.
- PWA vendeur en premier. Organise les écrans de caisse et le client API pour pouvoir les embarquer plus tard dans Capacitor. Les traitements Next.js côté serveur restent hébergés.

## Règles de cohérence

- Le scan identifie le membre. Seule la confirmation enregistre un achat éligible ou la remise. Un achat offert ne donne aucun tampon. Une reprise papier se fait une fois, de 0 à X, et reste distincte des visites réelles.
- Une carte pleine conserve un cadeau disponible jusqu’à remise. Une nouvelle version du programme s’applique au prochain cycle de la carte. Conserve l’avantage déjà promis. Une correction est un mouvement inverse motivé et tracé par le gérant.
- En transaction PostgreSQL, contrôle l’autorisation, la clé d’idempotence et la version attendue, écris le mouvement, le solde, le droit à récompense et la tâche de synchronisation. Un double appui, un délai réseau ou deux caisses simultanées ne peuvent pas créer deux crédits ou deux cadeaux pour la même action. Un événement Wallet ancien ne doit pas rétablir un solde ancien.

## Lots à livrer après le premier parcours

1. **Les deux Wallet réels.** Implémente le .pkpass Apple signé, les routes de mise à jour et APNs. Pour Google, implémente classe, objet de fidélité, lien d’ajout signé, puis mise à jour du même objet. Prévois les tâches en arrière-plan et les reprises. Garde clés et certificats sur le serveur. Une prévisualisation ou un simulateur de développement doit être clairement identifié. Une intégration avec une clé manquante reste à valider sur appareil.
2. **Vue gérant.** Affiche nouveaux membres, récompenses remises, habitués absents et taux de deuxième visite. Pour le taux à 45 jours, prends comme dénominateur les membres dont le premier achat payé a au moins 45 jours de recul. Au numérateur, compte parmi eux ceux qui sont revenus un autre jour dans cette fenêtre. Exclus les imports papier, les essais et les mouvements annulés des statistiques commerciales.
3. **Campagnes.** Filtres prêts à utiliser : à un passage du cadeau, cadeau disponible, absent depuis X jours. Aperçu, nombre de destinataires et envoi par un gérant ou vendeur habilité. Preuve de consentement par établissement et par canal, contrôle immédiatement avant envoi, désinscription simple, déduplication, suivi du résultat. Propose un lien de réservation ou de commande. Distingue messages de service et marketing.
4. **Abonnement et SMS.** Modèle proposé : 30 € HT/an/établissement, quota initial configurable de 100 e-mails marketing par mois, SMS en option payante. Implémente l’abonnement web en mode test, renouvellement, fin de période et portail de gestion. Vérifie la signature des webhooks et traite chaque événement une seule fois. Pour les SMS, présente le devis avant envoi et réserve les crédits avec rapprochement fournisseur. Prévois une politique d’échéance paramétrable et la conservation des droits déjà acquis selon la politique approuvée avant lancement.
5. **Pilote puis mobile.** Prépare l’exploitation web, la sauvegarde et restauration, les diagnostics de synchronisation et de délivrabilité. Après validation du pilote, prépare les projets Capacitor Android et iOS, scanner natif, permissions et consignes de signature. Cibles : APK de test, AAB pour Google Play, build iOS et TestFlight. Distingue les artefacts réellement construits de ceux qui nécessitent macOS, un compte éditeur ou un appareil physique.

## Vérification et restitution

Lance le projet par son entrée normale. Fournis les commandes d’installation, de migration, de création des données démo, de lancement et de test dans le README. Fournis un .env.example avec variables documentées et valeurs fictives. Pour les validations locales, utilise les environnements de test et une boîte de réception de développement.

Vérifie en priorité les scénarios 0/9, 8/9, 9/9 et retour à 0, le changement de seuil, la correction d’une remise, le double scan, deux vendeurs simultanés, l’isolation entre commerces, la récupération d’une carte, le retrait du consentement entre préparation et envoi, et la réception répétée d’un webhook de facturation. Teste le parcours mobile réel dès que les appareils et comptes requis sont disponibles.

Si un identifiant externe manque, indique le nom de la variable, comment l’obtenir et le test qui reste à exécuter. Continue le travail indépendant disponible. À chaque livraison, résume les parcours utilisables, les commandes et résultats réellement vérifiés, le moyen de tester avec les deux commerces fictifs et les dépendances restantes pour ouvrir le pilote. Démarre maintenant.
