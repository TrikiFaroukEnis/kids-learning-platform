# Fiche de suivi — publication sur GitHub Pages (open source)

Objectif : publier BrightNest sur `https://<compte>.github.io/<dépôt>/` depuis un compte GitHub
personnel, en open source. La publication est compatible : l'application est 100 %
statique, toutes les URL sont relatives (`base: './'`) et le workflow
[.github/workflows/deploy.yml](../.github/workflows/deploy.yml) construit et publie `dist/`.

Cocher au fur et à mesure ; noter date et initiales.

## 1. Décisions préalables

| # | Décision | Choix | Fait |
| --- | --- | --- | --- |
| 1.1 | Compte et nom du dépôt (ex. `brightnest`) — l'URL sera `https://<compte>.github.io/brightnest/` | | ☐ |
| 1.2 | Dépôt **public** (GitHub Pages gratuit) | | ☐ |
| 1.3 | Licence du code (proposé : MIT) → fichier `LICENSE` | | ☐ |
| 1.4 | Licence du contenu : images OpenMoji **CC BY-SA 4.0** (attribution + partage à l'identique, déjà créditées dans « À propos ») ; textes et traductions (proposé : CC BY-SA 4.0) | | ☐ |
| 1.5 | Garder ou non `legacy/` (V2, ~50 Mo de JSON) dans le dépôt public — conseillé : **ne pas le publier** (le garder en local) | | ☐ |
| 1.6 | Statut annoncé : « version bêta, contenus en cours de relecture » (README) | | ☐ |

## 2. Contrôles avant le premier envoi

| # | Contrôle | Commande / où | Fait |
| --- | --- | --- | --- |
| 2.1 | Tests + build verts | `.\bn.ps1 check` | ☐ |
| 2.2 | Parcours de bout en bout verts | `.\bn.ps1 e2e` | ☐ |
| 2.3 | Aucune URL de registre privé dans le lockfile | `Select-String package-lock.json -Pattern '"resolved": "https://(?!registry\.npmjs\.org)'` → aucun résultat | ☐ |
| 2.4 | **Aucun secret** : pas de `.npmrc`, pas de mot de passe proxy, pas d'URL interne dans le code | `git grep -i -E "password|secret|api[_-]?key|auth[_-]?token|\.(corp|internal|local)/"` → aucun résultat hors cette ligne | ☐ |
| 2.5 | `.gitignore` exclut `node_modules/`, `dist/`, `public/images/emoji/`, `.staging/`, `test-results/`, `.npmrc` | `.gitignore` | ☐ |
| 2.6 | Ce dossier est la **racine** du dépôt (sinon le workflow n'est pas détecté) | `.github/workflows/deploy.yml` à la racine | ☐ |
| 2.7 | Test sous un sous-chemin comme Pages | `.\bn.ps1 preview` → http://localhost:4173/brightnest/ | ☐ |

## 3. Mise en ligne

Depuis un poste avec un accès réseau normal à github.com :

```powershell
git init -b main
git add .
git commit -m "BrightNest V3"
git remote add origin https://github.com/<compte>/<dépôt>.git
git push -u origin main
```

| # | Étape | Fait |
| --- | --- | --- |
| 3.1 | Dépôt créé sur GitHub (vide, sans README) | ☐ |
| 3.2 | Premier `git push` | ☐ |
| 3.3 | Settings → Pages → **Source : GitHub Actions** | ☐ |
| 3.4 | Onglet Actions : « Deploy to GitHub Pages » vert (tests + build + déploiement) | ☐ |
| 3.5 | URL publiée notée ici : `https://…` | ☐ |

## 4. Vérifications après publication (sur l'URL publique)

| # | Vérification | Android | iPad | PC (Edge) |
| --- | --- | --- | --- | --- |
| 4.1 | La page s'ouvre, logo et images visibles | ☐ | ☐ | ☐ |
| 4.2 | Premier lancement → profil → leçon complète | ☐ | ☐ | ☐ |
| 4.3 | Voix : arabe / anglais / français (noter la voix choisie) | ☐ | ☐ | ☐ |
| 4.4 | Installation « Ajouter à l'écran d'accueil » | ☐ | ☐ | ☐ |
| 4.5 | Mode avion → rechargement → l'application fonctionne | ☐ | ☐ | ☐ |
| 4.6 | Espace parent : code, sauvegarde / restauration | ☐ | ☐ | ☐ |

## 5. Mises à jour suivantes

1. `.\bn.ps1 check` et `.\bn.ps1 e2e` verts.
2. `git commit` puis `git push` : le workflow republie automatiquement.
3. Les appareils récupèrent la nouvelle version au chargement suivant (le service worker change de version
   à chaque build ; il peut falloir recharger deux fois).
4. Retour arrière : `git revert <commit>` puis `git push` (ou relancer le workflow d'un ancien commit).

## 6. Journal

| Date | Version / commit | Action | Par |
| --- | --- | --- | --- |
| | | | |
