// Offline pictograms standing in for the corpus illustration briefs (no image files exist in V2).
// Only concrete, single-concept glosses are mapped so a picture never needs a label to be identified.

const WORD_PICTOGRAMS = Object.freeze({
  lion: '🦁', rabbit: '🐇', duck: '🦆', crocodile: '🐊', fox: '🦊', snake: '🐍', camel: '🐫', whale: '🐋',
  horse: '🐎', sheep: '🐑', chicken: '🐔', bear: '🐻', dolphin: '🐬', wolf: '🐺', fly: '🪰', giraffe: '🦒',
  fish: '🐟', turtle: '🐢', falcon: '🦅', frog: '🐸', peacock: '🦚', bird: '🐦', scorpion: '🦂',
  butterfly: '🦋', elephant: '🐘', cat: '🐈', tiger: '🐅', bee: '🐝', dove: '🕊️', cow: '🐄', owl: '🦉',
  mosquito: '🦟', donkey: '🫏', rooster: '🐓', worm: '🪱', squirrel: '🐿️', chick: '🐤', nest: '🪺',
  spider: '🕷️', crow: '🐦‍⬛', deer: '🦌', mouse: '🐁', monkey: '🐒', shark: '🦈', hedgehog: '🦔', dog: '🐕',
  ant: '🐜', eagle: '🦅', goose: '🪿', caterpillar: '🐛', kitten: '🐱', puppy: '🐶', rat: '🐀', ram: '🐏',
  goat: '🐐', feathers: '🪶', feather: '🪶',
  door: '🚪', crown: '👑', television: '📺', bell: '🔔', bag: '👜', ring: '💍', robot: '🤖', radio: '📻',
  clock: '🕰️', candle: '🕯️', box: '📦', soap: '🧼', drum: '🥁', envelope: '✉️', 
  pen: '🖊️', book: '📖', chair: '🪑', ball: '⚽', house: '🏠', key: '🔑', glasses: '👓', gift: '🎁',
  phone: '📱', paper: '📄', home: '🏡', fridge: '🧊', jar: '🫙', bathroom: '🛁', wall: '🧱', rope: '🪢',
  thread: '🧵', bucket: '🪣', stairs: '🪜', bottle: '🍼', bed: '🛏️', knife: '🔪', basket: '🧺',
  window: '🪟', fork: '🍴', plate: '🍽️', cup: '☕', lantern: '🏮', pot: '🍲', mug: '☕',
  sofa: '🛋️', couch: '🛋️', spoon: '🥄', mirror: '🪞', lamp: '💡', broom: '🧹', pillow: '🛌', bowl: '🥣',
  needle: '🪡', sponge: '🧽', bricks: '🧱', 'alarm clock': '⏰', candles: '🕯️', comb: '🪮',
  scale: '⚖️', sink: '🚰', jug: '🫖', brush: '🪥',
  rice: '🍚', pear: '🍐', watermelon: '🍉', 'orange fruit': '🍊', biscuit: '🍪', apple: '🍎', carrot: '🥕',
  cheese: '🧀', milk: '🥛', bread: '🍞', cucumber: '🥒', corn: '🌽', olive: '🫒', butter: '🧈', tea: '🍵',
  tomato: '🍅', grapes: '🍇', honey: '🍯', pepper: '🌶️', cake: '🎂', lemon: '🍋', banana: '🍌', eggs: '🥚',
  egg: '🥚', onion: '🧅', garlic: '🧄', soup: '🍲', lettuce: '🥬', peaches: '🍑',
  vegetables: '🥦', loaf: '🍞', salad: '🥗', chocolate: '🍫', juice: '🧃',
  coffee: '☕', cookies: '🍪', cherries: '🍒', meat: '🍖', water: '💧', salt: '🧂', pasta: '🍝',
  pumpkin: '🎃', sandwiches: '🥪', apples: '🍎', strawberries: '🍓', 'a carrot': '🥕', beans: '🫘',
  father: '👨', mother: '👩', girl: '👧', boy: '👦', grandfather: '👴', grandmother: '👵', baby: '👶',
  doctor: '🧑‍⚕️', 'doctor f': '👩‍⚕️', cook: '🧑‍🍳', baker: '🧑‍🍳', farmer: '🧑‍🌾', king: '🤴', queen: '👸',
  princess: '👸', policeman: '👮', teacher: '🧑‍🏫', 'teacher f': '👩‍🏫',
  family: '👪', child: '🧒', man: '👨', woman: '👩', 'old man': '👴', scientist: '🧑‍🔬', painter: '🧑‍🎨', pilot: '🧑‍✈️',
  dress: '👗', hat: '👒', scarf: '🧣', skirt: '👗', sock: '🧦', shoe: '👟', trousers: '👖', cap: '🧢',
  shirt: '👕', glove: '🧤', coat: '🧥', bracelet: '📿', clothes: '👚', button: '🔘',
  snow: '❄️', flower: '🌼', sun: '☀️', tree: '🌳', fog: '🌫️', cloud: '☁️', moon: '🌙', rain: '🌧️',
  star: '⭐', rose: '🌹', pearl: '🦪', sea: '🌊', lightning: '⚡', mountain: '⛰️', island: '🏝️',
  stone: '🪨', wood: '🪵', smoke: '💨', wind: '🌬️', sky: '🌌', beach: '🏖️', rock: '🪨', desert: '🏜️',
  forest: '🌲', branch: '🌿', cave: '🕳️', planet: '🪐', flame: '🔥', wave: '🌊', river: '🏞️', fire: '🔥',
  'palm tree': '🌴', plant: '🪴', leaf: '🍃', crescent: '🌙', flowers: '💐', hurricane: '🌀',
  'olive tree': '🌳', seed: '🌱', seedling: '🌱', grass: '🌱', shells: '🐚', stars: '✨', 'full moon': '🌕',
  roses: '🌹', lily: '🪷',
  bicycle: '🚲', ship: '🚢', rocket: '🚀', airplane: '✈️', helicopter: '🚁', yacht: '🛥️', bus: '🚌',
  boat: '⛵', car: '🚗', rowboat: '🚣', train: '🚆', tire: '🛞', ambulance: '🚑', truck: '🚚', cart: '🛒',
  wheel: '🛞', sled: '🛷', tunnel: '🚇', fuel: '⛽', sail: '⛵', 'steering wheel': '🛞',
  tooth: '🦷', tongue: '👅', face: '🙂', hand: '✋', leg: '🦵', foot: '🦶', eye: '👁️', mouth: '👄',
  nose: '👃', ear: '👂', heart: '❤️', brain: '🧠', bone: '🦴', lung: '🫁', teeth: '🦷', finger: '☝️',
  thumb: '👍', eyes: '👀', ears: '👂', hair: '💇', lip: '👄', arm: '💪', skeleton: '💀',
  balloon: '🎈', doll: '🪆', toys: '🧸', toy: '🧸', swing: '🛝', dolls: '🪆', clay: '🏺',
  map: '🗺️', notebook: '📓', circle: '⭕', picture: '🖼️', chalk: '🖍️', flag: '🚩',
  dictionary: '📚', school: '🏫', desk: '🪑', library: '📚', ruler: '📏', scissors: '✂️',
  pens: '🖊️', prize: '🏆', triangle: '🔺', books: '📚', drawing: '🎨', painting: '🖼️', glue: '🧴',
  story: '📖', copybook: '📒', 'letter message': '✉️', colors: '🎨', reward: '🏅', exam: '📝'
});

const COLOR_SWATCHES = Object.freeze({
  red: '#d62828', blue: '#1d4ed8', green: '#2f9e44', yellow: '#f6c90e', 'orange color': '#f77f00',
  purple: '#7b2cbf', pink: '#f472b6', brown: '#7f4f24', black: '#111111', white: '#ffffff', grey: '#8d99ae',
  golden: '#d4a017'
});

const NUMBER_VALUES = Object.freeze({
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10
});

const SCENE_KEYWORDS = Object.freeze({
  sami: '🧒', layla: '👧', huda: '👧', yusuf: '👦', ali: '👦', maryam: '👧', khalid: '👦', salma: '👧',
  omar: '👦', zaid: '👦', grandpa: '👴', grandma: '👵', grandmother: '👵', baby: '👶', sister: '👧',
  boy: '👦', baker: '🧑‍🍳', neighbor: '🧑', friend: '🧑‍🤝‍🧑', class: '🏫', school: '🏫',
  ball: '⚽', cat: '🐈', farm: '🚜', flowers: '💐', bird: '🐦', rainy: '🌧️', rain: '🌧️', zoo: '🦁',
  draws: '🖍️', drawing: '🖍️', fish: '🐟', bread: '🍞', key: '🔑', snowman: '⛄', beach: '🏖️',
  gift: '🎁', turtle: '🐢', rabbit: '🐇', bee: '🐝', plant: '🪴', plants: '🪴', chick: '🐤', party: '🎉',
  library: '📚', car: '🚗', tales: '📖', bike: '🚲', wind: '🌬️', picnic: '🧺', puppy: '🐶', moon: '🌙',
  night: '🌙', market: '🛒', sick: '🤒', room: '🛏️', camel: '🐫', desert: '🏜️', fruit: '🍎', salad: '🥗',
  train: '🚆', teeth: '🪥', butterfly: '🦋', garden: '🌷', morning: '🌅', spring: '🌸', ant: '🐜',
  boat: '⛵', autumn: '🍂', leaves: '🍂', shoes: '👟', owl: '🦉', polite: '🙂', river: '🏞️', sky: '✨',
  dog: '🐕', sun: '☀️', apple: '🍎', balloon: '🎈', basin: '🪣', lunch: '🍽️', frog: '🐸', horse: '🐎',
  milk: '🥛', star: '⭐', letter: '✉️', tree: '🌳', hungry: '🍽️', sleeps: '💤', runs: '🏃', clean: '🧽',
  washing: '🫧', lost: '🔍', new: '✨', kind: '🤝', helps: '🤝', little: '', strong: '💪', hot: '🔥',
  busy: '', the: '', my: '', red: '', up: '⬆️', snack: '🍪', trip: '🗺️', fishing: '🎣'
});

/**
 * @param {string} gloss English gloss from an illustration brief or picture word.
 * @returns {{ kind: 'emoji', symbol: string } | { kind: 'color', color: string }
 *   | { kind: 'count', count: number } | undefined}
 */
export function pictogramFor(gloss) {
  const key = String(gloss || '').trim().toLowerCase();
  if (WORD_PICTOGRAMS[key]) return { kind: 'emoji', symbol: WORD_PICTOGRAMS[key] };
  if (COLOR_SWATCHES[key]) return { kind: 'color', color: COLOR_SWATCHES[key] };
  if (NUMBER_VALUES[key]) return { kind: 'count', count: NUMBER_VALUES[key] };
  return undefined;
}

/** @returns {string[]} up to three emoji composing a story scene from a slug such as "sami-ball". */
export function sceneFor(slug) {
  const symbols = String(slug || '').toLowerCase().split(/[^a-z]+/u)
    .map(word => SCENE_KEYWORDS[word]).filter(Boolean);
  const unique = [...new Set(symbols)].slice(0, 3);
  return unique.length ? unique : ['📖'];
}

/** Stable key used to make sure two picture options never look the same. */
export function pictogramKey(pictogram) {
  if (pictogram.kind === 'emoji') return `emoji:${pictogram.symbol}`;
  if (pictogram.kind === 'color') return `color:${pictogram.color}`;
  return `count:${pictogram.count}`;
}

/** Renders a pictogram: a named image when a label is given, otherwise decoration hidden from assistive tech. */
export function renderPictogram(document, pictogram, label) {
  const figure = document.createElement('span');
  figure.className = `pictogram pictogram-${pictogram.kind}`;
  if (label) {
    figure.setAttribute('role', 'img');
    figure.setAttribute('aria-label', label);
  } else {
    figure.setAttribute('aria-hidden', 'true');
  }
  if (pictogram.kind === 'emoji') {
    figure.textContent = pictogram.symbol;
  } else if (pictogram.kind === 'color') {
    figure.style.backgroundColor = pictogram.color;
  } else {
    for (let index = 0; index < pictogram.count; index++) {
      const dot = document.createElement('span');
      dot.className = 'pictogram-dot';
      figure.append(dot);
    }
  }
  return figure;
}
