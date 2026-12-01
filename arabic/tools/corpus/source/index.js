import lexicon1 from './lexicon-1.js';
import lexicon2 from './lexicon-2.js';
import lexicon3 from './lexicon-3.js';
import lexicon4 from './lexicon-4.js';
import lexicon5 from './lexicon-5.js';
import lexicon6 from './lexicon-6.js';
import lexicon7 from './lexicon-7.js';
import lexicon8 from './lexicon-8.js';
import lexicon9 from './lexicon-9.js';
import sentences from './sentences.js';
import stories from './stories.js';

export default Object.freeze({
  lexicon: [lexicon1, lexicon2, lexicon3, lexicon4, lexicon5, lexicon6, lexicon7, lexicon8, lexicon9]
    .map((text, index) => ({ file: `tools/corpus/source/lexicon-${index + 1}.js`, text })),
  sentences,
  stories
});
