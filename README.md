# BrightNest

Apprendre l'**arabe**, l'**anglais**, le **français** et l'**espagnol** en jouant, de **4 à 12 ans**.
Application web installable (PWA), 100 % statique (GitHub Pages), hors ligne,
sans compte ni serveur : profils et progression restent sur l'appareil.

- **Enfant** : avatar → (langue) → carte des mondes → leçon de 3–4 mini-jeux → étoiles.
  Tout est dit à voix haute ; aucune lecture n'est nécessaire pour naviguer.
- **Parent** (🔒, code PIN ou multiplication) : profils, âge → niveau automatique
  (modifiable), « lecture d'abord » ou « vocabulaire oral d'abord » par langue,
  langue des consignes, temps de jeu quotidien, suivi des progrès, voix,
  enregistrements, sauvegarde. Interface en français, arabe et anglais.

Le plan produit est dans [docs/plan-v3.md](docs/plan-v3.md), le guide de reprise
(commandes, règles, pièges) dans [docs/continuite.md](docs/continuite.md). L'ancienne V2
(arabe) est archivée dans [legacy/](legacy/README.md).

## Démarrer

Node.js ≥ 22.12. Toutes les commandes passent par [`bn.ps1`](bn.ps1)
(si les scripts sont bloqués : `powershell -ExecutionPolicy Bypass -File .\bn.ps1 <commande>`).

```powershell
.\bn.ps1 install   # dépendances + images OpenMoji
.\bn.ps1 dev       # http://localhost:5173
.\bn.ps1 check     # tests + build complet, avant chaque livraison
.\bn.ps1 e2e       # build + scénarios de bout en bout dans Microsoft Edge
.\bn.ps1 preview   # build servi sous /brightnest/ comme sur GitHub Pages
```

| Commande | Rôle |
| --- | --- |
| `.\bn.ps1 test` / `npm test` | Tests (Vitest + jsdom) |
| `.\bn.ps1 build` / `npm run build` | Images + vérification TypeScript + build dans `dist/` |
| `.\bn.ps1 add <paquet> [-Dev]` | Ajoute une dépendance |
| `.\bn.ps1 images` | Recopie les SVG OpenMoji utilisés |
| `.\bn.ps1 build-words` | Régénère les listes de mots des 4 langues depuis `tools/lexicon/` |

### Dépendances

Les dépendances viennent du registre npm public (`registry.npmjs.org`), comme
la CI GitHub qui exécute `npm ci`. L'URL des paquets du `package-lock.json` doit
rester publique : un fichier `.npmrc` ou une URL de miroir privé ne doit jamais
être commité.

Sur un poste avec proxy ou miroir npm imposé par le réseau, garder ces réglages
dans l'environnement local, jamais dans le dépôt :

- proxy : `HTTP_PROXY` / `HTTPS_PROXY` (et `NO_PROXY=localhost,127.0.0.1`) ;
- miroir : `npm config set registry <url-du-miroir>` (réglage utilisateur) ;
- proxy qui ré-signe le TLS : `NODE_OPTIONS=--use-system-ca` pour que Node
  fasse confiance au magasin de certificats du système.

## Charte graphique

Charte BrightNest d'origine, sobre (« plateforme pro ») : vert `#155f57` / `#003d30`
pour les actions, or `#e5a51b` en accent seulement, fond menthe `#f0f7f3`, cartes crème
`#fffefa` à bordure fine `#c9ddd5`, police système. Toutes les couleurs sont dans
[src/styles/tokens.css](src/styles/tokens.css) ; n'en ajouter nulle part ailleurs.

## Déploiement GitHub Pages

Le workflow [.github/workflows/deploy.yml](.github/workflows/deploy.yml) teste,
construit et publie `dist/` à chaque push sur `main` (Settings → Pages →
Source : *GitHub Actions*). Ce dossier doit être la racine du dépôt GitHub.
Toutes les URL sont relatives (`base: './'`) : le site fonctionne à la racine
d'un domaine comme sous `https://<user>.github.io/<repo>/`.

## Architecture

```
src/
  app/        App (routes), contexte (store, audio), routes
  child/      accueil enfants, choix de langue, carte, lecteur de leçon, célébration
  parent/     porte parentale, premier lancement, profils, progrès, voix, réglages
  games/      mini-jeux : ChoiceGame (écoute-touche, image→mot, dictée, première lettre),
              MemoryGame, SpellGame, DiscoverGame ; logic.ts = logique pure testée
  content/    types, packs ar/en (lettres, mots, syllabes, consignes), curriculum
  core/       audio (service unique, voix, enregistrements, effets), données, progrès, i18n
  styles/     main.css
tools/        import du lexique, synchro OpenMoji, plugin service worker
public/       marque, manifeste PWA, audio/<langue>/index.json
legacy/       V2 archivée (non servie)
```

### Voix : ordre de priorité

Le service [audio-service.ts](src/core/audio/audio-service.ts) est l'unique
point d'entrée sonore ; `say()` se termine toujours (jamais de jeu bloqué).

1. **Enregistrement du parent** (Espace parent → Voix → « Enregistrer votre voix »),
   stocké dans IndexedDB : idéal pour les lettres et les harakat.
2. **Fichier audio livré** : déposer `public/audio/<ar|en|fr|es>/lettre-ba.mp3` et le
   déclarer dans `public/audio/<ar|en|fr|es>/index.json` :
   `{ "files": { "letter:ba": "lettre-ba.mp3", "syllable:ba-a": "ba-a.mp3", "word:lion": "lion.mp3" } }`.
3. **Voix du navigateur** : la meilleure voix (« Natural », « Online », « Enhanced »…,
   puis la région ar-SA / en-US / fr-FR / es-ES), choix du parent prioritaire, voix suivante
   si la première échoue, ou la langue seule si l'appareil ne liste pas ses voix.
   Astuce : Microsoft Edge offre gratuitement des voix « Natural » de grande qualité.
4. **Texte** : sans voix pour la langue (ou son coupé), la consigne s'affiche en grand en haut du jeu
   et y reste jusqu'à la consigne suivante (rien à toucher) ; sinon elle apparaît dans la bulle de la chouette.

Chaque jeu attend 0,7 s avant la première consigne (le temps de voir l'écran). Le débit par défaut
(arabe 0,9, anglais 0,92, français et espagnol 0,95) évite l'effet robotique des voix trop ralenties ; l'onglet Voix
signale une voix standard et conseille une voix « Online (Natural) » d'Edge.

### Contenu

- Tout le lexique de la V2 : 1 756 concepts partagés entre les langues (identifiant = concept anglais,
  [tools/lexicon/](tools/lexicon/)) → 1 670 mots arabes vocalisés, 1 356 anglais, 1 309 français et 1 316 espagnols
  (noms avec article, verbes, adjectifs), niveau 1–3. Environ 377 mots ont une image (jamais deux mots pour la même) :
  ils servent aux jeux d'images ; les autres aux mondes « Lire · … » (mot entendu, épeler, « que veut dire ce mot ? »
  dans la langue de l'enfant).
- Variété : un mot n'est jamais demandé deux fois dans un même jeu, les mauvaises réponses viennent de tout le thème,
  les thèmes longs sont découpés en mondes de 8 leçons alternés sur la carte.
- Arabe : 28 lettres (+ 6 syllabes chacune : courtes et longues). Anglais : 26 lettres, 12 sons (sh, ch, th…),
  48 *sight words*. Français : 26 lettres, 66 syllabes simples (ba, bi, bo…), 12 sons (ou, on, an/en, in, oi, au/eau…)
  et 48 mots outils. Espagnol (Espagne) : 27 lettres avec ñ, 60 syllabes simples, 7 sons (ch, ll, rr, que/qui,
  gue/gui, ce/ci, ge/gi) et 40 mots fréquents.
- 32 histoires courtes dans les 4 langues ([stories.json](src/content/stories.json)), chaque page illustrée par une scène
  ([story-scenes.json](src/content/story-scenes.json) : décor dessiné + personnages OpenMoji), avec questions à réponse en image :
  écoutées à 6–7 ans, lues dès 8 ans (+ phrase ↔ image et mots à remettre en ordre).
- 12 dialogues à trous du quotidien dans les 4 langues ([dialogues.json](src/content/dialogues.json)), dès 8 ans ;
  dictée au clavier à l'écran (alphabet + accents ou formes de hamza) à 11–12 ans.
- **Géographie** (🌍, fr/ar/en/es) : les continents sur la carte, la Tunisie en profondeur (villes et sites par
  région, îles de Djerba à La Galite), 194 pays avec drapeau et capitale ; découvrir, trouver sur la carte,
  questions. Cartes [Natural Earth](https://www.naturalearthdata.com/) (domaine public), frontières selon
  l'usage scolaire tunisien (Palestine, capitale Al-Qods ; Sahara occidental inclus au Maroc).
- Le curriculum ([curriculum.ts](src/content/curriculum.ts)) génère mondes et leçons
  pour chaque langue × tranche d'âge (4–5, 6–7, 8–10, 11–12) × parcours (lecture / oral).
  Les tests vérifient que chaque activité de chaque combinaison est jouable ;
  `.\bn.ps1 e2e` joue une leçon complète dans Edge.

## Crédits

Images : [OpenMoji](https://openmoji.org) — CC BY-SA 4.0. Lexique arabe vocalisé
repris du corpus V2 ; traductions anglaises, françaises et espagnoles (`tools/lexicon/*.json`, `tools/build-stories.mjs`,
`src/content/dialogues.json`) : revue humaine encore à faire.
