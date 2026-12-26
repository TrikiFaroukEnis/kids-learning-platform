// Builds src/content/<lang>/words.json for the four languages (and the Arabic frequent words)
// from the shared concepts and their translations.
//   node tools/build-words.mjs
// Inputs (tools/lexicon/):
//   concepts.json        1756 concepts from the V2 Arabic lexicon (node tools/extract-concepts.mjs)
//   en.json fr.json es.json   concept id → word in that language, or null (to review by teachers)
//   pictures.json        concept id → OpenMoji emoji for concepts without a V2 picture
// A picture is never shared by two words; words without a picture are used in reading games only.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const read = path => JSON.parse(readFileSync(new URL(path, root), 'utf8'));

const HARAKAT = /[\u064B-\u0652\u0670]/g;
const strip = text => text.normalize('NFC').replace(HARAKAT, '');

const LEVELS = {
  ar(text) {
    const letters = [...strip(text)].length;
    const hard = /\u0651/.test(text) || strip(text).startsWith('ال');
    if (letters <= 3 && !hard) return 1;
    return letters <= 4 ? 2 : 3;
  },
  en(text) {
    if (text.includes(' ')) return 3;
    if (text.length <= 3) return 1;
    return text.length <= 5 ? 2 : 3;
  },
  fr(text) {
    const stem = STEMS.fr(text);
    if (/[\s-]/.test(stem) || ['cerf', 'os', 'six', 'dix', 'huit', 'sept', 'neuf', 'oignon', 'herbe'].includes(stem)) return 3;
    const complex = stem.match(/(eau|ain|ein|ou|on|om|an|am|en|em|in|im|un|oi|au|eu|œu|œ|ai|ei|ch|gn|ph|qu|gu|ill|ç|[èêëîïôûù])/g)?.length ?? 0;
    const difficulty = complex + (/([^aeiouyéèlrfc]|e[rsz]|es|ent)$/.test(stem) ? 1 : 0) + (/([bcdfglmnprst])\1/.test(stem) ? 1 : 0);
    if (difficulty === 0 && stem.length <= 6) return 1;
    return difficulty <= 1 && stem.length <= 7 ? 2 : 3;
  },
  es(text) {
    const stem = STEMS.es(text);
    if (/[\s-]/.test(stem)) return 3;
    const difficulty = (stem.match(/(ch|ll|rr|qu|gu|gü|c[ei]|g[ei]|h|[áéíóúü]|[kwxy])/g)?.length ?? 0)
      + (stem.match(/([bcdfgpt][lr])/g)?.length ?? 0);
    if (difficulty === 0 && stem.length <= 6) return 1;
    return difficulty <= 1 && stem.length <= 7 ? 2 : 3;
  }
};

const STEMS = {
  fr: text => text.replace(/^(le |la |les |l'|l’)/, ''),
  es: text => text.replace(/^(el |la |los |las )/, '')
};

const pictureKey = picture => picture.emoji ? `e:${picture.emoji.replace(/\uFE0F/g, '')}`
  : picture.color ? `c:${picture.color}` : `n:${picture.count}`;

function main() {
  const concepts = read('tools/lexicon/concepts.json');
  const extraPictures = existsSync(new URL('tools/lexicon/pictures.json', root)) ? read('tools/lexicon/pictures.json') : {};
  const translations = { en: read('tools/lexicon/en.json'), fr: read('tools/lexicon/fr.json'), es: read('tools/lexicon/es.json') };

  // Pictures: the 261 original words first, then other V2 pictures, then the new ones;
  // a picture already taken leaves the word without picture.
  const core = new Set(read('tools/lexicon/core-ids.json'));
  const pictures = new Map();
  const taken = new Set();
  const priority = concept => core.has(concept.id) ? 0 : concept.picture ? 1 : 2;
  for (const concept of [...concepts].sort((left, right) => priority(left) - priority(right))) {
    const picture = concept.picture ?? (extraPictures[concept.id] ? { emoji: extraPictures[concept.id] } : undefined);
    if (!picture || taken.has(pictureKey(picture))) continue;
    taken.add(pictureKey(picture));
    pictures.set(concept.id, picture);
  }

  const words = concepts.filter(concept => concept.pos !== 'fn');
  const byPriority = [...words].sort((left, right) => priority(left) - priority(right));
  const output = { ar: [], en: [], fr: [], es: [] };
  for (const lang of Object.keys(output)) {
    // Two words never share a text: the original words keep theirs.
    const texts = new Map();
    for (const concept of byPriority) {
      const raw = lang === 'ar' ? concept.ar : translations[lang][concept.id];
      const text = raw?.normalize('NFC').trim();
      const key = lang === 'ar' ? text : text?.toLowerCase();
      if (text && !texts.has(key)) texts.set(key, concept.id);
    }
    const chosen = new Set(texts.values());
    for (const concept of words) {
      if (!chosen.has(concept.id)) continue;
      const text = (lang === 'ar' ? concept.ar : translations[lang][concept.id]).normalize('NFC').trim();
      const stem = STEMS[lang]?.(text);
      const speech = lang === 'ar' ? concept.arSpeech : undefined;
      output[lang].push({
        id: concept.id, category: concept.category, pos: concept.pos, ...pictures.get(concept.id),
        text, ...(stem && stem !== text ? { stem } : {}), ...(speech ? { speech } : {}), level: LEVELS[lang](text)
      });
    }
  }
  for (const [lang, list] of Object.entries(output)) {
    writeFileSync(new URL(`src/content/${lang}/words.json`, root), `[\n${list.map(word => ` ${JSON.stringify(word)}`).join(',\n')}\n]\n`);
  }

  // Arabic frequent words (« الكلمات الشائعة ») = the function words of the lexicon.
  const speeches = new Set();
  const sight = concepts.filter(concept => concept.pos === 'fn').filter(concept => {
    const fresh = !speeches.has(concept.arPlain);
    speeches.add(concept.arPlain);
    return fresh;
  }).map(concept => ({ id: concept.id, text: concept.ar, speech: concept.arSpeech ?? concept.ar }));
  writeFileSync(new URL('src/content/ar/sight-words.json', root), `[\n${sight.map(word => ` ${JSON.stringify(word)}`).join(',\n')}\n]\n`);

  const pictured = list => list.filter(word => word.emoji || word.color || word.count).length;
  for (const [lang, list] of Object.entries(output)) console.log(`${lang}: ${list.length} words (${pictured(list)} with a picture)`);
  console.log(`ar: ${sight.length} frequent words`);
}

main();
