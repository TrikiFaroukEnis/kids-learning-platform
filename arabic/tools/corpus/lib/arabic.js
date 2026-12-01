export const MARK = Object.freeze({
  FATHATAN: '\u064B', DAMMATAN: '\u064C', KASRATAN: '\u064D', FATHA: '\u064E', DAMMA: '\u064F',
  KASRA: '\u0650', SHADDA: '\u0651', SUKUN: '\u0652', DAGGER_ALIF: '\u0670'
});

export const VOWEL_BY_MARK = Object.freeze({
  [MARK.FATHA]: 'a', [MARK.KASRA]: 'i', [MARK.DAMMA]: 'u'
});
export const TANWIN_BY_MARK = Object.freeze({
  [MARK.FATHATAN]: 'a', [MARK.KASRATAN]: 'i', [MARK.DAMMATAN]: 'u'
});
export const VOWEL_MARK = Object.freeze({ a: MARK.FATHA, i: MARK.KASRA, u: MARK.DAMMA });

const letter = (char, id, ipa, joining, sun, nameCitation, nameGenitive, role = 'base') =>
  Object.freeze({ char, id, ipa, joining, sun, nameCitation, nameGenitive, role });

export const BASE_LETTERS = Object.freeze([
  letter('ا', 'alif', null, 'right', false, 'أَلِفٌ', 'الْأَلِفِ'),
  letter('ب', 'ba', 'b', 'dual', false, 'بَاءٌ', 'الْبَاءِ'),
  letter('ت', 'ta', 't', 'dual', true, 'تَاءٌ', 'التَّاءِ'),
  letter('ث', 'tha', 'θ', 'dual', true, 'ثَاءٌ', 'الثَّاءِ'),
  letter('ج', 'jim', 'd͡ʒ', 'dual', false, 'جِيمٌ', 'الْجِيمِ'),
  letter('ح', 'hha', 'ħ', 'dual', false, 'حَاءٌ', 'الْحَاءِ'),
  letter('خ', 'kha', 'x', 'dual', false, 'خَاءٌ', 'الْخَاءِ'),
  letter('د', 'dal', 'd', 'right', true, 'دَالٌ', 'الدَّالِ'),
  letter('ذ', 'dhal', 'ð', 'right', true, 'ذَالٌ', 'الذَّالِ'),
  letter('ر', 'ra', 'r', 'right', true, 'رَاءٌ', 'الرَّاءِ'),
  letter('ز', 'zay', 'z', 'right', true, 'زَايٌ', 'الزَّايِ'),
  letter('س', 'sin', 's', 'dual', true, 'سِينٌ', 'السِّينِ'),
  letter('ش', 'shin', 'ʃ', 'dual', true, 'شِينٌ', 'الشِّينِ'),
  letter('ص', 'sad', 'sˤ', 'dual', true, 'صَادٌ', 'الصَّادِ'),
  letter('ض', 'dad', 'dˤ', 'dual', true, 'ضَادٌ', 'الضَّادِ'),
  letter('ط', 'tta', 'tˤ', 'dual', true, 'طَاءٌ', 'الطَّاءِ'),
  letter('ظ', 'zza', 'ðˤ', 'dual', true, 'ظَاءٌ', 'الظَّاءِ'),
  letter('ع', 'ayn', 'ʕ', 'dual', false, 'عَيْنٌ', 'الْعَيْنِ'),
  letter('غ', 'ghayn', 'ɣ', 'dual', false, 'غَيْنٌ', 'الْغَيْنِ'),
  letter('ف', 'fa', 'f', 'dual', false, 'فَاءٌ', 'الْفَاءِ'),
  letter('ق', 'qaf', 'q', 'dual', false, 'قَافٌ', 'الْقَافِ'),
  letter('ك', 'kaf', 'k', 'dual', false, 'كَافٌ', 'الْكَافِ'),
  letter('ل', 'lam', 'l', 'dual', true, 'لَامٌ', 'اللَّامِ'),
  letter('م', 'mim', 'm', 'dual', false, 'مِيمٌ', 'الْمِيمِ'),
  letter('ن', 'nun', 'n', 'dual', true, 'نُونٌ', 'النُّونِ'),
  letter('ه', 'ha', 'h', 'dual', false, 'هَاءٌ', 'الْهَاءِ'),
  letter('و', 'waw', 'w', 'right', false, 'وَاوٌ', 'الْوَاوِ'),
  letter('ي', 'ya', 'j', 'dual', false, 'يَاءٌ', 'الْيَاءِ')
]);

export const SPECIAL_FORMS = Object.freeze([
  letter('ء', 'hamza', 'ʔ', 'none', false, 'هَمْزَةٌ', 'الْهَمْزَةِ', 'hamza-standalone'),
  letter('أ', 'hamza-alif-above', 'ʔ', 'right', false, 'هَمْزَةٌ فَوْقَ الْأَلِفِ', 'الْهَمْزَةِ فَوْقَ الْأَلِفِ', 'hamza-alif-above'),
  letter('إ', 'hamza-alif-below', 'ʔ', 'right', false, 'هَمْزَةٌ تَحْتَ الْأَلِفِ', 'الْهَمْزَةِ تَحْتَ الْأَلِفِ', 'hamza-alif-below'),
  letter('آ', 'alif-madda', 'ʔ', 'right', false, 'أَلِفٌ مَمْدُودَةٌ', 'الْأَلِفِ الْمَمْدُودَةِ', 'alif-madda'),
  letter('ؤ', 'hamza-waw', 'ʔ', 'right', false, 'هَمْزَةٌ عَلَى وَاوٍ', 'الْهَمْزَةِ عَلَى الْوَاوِ', 'hamza-waw'),
  letter('ئ', 'hamza-ya', 'ʔ', 'dual', false, 'هَمْزَةٌ عَلَى نَبْرَةٍ', 'الْهَمْزَةِ عَلَى النَّبْرَةِ', 'hamza-ya'),
  letter('ة', 'ta-marbuta', 't', 'right', false, 'تَاءٌ مَرْبُوطَةٌ', 'التَّاءِ الْمَرْبُوطَةِ', 'ta-marbuta'),
  letter('ى', 'alif-maqsura', null, 'right', false, 'أَلِفٌ مَقْصُورَةٌ', 'الْأَلِفِ الْمَقْصُورَةِ', 'alif-maqsura')
]);

export const ALL_LETTERS = Object.freeze([...BASE_LETTERS, ...SPECIAL_FORMS]);
export const LETTER_BY_CHAR = new Map(ALL_LETTERS.map(entry => [entry.char, entry]));
export const LETTER_BY_ID = new Map(ALL_LETTERS.map(entry => [entry.id, entry]));
export const CONSONANTS = Object.freeze(BASE_LETTERS.filter(entry => entry.ipa));
export const PROCLITICS = Object.freeze(['و', 'ف', 'ب', 'ك', 'ل']);

/** Letters a beginner may confuse by shape or by sound; never offered together as distractors. */
export const CONFUSABLE_GROUPS = Object.freeze([
  ['ب', 'ت', 'ث', 'ن', 'ي'], ['ج', 'ح', 'خ'], ['د', 'ذ'], ['ر', 'ز'], ['س', 'ش'], ['ص', 'ض'],
  ['ط', 'ظ'], ['ع', 'غ'], ['ف', 'ق'], ['س', 'ص', 'ث'], ['ت', 'ط'], ['د', 'ض'], ['ذ', 'ظ', 'ز'],
  ['ك', 'ق'], ['ه', 'ح'], ['ح', 'خ'], ['ع', 'ح'], ['ه', 'ة']
]);

export function areConfusable(first, second) {
  return first === second || CONFUSABLE_GROUPS.some(group => group.includes(first) && group.includes(second));
}

export const PUNCTUATION = /[.،؛؟!:«»"]/gu;
