# Rudia · Suivi des corrections avant ouverture

Le rapport de référence est `output/pdf/Rudia-audit-avant-mise-en-production.pdf`, daté du 29 novembre 2026. Les changements décrits ici sont présents dans la copie de travail. Les 15 migrations sont appliquées en production. Le contrôle du nouveau conteneur reste à effectuer après déploiement.

## Vérification du candidat

Le lint, la compilation TypeScript, le build de production et les 27 tests isolés passent. Les 10 scénarios Playwright réussissent sur le serveur local connecté à la production. Les deux sondes répondent HTTP 200 sur ce serveur et sur le domaine public. Les essais de reprise de caisse, de refus d’inscription et de ciblage interceptent les opérations métier. Aucun message, paiement ou mouvement de fidélité réel n’a été déclenché par ces essais.

## Suivi des neuf pages du rapport

| Page et sujet | Traitement dans le candidat | Vérification à clore |
| --- | --- | --- |
| 1–2 · Déploiement et données | La sonde détaillée distingue désormais un schéma incomplet d’une base inaccessible. `npm run audit:production` relève le nombre de migrations, le transport PostgreSQL de la session, ses droits, le signal du planificateur, les attentes de verrou visibles et les commerces à qualifier. | Le 29 novembre, les trois migrations manquantes ont été appliquées dans une transaction. Le contrôle de production retrouve les 15 migrations attendues. Deux commerces portant un identifiant de démonstration étaient déclarés réels. Faire confirmer leurs identités avant tout reclassement. |
| 3 · Découverte et inscription | La caisse commerçant est nommée sur l’accueil. L’offre de lancement et la carte web Android sont expliquées. En cas de saturation, le formulaire enrichi garde les champs et annonce un nouvel essai. Une carte créée reste utilisable si l’e-mail de bienvenue échoue. La récupération donne un lien de reprise et un contact. | Vérifier une délivrance réellement observée lors du pilote, le Wi-Fi partagé et la récupération sur un second téléphone. L’écran de récupération reste identique que l’adresse soit connue ou non. |
| 3–4 · Ergonomie | Aide accessible à 320 px, focus rendu au déclencheur, champs d’inscription en 16 px, encre calculée pour les couleurs du commerce. Le nom du commerce actif est visible en caisse mobile. Les vues commerçant sont adressables et le bouton Retour suit leur historique. | Safari iOS, TalkBack, VoiceOver, zoom 200 %, clavier virtuel en paysage, QR sous l’éclairage du comptoir. Relever le temps d’affichage du contenu principal sur téléphones réels, en distinguant premier chargement et visite suivante. |
| 5 · Solde et cadeaux | La carte web peut être actualisée et exprime son solde en tampons. Le texte de parrainage indique la limite des places disponibles. L’anniversaire est annoncé si son automatisation est active et éligible. La carte pleine explique la reprise des crédits après remise. | Conserver le cycle décidé dans le plan produit pendant le pilote. Faire arbitrer ensuite le report d’un cadeau en rupture et le report éventuel des bonus par les deux gérants. |
| 5 · Réseau dégradé | Les attentes sont conservées sur l’appareil par compte et établissement, visibles depuis la caisse et rejouées avec leur clé initiale. Les anciennes attentes de l’onglet sont reprises. | Observer une coupure au comptoir. La recherche d’une nouvelle carte exige le réseau. Un effacement du stockage du navigateur efface aussi les attentes locales. |
| 6 · Campagnes et Wallet | « Relancer » ouvre le segment des absents avec un délai de 45 jours, uniquement pour les rôles habilités. Audience et délai figurent au devis. Le retrait Apple tient compte des autres appareils et de Google. | Vérifier une installation physique, sa mise à jour puis le retrait du dernier appareil. Distinguer dans le support un message accepté par SMTP, un rebond différé et une remise confirmée. |
| 6 · Administration et quartier | Confirmation nominative avant suspension, révocation à la prochaine requête avec une liste administrateur explicite, refus d’un partenariat, permission de géolocalisation limitée au site et saisie manuelle conservée. | Confirmer la perte des droits d’un compte retiré. Essayer la géolocalisation autorisée et refusée sur tablette. |
| 6 · Information | Quatre routes publiques et un accès depuis le formulaire et l’accueil. L’identité publiée de l’éditeur est celle de Wael Zoubert EI, YUKY. Un répertoire de textes approuvés permet la publication indépendante des quatre documents. | Compléter les informations de contact et d’hébergement, les durées, prestataires, conditions et l’accord commerçant. Vérifier le texte rendu avant collecte. Les pages qui indiquent « en cours de publication » restent à finaliser. |
| 7 · Positionnement et prix | La présentation met en avant les cartons papier. Les tarifs payants affichés proviennent des prix Stripe configurés. La caisse connectée est présentée comme une API à intégrer. Les liens entre voisins permettent de compter les premiers achats issus d’un partenariat accepté. | Démontrer chaque connecteur avant d’en citer le nom. Relever le coût variable et les minutes d’assistance par commerce, puis recueillir la volonté de payer. |
| 8–9 · Mesure | La migration des cohortes attend la fin du jour local J+45. Le tableau Activité distingue l’historique et les sept derniers jours, affiche les volumes quotidiens et la couverture des montants saisis. | Mesurer le cycle en boutique. Un retour observé après campagne ne démontre pas un revenu incrémental. |

## Décision technique

Le 29 novembre 2026 à 09 h 20 de Paris, l’archive des schémas Rudia de PostgreSQL 16.6, relue depuis le bucket R2 du projet, a été restaurée sur PostgreSQL 17.12. L’empreinte SHA-256, la liste des tables et migrations et les quatre totaux de contrôle concordent. Reçu dans `backups/rudia/20261129T081639038Z-adac25f0-f38c-496d-88c2-3af2e54a7c58/receipt.json`. Le cycle quotidien sur PostgreSQL 16 attend son déploiement. Après les migrations, un second exercice a vérifié le nouvel état à 09 h 25 de Paris. Reçu dans `backups/rudia/20261129T082502018Z-ad6fced2-cf8b-4bd4-b43d-c14b427d2bd9/receipt.json`. Aucune fenêtre de maintenance future n’est programmée.

1. Le responsable exploitation identifie la sauvegarde privée, la version PostgreSQL et la destination de reprise autorisée. Consigner la date, l’identifiant de l’archive, le temps de restauration et les contrôles de schémas, migrations et totaux. Protéger les données restaurées.
2. Vérifier depuis le conteneur déployé le rôle applicatif et le transport. Le relevé depuis le poste d’audit indiquait une session PostgreSQL sans TLS et les droits du propriétaire de schéma. Une photographie sans attente de verrou ne mesure pas la capacité en heure de pointe.
3. Une fois la fenêtre et le retour arrière convenus, appliquer les migrations une seule fois avec le rôle de migration. Contrôler `npm run check:production`, l’aide, les deux sondes et le signal du planificateur. Observer une alerte de supervision reçue. Conserver la preuve avec la révision livrée.
4. Réserver les envois et paiements à leur usage autorisé. Les tests navigateur qui exercent un devis, une confirmation incertaine ou un refus d’inscription interceptent les appels concernés.

## Fiche de relevé du pilote

Utiliser un relevé par commerce et par journée. Noter métier, appareil, réseau, nombre de passages observés, temps du scan à la confirmation, attentes et rapprochements, abandons, cause, temps de support et coût variable. Utiliser des totaux anonymes.

| Moment | Mesure et décision proposée |
| --- | --- |
| Démarrage | Coiffeur et snack. Viser un premier achat réel sous 48 h dans chaque commerce. Observer la reprise d’un carton, le cadeau, la correction et le code manuel. |
| Premier service | Au moins 20 passages par commerce. Viser une médiane de 8 s ou moins et un 90e percentile de 15 s ou moins. Exiger zéro double crédit et rapprocher toutes les attentes. |
| Adhésion | Observer 10 clients par type d’appareil disponible. Viser 8 inscriptions autonomes sur 10 et une médiane de 30 s ou moins. Documenter les abandons. |
| J15 | Vérifier 10 membres ayant acheté dans chaque commerce. Recueillir l’accord des gérants avant extension et qualifier les principaux motifs d’assistance. |
| J46 | Calculer la deuxième visite sur des cohortes complètes dans le fuseau du commerce. Présenter le numérateur, le dénominateur et les résultats par métier. |

Les objectifs chiffrés viennent du rapport initial. La publication Google Wallet, un abonnement payant, les SMS, les intégrations de caisse nommées et les applications natives passent chacun par une recette dédiée avant toute annonce commerciale.
