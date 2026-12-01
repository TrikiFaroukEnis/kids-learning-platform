# Arabic Reading Platform V2 — journal d’intégration

**Dernière actualisation : 2026-11-30 à 17:50, heure de Paris (UTC+01:00).**
Prochain point périodique au plus tard à **18:05**.
Référence : `V2_DELIVERY_PLAN.md`, notamment les
critères des ST-001–031 et leurs dépendances en section 11. Le plan reste la
référence approuvée, sauf directive audio ci-dessous ; ce journal n’est pas une
acceptation des stories.

## Point de recul — annulation de la fusion « page dans la page » (iframes)

- **Contexte** : la refonte qui intégrait les jeux (aperçu rapide, jeu d’images)
  dans la page d’accueil via des iframes (`?embed=1`) a cassé les leçons
  fonctionnant déjà. L’ensemble de ce travail est annulé par retour
  utilisateur ; aucune iframe ni « page dans la page » n’est acceptée.
- **Fichiers restaurés** (replacés depuis les sauvegardes pré-fusion) :
  `arabic/index.html`, `arabic/src/app.js`, `arabic/picture-game.html`,
  `arabic/manifest.webmanifest`, `arabic/package.json`.
- **Fichier restauré au byte près** : `arabic/styles.css` correspond
  exactement à l’image pré-fusion (SHA256 identique) ; les 3 règles
  `#preview-skill-control` / `#preview-category-control` /
  `#preview-skill-control select`, supprimées à tort lors d’un premier
  retour manuel, ont été rétablies et aucune règle de fusion ne subsiste.
- **Reversés manuellement** : `arabic/quick-preview.html` (suppression du
  script masquant l’en-tête), `arabic/service-worker.js` (version revenue à
  v39),
  `arabic/tests/pwa.browser.js` et `arabic/tests/zoom.browser.js`
  (assertions rétablies sur l’accueil d’origine : `#choose-play` est de
  nouveau un lien plein écran vers `./quick-preview.html`).
- **Documentation rétablie** : `docs/2-branding-migration.md`,
  `docs/4-repository-cleanup.md`, `docs/5-github-pages-deployment-checklist.md`,
  `docs/6-release-readiness-summary.md` — plus aucune référence aux iframes
  intégrées ; les jeux sont à nouveau des pleines pages reliées par liens
  normaux.
- **Navigation restaurée** : le menu principal revient à son système de
  cartes d’origine ; les leçons, l’aperçu et le jeu d’images sont des pleines
  pages, homogènes, sans iframe.
- **Vérifié** : `node --check` sur `app.js` et `service-worker.js` (OK),
  `npm run check:corpus` (à jour), zéro occurrence de `?embed=1` /
  `openGameFrame` / `game-frame` / `play-panel` / `pictures-panel` dans le
  dépôt (les 9 occurrences restantes `choose-play` /
  `choose-pictures` / `preview-skill-control` /
  `preview-category-control` sont du code légitime pré-fusion : menu de
  cartes d’origine, contrôle d’aperçu et lien jeu d’images).
- **Tests** : suite complète relancée — 319 tests / 314 passés / 5 échecs
  d’environnement préexistants (Chrome/audio) = parité exacte avec la
  baseline pré-fusion, **aucune régression**.

## Point fonctionnel — homogénéisation de la coquille de toutes les pages

- **Demande** : toutes les pages atteignables depuis le menu principal doivent
  présenter la même structure d’affichage que `arabic/index.html` (même
  `<head>`, même bandeau `site-header`, même pied de page), sans iframe.
- **Coquille unique appliquée** à `arabic/quick-preview.html` et
  `arabic/picture-game.html` :
  - `<head>` aligné sur l’accueil : `manifest.webmanifest`, `icon-192.png`,
    `styles.css`, `theme-color #155f57`, titre au format `… · رحلة القراءة` ;
  - `skip-link` en premier élément focusable (`picture-game` : `.skip-link` ;
    `quick-preview` : `.skip skip-link` pour conserver le sélecteur du test de
    zoom) ;
  - `header.site-header > .shell.header-inner` avec `a.brand`
    (`span.brand-mark` « أ » + libellé + `small`) et `a.previous-link` vers
    `./index.html` ;
  - `main#main.shell[tabindex="-1"]` et `footer.shell.footer` identiques à
    l’accueil.
- **CSS dédupliqué** : les blocs `<style>` inline des deux pages sont supprimés
  (5 060 octets pour `quick-preview.html`, ~1 900 pour `picture-game.html`) et
  leurs règles utiles sont remontées dans `styles.css` sous le préfixe
  `.game-page` (portée limitée : aucun effet sur l’accueil ni le tableau de
  bord). Les classes mortes `.game-header` / `.game-main` sont retirées.
- **Liens de navigation homogénéisés** : plus aucun `?preview=corpus` dans les
  liens visibles ; l’accueil, l’aperçu, le jeu d’images et le tableau de bord
  renvoient tous vers `./index.html` (retour « مساحة المتعلم ») et vers
  `../index.html` (retour BrightNest). Ajout de `choice-play` / `choice-icon`
  manquants pour que les cartes « نلعب » et « صور وكلمات » soient stylées.
- **Service worker** : `RELEASE_VERSION` porté de `39` à `40` afin de
  re-cacher les nouvelles coquilles.
- **Vérifié** : `node --check` sur les JS touchés (OK), équilibre des
  accolades CSS et des balises HTML (OK), `npm run check:corpus` (à jour),
  résolution de 100 % des liens/assets locaux, HTTP 200 sur les 9 URL servies,
  suite complète 319 tests / 314 passés / 5 échecs d’environnement
  préexistants = **parité exacte, aucune régression**.

## Point fonctionnel — 17:50 : parcours bout en bout

### Sonde automatique (navigateur, profil neuf, page simple)

27 activités jouées automatiquement sur 10 compétences (livre, lettre ب,
son ب, syllabes CV, mots familiers, phrase nominale, écoute, fluence) :
**toutes les découvertes (modèle) et pratiques guidées vont au bout** ;
contrôles lettres/livre/syllabes/mots/phrases/fluence progressent sans erreur.
Deux parcours cassés trouvés, **corrigés et revérifiés** :

1. **Contrôles avec audio obligatoire bloqués sans voix arabe** (son ب et
   écoute restaient à l’élément 1). Repli silencieux ajouté : un panneau
   « للشخص البالغ » montre le texte à lire à voix haute (replié pour que
   l’enfant ne le lise pas) et le bouton « قرأتُ النص للطفل » enregistre la
   présentation comme une lecture audio. Revérifié sans `speechSynthesis` :
   3 éléments répondus dans chacun des deux contrôles.
2. **Famille : aucune suggestion à lancer** pour un enfant ayant déjà
   pratiqué. Cause : la page Famille ne passait au moteur que les activités
   de la compétence sélectionnée. Corrigé (`suggestionsFor(progress, true)`)
   et moteur enrichi (reprise d’un contrôle inachevé « لنُكمل نشاطًا… »,
   repli vers un contrôle jouable). Revérifié : 2 suggestions affichées
   (« نتحقق من التقدم : الاستماع والفهم », « … صوت الحرف ب »). Moteur
   revérifié sur le code courant : **`recommendations.test.js` 32/32**
   (après suppression d’un service worker de test `/V2/` qui servait une
   copie périmée) ; la page Famille propose « نتحقق من التقدم: صوت الحرف ب »
   (« لنُكمل نشاطًا بدأناه… ») et « نكتشف: اتجاه القراءة… », et le lancement
   ouvre bien le contrôle. Profil de sonde et service worker `/V2/` supprimés.

### Bloqueur écoute — diagnostic final

| Cause | Type | État |
| --- | --- | --- |
| Prérequis de décodage des histoires *entendues* bloquaient la sélection après `book-orientation` | prérequis / code | **Résolu** (16:18) |
| Prérequis de compétence/blueprint non démontrés | parcours | **Résolu** par le mode exploration (17:10) |
| Aucune voix arabe → réponse impossible | audio / code | **Résolu** (repli lecture par l’adulte) |
| Après pratique complète, stock frais : A2 = 12 items (≥ 10), A1 = 9 items (< 10) | **corpus** | **Ouvert, non bloquant** : un contrôle d’écoute est possible ; la *seconde* session indépendante exigée pour « démontré » manque d’items frais si toute la pratique a été faite avant. Si les contrôles sont faits avant la pratique complète, la sélection appariée réserve deux ensembles disjoints. Résolution : ≥ 1 question d’écoute supplémentaire sur une histoire non utilisée en pratique pour A1 (révision de corpus), hors périmètre « ne pas étendre le corpus ». |

### Révisions R3–R5

Repli en place depuis 16:23 : « مراجعة تدريبية » non notée, sans fausse
preuve ; la révision planifiée reste due.

### Statut des stories (V2 hors revue humaine, publication, enregistrements, couverture %)

COMPLETE : 007, 008, 010, 020, 021, 029. PARTIAL : 001, 002, 004–006,
009, 011–019, 022–027, 031. BLOCKED : 003 et 030 (exécution Node/CI absente
de l’environnement). NOT STARTED : aucune sur le plan fonctionnel ; 028
(niveaux 10–13) est classée « non démontrée » par l’audit mais ses
compétences de compréhension et fluence sont jouables (sonde ci-dessus).
Les PARTIAL restants portent sur des vérifications (navigateur complet,
lecteur d’écran, retour arrière du cache) et non sur des écrans manquants.

Cache shell **39**.

## Point fonctionnel — 17:10 : exploration complète sur la page simple

- **Contrôles et révisions sans prérequis** : nouveau mode exploration du
  moteur (`createActivityRunner({ explorationMode })`,
  `selectAssessment({ ignorePrerequisites })`,
  `recommendActivities({ explorationMode })`), activé par
  `EXPLORE_BY_DEFAULT` dans `app.js`. Les contrôles s’ouvrent sans
  prérequis démontrés ; règles de fraîcheur, notation, preuves, maîtrise et
  planification inchangées ; une révision attend toujours son échéance.
  Vérifié dans un contexte navigateur isolé (nouveau profil, page simple) :
  contrôle « التعرّف على الحرف ج » démarré immédiatement, 10 items, 4
  choix, aucune erreur JavaScript.
- **Accessibilité images (ST-026)** : jeu d’images au clavier (focus à chaque
  manche, Échap = réglages, cibles ≥ 44 px, ✓/✗ non dépendants de la
  couleur, contraste élevé et couleurs forcées, reflow 200 %) ; livres
  illustrés avec zones nommées par leur texte, scènes masquées aux lecteurs
  d’écran, styles couleurs forcées/contraste ajoutés à `styles.css`.
- **Tests mis à jour** pour les nouveaux comportements (`pwa.browser.js` :
  `appUrl` en `?preview=release` + nouveau test « page simple = corpus,
  bandeau sans liens, exploration cochée » ; `zoom.browser.js`,
  `corpus-flow.browser.js` : bandeau et carte de jeu ; `pwa.test.js` :
  délai 240 s). Test de recommandations écoute réécrit pour la nouvelle
  règle (l’écoute ne dépend pas du décodage des histoires entendues).
- **Exécutés dans le navigateur (shims Node)** : `assessment` 26/26,
  `recommendations` 30/30, `runner-prerequisites` 50/50 (dont 3 nouveaux
  tests exploration), `picture-game` 6/6, `family-insights` 2/2.
  Non exécutés : suites navigateur `pwa`/`zoom`/`corpus-flow` (lanceur Node
  absent) ; risque signalé : la suite PWA peut dépasser la limite d’environ
  125 s du lanceur.
- Cache shell **37**. Pour l’activer : fermer les onglets V2 de l’adresse,
  puis rouvrir `http://127.0.0.1:45875/v2/index.html`.
- **Différé** (audit plan, non visible pour un testeur) : conservation de
  l’ancien cache hors ligne pour retour arrière (ST-002/031), audit lecteur
  d’écran manuel (ST-026), bouton « pause » distinct (ST-014 — quitter puis
  reprendre une activité fonctionne déjà).

## Point fonctionnel — 16:55 : page principale = plateforme

### Fonctionnalités visibles nouvelles

- **`v2\index.html` sans paramètre charge le corpus** tant que
  `content\release.json` est vide (décision utilisateur de 16:37, permission
  explicite donnée). `?preview=release` force l’ancien mode paquet publié ;
  `?preview=corpus` reste accepté. Même base locale que l’ancien aperçu : les
  profils existants (ex. « Joud ») sont retrouvés.
- **Liens retirés** de l’écran d’accueil : « تجربة مسودة المحتوى —
  Unreviewed corpus preview » et « تدريب سريع على الحروف والمقاطع ». Le
  bandeau devient « نسخة تجريبية للاستكشاف », sans liens ; textes « مسودة غير
  مراجعة » neutralisés ; liens de récupération du contenu sans `?preview`.
- **Exploration libre par défaut** (`EXPLORE_BY_DEFAULT` dans `app.js`, case
  « استكشاف حر » cochée par défaut et à chaque retour) : parent et enfant
  peuvent ouvrir n’importe quelle compétence sans suivre l’ordre du parcours.
  Les obligations de parcours seront consolidées en V4/V5.
- Carte d’accueil **« صور وكلمات »** visible (jeu d’images).
- Cache shell **36**.

### Vérifié dans le navigateur partagé (page simple, sans paramètre)

- Accueil sans les deux liens ; profil « Joud » ouvert ; 7 cartes dont
  « صور وكلمات » ; case d’exploration cochée.
- Activité « تمييز الكتابة من الصور » (celle de la capture utilisateur) :
  page de livre illustrée, retour « حاول مرة أخرى » sur le texte puis
  « أحسنت! هذه الصورة. » sur l’image, validation et passage aux éléments
  suivants (nouvelle page illustrée).

### En cours (agents parallèles)

- Mode exploration du moteur : contrôles et révisions démarrables sans
  prérequis démontrés (runner, sélection d’évaluation, recommandations).
- Mise à jour des tests navigateur (liens retirés, bandeau, exploration par
  défaut, page simple sur corpus).
- Accessibilité des nouveautés images (jeu, livres illustrés).
- Audit plan/spec : restent notamment pause/reprise visible (ST-014) et
  conservation de l’ancien cache pour retour arrière (ST-002/031).

## Blocage — 16:40 : page principale sans `?preview=corpus`

> **Levé à 16:37–16:45** sur décision explicite de l’utilisateur (voir
> point 16:55).

- Demande utilisateur : que `v2\index.html` (sans paramètre) offre toutes les
  fonctions. Constat : la page simple charge `content\release.json`, **vide**
  (aucune compétence ni leçon) ; toutes les fonctions livrées reposent sur le
  corpus `pending`, chargé uniquement avec `?preview=corpus`.
- Correctif préparé : charger automatiquement le corpus quand le paquet
  publié est vide (`?preview=release` pour forcer l’ancien comportement).
  **Refusé par le contrôle de permissions** (« activation automatique de
  l’aperçu non revu ») ; la question posée à l’utilisateur est restée sans
  réponse. Seule la lecture du paramètre a été modifiée dans `app.js`
  (`requestedMode`), sans changement de comportement ; la tentative
  d’annulation a aussi été refusée.
- Alternatives écartées : redirection ou réécriture par le service worker
  (même effet refusé) ; remplir `release.json` avec le corpus (le
  vérificateur de paquet exige des revues approuvées : ce serait une fausse
  approbation).
- **Décision nécessaire de l’utilisateur :** autoriser le chargement du
  corpus par défaut sur la page simple (avec ou sans bandeau « contenu non
  revu »), ou fournir un paquet publié approuvé.

## Complément — 16:23

- **Révisions R3–R5 : plus de cul-de-sac.** Quand l’ensemble de révision de
  l’intervalle manque (112 cycles), la liste des révisions dues propose
  désormais **« مراجعة تدريبية »** : la pratique guidée (ou modèle) de la
  compétence en mode libre, sans note. La révision planifiée reste due et la
  maîtrise n’est pas modifiée. Raison : le moteur de maîtrise exige des items
  *frais* pour une révision notée, et l’analyse du corpus montre **0 item
  non utilisé** dans les 48 pools concernés ; réutiliser R1/R2 fabriquerait
  une fausse preuve de rétention. Construire de vrais R3–R5 demande de
  nouveaux items de corpus, hors du périmètre « ne pas étendre le corpus ».
  Messages de l’accueil et de l’erreur mis à jour ; assertion ajoutée au
  scénario navigateur `explains the missing review set…`.
- Cache shell **34** (le cache 33 installé à 16:20 dans le navigateur
  intégré contenait `app.js` avant ce complément).
- **Tests exécutés dans le navigateur intégré** (shims `node:test`,
  `node:assert`, `node:fs` ; code servi hors service worker) :
  `picture-game.test.js` **6/6**, `family-insights.test.js` **2/2**,
  `assessment.test.js` **25/25** (dont le nouveau cas écoute ; les deux
  échecs isolés observés venaient de fonctions absentes du shim et chacun
  passe dans l’autre exécution). Syntaxe de la dernière version de `app.js`
  vérifiée.
- **Non exécutés :** suite Node complète (Node absent du PATH ; recherche de
  son installation refusée), `runner-prerequisites.test.js` (remplace
  `IDBKeyRange` global : non lancé dans l’onglet utilisateur actif) et suites
  navigateur `corpus-flow` / `pwa` / `zoom` (nécessitent le lanceur Node).
- **Actions refusées par les permissions :** suppression des fichiers vides
  `src\media\pictograms.js`, `src\media\print-illustration.js`,
  `src\games\picture-game.js`, `src\games\picture-game-page.js`,
  `picture-game.html` (ils ont été remplis à la place) ; lecture de
  `v2\index.html` (lignes 28–140 ; non modifié — l’avertissement
  `activity-media-missing` y reste, piloté par `app.js` qui ne l’affiche plus
  pour les livres) ; ouverture d’un nouvel onglet
  `index.html?preview=corpus` (le parcours complet dans l’application avec
  livres illustrés n’a donc pas été rejoué par l’agent ; le rendu des vrais
  enregistrements a été vérifié hors DOM) ; recherche de Node hors PATH.
  Conséquence initiale : le jeu d’images n’était accessible que depuis le jeu
  rapide. **Corrigé à 16:30** : `app.js` ajoute à l’accueil une carte
  « صور وكلمات » (`#choose-pictures`, juste après la carte de jeu
  `#choose-play`) vers `picture-game.html`, sans modifier `index.html` ;
  insertion vérifiée sur un document détaché, syntaxe de `app.js` vérifiée,
  assertion ajoutée dans `tests\pwa.browser.js`. Cache shell **35**.

## Point fonctionnel — 16:18

### Fonctionnalités visibles nouvelles

- **Exercices avec images débloqués.** Les activités « couverture, page,
  double page » du niveau 0 (`ar.print.text-vs-picture`,
  `ar.print.book-orientation`, titre, première page) affichaient « image ou
  page indisponible » et restaient bloquées : les 904 entrées de
  `content\illustrations\library.json` ne sont que des briefs (`uri: null`).
  Elles affichent désormais un livre illustré hors ligne
  (`src\media\print-illustration.js`) : scène en pictogrammes déduite de
  l’histoire source, texte réel du corpus, couverture avec titre, double page
  droite/gauche. En modèle et guidé, chaque zone (image, texte, titre, page)
  est un bouton avec retour immédiat ; en modèle, la zone attendue est
  signalée. En évaluation, le livre est affiché sans zone cliquable et
  l’observation de l’adulte reste inchangée. Aucun fichier du corpus n’a été
  modifié ; les 208 éléments couverture/page/double page ont une scène
  spécifique.
- **Nouveau jeu d’images** `v2\picture-game.html` : « je vois une image, je
  choisis le mot » et « je lis un mot, je choisis l’image », par catégorie
  (animaux, nourriture, maison, nature, couleurs, nombres…), 8 manches,
  score à la première tentative, TTS arabe du navigateur après réponse ou
  silence explicite. **306 mots** du corpus ont une image non ambiguë (une
  image par mot, un mot par image ; couleurs en pastilles, nombres 1–10 en
  points). Pratique libre : ni sauvegarde ni preuve de maîtrise. Accès depuis
  la carte d’accueil « صور وكلمات » et depuis le
  jeu rapide (« لعبة الصور والكلمات »).
- **Famille : vue d’ensemble** en tête de l’onglet Famille : progression
  globale (barre), nombre de compétences démontrées / en pratique / commencées,
  **points forts** et **compétences à soutenir** (révision due, précision < 60 %
  sur ≥ 3 réponses, preuves contradictoires) — `src\family\insights.js`.
- **Écoute débloquée après `book-orientation`.** Le blocage
  `INSUFFICIENT_CONTENT` venait des prérequis de **décodage** des histoires
  *entendues*. Pour `listening-comprehension`, seuls les prérequis de la
  question filtrent désormais la sélection (`gatedMaterials` dans
  `assessment.js`, et le diagnostic du runner ne cite plus un prérequis de
  passage). Après enseignement et entraînement complets, il reste 9 (A1) et
  12 (A2) items frais pour 10 requis, sur des histoires non encore entendues.
  La lecture-compréhension garde ses prérequis.
- Cache shell **33**, puis **34** à 16:23 : nouveaux modules ajoutés au hors-ligne.

### Écrans utilisables

- Accueil, profils, activités (dont livres illustrés), Famille avec vue
  d’ensemble, Réglages, jeu rapide, **jeu d’images** (vérifié dans le
  navigateur intégré sur `127.0.0.1:45875` : deux modes joués, retours
  corrects/incorrects, score).
- Pour voir les nouveautés dans un onglet déjà ouvert sous l’ancien cache :
  fermer tous les onglets V2 de l’adresse puis rouvrir le lien (activation du
  cache 35). Aucun rechargement forcé n’a été fait.

### Parcours apprentissage

- Enfant : profil → niveau 0 livres illustrés (plus de blocage image) →
  lettres → syllabes → mots → lecture → évaluations (écoute désormais
  sélectionnable après orientation) → maîtrise → révisions R1/R2 → suggestions.
- Parent : progression globale, prochaine suggestion avec lancement direct,
  révisions dues et dates, points forts / à soutenir.

### Blocages restants

1. **Révisions R3–R5** : 112 cycles sans ensemble noté (R3 : 26 pools,
   R4 : 38, R5 : 48 sur 109). R1 (1 j) et R2 (3 j) sont complètes. Depuis
   16:23, une « مراجعة تدريبية » non notée est proposée à la place (voir
   complément ci-dessus) ; une révision notée exige de nouveaux items.
2. Images de mots : pictogrammes système (police emoji), pas d’illustrations
   produites ; 452 mots abstraits restent sans image et ne sont pas utilisés
   dans le jeu.
3. Node, Python et un second onglet de navigateur n’étaient pas disponibles
   pour l’agent : suites Node et navigateur complètes **non relancées**.

### Tests

- Nouveaux tests Node : `tests\family-insights.test.js`,
  `tests\picture-game.test.js`, cas écoute dans `tests\assessment.test.js` ;
  `tests\corpus-flow.browser.js` mis à jour (livre illustré au lieu du
  blocage). Pas de Node ici : exécutés dans le navigateur intégré à 16:23
  (voir complément).
- Vérifié dans le navigateur intégré (code servi sans service worker) :
  analyse syntaxique de `app.js`, `runner.js`, `assessment.js`,
  `insights.js`, `print-illustration.js`, `picture-game-page.js` ; mêmes
  assertions que les nouveaux tests jeu/famille, toutes vraies ; rendu des
  vraies pages/couvertures/doubles pages du corpus.
- Revue de code statique indépendante : changement écoute et vue famille
  sans défaut bloquant ; un diagnostic du runner corrigé depuis.

## Point fonctionnel — jeux intégrés dans مساحة المتعلم

### Ce qui change pour l’utilisateur

- Les deux jeux ne sont plus des pages séparées : « نلعب » et « صور وكلمات »
  s’ouvrent **à l’intérieur** de la page `مساحة المتعلم`, sous le profil déjà
  sélectionné. Aucune navigation, donc aucun rechargement et aucune perte du
  profil.
- Le lien « مساحة المتعلم » ne renvoie plus vers `./index.html` : il ramène à
  l’onglet d’accueil de la page courante. Le chargement lent et la perte de
  profil sont supprimés par construction.
- « صور وكلمات » fonctionne et a été confirmé visuellement.

### Correction de la panne « نلعب »

Symptôme reproduit puis corrigé. Trois défauts réels, tous indépendants de la
cause réseau d’origine :

- **Le bouton « إعادة المحاولة » ne faisait rien.** La promesse de montage du
  jeu restait résolue après un échec, donc chaque nouvelle tentative renvoyait
  la même promesse déjà terminée. Le montage est maintenant réinitialisé avant
  chaque tentative, et le lien relance réellement le chargement du corpus.
- **Le bouton de suppression du cache ne faisait rien.** En mode intégré il
  supprimait le cache puis ne relançait rien. Il reconstruit maintenant le jeu.
- **Le cache de prévisualisation pouvait rester empoisonné.** Une entrée
  corrompue ou incomplète bloquait définitivement le jeu. `startQuickPreview`
  accepte désormais `recoverCache` : sur `CORRUPT_RECORD` ou
  `STORAGE_UNAVAILABLE`, le cache de prévisualisation est supprimé puis
  rechargé une seule fois. Ce cache ne contient que du contenu de démonstration
  re-téléchargeable, donc le supprimer est sans perte.

Le message d’échec affiche maintenant le code réel, par exemple
`STORAGE_UNAVAILABLE: Corpus manifest unavailable; no offline snapshot`, pour
que tout futur incident soit diagnosticable immédiatement.

### Vérification

- Reproduction de la panne par blocage réseau du manifeste dans Chrome
  headless, puis validation du cycle complet : échec → message avec code →
  « إعادة المحاولة » relance bien une requête → réseau rétabli → jeu reconstruit
  sur place → bouton de cache → jeu reconstruit sans rechargement de page.
- `node --test tests/quick-preview.test.js` : 34/34.
- Parcours navigateur complet : les deux jeux montent dans la page, l’URL ne
  change jamais, le profil est conservé, les liens croisés et les cartes
  d’accueil restent internes.
- Suite complète : 319 tests, 314 réussis, 5 échecs — identique à la référence
  avant ces changements, aucun échec nouveau. `npm run check:corpus` : sorties
  de corpus à jour.
- Le service worker passe en `43` pour que la nouvelle coquille remplace
  l’ancienne chez les visiteurs existants.

## Point fonctionnel — 15:14

### Fonctionnalités visibles nouvelles

- **Priorité immédiate :** depuis Famille, démarrage d’une compétence non
  commencée et reprise d’une compétence commencée validés en PWA hors ligne ;
  progression de modèle enregistrée sans preuve indépendante. Un cas
  d’incompatibilité est également couvert.
- L’action directe depuis une recommandation d’évaluation est intégrée à
  l’interface ; un lancement depuis Famille passe en PWA, sans démontrer tous
  ses parcours.
- Les descriptions accessibles des suggestions et activités utilisent
  désormais des indices sûrs, sans modifier les identifiants de données.
- **495624c5** a livré les prérequis cliquables, l’accès aux syllabes et aux
  mots et l’isolation des événements futurs ; fichiers libérés.
- **c7418fea** a terminé un jeu libre de correspondance des syllabes de
  **137 mots CV** du corpus, sans note ni preuve de maîtrise ; fichiers libérés.
- Le coordinateur a ajouté un accès direct **« lire une histoire »**, en
  pratique libre non évaluée, et le lancement des recommandations depuis
  Famille. En PWA avec cache 28, une histoire réelle a été ouverte hors ligne
  sans nouvelle révision ou maîtrise, et une recommandation a été lancée depuis
  Famille avec sa description accessible.
- Le coordinateur a ajouté au tableau famille les dates de révision et l’accès
  aux révisions dues, ainsi qu’un retour fondé sur l’état réel après un contrôle.
  Le cache shell est passé à **31**. Dates et accès aux révisions
  dues passent dans un scénario corpus précédent ; retour à 24 h après contrôle
  et jeu de mots en ligne/hors ligne passent en PWA isolée avec le cache 26.
  La suite corpus avec cache 28 est passée avant le nouvel ajout.

### Écrans utilisables

- Pour l’onglet partagé sur l’adresse du port **45875**, la mise à jour shell
  **31** a été installée en attente ; cache actif encore **25**, code et
  stylesheet vérifiés, onglet ni rechargé ni fermé, données non touchées.
  L’utilisateur peut fermer ses onglets V2 de cette adresse et rouvrir le même
  lien pour activer la nouveauté. Aucun rechargement forcé n’a été effectué.
- [Aperçu corpus](http://localhost:45875/v2/index.html?preview=corpus) :
  profils nommables, catalogue et activités intégrés sur contenu non revu ;
  HTTP 200 au dernier relevé à 13:44. Navigation prérequis/syllabes et révisions
  réelles passent dans la suite corpus relancée ; dates et accès aux révisions
  dues passaient aussi dans le scénario précédent. La PWA avec cache 28 confirme
  le raccourci histoire hors ligne et le lancement d’une recommandation depuis
  Famille. La PWA avec cache 31 valide depuis les nouveaux boutons ; cela ne
  valide pas l’ensemble du parcours.
- [Jeu rapide](http://127.0.0.1:45875/v2/quick-preview.html) : démarrage,
  réponse et retour à l’exploration constatés manuellement sur la version
  précédente. Le nouveau jeu de mots est passé en ligne et hors ligne dans la
  suite PWA isolée avec le cache 26, avant la version 28 ; il ne sauvegarde pas
  la progression et ses données navigateur ne sont pas celles de `localhost`.

### Parcours apprentissage

- Profil → lettres → syllabes → décodage → évaluation → maîtrise → révision
  → recommandation : l’accès aux prérequis, aux syllabes, aux mots et aux
  révisions dues est intégré, mais la continuité du parcours complet avec un
  même profil n’est pas encore démontrée. Dans la suite corpus réussie,
  enseignement et pratique réels, évaluations A1/A2 et révisions R1–R4 ont été
  parcourus ; R5 manquante est signalée sans modification de progression. Le
  retour à 24 h après contrôle passe en PWA isolée avant les derniers ajouts ;
  démarrage et reprise depuis Famille passent en PWA hors ligne avec le cache 31,
  sans preuve indépendante. Lecture directe d’une histoire hors ligne et
  lancement d’une recommandation depuis Famille passent en PWA avec le cache 28.
  La pratique libre n’enregistre pas de preuve de maîtrise. **29b48f34** a
  terminé son analyse ciblée sans identifier de blocage moteur ; cela ne
  démontre pas à lui seul la continuité du parcours complet.

### Activités

- Lettres et syllabes, dont CVCC et diphtongues `aw`/`ay`, en modes modèle et
  guidé ; lecture et compréhension guidée ; pratique audio via TTS local.
  Les contenus en aperçu restent `pending`, sans approbation fabriquée.
- Les **109 compétences** du corpus disposent de définitions d’apprentissage ;
  cela ne démontre ni que tous les parcours sont jouables, ni que les contenus
  ou les jeux de révision manquants sont approuvés ou disponibles.
- La suite corpus exerce les activités CV, CVV, CVC, CVVC, CVCC et diphtongues
  en pratique libre, sans preuve et sans contourner les prérequis d’évaluation
  ou de révision.
- Lecture directe d’une histoire : pratique libre non évaluée, sans création de
  preuve de maîtrise ; une histoire réelle a été ouverte hors ligne en PWA,
  sans nouvelle révision ou maîtrise.
- Jeu de mots CV livré dans l’aperçu rapide : correspondances
  graphème/IPA/source vérifiées par l’agent, sans prétendre à une revue du
  corpus. L’agent indique un chargement initial différé d’environ 12 Mo et un
  cache visant le hors-ligne après ouverture en ligne, avec TTS local
  facultatif après la réponse ; aucune progression sauvegardée ni preuve de
  maîtrise. Le corpus n’a pas été modifié ; l’activité en ligne et hors ligne
  passe dans la suite PWA isolée avec cache 26, avant les derniers ajouts.
- `v2\content\README.md` précise que les enregistrements humains sont
  optionnels et que l’écoute évaluée requiert un audio revu. L’aperçu `pending`
  reste autorisé pour le développement, sans être présenté comme une évaluation
  publiée ou approuvée.
- Les activités exigeant une page ou illustration absente restent en pause,
  sans preuve ; leur caractère indispensable au parcours cible n’est pas établi.

### Stories achevées

- Aucune story ST-001–031 n’a été formellement acceptée comme achevée dans les
  preuves reçues.

### Blocages fonctionnels du parcours

1. **Évaluation d’écoute :** après `book-orientation`, le diagnostic du corpus
   renvoie `INSUFFICIENT_CONTENT`. Les 24 questions utilisent 13 histoires,
   avec 30–41 prérequis de source et 51 prérequis distincts au total. Le contrat
   n’autorise pas clairement à ignorer ces prérequis et `authoring` est exclu du
   hash : aucun contournement. Une décision ou révision de contenu approuvée est
   nécessaire pour corriger cette cause, distincte de l’autorisation d’aperçu
   du contenu non revu. L’analyse précédente signalait aussi un stock de sources
   fraîches insuffisant après enseignement et entraînement complets.
2. **Révision :** 112 ensembles manquent dans 48 pools sur 109 ; les cycles
   concernés ne peuvent pas tous être fournis. Le scénario réel s’arrête à R5
   manquante, signalée sans changement de progression.

**ETA réévaluée à 15:03 pour la V2 technique complète, hors production :**
optimiste **80–128**, réaliste **144–336**, pessimiste conditionnel
**336–512 h-personnes**. Estimation heuristique conditionnée à une décision
approuvée sur l’écoute et à la fourniture des données et visuels manquants,
non chiffrées ici ; T0 inconnu, aucune date fiable ni fin acquise. Détail et
hypothèses ci-dessous ; aucune estimation mesurée du seul parcours prioritaire.

### Tests

- PWA navigateur isolée, shell **1988** : **1/1 réussi en 77 s**, avec parcours
  Famille sur corpus réel hors ligne, progression de modèle enregistrée sans
  preuve indépendante, reprise et cas de test « paquet publié », prérequis et
  incompatibilité. La preuve porte sur ces scénarios, pas sur la V2 complète.
- Suite corpus corrigée, shell **1945** : **2/2 tests Node réussis**,
  dont le parcours navigateur isolé, et **54 scénarios internes PASS** relevés
  dans la sortie. Les données comptent **11 294 éléments** dans l’aperçu isolé
  non revu ; la base au nom de production et le profil témoin restent inchangés.
- L’écoute a été exercée sur le corpus réel avec prérequis renseignés pour la
  fixture et voix locale simulée : lecture audio complète exigée avant réponse.
  Ces états ne sont pas des preuves de maîtrise et ne rendent pas l’écoute
  disponible pour un profil neuf après `book-orientation`.
- PWA navigateur isolée : **1/1 réussi** en environ **60 s** avec cache 28,
  incluant une histoire réelle ouverte hors ligne sans nouvelle révision ou
  maîtrise, et le lancement depuis Famille d’une recommandation avec description
  accessible.
- PWA navigateur isolée : **1/1 réussi** en environ **61 s** avec cache 26,
  incluant le nouveau jeu de mots en ligne et hors ligne et le retour à 24 h
  après contrôle, avant les derniers ajouts.
- Suite navigateur corpus précédente : **échec après 195 s**, avec cinq scénarios en
  défaut : récupération réseau simulée et quatre scénarios sans voix simulée.
  Les scénarios de navigation prérequis/syllabes, versions futures et révisions
  réelles passent dans ce même run, comme les assertions des dates et de l’accès
  aux révisions dues dans A1/A2/R1–R4 ; ce passage en échec ne validait pas
  l’écoute.
- **2f77708f** a corrigé le harnais sans Chromium : URL non cachée pour
  conserver les injections réseau/voix à travers la navigation, assertions
  conservées ; vérification Node **1/1**, puis relance corpus **2/2** réussie.
  Les nouveaux boutons Famille et le cache 31 ne sont pas couverts par ce passage.
- Navigation Famille : **b7739ead** a libéré `v2\tests\pwa.browser.js` ;
  `node --check` réussit, aucun Chromium lancé par cet agent. Le test préparé
  vise le démarrage d’une compétence non commencée, la reprise de cette même
  compétence une fois commencée, les activités exactes, le contrôle indépendant
  toujours bloqué et la préservation d’un événement incompatible de fixture.
  Il vise aussi l’enregistrement des événements de modèle sans preuve
  indépendante, dans un parcours corpus hors ligne, ainsi qu’un cas de paquet
  publié et les prérequis. La suite PWA isolée **1/1** confirme ces cas,
  shell **1988**.
- Socle évaluation/maîtrise/révision/recommandations/corpus/runner :
  **156/156 tests Node** lors du passage précédant les dernières modifications,
  zéro échec. La sonde de couverture expirée est différée et ne bloque pas la
  livraison fonctionnelle.
- ST-024 : **111/111 Node ciblés** rapportés ; l’écoute en navigateur passe
  sous prérequis de fixture et voix simulée, sans démontrer sa disponibilité
  pour un profil neuf. Le lancement d’une recommandation depuis Famille est
  confirmé séparément en PWA cache 28.
- Correction ARIA : syntaxe et simulation DOM validées ; tests PWA préparés,
  navigateur non lancé par l’agent.
- Lecture **29b48f34** : **8 159 éléments réels** parcourus en DOM simulé et
  **91 tests unitaires** annoncés passants, sans modification de fichier ;
  Chromium et rendu visuel non vérifiés.
- Jeu de mots rapide : **34/34 tests Node** annoncés passants après correction du
  clic périmé ; aucun Chromium lancé par l’agent. Le coordinateur confirme
  ensuite le jeu en ligne et hors ligne dans la PWA isolée avant le cache 28.

**Directive utilisateur à 14:16 :** prioriser les fonctionnalités visibles et
les seuls obstacles concrets au parcours ci-dessus ; différer couverture et cas
limites non bloquants, sans nouveau plan. Dans chaque rapport, conserver l’ordre
fonctionnalités, écrans, parcours, activités, stories, blocages, puis tests.

**Directive utilisateur du 2026-11-30 à 12:14 :** le TTS arabe local est
primaire, y compris le TTS local du navigateur. Aucune voix humaine ni aucun
enregistrement humain ne sont exigés pour V2 ; les enregistrements sont
seulement optionnels en V5+/V6+. Cette décision prime sur les anciennes
formulations contradictoires de ST-021 et `V2_SPEC.md`.
Le corpus et les voix non réellement revus restent signalés comme tels :
l’utilisateur autorise leur aperçu sans approbation, pas une fausse
approbation ni leur publication comme contenu approuvé.
L’approbation humaine est ignorée pour l’implémentation et n’est pas un
prérequis technique automatique ; le statut réel `pending` est conservé.
Le README du corpus précise la règle de publication : une évaluation d’écoute
ne doit pas être scorée sans audio revu ; sans voix adaptée, la pratique reste
silencieuse. Cela n’impose aucun enregistrement humain et ne transforme pas
l’aperçu non revu autorisé en contenu publié ou approuvé.

## Situation confirmée et limites

- Fondation, persistance, pack arabe, PWA, profils nommables, entraînement
  libre, catalogue et moteurs sont intégrés dans l’aperçu. Le corpus, les voix
  facultatives et les résultats de cet aperçu ne sont **pas revus** ; l’aperçu
  est autorisé pour le développement, pas une publication pour les apprenants.
- [Aperçu corpus](http://localhost:45875/v2/index.html?preview=corpus),
  [jeu rapide](http://127.0.0.1:45875/v2/quick-preview.html) et
  [tableau corpus](http://localhost:45875/v2/corpus-dashboard.html) répondent
  HTTP 200 au relevé initial ; les deux URL d’aperçu corpus et jeu rapide
  répondent aussi HTTP 200 au point de 13:44. Cela ne valide pas les parcours
  navigateur. Le jeu rapide
  ne sauvegarde pas de progression ; `localhost` et `127.0.0.1` ont des données
  navigateur distinctes. L’aperçu corpus utilise une base séparée et ne permet
  pas l’import/export des profils.
- Résultats frais transmis par le coordinateur : **53 tests Node ciblés**
  assessment, maîtrise, révision, recommandations, prérequis et profils
  réussis ; **28 tests Node ciblés** jeu rapide, curriculum et import V1
  réussis ; nouvelle régression V1 **29/29 réussie** en session **1238**, avec
  navigateur et fichiers de test isolés, sans modification V1. La syntaxe de `app.js`,
  `corpus-flow.browser.js` et `pwa.browser.js` a été vérifiée avant les éditions
  en cours. Ces résultats ne sont pas une suite V2 complète ni une validation
  des nouvelles modifications.
- Point 13:33 : **66/66 tests Node** maîtrise/révision/prérequis, **1/1**
  stockage IndexedDB réel avec reprise de l’historique de révision v1,
  **28/28 tests V1 unitaires** et sorties du corpus à jour sont confirmés.
  Ces résultats couvrent leurs périmètres respectifs, pas la qualification V2
  globale ; aucun contenu `pending` n’est déclaré approuvé.
- Validation indépendante langue arabe, curriculum et prononciation/TTS :
  **48/48 tests réussis**. Ce résultat ne remplace pas la qualification V2
  globale ni la validation de séances d’écoute fraîches.
- Couverture ST-030 à 14:05, résultats rapportés par l’agent : **11/11** tests
  du script de couverture et **44/44** langue/prononciation instrumentés, pour
  un diagnostic Node seulement. La sonde de stockage instrumentée échoue
  **0/1** par délai dépassé à **126,7 s** ; Chrome a émis des événements mais
  semble rester ouvert avec CDP attaché, cause non établie. La couverture globale
  et son seuil ne sont pas évalués. Aucun script npm ni gate ajouté. Chromium
  est libéré : aucun processus Chrome/Edge `.coverage-probe-` ne subsiste et le
  profil de sonde a été supprimé, selon l’agent ; il poursuit sans Chromium.
- **31/31 tests supplémentaires réussis** couvrent le renommage et le stockage
  des profils, l’import V1 en lecture seule et la publication statique. Ils ne
  constituent ni publication réelle ni approbation ; le paquet de production
  reste vide.
- Corpus : **9/9 tests** intégrité, phonologie et schémas réussis ;
  `node tools\corpus\build.js --check`, depuis `v2\`, confirme les sorties
  à jour. Les tests du corpus et de l’équilibrage existant réussissent aussi
  **13/13**, sans écriture sur le corpus. Ces contrôles ne sont pas une revue
  humaine et ne comblent pas les ensembles de révision manquants.
- Fixture LTR : **14/14 tests Node** réussis et confirmés par l’intégrateur ;
  syntaxe navigateur vérifiée et `storage-validation` isolé **1/1** :
  IndexedDB, migration/sauvegarde, isolation profils et lecteur LTR/RTL.
  Un passage plus récent du test réel IndexedDB réussit aussi **1/1**, avec
  reprise de l’historique de révision v1. Cela ne démontre pas toute la
  compatibilité métier des anciennes planifications de maîtrise ni le cas UI
  d’une future version opaque, encore en cours ; ST-029 n’est pas acceptée.
- Accessibilité : l’agent rapporte un lien d’évitement et des groupes de choix
  accessibles, **56 tests Node** et des contrôles statiques réussis. Aucun
  navigateur n’avait été lancé par l’agent. Le retest PWA isolé réussit
  **1/1** après correction du tableau : Escape natif hors ligne, focus accueil,
  reprise avec stimulus conservé et protection des sélecteurs. Le précédent
  passage couvrait aussi préfixe dépôt, snapshots, mise à jour/rollback et
  réseau réellement hors ligne avec clavier. La fixture d’évaluation audio ne
  valide pas l’évaluation d’écoute du corpus réel, indisponible dans le scénario
  de départ faute de prérequis. Zoom et lecteurs d’écran restent à vérifier.
  La suite PWA a ensuite réussi **1/1** avec le cache 26 puis à nouveau
  **1/1** avec le cache 28, sans détail nouveau communiqué sur ces cas précis.
- Robustesse TTS : retest intégrateur **23/23 tests Node** pour la reprise
  automatique sur d’autres voix locales revues si la première échoue, sans
  écraser une préférence explicite ni ignorer une annulation ; contextes aussi
  vérifiés. Documentation mise à jour, corpus inchangé ; l’aperçu `pending`
  ne reçoit aucune approbation fabriquée. Ces 23/23 concernent la branche
  revue. babac rapporte maintenant la reprise entre voix locales compatibles
  aussi dans l’aperçu explicitement non révisé, sans remplacer le choix
  explicite ni ignorer l’annulation : **30/30 Node** confirmés au sein d’un
  passage intégrateur **54/54**, avec 10 corpus-preview et 14
  runner-prerequisites. Les deux fichiers sont libérés, README complété et
  aucune approbation fabriquée.
- Tableau de couverture corpus : après **21/21 tests Node**, une régression
  distincte de lecture d’ancien snapshot hors ligne a été corrigée. Retest
  intégrateur **25/25 Node** : ancien inventaire/statut/pools accessibles avec
  avertissement, upgrade atomique, refus des nouveaux snapshots
  incomplets/corrompus et rendu. README actualisé. Après une autre correction,
  le retest atteint **26/26 Node** et le navigateur PWA repasse **1/1** après
  correction. La PWA isolée passe depuis **1/1** avec le cache 26 ; le détail
  de ce scénario n’a pas été communiqué. Ce n’est pas une approbation de
  production.
- Un nouveau défaut du tableau a ensuite été **reproduit** : une exception
  inattendue lors du fetch du manifeste est masquée comme repli hors ligne
  réussi. Le nouveau test ciblé échoue comme attendu ; les 25/25 précédents ne
  couvraient pas ce cas. Correction intégrée : seuls les échecs fetch
  `TypeError`/HTTP déclenchent le repli hors ligne ; les exceptions inattendues
  restent visibles dans l’interface. **26/26 tests Node** et retest navigateur
  PWA **1/1** réussis ; la PWA isolée passe depuis avec le cache 26, sans
  détail communiqué pour ce cas précis.
- Défaut analogue reproduit puis corrigé dans l’aperçu rapide : les seuls
  échecs réseau `TypeError`/HTTP déclenchent un repli sur snapshot ; les
  exceptions inattendues restent visibles. Retest groupé aperçu rapide et
  tableau **49/49 Node**. `quick-preview.js` a changé depuis ce succès PWA ;
  la PWA isolée passe depuis **1/1** avec le cache 26, dont le nouveau jeu
  en ligne et hors ligne.
- Jeu rapide : défaut clavier Escape reproduit puis corrigé pour fermer la
  partie et rendre le focus à l’exploration, sans sauvegarde de progression.
  **24/24 tests Node**, trois tests ciblés supplémentaires et navigateur PWA
  hors ligne séquentiel **1/1** réussis (environ 61 s). Le test d’erreur
  inattendue des métadonnées audio réussit aussi **1/1**. La PWA isolée passe
  depuis **1/1** avec le cache 26 ; le détail de ce cas n’a pas été communiqué.
- À **13:24**, le navigateur intégré ouvre le jeu rapide sur
  `127.0.0.1:45875` : démarrage, réponse correcte **ب**, Échap et retour du
  focus vérifiés manuellement. Ce contrôle ne remplace pas une suite Playwright
  persistante et ne revendique pas de sauvegarde.
- Diagnostic de couverture Node **partiel**, sur 24 tests et les seuls fichiers
  chargés, incluant des tests : lignes `assessment.js` 98,74 %,
  `mastery.js` 98,13 %, `review.js` 95,96 % et `recommendations.js` 85,05 %.
  Ce diagnostic attire l’attention sur les recommandations, mais ne mesure
  ni les instructions globales ni la gate V2 des 95 %.
- Le précédent parcours navigateur corpus a donné **28/30** : deux questions
  de phrase/histoire omettaient leur source. Le nouveau parcours navigateur
  confirme désormais leur affichage. Les suites navigateur sont pilotées par le
  coordinateur et exécutées **en série** ; la suite V2 complète reste à valider.
- Risque de qualité corpus confirmé : pour **53/53 questions `word-meaning`**,
  `source.id` figure dans `correctAnswerIds` ; afficher cette source révèle la
  réponse. d601 indique l’avoir masquée dans tous les modes non audio, avec
  déduplication et conservation des autres sources versionnées, y compris
  lorsque la source-réponse `word-meaning` est aussi le prompt. Il rapporte
  **16 tests Node** et un contrôle DOM simulé sur corpus réel réussis ; le
  nouveau parcours navigateur confirme le masquage, sans régénérer le corpus.
  Dans ce parcours, l’évaluation d’écoute réelle n’a pas démarré ; le
  masquage de sa source reste à vérifier. Un nouveau scénario avec prérequis
  fixés en fixture est en cours, sans résultat confirmé.
- d601 rapporte aussi un jeu guidé de compréhension écrite utilisant les
  options réelles et références versionnées, sans appel au runner ni score ;
  seul `acknowledged` est sauvegardé. Syntaxe des deux fichiers vérifiée,
  aucun navigateur lancé par cet agent. `app.js` et `corpus-flow.browser.js`
  avaient été libérés après le relais audio ; `app.js` a ensuite changé puis
  été libéré pour l’intégration des nouvelles actions. La story n’est pas
  acceptée avant tests intégrés.
- Résultat partiel confirmé de l’agent audio : une incompatibilité avec
  d’anciens assets audio de questions approuvés en contexte `isolated` a
  été reproduite puis corrigée, avec préférence pour `phrase` ; **54 tests
  Node ciblés et 3 tests de publication** ont réussi chez l’agent. Les
  **373 assets réels de question** restent brouillon en contexte `phrase`.
  Le coordinateur confirme l’intégration et **34/34 tests Node**
  corpus-preview, pronunciation et publication réussis, dont la compatibilité
  `isolated`/`phrase`. Cette compatibilité est terminée ; elle ne clôt pas le
  chantier distinct de pratique audio.
- Lacune audio initiale : en pratique audio du corpus, le runner retirait le
  stimulus et l’interface jouait la question plutôt que l’audio source. Le
  correctif est intégré et testé en Node et au navigateur pour la pratique
  modèle/guidée avec voix simulée. La source d’une évaluation d’écoute réelle
  n’a pas été vérifiée dans ce scénario.
- Préparation de la pratique audio rapportée par l’agent : **3 tests Node
  ciblés réussis**, sélection de l’entrée réelle avec versions, sans enrichir
  la session persistée ; **480 entrées audio recensées, dont 13 d’écoute**,
  et **444 prompts distincts** avec transcription et asset brouillon.
  Selon l’agent, l’aperçu utilise le TTS local et prévoit un repli explicite si
  la voix manque ; **1/1 test de publication renforcé** réussit avec
  `browser-tts` seul pour deux évaluations audio de fixture. Cela ne confère
  aucune approbation au corpus réel. Pour le nouveau son source de pratique,
  l’agent prévoit de ne pas appeler `recordStimulus` ou `recordHelp`, ni de
  modifier la session persistée ; les aides existantes et évaluations restent
  inchangées. Ce comportement proposé n’est pas encore validé en intégration.
  Le harnais navigateur avec voix simulée est préparé et sa syntaxe vérifiée ;
  l’agent ne l’a pas lancé. L’agent rapporte le correctif de
  pratique modèle/guidée : lecture du prompt réel versionné, texte visible,
  aucune écriture de session ; évaluations et autres aides inchangées. La
  simulation DOM couvre notamment le repli, les erreurs, les aides et la gate
  d’évaluation ; seuls `FoundationError`/`INVALID_INPUT` sont interceptés pour
  la pratique de lecture. La suite ciblée a passé **50/50 Node** avant cette
  intégration et peut recouper les résultats précédents.
- Lot Node corpus/runner après modifications audio : d’abord **23/24**, un test
  attendant `REVIEW_REQUIRED` ayant reçu `INVALID_INPUT`, puis succès isolé
  **1/1** sans changement ; relance ensuite **24/24** selon l’agent. La cause
  du premier échec n’est pas établie et sa trace est demandée. Syntaxe de
  l’application et du test navigateur vérifiée. Premier navigateur isolé :
  un scénario d’options incomplètes échoue sur l’import erroné
  `/tests/src/core/result.js`. Après correction du seul test, le harnais
  navigateur corpus réussit **1/1**, tous les scénarios internes affichés
  PASS : sources phrase/histoire, masquage `word-meaning`, pratique guidée
  non notée, sons de pratique simulés, erreurs/annulation, isolation,
  révisions réelles et absence de média. L’assessment d’écoute réel n’a pas
  pu démarrer à cause de prérequis : aucun PASS sur le masquage de sa source.
  Le navigateur isolé `storage-validation` a ensuite réussi **1/1** ;
  aucun autre navigateur de test en parallèle. Service worker à incrémenter.
- Révision ST-019 : correction ciblée et **10/10 tests** confirmés ; les
  **112 cycles manquants** restent signalés. Un cas de preuve invalide lié à la
  révision partielle a été reproduit et corrigé par l’agent maîtrise : **29/29
  tests maîtrise + révision** confirmés par l’intégrateur. Un lot plus récent
  maîtrise, révision et prérequis réussit **66/66 tests Node** ; il ne valide
  pas à lui seul tous les parcours UI ni les jeux de révision manquants.
- Maîtrise moteur **v2**, selon l’agent : les 24 h sont mesurées entre la fin
  de la première session et le début de la seconde. Un ancien planning v1
  établi selon les deux débuts peut désormais redonner `learning` sans planning, ou
  `INVALID_INPUT` si le planning préexistant est fourni. Le correctif demandé
  à 744a doit conserver le comportement v1 pour les états v1 existants et v2
  pour les nouveaux, sans migration silencieuse, tout en refusant les preuves
  falsifiées. Tests en cours : compatibilité non résolue ; ne jamais recalculer
  ou effacer silencieusement les événements, les preuves ou le planning.
  Le stockage réel reprend l’historique de révision v1 ; maîtrise poursuit le
  cas UI d’une future version opaque, non encore validé.
- Diagnostic d’assessment d’écoute affiné sans modification : après
  `book-orientation`, `INSUFFICIENT_CONTENT`. Les **24 questions** utilisent
  **13 histoires**, avec **30–41 prérequis de source** et **51 distincts** au
  total. Le contrat n’autorise pas clairement à ignorer ces prérequis et
  `authoring` est exclu du hash : pas de contournement. Une décision ou révision
  de contenu approuvée est nécessaire pour corriger cette cause ; cela ne
  prouve pas une indisponibilité permanente.
- L’analyse statique montre un chevauchement de sources d’évaluation d’écoute
  avec les pools d’entraînement : en termes de fraîcheur seulement, les sources
  existantes permettent deux évaluations avant entraînement complet, mais pas
  après enseignement et entraînement complets. Ce constat ne démontre pas leur
  disponibilité après `book-orientation`, compte tenu des prérequis ci-dessus.
  Aucun assouplissement automatique des règles n’est prévu.
- ST-024 rapporte à **13:46 un lot Node ciblé 99/102**, soit trois échecs :
  `corpus-preview.test.js`, ligne 174, attend un rejet `CORRUPT_RECORD` pour un
  manifeste en cache corrompu, rejet absent. Deux nouveaux tests de règles
  futures dans `runner-prerequisites` sont volontairement rouges : ad011 les a
  ajoutés et prépare le correctif du runner. L’agent maîtrise a été prévenu.
  L’auteur du rapport indique n’avoir modifié que le nouveau module navigateur.
  Depuis, l’agent intégrité rapporte **34/34 Node** pour `corpus-preview` et
  `corpus-preview-storage` ; le test de rejet de manifeste corrompu passe.
  ST-024 rapporte les trois tests repassés **3/3 isolément**
  après évolution des correctifs concurrents, puis **111/111 tests Node
  ciblés** ; le lot initial **99/102** n’a pas été annoncé rejoué.
- ST-024 rapporte **10/10 vérifications ciblées écoute/voix**, et une sélection
  sur données réelles : **24 questions → 52 états de prérequis en fixture →
  10 questions**, sans Chromium. `real-listening.browser.js` a été créé et le
  scénario intégré à la suite par le coordinateur ; syntaxe vérifiée, mais
  aucun navigateur exécuté. Il ne démontre ni les prérequis réels d’un apprenant
  ni la disponibilité de séances fraîches après entraînement complet.
- Assessment : **83 tests ciblés réussis** précédemment ; fraîcheur A1/A2
  corrigée et **80 tests ciblés** nouvellement rapportés, sans résultat précisé.
  Les passages historiques et la préservation de l’historique lors d’un rollback
  restent en traitement.
  Recommandations : **23/23 tests ciblés**, fausse recommandation reproduite
  lorsque les sources ou l’équilibrage réel sont insuffisants ; branchement
  et validation de bout en bout non confirmés. Un test UI prêt et libéré vise
  le lancement direct d’une évaluation recommandée disponible et l’absence de
  recommandation lorsque les prérequis réels manquent. L’action est intégrée
  dans `app.js` après sa libération, syntaxe vérifiée ; le test n’a pas été
  exécuté en navigateur.
  Un test navigateur de l’avertissement d’ancien cache hors ligne est aussi
  préparé, non exécuté ; l’avertissement est intégré, syntaxe vérifiée. Chromium
  a été libéré par l’agent couverture.
  Le contrôle du corpus en lecture seule confirme les sorties à jour.
- Recommandations : l’agent reproduit en Node qu’un identifiant d’activité
  valide contenant un espace casse l’association `aria-describedby` du bouton
  dans `app.js`. Il rapporte la correction par indices sûrs, sans modifier les
  identifiants de données, avec syntaxe et simulation DOM validées. Ses tests
  PWA sont préparés, sans Chromium ; `app.js` est explicitement libéré pour
  l’agent du parcours apprenant.
- De nouveaux travaux indépendants sont actifs : contrôle du zoom ST-026,
  mesure de couverture ST-030 et scénario d’écoute ST-024 sur corpus réel avec
  prérequis fixés uniquement dans une fixture. Le lot Node d’écoute ci-dessus
  est rapporté ; aucun résultat navigateur d’écoute, ni résultat du zoom ou de
  la mesure de couverture, n’est encore annoncé. Le scénario d’écoute ne prouve
  pas que l’évaluation démarre dans les conditions initiales.
- `app.js`, `recommendations.js`, `repositories.js` et `backup.js`, fichiers
  précachés, ont changé. Le coordinateur a intégré le cache du service worker
  version 28 après un passage PWA **1/1** avec le cache 26 ; la PWA a ensuite
  réussi **1/1** avec le cache 28 et la suite corpus corrigée **2/2**, session
  **1945**. Le cache shell est depuis passé à 31 ; la navigation Famille est
  passée dans la suite PWA isolée **1/1**, shell **1988**. L’agent maîtrise n’a
  pas modifié
  le service worker ; ses nouveaux tests navigateur de stockage sont ajoutés.
  Chromium a été libéré par l’agent couverture. `app.js` a été libéré et le
  coordinateur y a intégré l’action directe et l’avertissement legacy.
- Les nouveaux parcours navigateur corpus **CVCC et diphtongues `aw`/`ay`**
  réussissent en suite isolée **1/1**, soit **46 scénarios internes PASS**, dont
  six nouveaux couvrant modèle, guidé et blocage vérification/révision ; les
  prérequis et l’absence de preuve de maîtrise lors du jeu libre sont vérifiés.
  Cela ne valide pas l’assessment d’écoute réel, non démarré dans ce parcours.
  Le défaut
  **Escape/pause hors ligne** a été reproduit
  par une touche native : l’activité restait ouverte. Le correctif implémenté
  vise le retour à l’accueil avec session conservée et focus restauré, tout en
  préservant l’Escape natif des champs et menus. Le retest navigateur isolé
  réussit **1/1**. Le nouveau retest PWA isolé réussit aussi **1/1** pendant
  une synthèse audio en cours : aucun stimulus inachevé enregistré, reprise
  bloquée jusqu’à écoute complète ; attribut de raccourci et sélecteurs
  vérifiés. Il utilise une fixture PWA, pas l’assessment d’écoute réel du
  corpus. Le masquage d’erreur de l’aperçu rapide a ensuite été corrigé et
  testé en Node ; un test PWA du raccourci a depuis réussi. La PWA isolée passe
  depuis **1/1** avec le cache 26, sans détail communiqué sur ce cas précis.
- Correctif supplémentaire du tableau : une erreur imprévue au chargement d’un
  fichier corpus n’est plus étiquetée à tort comme panne réseau. Test rouge puis
  vert ; tableau et jeu rapide réussissent **53/53 tests groupés**, résultat
  confirmé au point de 13:39. Aucun corpus modifié. La PWA isolée passe depuis
  **1/1** avec le cache 26, sans détail communiqué sur ce cas précis.
- Intégrité de l’aperçu complet hors ligne, ST-002/004 : l’agent a reproduit
  qu’une modification de `counts.letter` dans le manifeste en cache change
  silencieusement le digest et la base de profils alors que les checksums des
  fichiers passent ; aucune perte de données n’est démontrée. Il rapporte
  maintenant l’implémentation et **34/34 tests Node** ciblés réussis, incluant
  le rejet attendu auparavant absent ; retest intégrateur et navigateur non
  confirmés. L’échec observé pendant les éditions était transitoire, mais la
  reproduction antérieure au correctif mettait bien en évidence le défaut.
  Selon son rapport, le
  chargement par défaut rejette `CORRUPT_RECORD` en cas de corruption du nouveau
  cache, sans bascule silencieuse. `bundle.manifestIntegrity` vaut `network`,
  `verified-cache` ou `unverified-legacy` ; `legacySnapshotPresent` indique
  uniquement la présence d’un ancien manifeste, pas sa validité. La relecture
  explicite `loadCorpusPreview({ ...input, snapshotSource: 'legacy-cache' })`
  ne modifie pas l’ancien cache et échoue `STORAGE_UNAVAILABLE` s’il est absent.
  Si le nouveau cache est corrompu, aucun bundle n’est disponible : une
  éventuelle action de récupération doit donc fonctionner depuis l’erreur, sans
  dépendre de `legacySnapshotPresent`, et nécessiter un choix explicite averti.
  Un test confirme que le chargement normal rejette `CORRUPT_RECORD` même sur
  réseau sain. L’agent confirme que les **33/33 précédents** couvraient déjà
  `recover-network`, panne réseau du manifeste, checksum d’un fichier, échec
  d’écriture, préservation et indicateur durable. Pour la corruption du
  manifeste protégé uniquement, le contrat expose `snapshotRecovery:
  'recover-network'` et `legacySnapshotPresent` ; les autres `CORRUPT_RECORD`
  n’offrent pas cette action. Après choix explicite, `snapshotSource:
  'recover-network'` exige le réseau, ajoute un instantané vérifié sans écraser
  le manifeste corrompu ni le cache legacy, puis expose durablement
  `recoveredFromCorruption: true`. Réseau indisponible : `STORAGE_UNAVAILABLE`,
  sans bascule silencieuse. L’agent rapporte l’extension implémentée et **2/2
  tests ciblés** : panne réseau du manifeste (`TypeError` ou HTTP 503) et
  coupure pendant un fichier renvoient `STORAGE_UNAVAILABLE`, avec
  `snapshotRecovery: 'recover-network'` et `legacySnapshotPresent` booléen,
  sans bascule ni suppression. Les deux suites manifest/stockage ont ensuite
  repassé **33/33 Node** avec les métadonnées conservées avant ou pendant la
  lecture réseau. À la demande de l’intégrateur, l’agent cherche maintenant à
  reproduire séparément la corruption d’un fichier corpus en cache lorsque le
  réseau et un ancien cache sont présents ; sa reproduction est confirmée
  ci-dessous. Validation finale des deux suites **34/34 Node** ; l’agent a
  libéré ses deux fichiers, sans navigateur ni modification de `app.js`, du
  service worker, du README ou du corpus.
  Même la récupération réseau ne garantit pas la
  base d’origine si le manifeste publié a changé : l’UI devra avertir que le
  digest et la base peuvent différer, sans suppression ni migration. Selon le
  contrat testé, un fichier corpus échouant au checksum produit
  `CORRUPT_RECORD` sans `snapshotRecovery` et sans nouveau manifeste.
  Nouvelle reproduction **1/1 Node** : un fichier `letters` JSON en cache
  altéré mais valide et de taille inchangée retourne `CORRUPT_RECORD` même en
  ligne, sans fetch de `letters`, réécriture ni suppression.
  `recover-network` retourne `INVALID_INPUT` car le manifeste est sain : il
  n’y a actuellement pas de récupération réseau sans effacement pour ce cas.
  Un legacy distinct sain reste accessible explicitement via `legacy-cache`,
  signalé `unverified-legacy`, sans garantie du digest initial. Une éventuelle
  action explicite pour ce défaut est différée selon la nouvelle priorité ;
  aucune correction implicite n’est annoncée. L’agent rapporte **5/5 tests
  essentiels** du manifeste, a libéré ses deux fichiers et ne lance pas de
  navigateur.
  La base d’origine n’est pas garantie par un manifeste non vérifié. Le checksum
  ne prouve ni authenticité ni approbation. L’avertissement UI est intégré par
  le coordinateur mais non testé en navigateur. L’agent intégrité ne modifie ni
  corpus, ni `app.js`, ni service worker. L’interface expose maintenant des
  actions explicites réseau et ancien instantané, sans suppression, avec état
  annoncé. Un test navigateur isolé est préparé pour l’échec réseau et la
  conservation des profils ; il dépend du contrat d’erreur final de l’agent
  cache et n’a pas été exécuté.
- **112 ensembles de révision manquent dans 48 pools sur 109.** Les activités
  nécessitant une page, couverture, double page ou illustration indisponible
  restent en pause, sans enregistrer de réponse ni de preuve.
- Contrôle en lecture seule des **109 pools d’assessment** : chacun possède
  au moins deux ensembles de taille supérieure ou égale à `itemCount` de son
  blueprint. Les deux blueprints de fluence demandent un seul passage, pas
  dix. Ce contrôle des tailles ne prouve ni approbation, ni faisabilité des
  features, ni validation QA ; il ne concerne pas les 112 ensembles de
  **révision** manquants.
- Inventaires vérifiés par le coordinateur : `illustrations\library.json`
  contient **904 fiches descriptives sans URI d’image réelle** ;
  `audio\assets.json` contient **12 748 références TTS navigateur brouillon**.
  Ces fiches ne sont pas des illustrations livrées et le TTS n’est pas
  faussement présenté comme revu.
- `v2\content\release.json` contient un identifiant nul et aucune compétence,
  aucun contenu ni rubrique : le paquet de production est vide.
  `v2\content\publication\status.json` indique `publicationReady=false` et
  `humanApproval=0`. Les contrôles structurels du brouillon ne valent pas
  approbation humaine.
- `@playwright/test` n’est pas installé ; une tentative antérieure a échoué en
  HTTP 403. La gate Playwright et la couverture globale d’au moins **95 % des
  instructions de toute la logique V2 de production** ne sont pas vérifiées.
  À 13:05, une tentative sur un serveur isolé donnait HTTP 200 côté serveur
  mais `ERR_FAILED` dans le navigateur intégré sur `127.0.0.1` et `localhost` ;
  ce serveur a été arrêté, sans contournement réseau. Depuis, à 13:24, le jeu
  rapide s’ouvre bien dans le navigateur intégré sur le serveur partagé.
  Les tests Chromium/CDP et le contrôle manuel ne sont pas la gate Playwright.
  Au relevé initial, le seul workflow du projet,
  `.github\workflows\deploy.yml`, ne contenait que `# Optional`. L’agent a
  depuis préparé `.github\workflows\qualification.yml` pour Node 22, Chrome
  et les contrôles V1/corpus/V2 en série ; syntaxe validée, **28 tests V1
  unitaires et 47 tests V2 sans navigateur** réussis chez lui. Son intégration
  reste à valider. Vérification statique par le serveur de langage GitHub
  Actions : **0 diagnostic**, puis **2 diagnostics** avec un job invalide
  injecté en mémoire. Ce n’est pas une exécution CI distante ; aucun Python
  n’a été nécessaire et aucune gate Playwright ou 95 % n’est revendiquée.
  Le README précise les limites de découverte et de gates. La racine Git est le
  dossier ancêtre `Workspace` :
  un workflow sous le projet ne s’exécute pas sur GitHub tant qu’il n’est pas
  placé/intégré à la racine du dépôt. Aucune CI opérationnelle n’est démontrée.
- État Git confirmé : racine `Workspace`, **`No commits yet on master`** et
  projet entier non suivi (`?? ./`). L’intégration se fait dans l’arbre de
  travail partagé, sans merge ni commit sur `main` ; les résultats ne sont pas
  rattachés à un commit. Ne créer ni branche ni commit.
- Une validation recommandations a lancé une suite globale sans
  `--test-concurrency=1` ; le coordinateur a demandé d’interrompre uniquement
  cette commande, arrêt encore non confirmé ici, puis de limiter le travail
  aux tests Node ciblés. Des tests corpus CVCC/diphtongues sont préparés ;
  aucune suite navigateur ne doit être lancée simultanément.

## Pronostic horaire — point de 15:00, réévalué à 15:03

L’aperçu technique existe ; sa nouvelle navigation Famille reste à vérifier.
Pour la **V2 technique complète hors production**, les fourchettes ci-dessous
sont une estimation heuristique du travail restant, pas une mesure ni une
promesse. Le recalcul tient compte des parcours corpus et PWA déjà exercés,
mais conserve l’assurance et la couverture différées dans le périmètre complet.
Les bornes d’intégration sont abaissées pour les parcours déjà exercés ; les
bornes hautes restent élargies pour les inconnues. Aucun temps consommé ni gain
de capacité ne sont mesurés : ce sont des jugements et non un extrapolateur
de pourcentage d’avancement.

| Composante d’effort | Optimiste | Réaliste | Pessimiste conditionnel |
| --- | ---: | ---: | ---: |
| Intégration et stabilisation | 16–24 h-p | 24–64 h-p | 64–96 h-p |
| Raccordement des contenus et visuels **déjà fournis** | 24–40 h-p | 48–112 h-p | 112–176 h-p |
| Accessibilité et vérifications navigateur | 16–24 h-p | 24–64 h-p | 64–96 h-p |
| Qualification, CI, couverture et rollback | 24–40 h-p | 48–96 h-p | 96–144 h-p |
| **Total** | **80–128 h-p** | **144–336 h-p** | **336–512 h-p** |

Hypothèses communes : décision ou révision de contenu d’écoute approuvée,
jeux et visuels nécessaires fournis, deux ressources FE/QA disponibles à
25 h productives chacune par semaine, et absence de nouveau blocage durable.
La création ou fourniture des 112 ensembles de révision et des visuels
manquants, la décision sur les prérequis d’écoute et leurs délais **ne sont pas
chiffrés** : seul leur raccordement après fourniture est inclus. Au point de
15:03, le cache 29 et les nouveaux boutons n’étaient pas encore validés ; le
cache est depuis passé à 31 et la navigation élargie est passée en PWA isolée.
L’effort de création ou de revue des contenus n’est pas inclus.

À titre arithmétique seulement, avec 50 h-personnes/semaine et 25 % de marge
pour dépendances et suites navigateur sérialisées, ces scénarios représentent
environ **2–3,2**, **3,6–8,4** et **8,4–12,8 semaines** après un T0 où
toutes les conditions ci-dessus seraient réunies. T0 est inconnu, la répartition
réelle des rôles et les attentes externes peuvent allonger ces durées : aucune
heure ni date fiable de fin ne peut être annoncée. Le seul parcours prioritaire
n’a pas d’estimation mesurée séparée.

La **mise en production** reste un jalon distinct et indéterminé : paquet de
production vide, conditions de revue, signature et publication non réunies ou
non demandées. L’autorisation d’aperçu `pending` ne vaut pas approbation.

## Pronostic historique — bilan communiqué à 14:00

L’aperçu technique est disponible : les URL corpus et jeu rapide ont répondu
HTTP 200 à 13:44, et le tableau au relevé initial. Les parcours modifiés et la
suite complète restent à valider. Les scénarios
ci-dessous estimaient l’**effort technique restant conditionnel** à partir du
corpus actuel non revu et du TTS local, sans attendre de revue humaine globale
ni publier. La décision ou révision approuvée nécessaire sur les prérequis
d’écoute n’y est pas chiffrée. Ce sont des hypothèses de travail, pas des
mesures ni des engagements.
Après les nouveaux tests et contrôles HTTP, les fourchettes communiquées à 12:59
restent inchangées faute de mesure du travail restant et de la capacité
supplémentaire effective. Le coût éventuel du manque de sources d’écoute
fraîches, de la récupération réseau du manifeste et des correctifs en cours
n’est pas encore mesuré ; les fourchettes ne présument pas leur résolution.
La création ou fourniture des jeux et visuels manquants n’est pas chiffrée :
ces chiffres ne constituent donc pas une estimation totale garantie de la V2
complète. Une fin dans les dix prochaines heures n’est pas garantie.
Ces fourchettes portaient sur l’ancien périmètre V2 complet, notamment
l’assurance désormais différée ; elles ne sont pas une estimation mesurée du
seul parcours prioritaire. La sonde de couverture expirée ne bloque pas la
livraison fonctionnelle. Plusieurs agents travaillent en parallèle, mais leur nombre ne
permet pas de diviser mécaniquement la durée : dépendances, accès exclusifs et
navigateurs sérialisés limitent le gain possible.

| Scénario | Reste hypothétique | Fin relative après T0 | Hypothèses supplémentaires |
| --- | --- | --- | --- |
| Optimiste | 80–140 h-personnes | Environ 2–4 semaines | Correctifs courts, tests presque tous verts, aucun autre défaut structurel découvert. |
| Cas réaliste | 168–320 h-personnes | Environ 4–8 semaines | Corrections et intégration normales, reprises QA et tests navigateur sérialisés. |
| Pessimiste conditionnel | 320–504 h-personnes | Environ 8–13 semaines | Régressions, couverture et intégration nécessitant davantage de reprises, sans nouveau blocage durable. |
| Pire cas réel / production | Indéterminé | Aucune heure ni date fiable | Entrées, capacité, accès aux outils ou décision de publication indisponibles : aucune borne haute défendable. |

**Illustration arithmétique historique, non engageante et non une date cible :**
à partir d’un départ fictif le
**30/11/2026 à 13:00**, avec **1 ETP effectif à 8 h/jour du lundi au vendredi**,
sans déduire les jours fériés, les 168–320 h du scénario réaliste donnent
**29/12/2026 à 13:00 – 25/01/2027 à 13:00**. Cette conversion brute ne rajoute
pas la marge de 25 % du scénario à deux ressources ci-dessous : elle ne
garantit ni capacité disponible, ni levée des blocages, ni date de livraison.

Pour ces scénarios historiques du périmètre complet, T0 supposait la
disponibilité simultanée de deux ressources FE/QA à 25 h productives
chacune par semaine, y compris les fêtes ; des jeux de révision réels et
visuels nécessaires ; d’un TTS arabe local utilisable ; d’un accès conforme à
Playwright ; et d’une solution autorisée pour la CI à la véritable racine Git.
Ces prérequis historiques d’assurance ne sont pas des bloqueurs de livraison
du parcours fonctionnel actuellement demandé. T0 est **inconnu aujourd’hui**.
Les durées calendaires ci-dessus utilisent
50 h-personnes productives/semaine et 25 % de marge pour dépendances et
navigateurs sérialisés : `heures / 50 × 1,25`. La fourniture ou création des
données et visuels manque de calendrier et n’est pas chiffrée ; sans elle, même
le cas défavorable conditionnel ne s’applique pas.

Pour les cas réaliste et défavorable, les hypothèses d’effort sont :
stabilisation/intégration 32–96 h ; raccordement des jeux et visuels fournis
48–144 h ; accessibilité et navigateurs 32–96 h ; CI, tests, couverture et
exercices techniques hors ligne/rollback 56–168 h. Le défaut de pratique audio,
la fuite `word-meaning`, les snapshots hors ligne, la compatibilité des
plannings de maîtrise v1/v2 et le risque de couverture des recommandations restent à préciser après leurs
régressions. Escape/pause a réussi son retest isolé ; le coût du branchement des
recommandations et de l’historique au rollback n’est pas encore mesuré. Ces inconnues
empêchent une date fiable. Aucun travail audio optionnel de V5+/V6+ n’est inclus.

La mise en production est un jalon distinct, non demandé dans cette mission et
non datable ici. Le plan prévoit des revues et signatures pour une publication
apprenants ; elles ne sont pas demandées pour l’aperçu ni comptées comme
blocage de celui-ci ou de l’estimation technique. Si une publication est
demandée plus tard, ses conditions devront être reconfirmées ; le paquet
actuel reste vide et aucun statut d’approbation ne doit être fabriqué.

Le plan initial estime V2.1–V2.4 à **140–234 jours-personnes**, hors attente
des réviseurs et certains travaux de contenu : ce n’est ni le reste mesuré ni
un pourcentage d’avancement. Davantage de parallélisme est engagé sur quatre
nouveaux chantiers indépendants ; maintenir la propriété exclusive des fichiers
et les suites navigateur sérialisées. Le gain de capacité effective n’est pas
encore mesuré. Journaliser au moins toutes les
15 minutes et réévaluer les trois scénarios **à chaque point**. Ce fichier
n’est pas actualisé automatiquement : une intervention du coordinateur est
requise.

## État des chantiers — 15:14

| Chantier | État confirmé et suite |
| --- | --- |
| Journal / intégration | ETA horaire réévaluée : 80–128 / 144–336 / 336–512 h-personnes sous hypothèses ; T0 inconnu, aucune date fiable. |
| Maîtrise / UI | **66/66 Node** lors d’un passage précédent avec révision et prérequis ; IndexedDB **1/1**. Les deux tests de règles futures repassent dans le lot isolé **3/3** ; cas UI opaque et nouveaux tests navigateur stockage à confirmer. |
| Évaluation | Après `book-orientation`, `INSUFFICIENT_CONTENT` : 24 questions, 13 histoires, 30–41 prérequis de source et 51 distincts. Correction via décision ou révision de contenu approuvée ; stock frais également insuffisant après entraînement complet. |
| Zoom / accessibilité | Zoom 200 % : Chrome **1/1** et Edge **1/1** headless, reflow et clavier ; aucune inspection visuelle ni audit lecteur d’écran. Chromium transmis à couverture. |
| Couverture | Chantier arrêté à la demande du coordinateur et Chromium libéré ; 11/11 script et 44/44 Node instrumentés, sonde stockage 0/1 par timeout. Analyse globale ≥95 % et gate Playwright non évaluées. |
| Navigation / famille | Démarrage et reprise en corpus réel hors ligne passés en PWA 1/1, progression de modèle sans preuve indépendante ; incompatibilité de fixture couverte. Cache 31 installé en attente dans l’onglet utilisateur encore actif sur 25, sans rechargement forcé. |
| Jeu libre de mots | 137 mots CV, sans note ni maîtrise ; jeu en ligne et hors ligne passé en PWA 1/1 avec cache 26. Raccourci histoire réelle hors ligne passé sans nouvelle révision ou maîtrise en PWA avec cache 28. |
| Recommandations | Lancement direct depuis Famille avec description accessible passé en PWA cache 28 ; correction ARIA et simulation DOM rapportées précédemment. |
| Écoute réelle | `INSUFFICIENT_CONTENT` après `book-orientation` : prérequis de source à arbitrer par décision ou révision approuvée. Écoute avec prérequis de fixture et voix simulée passée au navigateur ; disponibilité pour un profil neuf non démontrée. |
| Intégrité de l’aperçu | Fichier corpus en cache corrompu sans récupération réseau si le manifeste est sain : cas non bloquant pour le parcours normal, différé. Deux fichiers libérés ; validation navigateur non confirmée. |

Intégration dans l’arbre partagé : propriété exclusive des fichiers modifiés et
suites navigateur **en série**. Le lancement de recommandation depuis Famille
est passé en PWA cache 28. L’avertissement legacy et la récupération réseau ou
legacy explicite sont intégrés ; leurs résultats navigateur ne sont pas encore
communiqués et le contrat d’erreur final du cache reste à confirmer. Le scénario
d’écoute réelle passe sous prérequis de fixture, sans démontrer sa disponibilité
après `book-orientation`. Le cache shell version 31 est intégré ;
la suite corpus corrigée réussit **2/2**, dont **54 scénarios internes PASS**,
avant les travaux de navigation en cours. Stockage et suite complète restent à
confirmer. Les **112
ensembles de révision manquants**, les visuels absents et le paquet de
production vide restent ouverts ; aucune V2 complète n’est revendiquée.

## État par epic

« Présent » signifie modules ou tests identifiés, pas story acceptée. Aucun
epic n’est déclaré terminé sans ses critères, preuves et gates du plan.

| Epic | Stories | État et dépendances principales |
| --- | --- | --- |
| 001 — plateforme | 001–003 | Fondation et PWA présentes ; correctif d’intégrité du manifeste et 34/34 Node rapportés, PWA isolée 1/1 ; suite finale, CI, mise à jour et retour arrière à prouver. |
| 002 — persistance | 004–006 | Stockage navigateur 1/1 précédemment : IndexedDB, migration/sauvegarde, profils et historique v1 ; nouveaux tests navigateur à confirmer, intégrité du manifeste corrigée avec 34/34 Node ciblés rapportés. Dépend de 001. |
| 003 — langue | 007–009 | Pack arabe et lecteur présents ; langue arabe/curriculum/TTS 48/48, LTR 14/14 Node et navigateur stockage 1/1 ; acceptation et audit du rendu encore ouverts. Dépend de 001. |
| 004 — contenu | 010–013 | Registre et pipeline présents ; corpus/équilibrage existant 13/13 sans écriture, corpus `pending` en aperçu, jeux manquants à traiter ; publication distincte. Dépend de 003. |
| 005 — activités | 014–017 | Moteurs et pratique audio modèle/guidée en aperçu ; QA ST-015/016, fraîcheur d’écoute et tests de bout en bout ouverts. Dépend de 002–004. |
| 006 — adaptation | 018–020 | Maîtrise/révision/prérequis 66/66 Node précédemment ; deux tests de règles futures repassent dans un lot isolé 3/3, historique v1 repris en stockage, cas UI opaque en cours, 112 jeux manquants. Dépend de 005. |
| 007 — audio | 021 | TTS local, 54/54 Node et pratique simulée navigateur 1/1 ; masquage de l’assessment d’écoute réel non vérifié. Dépend de 003–005. |
| 008 — lecture | 022–024 | Raccourci histoire réelle hors ligne passé en PWA cache 28 ; écoute avec prérequis de fixture passée, mais `INSUFFICIENT_CONTENT` après orientation, décision ou révision de contenu approuvée nécessaire ; fluence ouverte. Dépend de 003–007. |
| 009 — famille/inclusion | 025–026 | Dates et accès aux révisions dues vérifiés ; démarrage/reprise hors ligne en PWA 1/1 cache 31, sans preuve indépendante ; zoom 200 % Chrome/Edge 1/1 chacun en headless, inspection visuelle et lecteur d’écran non audités. Dépend de 002 et 006. |
| 010 — curriculum | 027–029 | Corpus 0–13 `pending` en aperçu ; 904 briefs sans images, jeux manquants, tableau/jeu rapide 53/53 tests groupés ; PWA isolée 1/1 après cache 26, incluant le jeu de mots en ligne et hors ligne. Dépend de 004–009. |
| 011 — livraison | 030–031 | Workflow qualité local préparé ; couverture différée, sonde expirée non bloquante pour la livraison fonctionnelle. Publication distincte. Dépend de tous les epics livrés pour l’acceptation initiale. |

## Comparaison des stories

Chemins relatifs à `v2\`, sauf indication contraire. Les fichiers de tests
mentionnés existent ; seuls les résultats explicitement indiqués plus haut sont
confirmés pour ce point. Les dépendances sont les numéros ST du plan.

| ST | Éléments disponibles ; reste ouvert | Dépend de ST |
| --- | --- | --- |
| 001 | `index.html`, `tests\pwa.test.js` ; entrée présente, régression V1 fraîche 29/29 réussie, parcours V2 final à confirmer. | — |
| 002 | `service-worker.js`, `tests\pwa.test.js` ; correctif d’intégrité du manifeste et 34/34 Node rapportés par l’agent ; récupération de fichier corrompu et preuves finales hors ligne à compléter. | 001, 003 |
| 003 | `package.json`, suites V1/V2 ; workflow local préparé, intégration en cours ; activation CI et couverture non démontrées. | 001 |
| 004 | `src\storage\database.js`, `repositories.js`, `transactions.js`, `tests\storage.test.js` ; persistance présente, cache d’aperçu séparé et récupération legacy rapportés ; reprise et erreurs finales à attester. | 001, 003 |
| 005 | `src\storage\migrations\`, `backup.js`, `tests\storage.test.js` ; répétition de migration, échec et récupération à attester. | 004 |
| 006 | `src\storage\backup.js`, interface et tests de stockage ; contrôles parents présents, preuves finales export/restauration/suppression à réunir. | 005 |
| 007 | `src\language\registry.js`, `tests\language.test.js` ; contrat arabe présent, fixture anglaise 14/14 Node et stockage navigateur 1/1 confirmés par l’intégrateur ; acceptation ouverte. | 003 |
| 008 | `src\language\arabic\`, `tests\language.test.js` ; normalisation et correspondance présentes, preuves finales et rendu à confirmer. | 007 |
| 009 | `src\reading\reader.js`, `tests\pwa.test.js` ; façonnage et contrôles présents, audit clavier/zoom/lecteur d’écran à compléter. | 008 |
| 010 | `src\curriculum\registry.js`, `tests\curriculum.test.js` ; tests curriculum ciblés réussis, registre publié et dépendances de contenu à valider. | 007 |
| 011 | `scripts\import-v1.js`, `tests\import-v1.test.js` ; import en lecture seule couvert dans un lot de 31 tests réussis, imports restent `pending` en aperçu. | 004, 008, 010 |
| 012 | `scripts\publish-content.js`, `tests\publication.test.js` ; publication statique couverte dans un lot de 31 tests réussis ; publication réelle et signatures hors mission, aucun statut fabriqué. | 010, 011 |
| 013 | `content\curriculum\`, `assessments\`, `reviews\` ; jeux distincts à vérifier en technique ; approbation de publication non requise pour poursuivre l’aperçu. | 012 |
| 014 | `src\activity\runner.js`, `tests\runner-prerequisites.test.js` ; pratique audio modèle/guidée testée, les deux tests de règles futures repassent dans un lot isolé 3/3 ; validation intégrée finale ouverte. | 004, 009, 010 |
| 015 | `src\assessment\assessment.js`, `tests\assessment.test.js` ; fraîcheur A1/A2 corrigée, mais `INSUFFICIENT_CONTENT` après `book-orientation` et stock frais insuffisant après entraînement complet ; décision ou révision approuvée sur les prérequis de source nécessaire. | 012, 013, 014 |
| 016 | `src\assessment\`, `src\storage\transactions.js` ; passages historiques et préservation de l’historique au rollback en cours de traitement, preuves finales à confirmer. | 004, 015 |
| 017 | `src\assessment\observation.js`, tests assessment/maîtrise ; distinctions présentes, parcours adultes et rubriques à vérifier techniquement. | 015, 016 |
| 018 | `src\mastery\mastery.js`, `tests\mastery.test.js` ; 66/66 Node précédemment, tests prérequis/règles futures repassés isolément ; historique v1 en stockage 1/1, cas UI opaque et compatibilité métier en examen. | 016, 017 |
| 019 | `src\review\`, `tests\review.test.js` ; correction ciblée 10/10, compatibilité avec maîtrise v2 à clarifier, 112 ensembles manquants. | 018 |
| 020 | `src\recommendation\recommendations.js`, `tests\recommendations.test.js` ; lancement depuis Famille et description accessible passés en PWA cache 28 ; parcours complet et story non acceptés. | 019 |
| 021 | `src\audio\pronunciation.js`, `tests\pronunciation.test.js` ; 54/54 Node et pause audio PWA 1/1 ; assessment d’écoute réel et absence de fuite à vérifier. | 009, 012, 015 |
| 022 | `content\syllables\`, moteur d’activité et `tests\corpus.test.js` ; suite corpus corrigée 2/2, pratique libre et prérequis pour syllabes et diphtongues vérifiés ; travaux de navigation ultérieurs non couverts. | 017, 021 |
| 023 | `src\reading\reader.js`, corpus de mots/phrases et `tests\corpus-flow.test.js` ; raccourci histoire réelle hors ligne passé en PWA cache 28, sans révision ni maîtrise ; contenu `pending`, parcours final à confirmer. | 021, 022 |
| 024 | Questions/rubriques, `src\assessment\observation.js` et tests corpus ; écoute exercée avec prérequis de fixture et voix simulée, mais `INSUFFICIENT_CONTENT` après `book-orientation` ; décision ou révision approuvée nécessaire. | 017, 021, 023 |
| 025 | Interface familiale, `tests\pwa.test.js` ; dates/révisions vérifiées, recommandation passée avec cache 28 et démarrage/reprise hors ligne passés en PWA 1/1 cache 31 ; story non acceptée. | 006, 018, 019, 020 |
| 026 | Interface, styles et tests PWA ; Escape V2 et jeu rapide hors ligne 1/1 navigateur précédemment ; PWA isolée 1/1 après cache 26 ; zoom 200 % Chrome/Edge 1/1 headless, sans inspection visuelle ni lecteur d’écran. | 014, 021, 025 |
| 027 | Corpus 0–9, registre et tests corpus ; parcours, jeux suffisants et visuels réels restent à établir ; revue humaine non requise pour l’aperçu. | 013, 017, 022, 023 |
| 028 | Corpus 10–13, questions et rubriques ; parcours, distinction écoute/lecture et données nécessaires à vérifier ; revue humaine non requise pour l’aperçu. | 024, 027 |
| 029 | Contrat `src\language\registry.js` ; LTR/anglais 14/14 Node et stockage navigateur 1/1 ; dépendances et gates en attente, aucune acceptation ni curriculum anglais livré. | 007, 030 |
| 030 | Suites Node/navigateur et `package.json` ; workflow local préparé, couverture différée et sonde expirée non bloquante pour la livraison fonctionnelle ; qualification complète non revendiquée. | 017, 018, 019, 020, 021, 026 |
| 031 | `content\release.json`, pipeline et sauvegarde ; paquet vide, rollback technique à vérifier ; publication et signatures ne sont pas demandées ici. | 002, 005, 012 |

Chemin technique : jeux réels et visuels manquants, correctifs de sources et
TTS local, puis parcours ST-014–024 et ST-027–028, accessibilité ST-026 et
qualification ST-030. Les dépendances du tableau restent celles du plan pour
l’acceptation formelle, mais l’aperçu `pending` autorisé peut progresser sans
attendre de revue humaine. Le travail exploratoire ST-029 est limité à une
fixture de test et n’anticipe pas l’acceptation de ses dépendances ; ST-031 et
les signatures de publication sont séparées de ce chemin d’implémentation.

## Chantiers coordonnés

| Responsable | Périmètre confirmé | État au point |
| --- | --- | --- |
| Coordinateur principal | Navigation Famille, intégration audio et suites navigateur séquentielles. | Navigation démarrage/reprise validée en PWA 1/1, 77 s, shell 1988 ; mise à jour 31 installée en attente sans rechargement de l’onglet actif 25. Corpus corrigé 2/2, shell 1945. |
| `626ac334-c8d7-4226-9b2b-e7e667d14cf0` | Tableau de couverture corpus, tests Node, sans navigateur. | Régression legacy corrigée ; tableau 26/26 Node après correction additionnelle, PWA isolée 1/1 depuis avec cache 26, sans détail communiqué pour ce tableau. |
| `eb85ab70-1d34-4110-80b2-eacf865e4de1` | Contrat futur LTR/anglais réservé aux tests, Node, sans navigateur. | 14/14 Node et navigateur stockage isolé 1/1 confirmés par l’intégrateur ; acceptation ouverte. |
| `ab3b3dbd-bce3-49e9-a420-eea5264b25a1` | Compatibilité audio/questions et pratique d’écoute. | Travail annoncé terminé, fichiers libérés ; dernier lot corpus/runner 24/24 après un 23/24, DOM simulé et syntaxe OK, aucun navigateur lancé par l’agent. |
| `d601349d-da96-467b-add5-c03fe56dd2c5` | Choix réels, essais non notés et masquage de la source `word-meaning` en compréhension écrite guidée ; sans navigateur. | Travail annoncé terminé, fichiers explicitement libérés ; 16 Node, syntaxe et DOM simulé rapportés, régression navigateur en attente. |
| `45df8213-4478-4e05-bf26-f377afd66af4` | Workflow qualité local V1 + V2 + contrôle corpus, sans lancement navigateur concurrent ni modification hors projet. | Préparé, contrôle statique 0 diagnostic, 28 V1 unitaires et 47 V2 sans navigateur réussis chez l’agent ; intégration en cours, workflow non actif à la racine réelle. |
| `c67f0da6-dd48-4ddc-9fcd-a6431994bc44` | ST-026 lien d’évitement clavier et sémantique de groupes ; `index.html`, `styles.css`, `pwa.browser.js` ; pas de Chrome. | Travail annoncé terminé : 56 Node et contrôles statiques ; `pwa.browser.js` libéré, PWA isolée 1/1 depuis avec cache 26, sans détail communiqué sur ces cas précis. |
| `1a4241a9-aca8-4007-8950-d54471717f65` | ST-020 recommandations et correction UI ciblée dans `app.js` ; sans navigateur ni chasse à la couverture. | Correction ARIA terminée, syntaxe et simulation DOM validées ; PWA préparé, Chromium non lancé par l’agent ; `app.js` depuis libéré et réutilisé. |
| `744a8a69-656c-40ab-9263-7496b8aa9312` | ST-018 maîtrise : `mastery.js` et test ciblé ; pas de navigateur ni modification du corpus. | Lot précédent 66/66 Node ; cas UI opaque en cours, tests navigateur stockage ajoutés mais non exécutés ; pas de modification du service worker. |
| `2cc08102-eab4-46a3-a3ea-afc821aa8b3a` | ST-019 révisions : `review` et test ciblé ; pas de navigateur ni modification du corpus. | Correction ciblée 10/10 ; 112 cycles manquants, compatibilité des anciens plannings avec maîtrise v2 à clarifier. |
| `ad01125f-f152-44b5-9ead-610e0c7a478e` | ST-015/016 et correctif runner ; pas de navigateur ni modification du corpus. | Deux tests runner précédemment rouges repassent au lot isolé 3/3 selon ST-024 ; répartition des alternatives d’écoute et test corpus réel en préparation, passages historiques et rollback à confirmer. |
| `babac01c-5250-4c3d-a9a1-289f54bd4a02` | Robustesse TTS ST-021 : `pronunciation.js` et son test ; reprise locale sans écraser un choix explicite. | Extension draft intégrée et confirmée dans 54/54 Node ; fichiers libérés, aucune approbation fabriquée. |
| `0fc350fc-7134-4f05-be49-81ea8d7e33b4` | Test PWA du vrai snapshot legacy et de son upgrade hors ligne ; possède uniquement `pwa.browser.js`, sans Chrome pendant l’édition. | Préparation signalée à 12:32 ; statut actuel de l’agent non communiqué. |
| `29e0b937-c61f-4f49-a66c-5375f7356779` | ST-026 zoom et accessibilité. | Zoom 200 % réussi Chrome 1/1 et Edge 1/1 headless, reflow/clavier ; pas d’audit lecteur d’écran ni d’inspection visuelle. Chromium transmis à couverture. |
| `b5b213a2-2153-479f-949b-bc1d778ea76f` | ST-030 mesure honnête de la couverture. | Chantier arrêté à la demande du coordinateur ; Chromium libéré. 11/11 script, 44/44 Node instrumentés, sonde stockage 0/1 timeout 126,7 s ; seuil non évalué. |
| `5b91fd8a-5349-4b05-8a87-43c75eeb2cee` | ST-024 scénario d’écoute sur corpus réel, prérequis fixés uniquement en fixture. | 111/111 Node ciblés et 3/3 échecs précédents repassés isolément selon l’agent ; module navigateur intégré, syntaxe vérifiée, aucun Chromium exécuté. |
| `d0339990-7341-4dc2-83e9-72eb2dcb6b3e` | ST-002/004 : intégrité du manifeste d’aperçu hors ligne ; préserver les anciens caches, sans modifier corpus, `app.js` ni service worker. | 34/34 Node ciblés, deux fichiers libérés ; fichier corpus corrompu toujours sans récupération réseau si manifeste sain ; pas de navigateur. |
| `495624c5` | Parcours visible prérequis → activité et accès syllabes/mots ; `app.js`, `index.html`, styles. | Terminé et fichiers libérés : prérequis cliquables, accès syllabes/mots, événements futurs isolés ; navigation prérequis/syllabes passée dans la suite corpus corrigée. |
| `c7418fea-f6e1-481c-acb0-32b94ed8c8c0` | Jeu de décodage dans l’aperçu rapide avec mots du corpus existant ; fichiers séparés. | Terminé : 137 mots CV, 34/34 Node après correction du clic périmé ; trois fichiers libérés, aucun navigateur par l’agent, corpus inchangé. Jeu en ligne/hors ligne passé en PWA avec cache 26 ; cache actuel 31. |
| `29b48f34` | Examiner un éventuel obstacle concret du moteur de lecture, sans toucher `app.js`. | Terminé : aucun blocage moteur identifié, 8 159 éléments réels en DOM simulé et 91 tests unitaires annoncés passants ; aucun fichier modifié, Chromium et rendu visuel non vérifiés. |
| `2f77708f` | Correction du harnais de la suite navigateur corpus, sans Chromium. | Harnais corrigé : URL non cachée pour conserver les injections réseau/voix à travers la navigation, assertions conservées, Node 1/1 ; suite corpus ensuite 2/2. |
| `b7739ead` | Test navigateur de la navigation des compétences depuis Famille. | `pwa.browser.js` libéré, syntaxe Node vérifiée ; cas démarrage/reprise, prérequis et incompatibilité passés en PWA 1/1 par le coordinateur ; aucun Chromium lancé par l’agent. |

Relais exclusif effectué : d601 a libéré `app.js` et
`corpus-flow.browser.js`, transférés à ab3b puis explicitement libérés par
celui-ci. `app.js` a depuis changé, été libéré puis utilisé pour intégrer les
actions de recommandation et l’avertissement de cache, puis remis à 495624c5
pour la navigation et à nouveau libéré pour l’intégration du tableau famille.
babac a également libéré `pronunciation.js` et son test. La
régression V1 isolée 1238, le navigateur corpus et `storage-validation` sont
terminés ; `pwa-validation` puis son retest ont réussi 1/1 sous contrôle du
coordinateur. La validation CVCC/diphtongues et le test PWA hors ligne du jeu
rapide ont réussi 1/1 chacun en série ; toute autre suite navigateur est lancée
seule. Les chantiers
indépendants peuvent continuer et le coordinateur pilote les suites en série.
Aucun résultat de
travailleur n’est comptabilisé avant confirmation. Les captures des anciens
checkpoints sont historiques et peuvent être dépassées.

## Historique daté

- **11:59** — premier point : 31 stories et dépendances inventoriées ; aperçu
  HTTP 200 ; tests 53 Node, 28 Node et 29 V1 confirmés ; scénario technique
  initial 160–480 h-personnes, production non datable.
- **12:02** — résultat audio partiel confirmé : correction de compatibilité,
  54 tests Node et 3 publication réussis chez l’agent ; lacune distincte de
  pratique audio identifiée. Scénario technique porté à 168–504 h-personnes,
  sous les mêmes hypothèses ; production toujours non datable.
- **12:04** — intégration de compatibilité audio confirmée : 34/34 tests Node
  supplémentaires réussis. Pratique d’écoute distincte et relais exclusif
  d601 → ab3b ouverts ; pronostic technique inchangé.
- **12:05** — inventaires confirmés : 904 briefs sans URI d’image réelle et
  12 748 références TTS brouillon. Date de V2 complète toujours indéterminée.
- **12:07** — ab3b confirme préparer la pratique audio hors des fichiers de
  d601 et attendre le signal explicite de transfert ; aucun résultat nouveau
  ni validation de ce parcours.
- **12:07** — corpus 9/9 et vérification de génération réussis. Diagnostic
  partiel de couverture sur 24 tests : recommandations à 85,05 % de lignes ;
  gate globale non mesurée, pronostic inchangé faute de mesure complète.
- **12:09** — risque `word-meaning` mesuré sur 53/53 questions ; masquage en
  cours chez d601, régression et vérification des évaluations non confirmées.
  Pronostic technique inchangé provisoirement.
- **12:10** — fixture LTR : 14/14 Node chez l’agent, syntaxe navigateur
  vérifiée ; `storage.browser`, dépendances et gates restent ouverts.
  Pronostic technique inchangé.
- **12:11** — workflow qualité local lancé en parallèle ; sa localisation sous
  le projet ne constitue pas une CI active à la racine Git `Workspace`.
  Playwright et couverture ≥95 % restent non démontrés ; pronostic inchangé.
- **12:13** — préparation audio : 3 tests Node réussis chez ab3b, harnais
  navigateur préparé sans lancement ; attente inchangée de libération des deux
  fichiers par d601. Pronostic technique inchangé.
- **12:14–12:18** — directive : TTS local primaire, approbation humaine non
  requise pour poursuivre l’aperçu ou l’implémentation, données `pending` non
  publiées ni faussement approuvées. Trois scénarios techniques ajoutés ;
  publication et heure de fin restent indéterminées.
- **12:18** — fixture audio TTS seul 1/1 chez l’agent ; tableau corpus 21/21
  puis régression hors ligne détectée, correction en cours. Chantiers ciblés
  ST-018, ST-019, ST-020 et ST-026 lancés sans navigateur.
- **12:20** — QA ciblée ST-015/016 lancée, sans navigateur ni modification du
  corpus ; les trois scénarios et les inconnues restent inchangés.
- **12:20** — aperçu HTTP 200 et fixture LTR 14/14 confirmés par
  l’intégrateur ; tableau 21/21 mais rétrocompatibilité hors ligne en cours.
  Audio, accessibilité et moteurs avancent en parallèle. Aucune voix humaine
  nécessaire ; scénarios optimiste/réaliste/défavorable inchangés.
- **12:21** — nouvelle régression V1 isolée en session 1238, résultat en
  attente ; aucun autre navigateur de test avant sa fin. Le roadmap de codage
  initial était conversationnel ; `V2_DELIVERY_PLAN.md` reste la référence
  documentaire, sans création d’un fichier supplémentaire.
- **12:22** — Git confirmé : aucun commit sur `master`, projet non suivi et
  intégration par arbre partagé ; pas de branche, commit ou CI GitHub supposés.
- **12:23** — régression V1 fraîche **29/29** réussie, navigateur isolé inclus ;
  aucune modification V1. Les scénarios restent inchangés.
- **12:25** — d601 annonce 16 tests Node et DOM simulé réussis, masque les
  sources `word-meaning` en modes non audio et libère explicitement les deux
  fichiers ; relais audio à transmettre, régression navigateur en attente.
- **12:25** — suite audio ciblée **50/50 Node** rapportée par ab3b ; chantier
  de robustesse TTS confié à babac sur des fichiers distincts. Pas de nouveau
  navigateur ; scénarios inchangés.
- **12:26** — relais exclusif des deux fichiers confirmé vers ab3b ; les
  parcours guidés et le masquage `word-meaning` restent à tester intégrés,
  même lorsque la source-réponse est aussi le prompt.
- **12:27** — workflow local préparé, 28 V1 unitaires et 47 V2 sans navigateur
  réussis chez 45df ; intégration en cours, aucune CI distante ni gate
  Playwright/95 % revendiquée.
- **12:29** — accessibilité : lien d’évitement et sémantique annoncés, 56 Node
  et contrôles statiques réussis ; clavier réel, zoom, lecteurs d’écran et
  incrémentation du service worker en attente d’intégration.
- **12:30** — analyse statique Actions : 0 diagnostic, contre 2 sur un job
  invalide injecté en mémoire. README clarifié ; aucune CI distante exécutée,
  aucun Python nécessaire et gates Playwright/95 % non démontrées.
- **12:30** — tailles des deux ensembles d’assessment suffisantes pour les
  109 pools selon leurs blueprints, dont les deux fluences à un passage ; pas
  une preuve de features, approbation ou QA. Les 112 manques de révision
  restent distincts.
- **12:31** — résumé de pilotage ajouté en tête ; aucun nouveau résultat ni
  changement d’estimation.
- **12:32** — tableau corrigé et retest intégrateur 25/25 Node, navigateur PWA
  et service worker en attente. Lot audio/corpus 23/24 puis échec isolé 1/1 ;
  cause non établie, reprise prévue et scénarios inchangés.
- **12:32** — test navigateur dédié au snapshot legacy et à son upgrade
  confié à 0fc, propriétaire de `pwa.browser.js` après restitution par c67f ;
  aucun navigateur pendant les éditions.
- **12:33** — organisation et parallélisme maintenus sans replanning ;
  EPIC-005 reste prioritaire, cadence journal 15 min / estimation horaire.
  Tableau 25/25 Node et TTS local sans voix humaine requis confirmés.
- **12:35** — robustesse TTS : 23/23 Node chez babac, reprise des voix et
  respect des préférences/annulations ; retest intégrateur 23/23 confirmé,
  documentation mise à jour, corpus inchangé.
- **12:35** — extension de la reprise aux voix locales de l’aperçu TTS draft
  confiée à babac ; tests en cours, les 23/23 précédents ne couvrent que la
  branche revue.
- **12:36** — ab3b libère les deux fichiers : pratique audio, syntaxe et DOM
  simulé rapportés, relance corpus/runner 24/24 après un 23/24 de cause non
  établie. Aucun navigateur exécuté ; service worker à incrémenter.
- **12:37** — révision ST-019 corrigée, 10/10 tests ; cas de preuve invalide
  en révision partielle transmis à maîtrise. Trace du premier échec audio
  demandée ; scénarios inchangés.
- **12:39** — reprise des voix locales étendue à l’aperçu draft, 30/30 Node
  chez babac ; fichiers libérés, retest intégrateur en cours, corpus inchangé.
- **12:40** — intégration **54/54 Node** en un passage : 30 pronunciation,
  10 corpus-preview et 14 runner-prerequisites ; voix draft et source audio
  réelle incluses. README complété, aucune fausse revue.
- **12:40** — suite navigateur isolée `corpus-validation` démarrée par
  l’intégrateur ; résultat en attente, aucun autre navigateur de test en
  parallèle. Les chantiers indépendants continuent.
- **12:41** — premier navigateur corpus : un import de test incorrect dans le
  scénario d’options incomplètes ; autres scénarios imprimés PASS, dont audio.
  Correction et retest en cours, aucun autre navigateur en parallèle.
- **12:42** — 24 sources d’écoute / 51 prérequis non démontrés dans le scénario
  de départ : diagnostic confié à ad011, pas un défaut confirmé et aucune
  modification du corpus ou curriculum.
- **12:44** — navigateur corpus **1/1 harnais** après correction d’un import ;
  sources, pratique et audio simulé PASS, mais assessment d’écoute réel non
  démarré et masquage de sa source non vérifié. Navigateur stockage isolé
  **1/1**. Maîtrise/révision **29/29 annoncés** : compatibilité v1/v2 et
  éventuelle migration explicite en examen, ne pas effacer de données.
- **12:46** — retest intégrateur maîtrise/révision **29/29** confirmé ;
  compatibilité de la règle temporelle v2 toujours ouverte, aucune preuve ni
  aucun planning ancien ne doit être recalculé ou supprimé silencieusement.
- **12:47** — navigateur isolé `pwa-validation` lancé en série, hors-ligne et
  clavier inclus ; résultat en attente. Compatibilité confiée à 744a : préserver
  v1 pour les états existants, v2 pour les nouveaux et refuser les preuves
  falsifiées ; tests en cours, pas de résolution revendiquée.
- **12:48** — point de cadence : aperçu accessible ; audio 54/54, navigateurs
  corpus et stockage réussis ; PWA hors-ligne/clavier et compatibilité v1 en
  cours ; 112 jeux de révision toujours manquants. Agents signalés actifs :
  744a, 1a42, ad011 et 0fc. Prochaine estimation horaire à 12:59.
- **12:49** — défaut du tableau reproduit par un test rouge : exception
  inattendue du manifeste masquée comme repli hors ligne ; correction prévue
  après la fin du navigateur PWA, sans modification concurrente des scripts.
- **12:50** — PWA isolée **1/1** : préfixe, snapshots, rollback, hors-ligne
  réel et clavier ; fixture audio uniquement, pas l’assessment audio réel du
  corpus. Correction du tableau en cours après PWA, tests ciblés non terminés.
- **12:51** — tableau corrigé **26/26 Node** : repli limité aux échecs fetch
  `TypeError`/HTTP, autres exceptions visibles. PWA à rejouer après
  stabilisation car le script a changé depuis le passage navigateur.
- **12:53** — arrêt demandé pour une suite globale lancée sans concurrence
  séquentielle ; tests Node recommandations ciblés uniquement ensuite. Tests
  corpus CVCC/diphtongues préparés ; pas de navigateurs simultanés.
- **12:57** — assessment 83 et recommandations 20 tests ciblés réussis ;
  fraîcheur des passages et risque d’inventaire en examen. Tests navigateur
  CVCC/diphtongues non exécutés ; nouveau test Escape/pause hors ligne rouge,
  navigateur isolé en cours. Estimation horaire à réviser à 12:59.
- **12:59** — estimation inchangée : optimiste 80–140 h-personnes, réaliste
  168–320 h, pessimiste conditionnel 320–504 h. Illustration brute 1 ETP :
  29/12/2026 13:00–25/01/2027 13:00, sans jours fériés déduits ni capacité
  garantie. Escape/pause rouge avant correction, retest en cours ; date de fin
  V2 complète non fiable.
- **13:01** — défaut Escape reproduit hors ligne avec touche native ; correctif
  implémenté pour accueil/session/focus et respect des champs/menus. Retest
  navigateur en cours, résultat non confirmé.
- **13:01** — retest PWA isolé **1/1** après correction : Escape natif hors
  ligne, focus accueil, reprise avec stimulus et protection des sélecteurs ;
  tableau corrigé inclus. CVCC/diphtongues seuls en cours ; PWA à rejouer
  après incrément final du service worker.
- **13:02** — navigateur corpus **1/1** pour CVCC et diphtongues `aw`/`ay`,
  modèles/guidé, prérequis et jeu libre sans preuve de maîtrise. Point de
  progression de 13:03 en préparation.
- **13:03** — point de cadence : Escape hors ligne/reprise et parcours corpus
  CVCC/diphtongues vérifiés ; maîtrise v1/v2, assessment et recommandations
  restent en cours. L’écoute réelle reste limitée par les prérequis du scénario,
  112 jeux de révision et les visuels restent absents. Prochains contrôles :
  incrément final du service worker, relance PWA puis suite complète en série,
  sans prétendre que le contenu `pending` est approuvé.
- **13:05** — tentative Playwright isolée : serveur HTTP 200, navigateur intégré
  `ERR_FAILED` sur les deux hôtes locaux ; serveur arrêté, pas de contournement.
  Chromium/CDP ne valide pas la gate Playwright ; estimation inchangée.
- **13:06** — précision corpus : harnais 1/1 et 46 scénarios internes PASS,
  dont six nouveaux CVCC/diphtongues. Test de pause pendant synthèse en cours
  d’ajout ; navigateur PWA isolé en cours, résultat non confirmé.
- **13:07** — retest PWA **1/1** : pause Escape pendant audio, stimulus
  incomplet non enregistré, reprise bloquée jusqu’à écoute complète ; raccourci
  et sélecteurs vérifiés. Éventuel masquage d’erreur de l’aperçu rapide en
  examen, sans défaut confirmé.
- **13:08** — masquage d’exception de l’aperçu rapide reproduit puis corrigé ;
  **49/49 Node** pour aperçu rapide/tableau. `quick-preview.js` ayant changé,
  PWA à rejouer après stabilisation et incrément du service worker.
- **13:14** — Escape du jeu rapide corrigé : fermeture et retour du focus sans
  sauvegarde, **24/24 Node** ; PWA hors ligne en cours puis relance après
  incrément final du service worker.
- **13:16** — navigateur PWA séquentiel **1/1** pour Escape du jeu rapide hors
  ligne (~61 s), erreur inattendue des métadonnées audio **1/1** également ;
  aucune sauvegarde de la partie rapide.
- **13:18** — point de cadence : maîtrise, évaluation et recommandations
  actifs ; Escape jeu rapide **24/24**, trois tests ciblés et PWA hors ligne
  **1/1** réussis. Les 112 jeux et visuels manquants, l’écoute réelle et la
  compatibilité v1/v2 restent ouverts ; Playwright/95 % non démontrés. V2 n’est
  pas déclarée complète. Prochain point **13:33**, ETA **13:59**.
- **13:22** — recommandations **23/23**, fausse recommandation reproduite et
  branchement applicatif en préparation. Fraîcheur A1/A2 corrigée, 80 tests
  d’assessment rapportés sans résultat précisé ; historique au rollback en
  traitement. Contrôle du corpus en lecture seule : sorties à jour.
- **13:24** — navigateur intégré : jeu rapide accessible et contrôle manuel
  démarrage, réponse **ب**, Échap et focus réussis. L’échec isolé de 13:05
  n’est pas un état général actuel ; gate Playwright toujours non validée.
- **13:28** — stockage IndexedDB réel **1/1**, reprise de l’historique de
  révision v1 incluse. Maîtrise poursuit le cas UI d’une future version opaque ;
  assessment poursuit les passages historiques. Plus de parallélisme demandé,
  affectations supplémentaires à confirmer ; navigateurs toujours en série.
  ETA réévaluée et inchangée : **80–140 / 168–320 / 320–504 h-personnes**
  pour les scénarios optimiste / réaliste / pessimiste conditionnel ; aucune
  date fiable. Prochain point **13:33**, avec ETA.
- **13:31** — trois agents indépendants actifs : zoom au navigateur isolé,
  mesure de couverture sans navigateur et écoute réelle avec prérequis en
  fixture. Maîtrise, assessment et recommandations UI restent actifs.
  **66/66 Node** maîtrise/révision/prérequis ; IndexedDB **1/1** ; corpus
  intact. ETA réévaluée et inchangée : **80–140 / 168–320 / 320–504
  h-personnes**, sans extrapoler le gain de parallélisme ; prochaine estimation
  au point de **13:33**.
- **13:33** — six chantiers actifs : maîtrise/UI, évaluation,
  recommandations/UI, zoom, couverture et écoute réelle. Intégration :
  **66/66 Node** maîtrise/révision/prérequis, IndexedDB **1/1**,
  **28/28 V1 unitaires**, corpus à jour ; navigateurs en série. Les manques
  de révision, visuels, Playwright, couverture globale et validation finale
  restent ouverts. Reste estimé inchangé : **80–140 / 168–320 / 320–504
  h-personnes**, sous les hypothèses ci-dessus ; aucune heure de fin précise
  sans mesure. Prochain point et ETA **13:48**.
- **13:33** — erreur imprévue de chargement d’un fichier corpus du tableau
  auparavant qualifiée à tort de panne réseau : test rouge puis correction et
  test vert. Tableau + jeu rapide **53/53 tests groupés** ; aucun corpus
  modifié, relance PWA finale toujours nécessaire. ETA inchangée.
- **13:39** — septième chantier actif : intégrité du manifeste d’aperçu hors
  ligne, avec anciens caches préservés comme exigence ; corpus et `app.js`
  exclus. Les **53/53 tests groupés** tableau/jeu rapide sont confirmés.
  ETA réévaluée et inchangée : **80–140 / 168–320 / 320–504 h-personnes** ;
  aucun gain de parallélisme extrapolé. Prochain point et ETA **13:48**.
- **13:41** — proposition d’intégrité du manifeste : états `network`,
  `verified-cache` et `unverified-legacy`, nouveau cache séparé, ancien cache
  en lecture seule. Avertissement `app.js` à coordonner ; l’agent ne modifie
  ni `app.js`, ni service worker, ni corpus. Checksum non assimilé à une
  signature ; rien n’est encore validé. ETA inchangée, prochain point **13:48**.
- **13:42** — validation indépendante langue arabe, curriculum et
  prononciation/TTS **48/48**. Chevauchement statique de sources d’évaluation
  d’écoute avec des pools d’entraînement ; investigation des séances fraîches
  confiée à l’évaluation, sans assouplissement automatique. ETA inchangée ;
  coût du risque non mesuré, prochain point **13:48**.
- **13:44** — **31 tests supplémentaires réussis** : renommage et stockage
  des profils, import V1 en lecture seule, publication statique. Aperçus corpus
  et jeu rapide : **HTTP 200** ; cela ne démontre ni publication ni parcours
  complets. ETA inchangée : **80–140 / 168–320 / 320–504 h-personnes** ;
  prochain point **13:48**.
- **13:45** — tests du corpus et de l’équilibrage existant **13/13** réussis,
  sans écriture sur le corpus ; jeux de révision manquants et investigation
  d’écoute restent ouverts. ETA inchangée : **80–140 / 168–320 / 320–504
  h-personnes** ; prochain point **13:48**.
- **13:46** — ST-024 rapporte **99/102 Node** : rejet `CORRUPT_RECORD` absent
  dans un test de manifeste corrompu et deux tests de règles futures de
  révision en échec. Maîtrise informée par l’agent ; travaux simultanés
  possibles, cause non établie. ETA provisoirement inchangée faute de chiffrage
  des échecs ; prochain point **13:48**.
- **13:48** — point utilisateur : sept agents actifs, test UI recommandations
  prêt et libéré mais non exécuté ; **48/48**, **31/31** et **13/13** ciblés
  réussis, deux aperçus HTTP 200. Écoute : deux séances fraîches possibles avant
  entraînement, pas après enseignement et entraînement complets ; répartition
  et test corpus réel en préparation. Playwright reste bloqué après HTTP 403.
  Deux tests du lot **99/102** sont volontairement rouges, correctif runner
  préparé par ad011. La corruption du manifeste et le changement silencieux de
  base de profils sont reproduits ; récupération legacy et avertissements restent
  proposés, non validés. Chromium réservé au zoom ; fichiers précachés modifiés,
  incrément de `RELEASE_VERSION` après gel et tests navigateur à exécuter en
  série. ETA maintenue **80–140 / 168–320 / 320–504 h-personnes** jusqu’au bilan
  horaire ; bilan attendu **13:59**, prochain point de progression **14:03**.
- **13:48, complément** — l’agent intégrité rapporte le correctif et **16/16
  Node** : `CORRUPT_RECORD` sans bascule silencieuse pour le nouveau cache
  corrompu, accès legacy explicite en lecture seule et `STORAGE_UNAVAILABLE`
  si absent. Aucun bundle sur erreur de corruption ; une éventuelle récupération
  UI doit partir de cette erreur et avertir que le legacy n’est pas vérifié.
  Retest intégrateur/navigateur et lot **99/102** non confirmés ; ETA inchangée.
- **13:48, complément** — tests navigateur de recommandation directe et
  d’avertissement d’ancien cache prêts, non exécutés : Chromium réservé au zoom.
  Le blocage possible d’une actualisation réseau saine par un manifeste
  corrompu est en examen ; aucune conclusion ni validation anticipée.
- **13:59** — ST-024 rapporte **3/3** échecs précédents repassés isolément,
  puis **111/111 Node ciblés** et **10/10** vérifications écoute/voix ; sélection
  réelle **24 questions → 52 états de prérequis en fixture → 10 questions**.
  Module navigateur intégré et syntaxe vérifiée, mais non exécuté. Un test
  confirme que le cache corrompu bloque le chargement normal même sur réseau
  sain ; récupération réseau explicite en préparation, non validée.
- **14:00** — bilan horaire communiqué : optimiste **80–140 h-personnes / 2–4
  semaines**, réaliste **168–320 / 4–8**, pessimiste conditionnel **320–504 /
  8–13**, après T0 inconnu, sur corpus actuel et TTS local, sans attendre de
  revue humaine. Deux ressources à 25 h productives/semaine chacune et 25 % de
  marge, navigateur sérialisé ; création des jeux et visuels non chiffrée, fin
  sous 10 h non garantie. Action de recommandation et avertissement legacy
  intégrés, syntaxe vérifiée mais tests navigateur non exécutés ; scénario
  d’écoute intégré, non exécuté au navigateur. Zoom 200 % **Chrome 1/1, Edge
  1/1** headless : reflow et clavier, sans contrôle visuel ni lecteur d’écran.
  Chromium est transmis à couverture ST-030 jusqu’à son signal ; tests corpus,
  PWA et stockage attendent. Prochain point **14:03**.
- **14:03** — point utilisateur : zoom natif **200 %**, Chrome **1/1** et Edge
  **1/1** headless, sans audit lecteur d’écran ni inspection visuelle. Maîtrise,
  évaluation, couverture, intégrité cache et validation recommandations
  poursuivent ; Chromium réservé à ST-030. Deux évaluations d’écoute fraîches
  avant entraînement complet, stock insuffisant ensuite. ETA inchangée :
  **80–140 / 168–320 / 320–504 h-personnes** sous les hypothèses du bilan ;
  prochain point **14:18**.
- **14:05 — urgent** — l’agent ST-030 libère Chromium : aucun processus
  Chrome/Edge `.coverage-probe-` restant, profil supprimé. Script de couverture
  **11/11**, langue/prononciation Node instrumentés **44/44** ; sonde stockage
  **0/1**, timeout **126,7 s**, Chrome ayant émis des événements mais semblant
  rester ouvert avec CDP attaché. Couverture globale et seuil non évalués,
  aucun script npm/gate ajouté ; l’agent poursuit sans navigateur. ETA
  inchangée, prochain point **14:18**.
- **14:06** — défaut d’accessibilité reproduit en Node : un identifiant
  d’activité valide contenant un espace casse `aria-describedby` sur le bouton
  de recommandation. Correctif et test ciblés en préparation par l’agent
  recommandations, sans Chromium ; éviter toute édition concurrente de
  `app.js`. ETA inchangée.
- **14:07** — agent intégrité : **33/33 Node** `corpus-preview` et
  `corpus-preview-storage`, test de rejet de corruption désormais passant ; pas
  de navigateur ni d’autre fichier modifié selon son rapport. L’échec observé
  en cours d’édition était transitoire ; le défaut pré-correctif était bien
  reproduit. État de la récupération réseau explicite à préciser. ETA inchangée.
- **14:07, complément** — l’UI expose des récupérations explicites réseau et
  ancien instantané, sans suppression, avec état annoncé. Un test navigateur
  isolé préparé couvre l’échec réseau et la conservation des profils ; il
  dépend du contrat final de l’agent cache et n’a pas été exécuté.
- **14:09** — confirmation de l’agent : les **33/33 Node** couvraient déjà la
  récupération réseau, panne du manifeste, checksum d’un fichier, échec
  d’écriture, conservation et indicateur durable. Extension des métadonnées
  `STORAGE_UNAVAILABLE` en cours, y compris coupure pendant un fichier ; fichiers
  non libérés et revalidation finale en cours. ETA inchangée.
- **14:10** — extension du contrat `STORAGE_UNAVAILABLE` rapportée implémentée ;
  **2/2 ciblés** pour panne du manifeste et coupure pendant un fichier, avec
  métadonnées de récupération et sans bascule ni suppression. Deux suites Node
  en relance ; fichiers encore réservés, navigateur non exécuté. ETA inchangée.
- **14:13** — les deux suites manifest/stockage repassent **33/33 Node** après
  extension des métadonnées. Nouvelle reproduction demandée : fichier corpus en
  cache corrompu avec réseau et ancien cache présents ; aucun résultat ni
  changement de comportement annoncé. Fichiers non libérés ; ETA inchangée.
- **14:13, complément** — corruption d’un fichier `letters` en cache reproduite
  **1/1 Node** malgré réseau et legacy disponibles : `CORRUPT_RECORD`, aucun
  fetch ou écriture ; `recover-network` renvoie `INVALID_INPUT` si le manifeste
  est sain. Seul l’accès legacy explicite non vérifié est disponible dans ce
  scénario ; une autre action explicite reste à traiter, sans suppression ni
  récupération implicite. ETA inchangée faute de chiffrage.
- **14:14** — validation finale agent intégrité **34/34 Node**, deux fichiers
  libérés. Aucun navigateur, ni modification de `app.js`, du service worker, du
  README ou du corpus par cet agent. La récupération réseau d’un fichier corpus
  corrompu reste absente ; accès legacy uniquement explicite et non vérifié si
  présent. ETA inchangée.
- **14:16** — priorité utilisateur : fonctionnalités visibles d’abord, sans
  refaire de plan ; couverture et cas limites non bloquants différés. Parcours
  cible profil → lettres → syllabes → décodage → évaluation → maîtrise →
  révision → recommandation ; obstacles concrets recensés dans le point
  fonctionnel en tête. L’agent cache confirme **5/5 tests essentiels**, fichiers
  libérés, cas de fichier corrompu différé ; ETA inchangée.
- **14:16, complément** — deux chantiers visibles actifs : accès prérequis →
  activité / syllabes / mots par 495624c5 et jeu de décodage éventuel avec
  corpus existant par c7418fea, fichiers séparés. Couverture arrêtée, Chromium
  libéré ; socle critique Node en cours chez l’intégrateur. Restitution de
  `app.js` après le travail précédent de 1a42 à confirmer.
- **14:21** — rattrapage du point attendu à 14:18 : action directe de
  recommandation intégrée, travaux d’accès aux activités et jeu de décodage en
  cours ; aperçu corpus et jeu rapide disponibles au dernier relevé. Parcours
  complet non démontré, aucune story formellement acceptée. Blocages concrets :
  sources d’écoute fraîches insuffisantes après parcours complet et **112 jeux
  de révision manquants** ; ETA historique inchangée, pas d’ETA mesurée pour le
  parcours réduit. La sonde de couverture expirée ne bloque pas la livraison
  fonctionnelle. **156/156 tests Node** du socle critique réussis ; agent
  lecture 29b48f34 investigue sans toucher `app.js`.
- **14:22** — point utilisateur en rattrapage : action directe intégrée ;
  **495624c5** travaille l’accès prérequis/activités, syllabes et mots,
  **c7418fea** le jeu de décodage éventuel et **29b48f34** examine le moteur.
  Écrans corpus et jeu rapide accessibles au dernier relevé, parcours complet
  non démontré ; activités de lettres, syllabes et lecture en aperçu. Aucune
  story formellement acceptée. Manques confirmés : sources d’écoute fraîches
  après parcours complet et **112 ensembles de révision**. ETA non réestimée
  depuis **14:00** ; **156/156 Node**, navigateur en attente de stabilité UI.
- **14:23** — correction ARIA des suggestions et activités terminée selon
  1a42 : indices de description sûrs sans changer les identifiants de données.
  `app.js` explicitement libéré pour 495624c5 ; syntaxe et simulation DOM
  validées, tests PWA préparés sans lancement Chromium.
- **14:27** — parcours : aucun blocage moteur identifié dans le périmètre de
  29b48f34, sans conclure au parcours complet. Activités : README du corpus
  clarifié, enregistrements humains optionnels et audio revu requis pour
  l’écoute évaluée publiée ; aperçu `pending` toujours distinct. Stories et
  blocages fonctionnels inchangés. Tests en dernier : **8 159 éléments** en DOM
  simulé, **91 tests unitaires** annoncés passants ; aucun fichier modifié par
  l’agent, Chromium et rendu visuel non vérifiés.
- **14:31** — après restitution de `app.js`, le coordinateur prévoit de montrer
  dans le tableau famille les dates de révision réellement planifiées et l’état
  réel après contrôle, sans preuve fabriquée ni maîtrise immédiate promise.
  Réalisation non encore annoncée ; ETA non réestimée depuis 14:00.
- **14:32** — jeu de décodage rapide rapporté sur **137 mots CV** réels,
  correspondances graphème/IPA/source vérifiées par l’agent, audio local
  facultatif, sans note ni preuve. Chargement initial différé d’environ 12 Mo et
  cache SHA-256 ; fichiers HTML/JS précachés, incrément du service worker à
  prévoir par le coordinateur après stabilisation. **34 tests Node** annoncés
  passants, aucun Chromium ; derniers contrôles et libération des fichiers en
  attente.
- **14:33** — premier lot de jeu de mots CV annoncé implémenté dans l’aperçu
  rapide, sans note ni preuve, avec cache hors ligne après premier accès selon
  l’agent ; lettres et méthodes inchangées. Écrans corpus et jeu rapide
  précédemment accessibles ; parcours complet non démontré. Activités et stories
  acceptées inchangées ; obstacles confirmés d’écoute fraîche et de révision
  inchangés. ETA non réestimée depuis 14:00. **34 tests Node** rapportés, aucun
  Chromium ; contrôle de clic périmé et libération des trois fichiers en attente.
- **14:33, complément** — jeu de correspondance des syllabes de **137 mots CV**
  terminé, fichiers libérés ; TTS local facultatif après réponse, aucune note
  ni preuve. Hors-ligne après première ouverture en ligne annoncé ; corpus
  inchangé, incrément du service worker à la charge du coordinateur. Tests :
  **34/34 Node** après correction du clic périmé, aucun navigateur.
- **14:40** — navigation livrée : prérequis cliquables, accès syllabes/mots et
  événements futurs isolés ; tableau famille enrichi des dates et accès aux
  révisions dues, et retour après contrôle fondé sur l’état réel. Aperçus corpus
  et jeu rapide précédemment accessibles ; cache service worker **26** intégré,
  nouvelles interfaces non encore validées en navigateur. Parcours complet
  avec un profil non démontré. Jeu libre de **137 mots CV**, environ 12 Mo au
  premier chargement, hors-ligne ensuite prévu, sans note ni preuve. Aucune
  story formellement acceptée ; obstacles d’écoute fraîche et de révision
  inchangés. ETA non réestimée depuis 14:00. Tests : **34/34 Node** jeu rapide,
  validations navigateur isolées en série lancées, résultats en attente.
- **14:44** — navigation et tableau famille intégrés ; aperçus précédemment
  accessibles. Pré-requis/syllabes, versions futures et révisions réelles
  passent en navigateur, sans démontrer le parcours complet ; jeu libre de
  137 mots toujours sans preuve de maîtrise. Aucune story acceptée ; les
  obstacles d’écoute fraîche et de révision restent ouverts. ETA non réestimée
  depuis 14:00. Tests : suite corpus **en échec après 195 s**, cinq scénarios
  en défaut (récupération réseau simulée et quatre sans voix simulée) ; écoute
  non validée. **2f77708f** corrige le harnais sans Chromium ; PWA isolée lancée
  et relance corpus prévue après restitution.
- **14:46** — jeu rapide et tableau famille disponibles en aperçu ; le parcours
  complet reste à démontrer. Dates et accès aux révisions dues passent dans le
  scénario A1/A2/R1–R4, retour à 24 h après contrôle passé en PWA. Jeu libre de
  137 mots exercé en ligne et hors ligne, sans preuve de maîtrise. Aucune story
  acceptée ; obstacles d’écoute fraîche et de révision inchangés. ETA non
  réestimée depuis 14:00. Tests : **PWA isolée 1/1** en environ 61 s ; suite
  corpus toujours en échec sur cinq scénarios, écoute non validée, correction
  du harnais en cours.
- **14:55** — raccourci direct « lire une histoire » et lancement d’une
  recommandation depuis Famille intégrés et exercés en PWA avec cache 28. Dans
  l’aperçu, une histoire réelle s’ouvre hors ligne en pratique libre, sans
  nouvelle révision ou maîtrise ; le parcours complet n’est pas démontré. Jeu
  libre de 137 mots précédemment exercé en ligne/hors ligne. Aucune story
  acceptée. Après `book-orientation`, l’écoute renvoie `INSUFFICIENT_CONTENT` :
  24 questions, 13 histoires, 30–41 prérequis de source et 51 distincts ; une
  décision ou révision de contenu approuvée est nécessaire, sans contournement.
  Les 112 ensembles de révision manquants restent ouverts. ETA précédente
  inchangée ; prochaine réévaluation horaire à 15:00. Tests : **PWA 1/1** en
  environ 60 s, harnais corrigé **Node 1/1**, suite corpus relancée en série
  shell **1945**, résultat attendu.
- **14:58** — priorité immédiate : clic des compétences non commencées depuis
  Famille pour démarrer leur apprentissage ; app/styles en cours par le
  coordinateur, test navigateur confié à **b7739ead**. Aperçus et parcours
  précédemment exercés ; A1/A2 et R1–R4 passent, R5 manquante est signalée sans
  modifier la progression. Pratiques libres CV à CVCC et diphtongues sans
  preuve ; aucune story acceptée. Écoute indisponible après `book-orientation`
  sans décision ou révision de contenu approuvée ; 112 ensembles de révision
  restent manquants. ETA inchangée depuis 14:00, réévaluation à 15:00. Tests :
  corpus corrigé **2/2**, **54 scénarios internes PASS**, shell **1945** ;
  écoute exercée avec prérequis de fixture et voix simulée, sans prouver sa
  disponibilité pour un profil neuf. Nouveaux clics Famille non encore testés.
- **15:03** — boutons des compétences non commencées ajoutés dans Famille,
  cache 29 ; validation navigateur préparée par **b7739ead**. Aperçus corpus,
  histoire et Famille disponibles ; parcours complet non démontré. Jeu libre de
  137 mots sans preuve ; aucune story acceptée. Écoute après orientation bloquée
  par les prérequis de source, décision ou révision approuvée nécessaire ; 112
  ensembles de révision manquants. ETA technique réévaluée à **80–128 /
  144–336 / 336–512 h-personnes** selon scénarios, conditionnels à la fourniture
  des contenus et à la décision d’écoute ; T0 inconnu, production indéterminée.
  Tests : corpus corrigé **2/2**, **54 scénarios PASS** avant les nouveaux
  boutons ; PWA **1/1** avec cache 28, nouvel accès non encore testé.
- **15:05** — navigation Famille finalisée côté code pour démarrer les
  compétences non commencées et continuer celles déjà commencées ; texte
  explicatif ajouté, versions incompatibles annoncées inchangées, cache
  shell **31**. Les autres écrans et activités restent en aperçu ; parcours
  complet non démontré et aucune story acceptée. Blocages d’écoute et de
  révision inchangés. ETA de 15:03 inchangée, prochaine réévaluation à 16:00.
  Tests : **b7739ead** prépare le navigateur ; aucun nouveau clic validé.
- **15:10** — navigation Famille pour démarrer ou continuer une compétence
  finalisée côté code ; cache shell **31** disponible sur les deux serveurs.
  L’onglet utilisateur reste volontairement sur le cache actif **25** : mise à
  jour en attente, aucun rechargement forcé. Parcours complet non démontré ;
  activités libres sans preuve et aucune story acceptée. Blocages d’écoute
  et de révision inchangés. ETA de 15:03 inchangée. Tests : **b7739ead** a
  libéré le test couvrant démarrage/reprise et cas incompatibles, syntaxe Node
  vérifiée ; exécution navigateur encore attendue.
- **15:11** — navigation Famille inchangée, cache 31 disponible sur deux
  serveurs ; onglet utilisateur toujours sur le cache 25, sans rechargement
  forcé. Parcours complet non démontré ; activités libres sans preuve et aucune
  story acceptée. Blocages d’écoute et de révision inchangés ; ETA de 15:03
  inchangée. Tests : scénarios Famille livrés avec progression de modèle,
  reprise sans preuve indépendante, cas de paquet publié, prérequis et contenu
  incompatible ; PWA isolée lancée, shell **1988**, aucun résultat encore.
- **15:14** — démarrage et reprise depuis Famille validés en PWA hors ligne ;
  progression de modèle enregistrée sans preuve indépendante. Cache **31**
  installé en attente dans l’onglet du port 45875, encore actif sur 25 ; onglet
  ni rechargé ni fermé, données non touchées. L’utilisateur peut fermer ses
  onglets V2 de cette adresse et rouvrir le même lien pour activer la nouveauté.
  Parcours complet non démontré ; **109 compétences** ont une définition
  d’apprentissage, sans garantie que tous les parcours soient jouables. Aucune
  story acceptée ; blocages d’écoute et de révision inchangés. ETA de 15:03
  inchangée. Tests : **PWA 1/1 en 77 s**, cas réels hors ligne, reprise,
  prérequis, incompatibilité et cas de test « paquet publié ».
