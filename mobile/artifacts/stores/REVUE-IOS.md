# Rudia 1.0 — tournage sur iPhone

## Avant d’emprunter l’iPhone

Attendre que TestFlight propose le bouton **Installer** au testeur. Prévoir un appareil physique à jour, une adresse de test dont le titulaire peut lire les codes, et un ordinateur pour afficher le QR du commerce de revue. Les identifiants privés du commerce restent réservés aux personnes autorisées. Utiliser un compte distinct et jetable pour la séquence de suppression.

## Pendant l’enregistrement

1. Installer Rudia depuis TestFlight. Activer le mode Concentration et masquer les aperçus des notifications. Relever le modèle et la version d’iOS.
2. Depuis l’écran d’accueil, lancer l’enregistrement d’écran, puis toucher l’icône Rudia. Montrer « Au comptoir » et « Ouvrir la caisse ».
3. Montrer la première connexion d’un compte jetable via un code reçu sur une boîte de test. Lire le code sur un autre appareil. Masquer les codes et identifiants sensibles dans la vidéo transmise.
4. Sur l’ordinateur, ouvrir https://rudia.yuky.fr/inscription/commerce-revue-rudia et inscrire une carte dédiée au tournage avec une adresse de test accessible. Afficher cette carte sur l’ordinateur. Sur l’iPhone, montrer la connexion au commerce de démonstration et scanner le QR de cette carte depuis la caisse. L’affiche d’inscription et la carte client ont deux QR différents.
5. Dans « Mon affiche QR », utiliser le lien https://rudia.yuky.fr/inscription/commerce-revue-rudia et montrer l’affiche téléchargée. Si un logo de démonstration est utilisé, montrer la confirmation des droits. N’afficher aucune donnée de client réel.
6. Revenir au compte jetable. Ouvrir « Supprimer mon compte Rudia », vérifier l’adresse affichée et montrer la demande confirmée. Garder le compte partagé des examinateurs disponible. Le traitement par YUKY est manuel et fait l’objet d’une confirmation par e-mail.
7. Arrêter l’enregistrement. Remettre le fichier original au responsable de la soumission et indiquer appareil, version iOS et build. Avant l’envoi à Apple, vérifier la lisibilité et masquer les secrets.

## Notes en anglais pour App Review

Rudia helps independent shops in France replace paper loyalty cards. Store managers configure their loyalty program, and authorized staff look up customers’ loyalty cards at the counter. Customers can enroll through the shop’s public link. The launch offer is free up to 50 active customers per shop. There are no paid features to unlock in this release.

Launch Rudia and tap “Ouvrir la caisse”. Use the dedicated merchant credentials in the secure sign-in fields. Merchant managers and sellers use the same sign-in screen. Managers also manage the program and staff permissions. To try the native poster feature, open “Mon affiche QR” and enter https://rudia.yuky.fr/inscription/commerce-revue-rudia. The downloaded poster can be displayed offline. Use the registration poster to enroll and the individual loyalty card QR to look up that card at the counter.

Rudia operates its own web application, account authentication and PostgreSQL database. Hostinger SMTP delivers sign-in emails. Cloudflare R2 is used for configured image storage and backups. Wallet integrations support loyalty passes where enabled. Camera frames used to read a QR code are processed on the device. Staff can initiate permanent account deletion on the dedicated page at https://rudia.yuky.fr/suppression-compte. YUKY processes the verified request manually and confirms completion by email.

Distribution is configured for France. This is a merchant loyalty service. Shop managers can upload branding for their own shop and must affirm their rights before saving a new logo. They can remove the logo in program settings. Report inappropriate branding to contact@yuky.fr with the shop name for investigation.

Before resubmission, add the physical-device recording and its device, OS and build details. Verify the review credentials and describe any additional active integrations or role-specific demo access in the private review fields.
