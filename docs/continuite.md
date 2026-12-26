# Continuité du projet BrightNest

Document de reprise : tout ce qu'il faut savoir pour continuer le travail
(développeur ou session IA). À tenir à jour à chaque livraison.

- Plan produit et feuille de route : [plan-v3.md](plan-v3.md)
- Présentation et architecture : [../README.md](../README.md)
- Ancienne V2 : [../legacy/README.md](../legacy/README.md)

## 1. État au 25/12/2026 (soir)

| Domaine | État |
| --- | --- |
| Application V3 (Vite + TypeScript + Preact, PWA statique) | Fonctionnelle : 194 tests unitaires + 11 scénarios de bout en bout (Edge) verts, build OK, hors ligne vérifié |
| Vocabulaire | **Lexique complet de la V2** : 1 756 concepts (`tools/lexicon/concepts.json`) → 1 670 mots arabes, 1 356 anglais, 1 309 français, 1 316 espagnols, dont ~377 illustrés ; les autres servent aux jeux de lecture (mot entendu, épeler, sens du mot). La V2 annonçait ~4 000 « mots » : c'étaient 4 272 formes (article, cas, pause) de 1 771 mots |
| Géographie | Entrée « 🌍 Géographie » (accueil langues et carte) : continents, Tunisie (31 villes et sites par région, 6 îles), 194 pays (drapeau, capitale) en fr/ar/en/es ; 3 jeux (découvrir sur la carte, trouver sur la carte, questions) ; progression séparée ; cartes Natural Earth chargées à la demande. **Convention scolaire tunisienne** (choix du propriétaire, diffère de la liste ONU) : Palestine sur tout le territoire (capitale Al-Qods), pas d'entrée Israël ; Sahara occidental inclus au Maroc (`MERGED` dans `tools/build-maps.mjs`) |
| Variété | Un mot n'est jamais demandé deux fois dans un même jeu ; distracteurs tirés de tout le thème ; leçons de 5 à 8 mots ; thèmes longs découpés en mondes de 8 leçons alternés sur la carte |
| Histoires (lot C) | 32 histoires en arabe (corpus V2 vocalisé), anglais, français et espagnol, **illustrées page par page** (112 scènes) ; 36 questions à réponse en image ; jeux : histoire, phrase ↔ image, remettre les mots en ordre |
| Lot C2 | 12 dialogues à trous ×4 langues (`src/content/dialogues.json`, dès 8 ans) ; dictée au clavier à l'écran (11–12 ans) |
| Espagnol (langue apprise) | **Livré (brouillon)** : espagnol d'Espagne, 27 lettres (ñ), 60 syllabes simples, 7 sons, 1 316 mots avec article, 40 mots fréquents, histoires et dialogues ; parcours « oral » par défaut ; à faire relire |
| Lot D | 12 sons anglais, 48 *sight words* anglais, 48 mots outils français (type `sight`) |
| Voix | Consigne écrite en haut du jeu tant qu'aucune voix ne peut la dire ; délai de 0,7 s à l'arrivée sur un jeu ; voix « Natural/Online » préférées ; conseil Edge si la voix est robotique |
| Arabe | 28 lettres, 168 syllabes, 1 670 mots (vocalisés), 83 mots fréquents (prépositions, pronoms…) ; vocalisation à faire relire |
| Anglais | 26 lettres, 1 356 mots, 12 sons, 48 *sight words* |
| Français (langue apprise) | **Livré (brouillon)** : 26 lettres, 66 syllabes simples, 12 sons (ou, on, an/en…), 1 309 mots avec article ; à faire relire par un enseignant de CP |
| Espace parent | Complet : profils (4 langues apprises ; interface parent en 3 langues), niveaux, parcours, temps, progrès, voix, enregistrements, affichage (taille, contraste), sauvegarde complète (enregistrements inclus) |
| Thème | Charte BrightNest d'origine (vert `#155f57`, or `#e5a51b`, menthe `#f0f7f3`) dans `src/styles/tokens.css` |
| Déploiement | Workflow GitHub Pages prêt ; **pas de git pour l'instant** (décision du propriétaire) |

## 2. Commandes

Toutes les commandes passent par [`bn.ps1`](../bn.ps1) (Windows PowerShell 5.1 ou 7).
Si l'exécution de scripts est bloquée : `powershell -ExecutionPolicy Bypass -File .\bn.ps1 <commande>`.

| Commande | Effet |
| --- | --- |
| `.\bn.ps1 install` | `npm install` (registre public) + images OpenMoji |
| `.\bn.ps1 add <paquet> [-Dev]` | Ajoute une dépendance (même mécanique) |
| `.\bn.ps1 dev` | Serveur de développement (http://localhost:5173) |
| `.\bn.ps1 test` | Tests Vitest |
| `.\bn.ps1 check` | **Tests + build complet** — obligatoire avant toute livraison |
| `.\bn.ps1 e2e` | Build + 11 scénarios de bout en bout dans Microsoft Edge (Playwright, ~3 min) |
| `.\bn.ps1 preview` | Build servi sous `/brightnest/` (simule GitHub Pages, service worker actif) |
| `.\bn.ps1 staging` | Copie de test servie en continu sur http://localhost:4180/brightnest/ (relancer = mise à jour) |
| `.\bn.ps1 images` | Recopie les SVG OpenMoji utilisés (après ajout d'un emoji dans `src/`) |
| `.\bn.ps1 extract-concepts` | Régénère `tools/lexicon/concepts.json` depuis le lexique V2 (1 756 concepts) |
| `.\bn.ps1 build-words` | Régénère `src/content/{ar,en,fr,es}/words.json` et les mots fréquents arabes depuis `tools/lexicon/` |
| `.\bn.ps1 build-maps` | Régénère les cartes SVG (`src/content/geo/maps/`) depuis Natural Earth (`world-atlas`) |
| `.\bn.ps1 build-stories` | Régénère `src/content/stories.json` (arabe du corpus V2 + traductions dans `tools/build-stories.mjs`) |
| `.\bn.ps1 legacy-test` | Tests de la V2 archivée |

Équivalents npm : `npm test`, `npm run check`, `npm run build`, `npm run images`,
`npm run extract:concepts`, `npm run build:words`, `npm run build:maps`,
`npm run build:stories`.

### Environnement de développement

- Dépendances installées depuis le registre npm public (`registry.npmjs.org`).
- CI GitHub : `npm ci` sur le registre public ; `package-lock.json` ne doit contenir
  aucune URL interne.
- Réglages propres à un poste (proxy `HTTP_PROXY`/`HTTPS_PROXY`, `NO_PROXY=localhost,127.0.0.1`,
  miroir npm, `NODE_OPTIONS=--use-system-ca` si le TLS est ré-signé) : en environnement
  local uniquement, jamais dans le dépôt.
- Vite 8 refuse deux `vite preview` simultanés : le serveur des tests e2e utilise le port 4174 avec `--bypass-lock`.
- Les tests e2e utilisent Edge installé (`channel: 'msedge'`) ; aucun navigateur n'est téléchargé.

## 3. Règles de code à respecter (pièges déjà rencontrés)

1. **`key` explicite** sur les composants de jeu : `<ChoiceGame key={k} {...props} />`.
   Une `key` passée dans un objet étalé (`{...props}`) est ignorée par Preact →
   le jeu suivant héritait de l'état du précédent (leçon bloquée). Test : `tests/lesson-player.test.tsx`.
2. **État d'une manche en un seul objet** (`{ index, wrong, solved }`, `{ index, placed, slotMisses }`)
   mis à jour d'un coup : sinon la manche suivante s'affiche une fois avec l'état précédent (plantage du jeu « épeler »).
   Ces deux moteurs sont mutualisés : `ChoiceBoard` (tous les QCM) et `SequenceBoard` (tuiles à remettre dans l'ordre) ;
   un nouveau jeu doit les réutiliser plutôt que recopier la logique.
3. **Pas d'animation qui déplace un élément en boucle** (ex. `scale`) : préférer un halo (`glow`).
   Plus calme pour l'enfant, et Playwright refuse de cliquer un élément instable.
3. **Tout son passe par `AudioService.say()`** (`src/core/audio/audio-service.ts`) ; `say()` se termine
   toujours. Ne jamais appeler `speechSynthesis` ailleurs. Consigne de début de manche :
   `say(prompt, roundStart(index))` (délai d'arrivée). Sans voix, le texte reste affiché en haut du jeu
   (`PromptBanner`) ; marquer `caption: false` un segment déjà écrit à l'écran ou à cacher (mot d'une dictée).
4. Clés audio : `<langue>:<type>:<id>` (`ar:letter:ba`, `ar:syllable:ba-a`, `en:word:lion`) — utilisées par
   les enregistrements parent et `public/audio/<langue>/index.json`.
5. **Couleurs uniquement dans `src/styles/tokens.css`** (variables `--bn-*`, tons `.tone-*`).
   Charte sobre et professionnelle : vert pour les actions, or seulement en accent
   (étoiles, leçon conseillée, indice), fonds crème/menthe, bordures fines.
6. Textes de l'espace parent : clé dans `src/core/i18n.ts` **dans les 3 langues** (fr, ar, en).
7. Contenu : l'`id` d'un mot est le concept anglais partagé entre langues ; une image n'est jamais partagée
   par deux mots. Les mots sans image ne vont que dans les jeux de lecture (jamais dans un jeu où l'enfant
   choisit une image) ; `buildChoiceRounds` ne mélange jamais mots illustrés et non illustrés.
   Un mot n'est jamais demandé deux fois dans un même jeu (`pickTargets`) : agrandir la leçon plutôt que répéter.
8. Données locales : clé `brightnest.v3`, validées par `parseAppData()` ; tout changement de format
   = nouvelle `version` + migration dans `parseAppData` (ne jamais casser une sauvegarde existante).
9. URL relatives uniquement (`import.meta.env.BASE_URL`, `./`) pour GitHub Pages.
10. Livraison = `.\bn.ps1 check` vert + vérification visuelle (`.\bn.ps1 preview`).

## 4. Recettes

### Ajouter ou corriger des mots
Les listes `src/content/<langue>/words.json` sont **générées** : ne pas les éditer à la main.
1. Concepts : `tools/lexicon/concepts.json` (issu du lexique V2, `.\bn.ps1 extract-concepts`) — un concept = id, glose,
   nature (`n`, `v`, `adj`, `fn`, `num`), catégorie, mot arabe vocalisé, image éventuelle.
2. Traductions : `tools/lexicon/en.json`, `fr.json`, `es.json` (`"id": "le mot"` ou `null` si pas de bon mot) ;
   noms avec article en français/espagnol, verbes à l'infinitif, adjectifs au masculin singulier, un texte n'apparaît qu'une fois.
3. Images ajoutées : `tools/lexicon/pictures.json` (`"id": "emoji"`, uniquement si un enfant reconnaît le mot sans hésiter).
4. `.\bn.ps1 build-words` puis `.\bn.ps1 check` (les tests refusent doublons de texte ou d'image et images OpenMoji manquantes).
Les 261 mots d'origine (`tools/lexicon/core-ids.json`) gardent leur image et leur texte en priorité.

### Géographie : ajouter un lieu ou corriger une capitale
- Capitales : `src/content/geo/countries.json` (`[code ISO, continent, niveau 1–3, fr, en, ar, es]` ; capitale vide =
  pays sans question de capitale). Noms des pays : fournis par le navigateur (`Intl.DisplayNames`), exceptions dans `src/content/geo/index.ts`.
- Lieux de Tunisie : `src/content/geo/tunisia.json` (nom et description dans les 4 langues, latitude/longitude, `kind`, `region`).
  La description ne doit pas contenir le nom du lieu (elle sert de devinette). Puis `.\bn.ps1 build-maps`.
- Parcours par âge : `src/content/geo/curriculum.ts` ; jeux : `src/games/geo/` ; carte : `src/ui/GeoMap.tsx`.
- `.\bn.ps1 check` : les tests vérifient drapeaux, noms, pins dans la carte et questions jouables.

### Ajouter un fichier audio
Déposer le fichier dans `public/audio/<langue>/` et le déclarer dans `index.json` :
`{ "files": { "letter:ba": "letter-ba.mp3" } }`. Aucune modification de code.

### Ajouter une histoire
1. L'arabe vient de `legacy/arabic-v2/tools/corpus/source/stories.js` (vocalisé). Pour une nouvelle histoire,
   l'y ajouter (même format) ou étendre `tools/build-stories.mjs`.
2. Ajouter la traduction dans la table `TRANSLATIONS` (`en` et `fr`) et dans `SPANISH` : titre, phrases, questions — même nombre de phrases
   et de questions que l'arabe.
3. Les réponses et distracteurs doivent être des mots illustrés dans les 4 langues (sinon la question est écartée).
4. `.\bn.ps1 build-stories` puis `.\bn.ps1 check`.
5. Illustrer chaque page dans `src/content/story-scenes.json` : `{ "bg": "garden", "items": [{ "emoji": "👦", "x": 50, "y": 90, "size": 24 }] }`
   (cadre 160 × 100, `x` = centre, `y` = bas de l'objet, `size` = largeur ; décors dans `src/content/story-scenes.ts`,
   dessin dans `src/ui/StoryScene.tsx`, couleurs `--bn-scene-*`). Le test `tests/story-scenes.test.ts` exige une scène par phrase.

### Ajouter un mini-jeu
1. Type d'activité dans `src/content/types.ts` (`Activity`).
2. Logique pure (construction des manches) dans `src/games/logic.ts` + tests.
3. Composant dans `src/games/`, branché dans `src/child/LessonPlayer.tsx` (avec `key`).
4. Utilisation dans `src/content/curriculum.ts` ; le test « only contains activities that can be played »
   de `tests/curriculum.test.ts` doit couvrir le nouveau type.

### Ajouter une langue apprise
Modèle : l'espagnol (`src/content/es/`, dernier ajouté). Étapes : `LangCode`/`SpeechLang` (`types.ts`),
`LANGS`/`DEFAULT_TRACKS` (`core/data.ts`), pack (`letters.json`, `words.json` généré par `tools/build-words.mjs`
à partir d'un nouveau `tools/lexicon/<langue>.json`,
`graphemes.json`, `sight-words.json`, `pack.ts` avec consignes et `extraKeys`), `PACKS` (`content/index.ts`),
titres des mondes (`curriculum.ts`, type `Localized`), histoires (`tools/build-stories.mjs`) et dialogues
(`dialogues.json`) dans la langue, carte de langue (`ChildHome.tsx`), clé `lang_xx` dans `i18n.ts` (3 langues),
voix (`core/audio/voices.ts` : régions, voix préférées, `DEFAULT_LOCALE`), débit (`DEFAULT_AUDIO_PREFS`),
phrase de test (`VoiceTab.tsx`), clé d'enregistrement (`core/backup.ts`), `public/audio/<langue>/index.json`,
puis ajouter la langue aux listes des tests (`curriculum`, `content`).

### Ajouter un dialogue
Ajouter une entrée dans `src/content/dialogues.json` : `id`, deux `speakers` (emoji), et pour `ar`, `en`, `fr`, `es` :
`lines` (une seule réplique contient `___`), `answer` (absent du reste du texte), deux `distractors`.
Le monde « Les dialogues » regroupe les dialogues par 3. Puis `.\bn.ps1 check`.

### Ajouter des mots outils / sight words
Éditer `src/content/<langue>/sight-words.json` (`id`, `text`, `speech`). Jamais deux homophones dans la même liste
(« et »/« est », « to »/« two ») : le jeu est d'écouter puis de toucher le mot. Le test de contenu le vérifie.

### Voir l'application pendant les chantiers
`.\bn.ps1 staging` : build copié dans `.staging/` et servi sur http://localhost:4180/brightnest/
(le serveur reste lancé ; relancer la commande met seulement les fichiers à jour).

## 5. Limites connues

- Qualité de la voix non vérifiée sur appareils réels (le navigateur de test n'avait aucune voix).
- Vocalisation arabe et traductions françaises non relues par un enseignant.
- Sons français et anglais : le texte prononcé par la voix est une approximation (« hein » pour *in*, « shh » pour *sh*) ;
  les enregistrements parent ou les fichiers audio la remplacent.
- Dialogues (12 par langue) et mots outils écrits sans relecture d'enseignant.
- Le dépôt GitHub doit avoir ce dossier pour racine pour que le workflow Pages soit détecté ;
  les tests e2e ne sont pas dans le workflow (ils utilisent Edge installé localement).
