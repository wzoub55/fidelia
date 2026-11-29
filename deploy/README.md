# Exploitation de Rudia

## Base de production

Rudia utilise PostgreSQL directement via `pg`. Créez une base et un rôle dédiés à Rudia, sans rôle superutilisateur ni appartenance à un rôle d’un autre projet. Limitez le réseau aux hôtes applicatifs, utilisez TLS vérifié et utilisez un rôle de migration propriétaire distinct du rôle PostgreSQL de l’application. Le rôle applicatif doit pouvoir utiliser les schémas, appeler les fonctions requises et accéder aux tables et séquences nécessaires, avec les privilèges DML requis. Réservez la création et la modification du schéma au rôle de migration. Si le cluster héberge d’autres projets, vérifiez aussi leurs droits `CONNECT` accordés à `PUBLIC` et les règles `pg_hba.conf` avec l’administrateur.

Pour la bascule de la base partagée, relevez les versions de PostgreSQL source et cible, suspendez les écritures le temps du transfert et sauvegardez `fidelia` et `fidelia_private`. Sur la nouvelle base de production dédiée, restaurez avec un compte autorisé et attribuez les schémas à l’identité Rudia, puis appliquez les migrations en attente. Comparez en lecture seule les migrations appliquées et les totaux attendus avant de modifier `DATABASE_URL`. Conservez l’ancienne base en lecture seule pendant la période de retour arrière convenue.

`npm run check:production` vérifie l’accessibilité et la présence des migrations. `npm run db:migrate` modifie le schéma et s’exécute une fois pendant la mise en service. Les vérifications sur données réelles restent en lecture seule. Les scénarios `test:db` et `db:check` exécutent des écritures dans une transaction et ne font pas partie de la recette de production.

## Domaine et lancement

Sur l’hôte de production, renseignez `.env.production` à partir de `.env.example`, avec `APP_ORIGIN=https://votre-domaine`, les secrets, la connexion PostgreSQL et `JOBS_EXPECTED=true`. Créez les enregistrements DNS vers l’hôte et autorisez les ports HTTPS et HTTP nécessaires à Caddy. Vérifiez les services existants avant le lancement. Si un proxy est déjà en place, utilisez-le et reprenez le routage de Caddy sans ouvrir un second service sur les mêmes ports.

Exécutez la migration une fois avec la configuration de production, puis lancez `docker compose --env-file .env.production up -d --build`. Les services se chargent de l’application, de l’appel à `/api/jobs` toutes les minutes et du certificat HTTPS. Si le planificateur est déjà géré par l’hébergeur, utilisez une seule méthode d’appel. Le secret du planificateur voyage dans un en-tête Bearer.

Configurez la supervision de `GET /api/health` sur HTTPS. La route devient indisponible si la base ne répond plus, si la file Wallet présente un retard important quand elle est active, ou si aucune exécution réussie des jobs n’est enregistrée depuis cinq minutes. Collectez les logs structurés des services et faites remonter les erreurs `rudia.request_failure` et `rudia.jobs_failure`. Le point de contrôle et les logs sont prêts à raccorder au système d’alertes de l’hébergeur.

Pour Stripe, abonnez le webhook aux événements Checkout utilisés, aux changements d’abonnement et à `invoice.paid` et `invoice.payment_failed`. En déploiement derrière un proxy, assurez-vous que le premier élément de `X-Forwarded-For` est établi par le proxy de confiance. Les destinataires d’inscription et de récupération ont également une limite indépendante de l’adresse IP.

## Déploiement sur Coolify

Pour déployer le site et son planificateur ensemble, sélectionnez **Docker Compose** avec le fichier `/compose.coolify.yaml`. Associez `https://rudia.yuky.fr:3000` au service `app`. Coolify route `https://rudia.yuky.fr` vers le port interne 3000. Les limites d’images s’appliquent par instance. Le proxy doit contrôler le premier élément de `X-Forwarded-For`. Pour plusieurs instances, appliquez aussi un quota partagé au proxy ou au CDN. Le service `jobs` appelle l’application par le réseau interne.

Pour déployer le site seul, sélectionnez **Dockerfile**, répertoire de base `/`, fichier `/Dockerfile`, port exposé `3000` et domaine `https://rudia.yuky.fr`. Avec ce mode, les campagnes et tâches planifiées ont besoin d’un planificateur séparé. Une tâche Coolify `* * * * *` exécutant `JOBS_ORIGIN=http://127.0.0.1:3000 node /app/scripts/jobs.mjs` dans le conteneur convient. Configurez `JOBS_EXPECTED=true` une fois la tâche active.

Renseignez les variables d’exécution dans Coolify à partir de `.env.example`. `APP_ORIGIN` vaut `https://rudia.yuky.fr`. `DATABASE_URL` doit utiliser le PostgreSQL de production et être joignable depuis Coolify. `DATABASE_SSL=verify` active la vérification TLS pour un serveur PostgreSQL configuré avec un certificat valide. Le conteneur vérifie les migrations au démarrage. `SUPPORT_EMAIL` alimente la page `/aide`. Les clés Wallet se renseignent dans les variables d’exécution de Coolify.

Après le lancement, vérifiez `https://rudia.yuky.fr/api/health` et `https://rudia.yuky.fr/aide`.
Le contrôle de démarrage Docker utilise `/api/health?probe=readiness`. Le contrôle public `/api/health` renvoie 503 si un certificat Wallet configuré est invalide, expiré ou expire dans les 30 jours, ou si une tâche Wallet a atteint huit tentatives. Raccordez ce contrôle à la supervision externe. Après correction, la vue Administration permet de relancer les tâches Wallet en échec. Passez `GOOGLE_WALLET_PUBLISHED` à `true` après l’accord de publication de Google.

## Sauvegardes

Installez un `pg_dump` compatible avec la version de PostgreSQL sur le serveur de sauvegarde. Chargez la configuration de production, indiquez un emplacement privé hors dépôt avec `RUDIA_BACKUP_DIR`, puis planifiez `npm run db:backup`. Installez aussi `pg_restore` et AWS CLI. Configurez `RUDIA_BACKUP_S3_URI=s3://<bucket-prive>/<prefixe>`, ainsi que `RUDIA_BACKUP_S3_ENDPOINT` pour un fournisseur compatible S3. Utilisez des identifiants dédiés au préfixe de sauvegarde, distinct du stockage des logos, et activez le chiffrement et la rétention côté fournisseur. Le script vérifie le catalogue de l’archive puis la copie vers le stockage distant. Si le transfert échoue, la copie locale est conservée et le script renvoie un échec. L’option `--local-only` produit uniquement la copie locale. Planifiez un exercice de restauration autorisé à partir d’une archive téléchargée, sur une destination de reprise isolée. Vérifiez le schéma, la liste des migrations et les totaux attendus après restauration.

## E-mails et Wallet

- Publiez les enregistrements SPF et DKIM prescrits par le prestataire de messagerie et une politique DMARC alignée sur l’adresse d’envoi. Vérifiez les sélecteurs DKIM auprès du prestataire. Le rapprochement des plaintes et rebonds différés nécessite les événements du prestataire. L’intégration `/api/webhooks/resend` gère ces événements lorsque Resend est configuré comme transport.
- Renseignez les certificats et identifiants de passe Apple, puis confirmez les installations et mises à jour sur iPhone.
- Renseignez le compte de service et l’émetteur Google Wallet. Obtenez l’accès de publication, puis validez l’enregistrement et les notifications sur Android.
- Gardez les SMS et Stripe hors du lancement gratuit. Dans Administration, validez chaque établissement avant d’autoriser ses campagnes e-mail. Les envois marketing manuels, programmés et automatiques partagent le quota mensuel de l’établissement et un plafond global de 5 000 destinataires facturables ou réservés par mois UTC. Les e-mails transactionnels suivent leurs propres règles. Les établissements existants doivent aussi être validés après la migration. Pour publier les documents légaux, complétez et validez les brouillons dans `docs/juridique/`.

## Recette publique en lecture seule

Après démarrage de l’instance existante, installez Chromium avec `npx playwright install chromium`, renseignez `RUDIA_E2E_URL` et, pour tester l’affiche, `RUDIA_E2E_PUBLIC_SHOP`. Exécutez `npm run test:e2e`. Les tests consultent l’accueil, le contrôle de santé, le manifeste de la carte et l’affiche d’un commerce existant. Ils ne soumettent aucune inscription ni demande de connexion.

## Application native

Le pilote web se valide d’abord sur les appareils cibles avec le domaine HTTPS, les Wallet, la caméra et la reconnexion. Les projets Capacitor, le scanner natif, la signature Android et iOS, les builds et les soumissions aux stores restent à réaliser. La PWA de caisse conserve en attente un passage sur une carte déjà ouverte dans le même onglet lors d’une coupure. La validation finale passe par le serveur après reconnexion.
