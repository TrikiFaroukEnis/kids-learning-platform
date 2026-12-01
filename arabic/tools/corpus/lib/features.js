import { LETTER_BY_ID } from './arabic.js';
import { ADVANCED_FORMS, CONNECTED_SKILLS } from './curriculum.js';

const FIXED_REQUIREMENTS = Object.freeze({
  'vowel-a': 'ar.vowel.fatha-kasra',
  'vowel-i': 'ar.vowel.fatha-kasra',
  'vowel-u': 'ar.vowel.fatha-damma',
  'long-a': 'ar.long.alif',
  'long-u': 'ar.long.waw',
  'long-i': 'ar.long.ya',
  sukun: 'ar.sukun.closed',
  diphthong: 'ar.sukun.diphthong',
  shadda: 'ar.shadda.decode',
  'dagger-alif': 'ar.connected.pause-vs-connected'
});

const FORM_REQUIREMENTS = Object.fromEntries(ADVANCED_FORMS.map(([name, feature]) => [feature, `ar.form.${name}`]));
const CONNECTED_REQUIREMENTS = Object.fromEntries(CONNECTED_SKILLS.map(([name, feature]) => [feature, `ar.connected.${name}`]));

/** Skills a reader must already have to decode text carrying these features. */
export function requiredSkillsFor(features) {
  const required = new Set();
  for (const feature of features) {
    if (feature.startsWith('letter:')) {
      const letter = LETTER_BY_ID.get(feature.slice('letter:'.length));
      if (letter?.role === 'base' && letter.ipa) required.add(`ar.sound.${letter.id}`);
      continue;
    }
    const skill = FIXED_REQUIREMENTS[feature] || FORM_REQUIREMENTS[feature] || CONNECTED_REQUIREMENTS[feature];
    if (skill) required.add(skill);
  }
  return required;
}

export function maxLevel(skillIds, skillsById) {
  let level = 0;
  for (const id of skillIds) level = Math.max(level, skillsById.get(id).level);
  return level;
}

/** True when every required skill is the target or one of its prerequisites. */
export function isDecodableFor(requiredSkills, skillId, closure) {
  for (const required of requiredSkills) {
    if (required !== skillId && !closure.has(required)) return false;
  }
  return true;
}
