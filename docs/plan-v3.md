# Plan de restructuration — BrightNest V3 « Jouer pour apprendre »

Plateforme d'apprentissage des langues (arabe, anglais) par le jeu pour enfants de
4 à 12 ans, avec espace parent et niveaux par âge.

---

## 1. Diagnostic de l'existant (V2)

### 1.1 Chiffres clés

| Élément | Constat |
| --- | --- |
| Code applicatif `arabic/src` | ~10 000 lignes JS, dont `app.js` 2 180 lignes (110 Ko) |
| Outillage corpus `arabic/tools` | ~7 700 lignes |
| Tests | ~16 200 lignes, suite verte (≈ 4 min) — **mais ne détectent pas les problèmes vécus** |
| Contenu JSON | **47,7 Mo** (surface-forms 12 Mo, prompts 10 Mo, lemmas 5,7 Mo, audio 5 Mo…) |
| Audio | 12 748 entrées, **100 % TTS navigateur en brouillon, 0 enregistrement réel** |
| Images | 904 entrées, **0 image réelle** (`uri: null`, uniquement des « briefs » de prompt) |
| Revue humaine | 100 % `pending` ; `content/release.json` **vide** → l'app tourne en mode « aperçu » |
| Anglais | page « coming soon » uniquement |
| Déchets | profil Chrome complet dans `arabic/tests/corpus-flow-d40cd902/` (351 fichiers, 30 Mo) |

### 1.2 Problèmes de voix (cause racine)

1. **Aucun fichier audio** : tout repose sur `speechSynthesis` du navigateur. Les voix
   arabes TTS lisent mal les lettres isolées, les harakat et les syllabes (elles lisent
   le *nom* ou rien), et la qualité varie selon l'appareil.
2. **Filtre `voice.localService` obligatoire** (`src/audio/pronunciation.js`) : sur Android,
   Chrome desktop ou Windows sans pack de langue, les voix arabes sont réseau → filtrées →
   « لا يتوفر صوت عربي ». La plupart des appareils n'ont donc **aucune voix**.
3. **Trois implémentations audio différentes** et incohérentes :
   `pronunciation.js` (strict, revue + checksum), `games/picture-game-page.js` (première
   voix `ar*` venue), `quick-preview.js` (encore d'autres règles). Le même mot sonne ou ne
   sonne pas selon l'écran.
4. **Audio interdit avant la réponse** (`CUE_PROHIBITED`, règle
   `no-answer-cue-before-response`) : incompatible avec un enfant de 4–6 ans qui ne lit pas
   encore — la consigne *doit* être orale.
5. `getVoices()` est asynchrone ; le jeu d'images ne gère pas `voiceschanged` → premier
   clic souvent muet. Pas de « déverrouillage audio » au premier toucher (iOS/Safari).

### 1.3 Problèmes de fluidité

- Au premier lancement : téléchargement, validation et écriture IndexedDB de **~40 Mo**
  de JSON *avant* d'afficher l'application (loader jusqu'à 15 s, voire échec sur tablette).
- Vérification SHA-256 à chaque lecture audio, validation de schéma de chaque record au
  runtime, moteurs maîtrise/évaluation/révision/recommandation (~100 Ko) exécutés pour
  chaque activité.
- 4 points d'entrée HTML (`index`, `quick-preview`, `picture-game`, `corpus-dashboard`) avec
  comportements différents, plus des iframes « embed ».

### 1.4 Problèmes d'ergonomie (pas intuitif)

- Parcours enfant : profil → onglets (5) → 7 cartes de choix → panneau avec **2 listes
  déroulantes + case à cocher + recommandations + liste d'activités + « vérifications »**
  → activité. Soit 5 à 7 actions, presque toutes basées sur du **texte arabe** qu'un
  enfant de 4–7 ans ne sait pas lire.
- Vocabulaire technique visible : « التحقق », « المراجعة المجدولة », « نسخة تجريبية »,
  « مسودة غير مراجعة »…
- Pas de séparation enfant/parent : l'enfant peut supprimer son profil, changer les
  réglages, etc.
- Pas de notion d'âge : tout le monde voit les 14 niveaux et 109 compétences.
- Le vocabulaire (`lemmas.json`, 1 771 mots) mélange mots concrets et abstraits
  (« اِنْتِبَاهٌ » attention, « غَلِيظٌ » épais, « نَسِيجٌ » tissage) ; 981 mots
  en thème fourre-tout `daily-life`, aucun mot n'a d'image liée (`mediaIds` vides),
  seuls 130 ont une étape (`stage:A/B/C`). Identifiants incohérents (`lion` vs
  `ar.word.dates`).

### 1.5 Ce qui est réutilisable

- **Pack langue arabe** : graphèmes, normalisation, matching (`src/language/arabic/*`).
- **Lexique vocalisé** (`pronunciationText`, `exactGraphemes`, syllabes) → à filtrer.
- **Progression pédagogique** des niveaux 0–13 (`curriculum/skills.json`) → à regrouper
  par tranche d'âge.
- **Pictogrammes** (`src/media/pictograms.js`, `picture-words.js`) et le **jeu
  image‑mot** (le plus simple et le plus proche de la cible).
- Histoires (`stories/stories.json`) et syllabes (`syllables/*.json`) comme matière
  première pour les 7–12 ans.
- Charte : `#155f57`, `#f59e0b`, `#f8fafc`, logos.

**Conclusion** : la V2 est une *plateforme d'évaluation de la lecture* très rigoureuse
mais conçue pour des experts, pas un *jeu* pour enfants. Il faut repartir d'un socle
simple, orienté jeu et voix, en réutilisant les données et le pack linguistique.

---

## 2. Vision V3

> « L'enfant touche son avatar et joue en moins de 3 secondes. Tout est dit à voix
> haute. Le parent règle tout derrière une porte fermée. »

### Principes

1. **Voix d'abord** : chaque consigne, mot, lettre est joué par un **fichier audio**.
   Bouton 🔊 toujours visible pour réécouter.
2. **Zéro lecture requise pour naviguer** avant 7 ans : icônes, avatar, mascotte, voix.
3. **2 touchers max** pour commencer à jouer.
4. **Sessions courtes** : une leçon = 4 à 6 mini-jeux ≈ 5 min.
5. **Bienveillance** : pas de chrono, pas de vies, pas de score négatif. Les étoiles
   récompensent, l'erreur déclenche une aide (« écoute encore »).
6. **Le parent décide** : âge, langue(s), niveau, temps de jeu, sons.
7. **Même moteur pour toutes les langues** : arabe et anglais sont des *packs de contenu*.
8. **Hors ligne** après le premier chargement de la leçon, sans compte ni serveur.

---

## 3. Parcours utilisateur

### 3.1 Enfant

```
[Écran d'accueil : avatars des enfants]  ── 1 toucher ──►
[Carte du monde de la langue (chemin d'îles / niveaux)] ── 1 toucher ──►
[Leçon : enchaînement automatique de 4–6 mini-jeux]
        └─► [Célébration : étoiles + autocollant] ─► retour carte (nœud suivant débloqué)
```

- Si l'enfant a 2 langues : grand drapeau 🇸🇦 / 🇬🇧 avant la carte (ou choix du parent).
- Mascotte qui parle (consignes audio, encouragements).
- Boutons ≥ 64 px, 2 à 4 choix selon l'âge, retour haptique/visuel immédiat.

### 3.2 Parent

- **Porte parentale** : appui long 3 s sur l'icône 🔒 + question simple
  (ex. « 7 × 6 ? ») ou code PIN à 4 chiffres défini au premier usage.
- Espace parent :
  - **Profils** : prénom, avatar, **année de naissance** → tranche d'âge auto,
    langue(s) apprise(s), langue de l'interface parent (FR/AR/EN).
  - **Niveau** : niveau de départ proposé selon l'âge, modifiable manuellement
    (« trop facile / trop difficile »).
  - **Suivi** : temps joué/semaine, leçons terminées, mots/lettres acquis, mots à
    retravailler, prochaine étape conseillée — en phrases simples.
  - **Réglages** : temps max par jour, volume, voix (garçon/fille si dispo),
    taille du texte, harakat toujours visibles (arabe), réduction des animations.
  - **Données** : export/import JSON, suppression du profil.

---

## 4. Niveaux par âge

| Tranche | Nom | Objectifs (les deux langues) | Mécaniques | Choix |
| --- | --- | --- | --- | --- |
| **4–5 ans** | Petits explorateurs 🐣 | Vocabulaire oral imagé (animaux, couleurs, corps, famille, nourriture), sons des lettres, comptines | Écoute & touche, Mémory son-image, Bulles, Coloriage parlé | 2–3 |
| **6–7 ans** | Apprentis lecteurs 🐥 | Lettres + formes, harakat / phonics, syllabes, mots simples (CV, CVC) | Bulles de lettres, Tracé, Construire la syllabe, Image ↔ mot | 3–4 |
| **8–10 ans** | Lecteurs 🦉 | Mots longs, phrases courtes, mini-histoires, questions de compréhension, orthographe | Puzzle de mot, Phrase ↔ image, Histoire interactive, Épeler | 4 |
| **11–12 ans** | Aventuriers 🦅 | Textes, dialogues de situations, grammaire de base, dictée, expression | Dictée, Dialogue à trous, Remettre en ordre, Quiz d'histoire | 4 + saisie |

Correspondance avec les niveaux V2 (arabe) :

| Tranche | Niveaux V2 repris |
| --- | --- |
| 4–5 | 0 (conscience de l'écrit), 1–2 partiel (lettres fréquentes, sons) + vocabulaire imagé |
| 6–7 | 1–2 complets, 3 (harakat courtes), 4 (voyelles longues), 7 (assemblage), 8 (mots) |
| 8–10 | 5–6 (sukun, shadda), 9 (tanwin, ة…), 11 (phrases), 12 (compréhension) |
| 11–12 | 10 (liaisons), 13 (fluidité), histoires longues, grammaire |

**Adaptation automatique (simple)** :
- 3 étoiles = ≥ 90 % de réussite au premier essai, 2 = ≥ 70 %, 1 = leçon terminée.
- Nœud suivant débloqué dès 1 étoile ; « défi » débloqué à 3 étoiles.
- 2 leçons à 1 étoile consécutives → proposition d'une leçon de renfort.
- Révision espacée par **boîtes de Leitner** par élément (mot/lettre) : les éléments
  ratés reviennent dans les leçons suivantes. Aucune autre machinerie de « maîtrise ».

---

## 5. Architecture cible

### 5.1 Choix techniques (recommandés)

| Besoin | Choix | Pourquoi |
| --- | --- | --- |
| Build | **Vite** + **TypeScript** | rapide, modules, typage des packs de contenu |
| UI | **Preact** ou **Svelte** (léger) | composants réutilisables pour les mini-jeux, < 20 Ko |
| Audio | **Howler.js** (ou Web Audio natif) + sprites | préchargement, iOS unlock, files, volume |
| PWA | **vite-plugin-pwa / Workbox** | cache par leçon, mise à jour simple |
| Stockage | **IndexedDB via `idb-keyval`** (progression uniquement) | quelques Ko par enfant |
| Animations | CSS + Lottie optionnel | célébrations, mascotte |
| Tests | **Vitest** (unitaires) + **Playwright** (3–5 parcours E2E) | ciblés sur ce qui casse vraiment |

Alternative si on reste en JS vanilla : même découpage, sans framework, mais avec Vite
quand même pour le bundling et le PWA.

### 5.2 Arborescence

```
/
├── index.html                    # UNE seule app (SPA)
├── src/
│   ├── app/                      # routeur, shell, état global
│   ├── core/
│   │   ├── audio/                # AudioService unique (fichier → TTS → texte)
│   │   ├── content/              # chargement des packs/leçons à la demande
│   │   ├── progress/             # étoiles, Leitner, déblocage
│   │   ├── profiles/             # enfants, âge → tranche
│   │   └── i18n/                 # textes UI (fr, ar, en)
│   ├── child/                    # accueil avatars, carte, célébration, mascotte
│   ├── parent/                   # porte parentale, tableau de bord, réglages
│   ├── games/                    # mécaniques génériques (indépendantes de la langue)
│   │   ├── listen-tap/  memory/  bubbles/  trace/
│   │   ├── syllable-builder/  word-puzzle/  sentence-picture/
│   │   └── story/  spelling/  dialogue/
│   └── languages/
│       ├── ar/                   # graphèmes, RTL, normalisation (repris de V2)
│       └── en/                   # phonics, graphèmes anglais
├── content/
│   ├── ar/
│   │   ├── manifest.json         # liste des mondes/leçons par tranche d'âge (< 50 Ko)
│   │   ├── lessons/*.json        # 1 fichier par leçon (< 30 Ko)
│   │   ├── audio/*.mp3|opus      # 1 fichier par élément + consignes
│   │   └── images/*.svg|webp
│   └── en/ (même structure)
├── tools/                        # pipeline contenu : source → leçons, génération audio, validation
├── legacy/arabic-v2/             # V2 archivée (consultable, plus servie)
└── tests/
```

### 5.3 Modèle de contenu (exemple)

```json
{
  "id": "ar.4-5.animals.01",
  "language": "ar",
  "ageBand": "4-5",
  "world": "animals",
  "order": 1,
  "title": { "fr": "Les animaux", "ar": "الحيوانات", "en": "Animals" },
  "items": [
    { "id": "lion", "text": "أَسَدٌ", "audio": "audio/lion.mp3", "image": "images/lion.svg",
      "gloss": { "fr": "lion", "en": "lion" } }
  ],
  "activities": [
    { "type": "listen-tap", "items": ["lion", "cat", "fish"], "choices": 2, "rounds": 5 },
    { "type": "memory", "items": ["lion", "cat", "fish"], "pairs": 3 }
  ]
}
```

Règles : chaque élément affiché **doit** avoir `audio` + `image` (jusqu'à 7 ans) ;
validé à la compilation, pas à l'exécution.

### 5.4 AudioService unique (cœur de la correction voix)

```
play(id) :
  1. fichier audio pré-généré/enregistré (cache Service Worker)   ← cas normal
  2. sinon speechSynthesis (n'importe quelle voix ar/en, locale ou réseau,
     attente de voiceschanged, rate 0.85)                          ← secours
  3. sinon affichage du texte + animation de la mascotte           ← dernier recours
```

- Déverrouillage audio au premier toucher (iOS/Safari).
- File d'attente (consigne → mot), annulation propre au changement d'écran.
- Préchargement des sons de la leçon dès l'ouverture.
- Plus de checksum à la lecture ni d'interdiction « avant réponse » pour les 4–7 ans.

### 5.5 Production de l'audio

| Type | Méthode |
| --- | --- |
| Lettres isolées, sons de lettres, harakat, syllabes (arabe) ; phonèmes (anglais) | **Enregistrement humain** (≈ 28 lettres × 4 + ~120 syllabes ; ≈ 44 phonèmes EN) — le TTS ne sait pas les prononcer correctement |
| Mots, phrases, consignes, histoires | **TTS neuronal généré hors ligne** une fois (ex. Azure `ar-SA-ZariyahNeural` / `en-US-AnaNeural`, Google WaveNet, ou open source Piper) à partir du texte vocalisé, puis **écoute de contrôle** des mots prioritaires |
| Format | Opus/MP3 mono 48–64 kbps, normalisé en volume, ~10–30 Ko par mot |

Script `tools/generate-audio` : lit les leçons, génère les fichiers manquants, écrit un
rapport (manquants, durée, volume).

### 5.6 Performance (budgets)

- Premier affichage ≤ **2 s**, première leçon jouable ≤ **3 s** sur tablette moyenne.
- Bundle JS initial ≤ **150 Ko** gzip ; manifest langue ≤ 50 Ko ; leçon ≤ 30 Ko + médias.
- Téléchargement par leçon à la demande + préchargement de la leçon suivante.
- Aucune validation de schéma au runtime (faite au build).

---

## 6. Contenu MVP

### Arabe (priorité 1, à partir du corpus V2)

| Tranche | Contenu MVP |
| --- | --- |
| 4–5 | 10 mondes × ~12 mots **concrets et dessinables** (≈ 120 mots), 28 sons de lettres, 5 comptines |
| 6–7 | 28 lettres (formes + harakat), ~120 syllabes, ~150 mots décodables, 10 mini-histoires |
| 8–10 | 300 mots, 100 phrases, 20 histoires + questions (repris de `stories.json`) |
| 11–12 | 20 textes, dialogues, notions de grammaire, dictées |

Tri de `lemmas.json` : garder les noms concrets imageables (animaux, nourriture, maison,
corps, famille, vêtements, transport, nature, couleurs, nombres), écarter abstraits et
formes verbales conjuguées pour les 4–7 ans ; ajouter `ageBand` à chaque mot ;
harmoniser les identifiants (`ar.word.lion`).

### Anglais (priorité 2, même moteur)

| Tranche | Contenu MVP |
| --- | --- |
| 4–5 | mêmes 10 mondes de vocabulaire imagé (images et ids partagés avec l'arabe), chansons ABC |
| 6–7 | phonics (sons des 26 lettres, digrammes sh/ch/th), mots CVC, 50 *sight words* |
| 8–10 | phrases, mini-histoires, questions |
| 11–12 | dialogues de la vie courante, temps verbaux de base |

Les **images et les identifiants de concepts sont partagés** entre langues
(`content/shared/images/lion.svg`) ; seuls textes et audios changent.

### Images

Démarrer avec une bibliothèque libre cohérente (ex. **OpenMoji** CC BY-SA ou
**Twemoji** CC BY) puis remplacer progressivement par des illustrations maison (les
904 briefs V2 servent de cahier des charges).

---

## 7. Feuille de route

| Phase | Durée indicative | Livrables | Critère de sortie |
| --- | --- | --- | --- |
| **0. Nettoyage & décisions** | 2–3 j | V2 déplacée dans `legacy/`, suppression du profil Chrome des tests, choix stack validé, format de leçon figé | décisions écrites |
| **1. Socle** | 2 sem | Shell SPA, profils, porte parentale, AudioService, chargeur de leçons, progression (étoiles + Leitner), PWA | 1 leçon factice jouable hors ligne, < 3 s |
| **2. Mini-jeux 4–7** | 2 sem | listen-tap, memory, bubbles, trace, syllable-builder, picture-word + célébrations + mascotte | chaque jeu jouable au toucher et au clavier |
| **3. Arabe 4–7** | 2–3 sem | Extraction des leçons depuis le corpus V2, génération audio, enregistrement lettres/harakat, images | 2 tranches complètes, 100 % audio + image |
| **4. Espace parent** | 1–2 sem | Tableau de bord, réglage du niveau, limite de temps, export/import | parcours parent testé E2E |
| **5. Anglais 4–7** | 2–3 sem | Pack `en`, phonics, vocabulaire partagé, audio | même niveau de qualité que l'arabe |
| **6. 8–12 ans (ar + en)** | 3–4 sem | word-puzzle, sentence-picture, story, spelling, dialogue + contenus | 2 tranches supplémentaires par langue |
| **7. Pilote** | 1–2 sem | Tests avec 3–5 enfants par tranche, corrections, accessibilité | aucun blocage enfant ≥ 4 ans sans aide |

Règle de livraison : **une tranche verticale complète et testée avec des enfants avant
d'élargir** (ex. « Arabe 4–5, monde Animaux » de bout en bout dès la fin de la phase 3).

---

## 8. Qualité & tests

- **Unitaires (Vitest)** : progression/Leitner, déblocage, tranche d'âge, AudioService
  (chaîne de secours), validation de leçons.
- **E2E (Playwright)**, 5 parcours seulement :
  1. premier lancement → création profil parent → enfant joue une leçon ;
  2. leçon hors ligne ;
  3. porte parentale (l'enfant ne peut pas entrer) ;
  4. changement de niveau par le parent ;
  5. arabe RTL et anglais LTR sur le même appareil.
- **Contrôle contenu au build** : chaque élément a texte + audio + image (≤ 7 ans),
  fichiers présents, tailles dans le budget.
- **Tests réels** sur tablette Android, iPad et PC (son, toucher, rotation).

---

## 9. Décisions validées (25/12/2026)

| # | Sujet | Décision |
| --- | --- | --- |
| 1 | Stack | Vite + TypeScript + Preact, build statique compatible GitHub Pages (`base: './'`, workflow Actions) |
| 2 | Voix | Pas de service payant. Voix du navigateur mieux exploitée (classement inspiré d'`arabic_games` : Natural/Online, région, choix du parent, repli sur une 2ᵉ voix) **+ enregistrements du parent dans l'app** + fichiers audio optionnels déposés dans `public/audio/` |
| 3 | Langue parent | Français, arabe et anglais |
| 4 | Images | Bibliothèque libre OpenMoji (CC BY-SA 4.0), copiée au build |
| 5 | Public de l'arabe | Lecture d'abord par défaut ; le parent peut choisir « vocabulaire oral d'abord » par langue et par enfant |
| 6 | Hébergement | 100 % statique, données sur l'appareil, export/import JSON |
| 7 | Charte graphique | Charte BrightNest d'origine, sobre et « plateforme pro » : vert `#155f57`/`#003d30` pour les actions, or `#e5a51b` en accent uniquement, fonds menthe `#f0f7f3` / crème `#fffefa`, bordures fines `#c9ddd5`, police système ; jetons dans `src/styles/tokens.css` |
| 8 | Langues apprises | Arabe, anglais **et français** (à développer) |

## 10. État d'avancement

| Phase | État | Détail |
| --- | --- | --- |
| 0. Nettoyage | ✅ | V2 → `legacy/`, profil Chrome (30 Mo) supprimé des tests, `.gitignore` refait |
| 1. Socle | ✅ | SPA Preact, store localStorage validé, porte parentale (PIN/multiplication), AudioService, service worker hors ligne, i18n FR/AR/EN |
| 2. Mini-jeux | ✅ | Découverte de lettre (formes + harakat), écoute-touche (mots, lettres, syllabes), Mémory (3 variantes), image → mot, première lettre, dictée, épeler |
| 3. Contenu arabe 4–7 | ✅ (brouillon) | 261 mots illustrés, 28 lettres, 168 syllabes ; revue humaine du vocalisé à faire |
| 4. Espace parent | ✅ | Profils, niveau auto/forcé, parcours, consignes, temps/jour, progrès, voix + aide par OS, enregistrements, sauvegarde |
| 5. Anglais 4–7 | ✅ (base) | Mêmes concepts et jeux ; phonics détaillés (digrammes, sight words) à ajouter |
| 6. 8–12 ans | 🟡 | Dictée, épeler, image → mot sans harakat (11–12) ; à ajouter : phrases, histoires, dialogues (reprendre `legacy/arabic-v2/content/stories`) |
| 7. Pilote | ⏳ | Tests avec des enfants sur tablette Android / iPad / PC |
| Charte | ✅ | Thème recalé sur la charte BrightNest d'origine (jetons, écran de chargement, en-tête emblème) |
| Outillage | ✅ | `bn.ps1` (install, check, e2e, preview…), `docs/continuite.md`, `.github/copilot-instructions.md` |
| Lot A (partie code) | ✅ | Affichage (taille, contraste), sauvegarde avec enregistrements, 6 tests e2e Edge |
| Lot B — français | ✅ (brouillon) | Pack complet, monde « Les sons », tests ; relecture enseignant à faire |
| Lot C — histoires | ✅ (brouillon) | 32 histoires ar/en/fr, 3 jeux (histoire, phrase ↔ image, mots en ordre), moteurs `ChoiceBoard`/`SequenceBoard` |
| Lot C2 — dialogues, dictée libre | ✅ (brouillon) | 12 dialogues à trous ar/en/fr (8–12 ans), dictée au clavier à l'écran (11–12 ans, remplace la dictée à choix) |
| Lot D — anglais avancé | ✅ (brouillon) | 12 sons anglais (sh, ch, th…), 48 *sight words* anglais et 48 mots outils français, nouveau type `sight` |
| Voix et affichage | ✅ | Consigne écrite en haut du jeu tant qu'aucune voix ne la dit, délai d'arrivée sur un jeu, voix « Natural » préférées, débit moins lent, conseil Edge dans l'onglet Voix |
| Mascotte | ✅ | Chouette BrightNest en SVG (vert, or, livre ouvert de l'emblème) à la place de l'emoji gris |
| Espagnol | ✅ (brouillon) | 4ᵉ langue apprise (espagnol d'Espagne) : 27 lettres, 60 syllabes, 7 sons, 261 mots, 40 mots fréquents, 32 histoires, 12 dialogues ; relecture à faire |
| Illustrations des histoires | ✅ | 112 scènes (une par page) : décor SVG dessiné (16 décors : jardin, plage, désert, nuit…) + personnages et objets OpenMoji placés selon la phrase ; un illustrateur pourra les remplacer plus tard |
| Géographie | ✅ (brouillon) | Menu 🌍 : continents, Tunisie (villes, sites, îles), 195 pays et capitales en 4 langues, cartes interactives ; contenus à faire relire |
| Vocabulaire et variété | ✅ (brouillon) | Lexique V2 complet (1 756 concepts) dans les 4 langues, ~377 mots illustrés, mondes « Lire · … » pour les mots sans image, jeu « que veut dire ce mot ? », aucun mot répété dans un même jeu ; traductions à relire |

## 11. Suite du plan

Ordre recommandé : stabiliser (A) → français (B) → 8–12 ans pour les 3 langues (C) →
anglais avancé (D) → pilote et qualité (E). Chaque lot se termine par `.\bn.ps1 check`
et une vérification sur appareil réel.

### 11.1 Lot A — Stabilisation (priorité 1)

| # | Tâche | Résultat attendu | État |
| --- | --- | --- | --- |
| A1 | Tester la voix sur Windows (Edge « Natural »), Android (Chrome), iPad (Safari) | Voix choisie automatiquement correcte ; noter les appareils sans voix | ⏳ appareils réels |
| A2 | Enregistrer les 28 lettres + 168 syllabes arabes (outil intégré), garder les meilleurs en fichiers dans `public/audio/ar/` | Lettres et harakat justes sur tous les appareils | ⏳ humain |
| A3 | Relecture des 261 mots vocalisés par un enseignant d'arabe | Liste corrigée dans `src/content/ar/words.json` | ⏳ humain |
| A4 | Réglages d'accessibilité repris de la V2 : taille de l'affichage, contraste élevé | Section « Affichage » dans les réglages parent | ✅ |
| A5 | Inclure les enregistrements parent dans l'export/import (base64, validés à l'import) | Sauvegarde complète d'un appareil à l'autre | ✅ |
| A6 | Tests E2E Playwright avec Edge installé (`channel: 'msedge'`) | 6 parcours : premier lancement, leçon complète, porte parentale + PIN, affichage, arabe RTL, cache hors ligne | ✅ `.\bn.ps1 e2e` |

### 11.2 Lot B — Français langue apprise — ✅ livré (brouillon à faire relire)

Réalisé : pack `src/content/fr/` (26 lettres avec mots exemples, 66 syllabes simples sans c/g,
12 sons à plusieurs lettres, 260 mots avec article générés par `tools/build-french.mjs`), nouveau type
d'élément « son » (`grapheme`), monde « Les sons » (parcours lecture 6–10 ans), Mémory son ↔ image,
consignes françaises, carte de langue « Éé », enregistreur (lettres, syllabes, sons), tests.

Reste à faire : relecture par un enseignant de CP (traductions, niveaux, sons), essai avec 2 enfants
francophones et 2 non francophones, enregistrement des sons pour remplacer les approximations de la voix.

Conception (pour mémoire) :
Deux publics, gérés par le choix de parcours déjà existant :
- **enfants francophones** qui apprennent à lire (parcours « lecture », méthode syllabique) ;
- **enfants arabophones / anglophones** qui découvrent le français (parcours « oral », consignes dans
  leur langue grâce au réglage « Langue des consignes »).

Contenu à produire :

| Élément | Détail |
| --- | --- |
| Alphabet | 26 lettres + lettres accentuées (é è ê à ù ç î ô ë ï), nom et son, mot exemple illustré |
| Syllabes simples | consonnes b c d f g j l m n p r s t v + voyelles a e i o u é (ba, be, bi…) |
| Graphèmes complexes | ou, on, an/en, in, oi, au/eau, ai/ei, eu, ch, gn, ph, qu, gu, ill, er/ez final |
| Mots | les 261 concepts en français **avec article** (le lion, la pomme, l'arbre), genre, niveau 1–3 selon la complexité des graphèmes (1 : syllabes simples « moto », 2 : un graphème complexe « mouton », 3 : lettres muettes / irrégularités « oiseau ») |
| Consignes | déjà prêtes (`src/content/phrases-fr.ts`) |
| Voix | fr-FR largement disponible (Windows Denise/Henri Natural, Google français, iOS Amélie/Thomas) |

Liste de contrôle technique (≈ 1 à 2 semaines) :

1. `LangCode` : ajouter `'fr'` (`src/content/types.ts`) ; `LANGS` et `tracks` dans `src/core/data.ts`
   (+ migration douce : `tracks.fr` par défaut `reading`).
2. Pack `src/content/fr/` : `letters.json`, `words.json`, `graphemes.json`, `pack.ts`
   (`firstLetterOf` sans accents, `spellingOf` par graphèmes pour les 6–7 ans, par lettres ensuite).
3. Nouveau type d'élément `grapheme` (écoute-touche « ou / on / an », Mémory graphème ↔ image)
   et monde « Les sons » dans `curriculum.ts` pour le parcours lecture.
4. `PACKS`, carte de langue (`ChildHome.tsx` : « Fr », ton bleu), formulaire de profil, enregistreur
   (`VoiceTab.tsx`), `instructionLanguage` (français = langue apprise ou langue des consignes).
5. Script d'aide `tools/import-content.mjs --lang fr` : génère le squelette des 261 concepts à traduire
   (id, image, catégorie) ; traduction + article + niveau saisis puis relus.
6. Tests : ajouter `fr` aux combinaisons de `tests/curriculum.test.ts` et `tests/content.test.ts`
   (accents, graphèmes, unicité images/textes).
7. Relecture par un enseignant de CP ; essai avec 2 enfants francophones et 2 non francophones.

### 11.3 Lot C — 8–12 ans (arabe, anglais, français) — ✅ livré (C et C2)

| Jeu | Principe | État |
| --- | --- | --- |
| Histoire interactive | lecture page par page (voix automatique à 6–7 ans, bouton 🔊 ensuite), puis questions à réponse en **image** | ✅ 32 histoires × 3 langues |
| Phrase ↔ image | lire une phrase de l'histoire, toucher l'image (sans étiquette : il faut comprendre la phrase) | ✅ |
| Remettre en ordre | toucher les mots dans l'ordre (2 phrases de 3–6 mots à 8–10 ans, 3 phrases de 4–9 mots sans harakat à 11–12 ans) | ✅ |
| Dialogue à trous | situations du quotidien (salutations, boulangerie, école, anniversaire…), deux personnages, choisir le mot qui manque | ✅ 12 dialogues × 3 langues (`src/content/dialogues.json`) ; viser 20 après relecture |
| Dictée libre (11–12) | entendre un mot, le taper avec le clavier à l'écran (alphabet + accents ou formes de hamza) ou le clavier physique ; réponse affichée après 2 erreurs | ✅ |

Monde « Les dialogues » : 4 leçons de 3 dialogues, dès 8 ans, toutes langues. Sans voix, les répliques
déjà écrites ne sont pas répétées dans la consigne, et le mot d'une dictée n'est jamais écrit (l'image suffit).

Monde « Les histoires » : écoute pour 6–7 ans (histoires de 4 phrases au plus), lecture + remise en ordre
dès 8 ans ; premier monde de la carte pour 8–12 ans. Arabe repris du corpus V2 (vocalisé), anglais et français
traduits dans `tools/build-stories.mjs` — **relecture enseignant à faire** pour les trois langues.

### 11.4 Lot D — Anglais avancé — ✅ livré (brouillon à faire relire)

Réalisé : 12 sons anglais (`src/content/en/graphemes.json` : sh, ch, th, ck, ee, oo, ai, oa, ar, or, ng, qu)
dans le monde « Sounds » (lecture 6–7 ans, tous parcours 8–10 ans) ; 48 *sight words* anglais et 48 mots
outils français sans homophones entre eux (`sight-words.json`), type d'élément `sight`, consigne
« Find the word… / Trouve le mot… », monde « Sight words / Les mots outils » (lecture 6–7 ans, 8–10 ans),
révision des mots outils manqués.

Reste à faire : faire écouter les sons anglais par la voix de l'appareil (« shh », « chuh »… sont des
approximations ; les enregistrer dans l'onglet Voix si la voix les prononce mal), mots CVC → CVCC,
lettres muettes.

### 11.5 Lot E — Pilote et qualité

- 3 à 5 enfants par tranche d'âge et par langue ; mesurer : temps pour lancer une leçon (< 10 s),
  blocages, taux de réussite par jeu ; ajuster `BAND_RULES`.
- Audit Lighthouse (PWA, accessibilité ≥ 95), test hors ligne réel, budget < 200 Ko JS gzip.
- Mise en ligne GitHub Pages (initialiser le dépôt quand le propriétaire le décide).

### 11.6 Idées en attente (non planifiées)

Album d'autocollants gagnés, rappel de révision du jour, synchronisation entre appareils par
fichier/QR code, génération d'un pack audio hors ligne (Piper) si un service est accepté plus tard.

Prochaines étapes : voir §11.
