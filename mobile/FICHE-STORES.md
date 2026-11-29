# Rudia · Dossier de publication

## Fiche française

**Nom**  
Rudia

**Sous-titre App Store**  
Votre caisse de fidélité

**Description courte Google Play**  
Scannez les cartes de fidélité et gardez votre affiche QR au comptoir.

**Description**

Rudia accompagne les commerces de proximité au comptoir. Ouvrez votre caisse, retrouvez une carte par son QR ou son code, puis confirmez le passage ou la remise du cadeau. Votre équipe utilise son accès commerçant pour gérer le programme.

Enregistrez le lien d’inscription de votre commerce dans « Mon affiche QR ». Une fois téléchargée, l’affiche reste consultable sur le téléphone, même hors connexion. Partagez le lien pour permettre à vos clients de créer leur carte dans le navigateur.

L’offre de lancement est gratuite jusqu’à 50 clients actifs par commerce. Lorsque le plafond est atteint, les clients inscrits continuent à cumuler des passages et à utiliser leurs cadeaux.

**Mots-clés Apple**  
fidélité,commerce,caisse,carte,tampon,client,récompense,QR,boutique

**Positionnement**  
Application pour les équipes commerçantes. Catégorie proposée Business / Économie et entreprise. Langue de publication française. Identifiant Android et iOS `fr.yuky.rudia`, version 1.0, build 1. Support public [Aide Rudia](https://rudia.yuky.fr/aide).

## Préparation de la revue

L’écran « Au comptoir » et la configuration de l’affiche sont accessibles sans connexion. « Ouvrir la caisse » présente le site dans le navigateur sécurisé du téléphone. Pour tester l’affiche, fournir aux équipes de revue un lien public d’inscription d’un commerce pilote autorisé. Pour la caisse, fournir un accès réservé à la revue, fonctionnel pendant tout l’examen avec un moyen de connexion utilisable par l’équipe de revue. Les captures de caisse utilisent le commerce fictif Café des Halles et la cliente fictive Camille.

Le formulaire de confidentialité doit couvrir la caisse hébergée, les données de compte, les opérations de fidélité, les données clients et les prestataires réellement actifs. La page publique de confidentialité doit contenir le texte final. Vérifier le parcours de demande de suppression du compte commerçant et fournir son URL publique à Google. La fermeture d’un établissement et l’effacement d’un compte utilisateur sont deux opérations à vérifier séparément.

Pour une première diffusion, installer l’APK sur un Android physique et passer par TestFlight sur iPhone. Contrôler en particulier la caméra dans le navigateur intégré, le retour à l’accueil, le partage système, la conservation de l’affiche après redémarrage hors ligne et les liens de récupération. Confirmer la validité des déclarations export et des formulaires App Privacy / Data Safety avant envoi en revue.

## Reproduire les livrables

Depuis la racine du dépôt, installer les dépendances avec `npm ci`, puis `npm --prefix mobile ci` et `npm --prefix mobile run sync`. Les ressources graphiques des plateformes sont déjà versionnées. Le script `node mobile/store-captures.mjs` utilise Chromium Playwright pour produire quatre écrans par format, l’icône Play et la bannière. Les fichiers locaux sont dans `mobile/artifacts/stores`. Les captures de la caisse interceptent les données de la session. Elles ne valident aucun passage.

Sur le poste de signature Windows, `mobile/android-release.ps1` génère les fichiers APK et AAB avec la clé Rudia existante. La clé PKCS12 et son mot de passe protégé par Windows se trouvent dans `%LOCALAPPDATA%/YUKY/Rudia/signing`. Prévoir une sauvegarde hors poste de la clé et du mot de passe dans le coffre de l’éditeur. Le fichier DPAPI dépend du compte Windows qui l’a créé.

Sur Codemagic, le workflow simulateur livre un ZIP pour simulateur, une archive iPhone à signer et une capture iPhone. Le workflow distribution utilise le certificat et le profil App Store pour `fr.yuky.rudia` et exporte l’IPA. La publication sur les stores est une opération ultérieure.

Formats de référence : [captures App Store](https://developer.apple.com/help/app-store-connect/reference/app-information/screenshot-specifications/) et [visuels Google Play](https://support.google.com/googleplay/android-developer/answer/9866151).
