# Rudia

Carte de fidélité Apple Wallet / Google Wallet pour commerces de proximité. Le commerçant encaisse depuis une caisse web installable (PWA, future application Capacitor). Le client s’inscrit en scannant l’affiche du commerce, sans application ni mot de passe.

**Pile** : Next.js 16 (App Router, TypeScript), PostgreSQL 16 (schéma `fidelia`, accès direct via `pg`), connexion de l’équipe par code envoyé par e-mail, Stripe, Resend, Twilio, Claude (assistant IA).

## Ce que fait Rudia

| Domaine | Fonctions |
| --- | --- |
| Caisse | Scan du QR ou code court, recherche, montant d’achat facultatif, reprise des cartons papier, correction tracée, anti double-crédit (clé d’idempotence + version de carte) |
| Programme | 19 modèles par métier, seuil, récompense, logo et couleur, versionnement par cycle |
| Croissance | Tampons de bienvenue, parrainage (bonus au premier achat du filleul), anniversaire, heures bonus ×2/×3, lien d’avis Google, position du commerce (carte proposée à l’approche) |
| Campagnes | **Notifications Wallet gratuites** sur l’écran verrouillé, e-mail, SMS avec devis, relances automatiques (anniversaire, cadeau proche, client absent), rédaction par IA |
| Quartier | Partenariats entre commerces : chaque carte affiche les offres des voisins, page publique `/quartier/<slug>` |
| Mesure | Deuxième visite à 45 jours, chiffre d’affaires fidèle, panier moyen, parrainages, meilleurs clients, bilan IA, vue multi-établissements |
| Caisse connectée | `POST /api/caisse/v1/passages` avec clé d’API (SumUp, Zettle, Square, logiciel maison) |
| Formules | Lancement gratuit sans plafond de cartes, hors SMS. Les formules payantes sont accessibles hors lancement avec Stripe configuré. |
| Vie privée | Accords e-mail / SMS séparés et tracés, désactivation des notifications Wallet, export et suppression par le membre |

## Démarrage

Prérequis : Node.js 22.18+ et une base PostgreSQL 15+ (l’utilisateur doit pouvoir créer un schéma).

```powershell
npm.cmd ci
Copy-Item .env.example .env
```

Renseignez au minimum `DATABASE_URL`, `APP_ORIGIN`, `MEMBER_SIGNING_SECRET`, `SESSION_SECRET` et `JOBS_SECRET`. Les secrets peuvent aussi aller dans `.env.local`, prioritaire et non versionné.

```powershell
npm.cmd run check:production
npm.cmd run dev
```

- `check:production` utilise la base configurée et vérifie en lecture seule les migrations appliquées.
- `db:migrate` modifie le schéma. Voir les [consignes d’exploitation](deploy/README.md) pour la bascule de production.
- `db:check` et `test:db` exécutent des écritures dans une transaction annulée. Ils sont exclus des vérifications en lecture seule.

Sans transport e-mail, en développement, les codes et liens envoyés depuis l’API peuvent s’afficher dans la console du serveur. Les adresses listées dans `RUDIA_ADMIN_EMAILS` deviennent administratrices de la plateforme à leur connexion.

## Parcours, e-mails et notifications

| Parcours | Fonctionnement |
| --- | --- |
| Inscription client | Prénom + e-mail → carte créée immédiatement, accès conservé 180 jours sur l’appareil, un seul bouton Wallet selon le téléphone. Un e-mail de bienvenue (HTML aux couleurs du commerce) confirme l’adresse. Une adresse déjà inscrite reçoit un lien de récupération, sans rien révéler. |
| Accès expiré | `/carte/<id>` redirige vers la récupération par e-mail au lieu d’une page introuvable. |
| Offres e-mail | Double opt-in : seules les adresses confirmées reçoivent les campagnes et relances. Désinscription en un clic (`List-Unsubscribe-Post` vers `/api/membre/retrait/<id>`). |
| Notifications Wallet | Seules les cartes réellement ajoutées à un Wallet sont ciblées. Le champ message existe dès l’installation, ce qui permet à l’iPhone de notifier dès le premier message. Le client peut les désactiver. |
| Relances automatiques | Envoyées à partir de l’heure choisie par le commerce (10 h par défaut). Le bonus d’anniversaire est accordé même sans canal joignable. Aucune campagne vide n’est créée. |
| Équipe | Invitation de vendeurs ou de gérants, retrait d’un membre, « Quitter l’établissement ». Un commerce garde toujours au moins un gérant (transfert : inviter puis quitter). |
| Gérant | E-mails de service : demande et acceptation de partenariat, résumé hebdomadaire (lundi 9 h), fin d’abonnement proche, formule gratuite presque pleine. |
| Démarrage | Liste « Bien démarrer » sur la caisse : logo, affiche, premier client, premier passage, moteur de croissance. |

Sans Resend, en développement, tous les e-mails (texte) s’affichent dans la console du serveur.

## Sécurité des données

L’application se connecte avec un seul compte PostgreSQL. Le serveur vérifie l’appartenance de l’utilisateur à l’établissement avant toute lecture ou écriture, et filtre chaque requête par établissement. Les opérations de caisse passent par des fonctions SQL transactionnelles qui revérifient l’utilisateur déclaré pour la transaction (`fidelia_private.uid()`), ses droits, la clé d’idempotence et la version de la carte.

## Prestataires

| Fonction | Configuration |
| --- | --- |
| E-mail | SMTP (`SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `EMAIL_FROM`) en priorité, sinon Resend (`RESEND_API_KEY`, `MAIL_FROM`, webhook `/api/webhooks/resend`). `npm run mail:test -- adresse` envoie un e-mail de test. En développement, les adresses fictives (.local, .test, .invalid, example.*) ne partent jamais. |
| Logos | Cloudflare R2 : `R2_ENDPOINT`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME`. `npm run storage:setup` vérifie les droits, crée le bucket s’il manque et migre les logos encore stockés en base. Le bucket reste privé : le serveur sert les images. |
| Apple Wallet | Pass Type ID et certificat : `APPLE_*`. Vérifier sur iPhone l’installation, la mise à jour APNs et les notifications de message. |
| Google Wallet | `GOOGLE_WALLET_ISSUER_ID`, `GOOGLE_SERVICE_ACCOUNT_JSON`. Obtenir l’accès de publication avant diffusion. L’ajout d’une carte est confirmé par le rappel `/api/wallet/google/callback` puis relu auprès de Google (`hasUsers`). |
| Stripe | `STRIPE_PRICE_ID` (Essentiel), `STRIPE_PRO_PRICE_ID` (facultatif), `STRIPE_SMS_PRICE_ID`, `SMS_PACK_CREDITS`, webhook `/api/webhooks/stripe` (Checkout, changements d’abonnement, `invoice.paid`, `invoice.payment_failed`). |
| SMS | `TWILIO_*`, `SMS_RATES` au format `+33:1,+262:5`. Webhook `/api/webhooks/twilio`. |
| Assistant IA | `ANTHROPIC_API_KEY`. Modèle `claude-opus-5-5`, effort bas, repli automatique en cas de refus. Seules des statistiques anonymes sont envoyées. |

## Exploitation

- Le planificateur appelle `POST /api/jobs` chaque minute avec `Authorization: Bearer <JOBS_SECRET>`. La tâche lance les relances automatiques, met à jour les cartes Wallet, envoie les campagnes et les notifications aux gérants, puis purge les jetons expirés. `npm.cmd run jobs:once` lance un passage ponctuel.
- Notifications Wallet : une diffusion manuelle par 20 heures et par commerce. Google applique ses propres limites de notification.
- L’administration peut activer le lancement gratuit. Les cartes sont alors sans plafond commercial et les fonctions configurées sont disponibles. Les SMS restent désactivés.
- [Déployer et superviser Rudia](deploy/README.md).
- Commerces fictifs : `npm.cmd run seed:demo -- --apply-demo` (variables `RUDIA_DEMO_*`).

## API caisse connectée

```http
POST /api/caisse/v1/passages
Authorization: Bearer rud_…
Content-Type: application/json

{ "card": "C5A977577E", "amount_cents": 1850, "kind": "purchase", "idempotency_key": "uuid fourni par la caisse" }
```

Réponse : `{ "ok": true, "code": "…", "firstName": "…", "count": 4, "version": 7, "rewardAvailable": false }`. Générez un UUID par passage et réutilisez-le pour toute relance. L’API répond 429 au-delà de 240 requêtes par minute et par établissement. La clé se génère dans **Croissance → Caisse connectée**.

## Vérifications

```powershell
npm.cmd run lint
npm.cmd run typecheck
npm.cmd test
npm.cmd run test:db
npm.cmd run build
```

## Mobile

L’application vendeur se prépare pour Capacitor (APK/AAB Android depuis Windows, iOS via macOS/Xcode ou un service de build cloud). Le serveur Next.js reste nécessaire : il signe les cartes Wallet, sert les pages d’inscription client et reçoit les webhooks.
