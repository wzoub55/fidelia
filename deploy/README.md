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

## Sauvegardes et reprise

Le service Compose `recovery` sauvegarde les schémas PostgreSQL `fidelia` et `fidelia_private` du projet chaque jour à 02 h UTC (`BACKUP_HOUR_UTC`). Il rattrape un cycle manqué au démarrage et retente après une heure en cas d’échec. En mode Coolify Dockerfile seul, déployer ce service séparément avec sa configuration et son volume. Utiliser une seule instance. L’image de reprise utilise PostgreSQL 16 comme la production actuelle.

Chaque cycle prend un instantané en lecture seule, téléverse l’archive et son manifeste dans le bucket R2 configuré sous `backups/rudia/<id>/`, puis les télécharge. Il vérifie SHA-256, restaure dans un cluster temporaire isolé et compare tables, migrations et totaux des commerces, cartes, mouvements et livraisons. Le reçu `receipt.json` confirme le succès. La sonde du service signale un échec après 26 heures sans cycle réussi. Raccorder cette sonde à la supervision de l’hôte. Vérifier dans Cloudflare que le bucket reste privé, y compris les domaines publics, et définir la durée de conservation pour le seul préfixe des sauvegardes. Le script conserve les archives distantes.

Pour refaire un exercice depuis le service, utiliser `docker compose exec recovery node scripts/recovery.mjs drill ID`. Pour un nouveau point de reprise immédiat, utiliser `cycle` à la place de `drill ID`. Sur un poste équipé de PostgreSQL, utiliser `npm run db:recovery -- drill ID`. La variable facultative `RUDIA_PG_BIN` désigne le dossier des outils. Pour une reprise réelle, préparer une destination de production vide, utiliser des outils compatibles avec la version ayant écrit l’archive, rétablir les rôles, propriétaires et privilèges de production, vérifier les objets et totaux avant de changer la connexion. Les logos R2, variables Coolify, certificats Wallet et secrets ont un cycle de conservation séparé.

## Programmer et lever une maintenance

La commande se lance dans le conteneur applicatif avec le volume persistant `rudia_maintenance`. Remplacer DÉBUT et FIN par deux dates ISO futures avec leur décalage horaire explicite.

1. Depuis l’hôte, exécuter `docker compose exec app node scripts/maintenance.mjs plan DÉBUT FIN`. Dans le terminal du service Coolify, exécuter simplement `node scripts/maintenance.mjs plan DÉBUT FIN`. Conserver l’identifiant affiché. La commande `status` affiche le créneau enregistré. Avant le début, `cancel ID` permet de l’annuler.
2. À l’heure de début, contrôler une page et un appel API. Les deux doivent renvoyer HTTP 503 avec `Retry-After`. Le planificateur et les webhooks reçoivent aussi 503. La sonde de disponibilité `/api/health?probe=readiness` reste accessible. Attendre la fin des opérations déjà engagées et suspendre les autres producteurs qui écrivent directement en base.
3. Prendre un point de reprise pendant la suspension, conserver son reçu et la révision déployée. Effectuer les migrations autorisées, exécuter `node scripts/production.mjs` dans la nouvelle version et vérifier la sonde de disponibilité. Si un contrôle échoue, garder la maintenance active et évaluer la restauration ou le retour de version avant toute réouverture.
4. Lorsque les contrôles réussissent, exécuter `node scripts/maintenance.mjs end ID` dans le conteneur applicatif. Vérifier le retour de la page publique, du planificateur et des webhooks. La fin prévisionnelle ne rouvre pas automatiquement le service.

Pour la première livraison du mécanisme, l’ancienne version en ligne ignore le fichier de fenêtre. Si la livraison exige déjà une migration, mettre le domaine en maintenance au niveau du reverse proxy, suspendre aussi les appels internes des jobs et attendre la fin des opérations en cours. Garder cette protection jusqu’à la validation du nouveau conteneur. Lors des déploiements suivants, conserver le même volume d’une version à l’autre. Un verrou `writer.lock` résiduel après une interruption de la commande exige de vérifier qu’aucune commande de planification ne tourne avant de le retirer.

## E-mails et Wallet

- Publiez les enregistrements SPF et DKIM prescrits par le prestataire de messagerie et une politique DMARC alignée sur l’adresse d’envoi. Vérifiez les sélecteurs DKIM auprès du prestataire. Le rapprochement des plaintes et rebonds différés nécessite les événements du prestataire. L’intégration `/api/webhooks/resend` gère ces événements lorsque Resend est configuré comme transport.
- Renseignez les certificats et identifiants de passe Apple, puis confirmez les installations et mises à jour sur iPhone.
- Renseignez le compte de service et l’émetteur Google Wallet. Obtenez l’accès de publication, puis validez l’enregistrement et les notifications sur Android.
- Gardez les SMS et Stripe hors du lancement gratuit. Dans Administration, validez chaque établissement avant d’autoriser ses campagnes e-mail. Les envois marketing manuels, programmés et automatiques partagent le quota mensuel de l’établissement et un plafond global de 5 000 destinataires facturables ou réservés par mois UTC. Les e-mails transactionnels suivent leurs propres règles. Les établissements existants doivent aussi être validés après la migration. Pour publier les documents légaux, complétez et validez les brouillons dans `docs/juridique/`.

## Recette publique en lecture seule

Après démarrage de l’instance existante, installez Chromium avec `npx playwright install chromium`, renseignez `RUDIA_E2E_URL` et, pour tester l’affiche, `RUDIA_E2E_PUBLIC_SHOP`. Exécutez `npm run test:e2e`. Les tests consultent l’accueil, le contrôle de santé, le manifeste de la carte et l’affiche d’un commerce existant. Ils ne soumettent aucune inscription ni demande de connexion.

## Application native

Le pilote web se valide d’abord sur les appareils cibles avec le domaine HTTPS, les Wallet, la caméra et la reconnexion. Les projets Capacitor, le scanner natif, la signature Android et iOS, les builds et les soumissions aux stores restent à réaliser. La PWA de caisse conserve en attente un passage sur une carte déjà ouverte sur cet appareil lors d’une coupure. La validation finale passe par le serveur après reconnexion.

## Publication des documents de YUKY

Monter un répertoire en lecture seule dans le conteneur et définir son chemin absolu dans `RUDIA_APPROVED_LEGAL_DIR`. Il accepte les quatre noms de fichier de `docs/juridique/`. Placer uniquement des textes finalisés dans ce répertoire. Les titres de niveau deux et les paragraphes en texte simple sont pris en charge. L’application propose le contact du support lorsqu’un document manque. La recette doit contrôler le contenu affiché sur les quatre pages.

La liste explicite `RUDIA_ADMIN_EMAILS` détermine les administrateurs à chaque requête de l’équipe. Pour révoquer le dernier administrateur configuré, conserver la variable définie avec une valeur vide. Vérifier les droits du compte sortant lors de sa prochaine requête.
