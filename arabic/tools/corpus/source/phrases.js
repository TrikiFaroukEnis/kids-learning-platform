// Controlled phrase templates for connected reading (level 10). Every slot names an exact lexicon slug.
export const PLACE_NOUNS = ['home', 'garden', 'school', 'market', 'room', 'kitchen', 'class', 'sea', 'river', 'field',
  'forest', 'library', 'street', 'car', 'box', 'bag', 'sack', 'can', 'village', 'farm', 'tent', 'cave', 'pot',
  'basket', 'pocket', 'nest', 'cupboard', 'drawer', 'pond', 'house'];

export const I_AM_ADJECTIVES = ['happy', 'hungry', 'active', 'glad', 'sorry', 'thirsty-now', 'tired', 'afraid', 'safe'];

export const WE_VERB_OBJECT = [
  ['we-ate', 'apple'], ['we-drank', 'milk'], ['we-drew', 'tree'], ['we-read', 'story'], ['we-saw', 'tomcat'],
  ['we-planted', 'rose'], ['we-wrote', 'letter-message'], ['we-made', 'cake'], ['we-found', 'key'],
  ['we-collected', 'feather'], ['we-ate', 'banana'], ['we-drank', 'juice'], ['we-drew', 'star'], ['we-saw', 'rabbit'],
  ['we-planted', 'palm-tree'], ['we-read', 'book'], ['we-made', 'doll'], ['we-found', 'ball']
];

export const ADJECTIVE_FEMININE = Object.freeze({
  big: 'big-f', small: 'small-f', beautiful: 'beautiful-f', clean: 'clean-f', tall: 'tall-f', short: 'short-f',
  nice: 'nice-f', happy: 'happy-f', new: 'new-f', old: 'old-f', delicious: 'delicious-f', cold: 'cold-f',
  hot: 'hot-f', sweet: 'sweet-f', fast: 'fast-f', strong: 'strong-f', heavy: 'heavy-f', light: 'light-f',
  spacious: 'spacious-f', kind: 'kind-f', calm: 'calm-f', clever: 'clever-f', active: 'active-f', glad: 'glad-f',
  hungry: 'hungry-f'
});

export const NOUN_ADJECTIVE = [
  ['home', 'big'], ['pen', 'new'], ['book', 'old'], ['tree', 'tall'], ['flower', 'beautiful'], ['tomcat', 'small'],
  ['girl', 'happy'], ['boy', 'active'], ['bread', 'hot'], ['milk', 'cold'], ['juice', 'sweet'], ['apple', 'delicious'],
  ['horse', 'fast'], ['camel', 'strong'], ['bag', 'heavy'], ['feather', 'light'], ['room', 'clean'], ['garden', 'spacious'],
  ['teacher-f', 'kind'], ['sea', 'calm'], ['pupil', 'clever'], ['car', 'fast'], ['shirt', 'new'], ['chair', 'small'],
  ['ball', 'big'], ['dress', 'beautiful'], ['cake', 'delicious'], ['street', 'short'], ['mountain', 'tall'],
  ['rabbit', 'small'], ['school', 'big'], ['star', 'beautiful'], ['friend', 'nice'], ['tea', 'hot'], ['water', 'cold'],
  ['soup', 'hot'], ['grandmother', 'kind'], ['doll', 'new'], ['window', 'big'], ['cat', 'nice'], ['moon', 'beautiful'],
  ['bed', 'old'], ['lamp', 'small'], ['ship', 'big'], ['bicycle', 'new'], ['elephant', 'heavy']
];

export const VERB_OBJECT = [
  ['ate', 'apple'], ['drank', 'milk'], ['drew', 'tree'], ['read', 'story'], ['wrote', 'letter-message'], ['wore', 'shirt'],
  ['rode', 'bicycle'], ['carried', 'bag'], ['opened', 'door'], ['planted', 'rose'], ['took', 'pen'], ['bought', 'bread'],
  ['washed', 'plate'], ['found', 'key'], ['cooked', 'soup'], ['ate-f', 'banana'], ['drank-f', 'juice'],
  ['drew-f', 'flower'], ['read-f', 'book'], ['wore-f', 'dress'], ['carried-f', 'basket'], ['opened-f', 'window'],
  ['planted-f', 'palm-tree'], ['found-f', 'feather']
];

export const PREPOSITION_PLACES = Object.freeze({
  in: ['home', 'garden', 'school', 'market', 'room', 'kitchen', 'class', 'sea', 'field', 'forest', 'library', 'street',
    'box', 'bag', 'village', 'farm', 'tent', 'cave', 'nest', 'pond', 'car', 'basket'],
  to: ['school', 'market', 'garden', 'home', 'sea', 'library', 'farm', 'village', 'airport', 'playground', 'river',
    'forest', 'kitchen', 'room', 'island'],
  on: ['table', 'chair', 'bed', 'shelf', 'tree', 'sofa', 'wall', 'desk', 'plate', 'branch'],
  from: ['school', 'market', 'garden', 'sea', 'library', 'farm', 'village', 'field', 'forest', 'kitchen']
});

export const PREPOSITION_TEXT = Object.freeze({ in: 'فِي', to: 'إِلَى', on: 'عَلَى', from: 'مِنَ' });

export const IDAFA = [
  ['door', 'home'], ['pen', 'teacher'], ['bag', 'pupil'], ['window', 'room'], ['garden', 'school'], ['book', 'girl'],
  ['ball', 'boy'], ['nest', 'bird'], ['color', 'flower'], ['water', 'sea'], ['tail', 'horse'], ['door', 'car'],
  ['key', 'house'], ['light-ray', 'moon'], ['sound', 'rain'], ['leaf', 'tree'], ['notebook', 'pupil-f'],
  ['picture', 'family'], ['shelf', 'library'], ['table', 'kitchen']
];

export const DEFINITE_NOUN_ADJECTIVE = [
  ['home', 'big'], ['pen', 'new'], ['tree', 'tall'], ['flower', 'beautiful'], ['tomcat', 'small'], ['girl', 'happy'],
  ['boy', 'active'], ['bread', 'hot'], ['milk', 'cold'], ['horse', 'fast'], ['bag', 'heavy'], ['room', 'clean'],
  ['garden', 'spacious'], ['sea', 'calm'], ['pupil', 'clever'], ['car', 'fast'], ['dress', 'beautiful'],
  ['street', 'short'], ['mountain', 'tall'], ['teacher-f', 'kind']
];

export const PREPOSITION_NOUN_ADJECTIVE = [
  ['in', 'home', 'big'], ['on', 'table', 'small'], ['to', 'garden', 'beautiful'], ['in', 'room', 'clean'],
  ['from', 'market', 'big'], ['on', 'chair', 'new'], ['in', 'school', 'new'], ['to', 'sea', 'calm'],
  ['in', 'garden', 'spacious'], ['on', 'bed', 'old'], ['in', 'bag', 'heavy'], ['to', 'village', 'small'],
  ['from', 'forest', 'big'], ['in', 'class', 'clean'], ['on', 'tree', 'tall'], ['in', 'kitchen', 'small'],
  ['to', 'library', 'new'], ['from', 'farm', 'big'], ['in', 'box', 'small'], ['on', 'shelf', 'tall'],
  ['in', 'forest', 'big'], ['on', 'sofa', 'new'], ['to', 'market', 'big'], ['from', 'garden', 'beautiful'],
  ['in', 'street', 'short'], ['on', 'desk', 'clean'], ['to', 'school', 'big'], ['in', 'tent', 'small'],
  ['from', 'sea', 'calm'], ['on', 'plate', 'big'], ['in', 'village', 'beautiful'], ['to', 'river', 'big'],
  ['in', 'car', 'new'], ['on', 'table', 'big'], ['from', 'kitchen', 'clean']
];

export const DEMONSTRATIVE_NOUN_ADJECTIVE = [
  ['pen', 'new'], ['flower', 'beautiful'], ['home', 'big'], ['apple', 'delicious'], ['tomcat', 'small'],
  ['car', 'fast'], ['tree', 'tall'], ['book', 'old'], ['girl', 'happy'], ['ball', 'big'], ['dress', 'new'],
  ['bag', 'heavy'], ['room', 'clean'], ['juice', 'cold'], ['cake', 'sweet'], ['bird', 'small'],
  ['star', 'beautiful'], ['friend', 'kind'], ['horse', 'strong'], ['doll', 'beautiful'], ['chair', 'old'],
  ['soup', 'hot'], ['bicycle', 'new'], ['garden', 'spacious'], ['teacher-f', 'kind']
];
