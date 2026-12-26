# BrightNest — instructions pour les assistants de code

Lire d'abord `docs/continuite.md` (état, commandes, pièges) et `docs/plan-v3.md` (feuille de route).

- Stack : Vite 8 + TypeScript + Preact 11, PWA 100 % statique (GitHub Pages), données sur l'appareil.
- Commandes : `.\bn.ps1 install | dev | test | check | e2e | preview`. Toujours finir une tâche par `.\bn.ps1 check` (et `.\bn.ps1 e2e` si l'interface change).
- Langues apprises : arabe, anglais, français, espagnol (packs dans `src/content/<langue>/`) ; interface parent en fr/ar/en.
- Dépendances : registre npm public (`registry.npmjs.org`) ; jamais d'URL de miroir privé ni de `.npmrc` commité.
- Versioning : GitHub, repository privé.
- Ne jamais commiter de secrets, .npmrc, node_modules/, dist/ ou fichiers temporaires.
- Ne pas effectuer de commit ou de push sans demande explicite.
- Composants de jeu : `key` explicite (jamais dans un objet étalé) ; réutiliser `ChoiceBoard` (QCM) et `SequenceBoard` (tuiles en ordre) ; pas d'animation `scale` en boucle (halo `glow`).
- Son : uniquement `AudioService.say()` ; clés audio `<langue>:<type>:<id>` ; consigne de manche avec `roundStart(index)` ; `caption: false` sur un segment déjà écrit à l'écran ou à cacher (dictée).
- Couleurs : uniquement via `src/styles/tokens.css` (charte BrightNest sobre : vert `#155f57` pour les actions, or `#e5a51b` en accent).
- Textes parent : `src/core/i18n.ts` en fr, ar et en.
- Tests : Vitest ; le test de curriculum vérifie que chaque activité de chaque langue × âge × parcours est jouable.
- Mots : `src/content/<langue>/words.json` est généré (`.\bn.ps1 build-words` depuis `tools/lexicon/`) ; mots sans image = jeux de lecture seulement ; jamais deux fois le même mot dans un jeu.
- Géographie : contenu dans `src/content/geo/` (cartes générées par `.\bn.ps1 build-maps`), jeux dans `src/games/geo/`, progression dans `progress[child].geo`.
