# Bilan de reprise — Rudia

État vérifié le 29/11/2026 sur la branche `main` (dernier commit `465ab25`) : `npm run typecheck` ✅ · `npm test` 18/18 ✅ · `npm run test:db` 26 scénarios ✅ · base du VPS à jour (`npm run db:check` → « Base déjà à jour »).

## Architecture actuelle

- Next.js 16 (App Router) + PostgreSQL 16 sur le VPS (schéma `fidelia`, accès direct `pg`, migrations dans `db/migrations`, runner `scripts/migrate.mjs`). Supabase a été retiré.
- Connexion équipe : code à 6 chiffres par e-mail (lien de secours), session JWT en cookie (`lib/auth.ts`).
- E-mails : SMTP Hostinger (`lib/mailer.ts`), modèles HTML aux couleurs du commerce (`lib/emails.ts`), nom d’expéditeur « Commerce via Rudia » et Reply-To du commerce. En développement, les adresses `.local/.test/.invalid/example.*` ne partent jamais (console).
- Logos : Cloudflare R2, bucket privé `fidelia` servi par `/api/wallet/image/<shop>/logo` (`lib/storage.ts`, `npm run storage:setup`).
- Tâche planifiée : `POST /api/jobs` chaque minute (relances, expirations, campagnes programmées, Wallet, e-mails, notifications gérant, purge).
- Mode « lancement gratuit » : réglage `fidelia.settings.launch_free` (tout ouvert sauf SMS), modifiable depuis Administration.

## Fait

**Métier et données** : cœur transactionnel (`fidelia_private.apply`) avec idempotence, version de carte, heures bonus, bonus (bienvenue, parrainage annulable, anniversaire), reprise papier, correction, expiration des tampons/cadeaux, délai minimal entre deux passages ; RGPD (export, suppression, purge des cartes jamais confirmées à 30 jours, réactivation des accords journalisée) ; double opt-in e-mail ; formule gratuite/essentiel/pro ; partenariats de quartier ; API caisse ; vue multi-établissements ; notifications internes (cloche) ; campagnes programmées et annulables ; fermeture d’un établissement.

**Parcours** : carte client instantanée + e-mail de bienvenue qui confirme l’adresse ; accès carte 180 jours puis redirection vers la récupération ; changement d’e-mail par le client ; création/modification/suppression de carte par l’équipe ; liste clients paginée ; profil public du commerce (adresse, téléphone, horaires, site, Instagram) affiché sur la carte ; export CSV clients/journal ; affiche A5 téléchargeable en image ; Google Wallet confirmé par rappel + `hasUsers` ; message Wallet expiré sans notification.

**Interface mobile** : barre du bas avec scan central, module « Lancez votre fidélité », écran Activité (période, KPI, À faire, onglets), fiches en panneaux bas d’écran, filtres en puces, sections repliables, Équipe/Abonnement/Quartier en cartes, pages client (inscription, carte, préférences) refaites, recadrage du logo, aide.

**Exploitation** : Dockerfile + instructions Coolify, `/api/health`, workflow GitHub `quality.yml`, ESLint, brouillons juridiques dans `docs/juridique/`.

## Reste à faire

### Bloquant avant ouverture
1. **Comptes Wallet** (dépend du propriétaire) : Apple Developer (Pass Type ID, certificat) et Google Wallet (émetteur, compte de service, accès de publication). Sans eux, pas de carte dans le téléphone ni de notifications gratuites.
2. **Base de production dédiée** : la base actuelle sert au développement et est partagée avec d’autres schémas. Créer une base (ou au moins un utilisateur) dédiée, appliquer `npm run db:migrate`, configurer les sauvegardes `pg_dump`.
3. **Données de test à supprimer** de la base actuelle : commerces « Démo Barbier » et « Démo Café », clients `client.demo@fidelia.local`, `client2.demo@fidelia.local`, invitation `second.gerant@fidelia.local`, compte `admin.demo@fidelia.local`. Une suppression est définitive : la faire valider.
4. **Pages juridiques en ligne** : les textes de `docs/juridique/` ne sont pas encore servis par l’application (aucune route `/mentions-legales`, `/cgu`, `/confidentialite`, `/sous-traitance`) ni liés depuis l’inscription, la carte et le menu « Plus ». Les faire relire par un juriste.
5. **Domaine e-mail** : SPF, DKIM et DMARC sur le domaine d’envoi ; idéalement une adresse dédiée au produit plutôt que `contact@yuky.fr`.
6. **Planificateur** : appeler `POST /api/jobs` chaque minute en production (vérifier la configuration Coolify).

### Important
7. **Mode hors ligne de la caisse** : aucune file d’attente locale des passages quand le réseau coupe (seule la dernière opération est rejouable).
8. **Application mobile (Capacitor)** : projet Android/iOS à créer, scanner natif, liens profonds, icônes et écrans de démarrage, publication sur les stores.
9. **Retours d’e-mails en SMTP** : les rebonds asynchrones et plaintes ne sont pas remontés (seuls les refus SMTP immédiats 5xx sont exclus).
10. **Tests de l’interface** : aucun test de bout en bout (Playwright) des parcours caisse, inscription et campagnes.
11. **Surveillance des erreurs** (Sentry ou équivalent) et en-têtes de sécurité (CSP) à vérifier en production.

### Hors périmètre du lancement gratuit
Stripe (abonnements), SMS (Twilio), assistant IA (clé `ANTHROPIC_API_KEY`).

## Points d’attention

- Secrets dans `.env` (base, R2, SMTP) et `.env.local` (secrets de session, `APP_ORIGIN=http://localhost:3002`). Ne jamais les committer.
- En local, le port 3000 est occupé par un autre programme : le serveur de développement tourne sur 3002 (`.claude/launch.json`).
- Le fichier vide `22.18` à la racine est ignoré par git et peut être supprimé.
- Vérifications avant chaque livraison : `npm run typecheck`, `npm test`, `npm run test:db`, `npm run build`.
