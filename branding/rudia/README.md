# Identité visuelle Rudia

Le R associe l’initiale de Rudia à un trait qui se replie pour évoquer le retour. Le violet principal, les neutres et la typographie Plus Jakarta Sans Variable viennent du site actuel. Les couleurs d’interface sont documentées dans [palette.css](palette.css) et illustrées dans [apercu.html](apercu.html). Le contour violet clair est destiné aux fonds blancs. Le séparateur clair est décoratif. L’avertissement ajoute une couleur de texte dédiée à la palette.

## Logos

| Composition | Utilisation |
| --- | --- |
| R seul | Icône, avatar et espaces réduits |
| Logo horizontal | En-tête, e-mail et support large |
| Logo vertical | R au-dessus de « rudia », pour les supports carrés |
| Logotype seul | Le mot « rudia » sans le symbole |

Chaque composition est disponible en violet, blanc et noir sur fond transparent, en blanc sur violet, et en violet sur blanc ou lavande. Les dossiers contiennent le SVG pour une mise à l’échelle, le PNG pour les interfaces et outils d’import, le WebP pour le web et une sélection PDF vectorielle pour l’impression. Utiliser le logo transparent blanc sur fond suffisamment sombre. Pour une petite icône, choisir le R seul.

## Contrastes mesurés

| Combinaison | Rapport |
| --- | --- |
| Blanc sur violet principal | 6,93:1 |
| Blanc sur violet au survol | 8,03:1 |
| Violet sur lavande | 5,91:1 |
| Encre sur fond de page | 15,57:1 |
| Texte secondaire sur fond de page | 5,22:1 |
| Texte de succès sur son fond | 5,93:1 |
| Texte d’avertissement sur son fond | 6,44:1 |
| Texte d’erreur sur son fond | 6,22:1 |
| Texte d’information sur son fond | 6,07:1 |
| Contour de focus sur blanc | 3,05:1 |

Les paires de texte listées atteignent le niveau AA pour le texte courant. Les valeurs s’appliquent aux paires affichées. [Référence WCAG](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html)

## Application

Le dossier `app/` contient le favicon SVG et ICO, l’icône Apple Touch 180 px, les icônes PWA de 192 et 512 px avec variantes maskables, et un visuel carré plein fond de 1 024 px.

## Apple Wallet

Le dossier `wallet/apple/` contient les PNG à 1×, 2× et 3× pour un modèle `storeCard`. Il comprend l’icône de 38 × 38 pt, le logo de 160 × 50 pt et le bandeau de 375 × 144 pt. Le logo et le bandeau sont conçus pour un pass avec `backgroundColor` en `rgb(99, 53, 216)` et `foregroundColor` et `labelColor` en `rgb(255, 255, 255)`. Laisser le champ `logoText` vide si le nom figure déjà dans l’image. [Consignes Apple Wallet](https://developer.apple.com/design/human-interface-guidelines/wallet)

## Google Wallet

| Fichier | Destination |
| --- | --- |
| `issuer-profile.png` | Logo du profil émetteur, PNG carré 1 024 × 1 024 px |
| `program-logo.png` | Champ `programLogo`, PNG carré 1 024 × 1 024 px avec marge pour le masque circulaire |
| `wide-logo.png` | Logo large facultatif pour le modèle de carte violet, PNG transparent 1 280 × 400 px |
| `hero.png` | Visuel facultatif `heroImage`, PNG 1 032 × 812 px sans texte |

Pour le modèle Rudia, définir `hexBackgroundColor` sur `#6335D8`. Pour une intégration par API, héberger les images du pass à des URL HTTPS accessibles. [Consignes Google Wallet](https://developers.google.com/wallet/retail/loyalty-cards/resources/brand-guidelines)

Les fichiers de carte Rudia servent à un modèle de démonstration. Chaque enseigne conserve son propre nom, son logo et ses couleurs sur ses cartes de fidélité.

## Création du logo

Concept généré avec ImageGen intégré, puis vectorisé et décliné dans le violet du site. Prompt de création du concept initial ci-dessous.

> Use case: logo-brand. Design ONE finished horizontal logo lockup for Rudia, a merchant loyalty platform for small stores, about the pleasure of coming back. On the left, an original compact capital R monogram built from a single clearly legible geometric ribbon: the leg subtly folds leftward to hint at a return motion, integrated in the letter, without a separate arrow or circle. Pair with clean custom lowercase lettering spelling exactly “rudia” (r-u-d-i-a), warm bold modern geometric sans with a carefully proportioned distinctive dot. Layout on wide landscape canvas, icon left, visible clear gap of one half an icon width between icon and lettering, wordmark right, both centered vertically and tightly balanced, wide transparent margins. Every visible mark and letter in identical solid deep evergreen #092B27. The same exact solid ink fill throughout, no additional color, flat 2D forms, use true transparent alpha outside and inside counters. Contemporary, carefully drawn, friendly, easily readable as a small checkout app mark. No text other than rudia, no samples, no mockup, no border, no tiles, no background color, no stroke outline, no gradient, no shadow, no texture, no lighting or decorative lines. Large production-ready mark with crisp smooth boundaries.

