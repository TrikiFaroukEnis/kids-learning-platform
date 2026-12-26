import { loadWords, type StoredWord, type LanguagePack, type Word } from '../types';
import graphemes from './graphemes.json';
import letters from './letters.json';
import sightWords from './sight-words.json';
import words from './words.json';

export const englishPack: LanguagePack = {
  code: 'en',
  dir: 'ltr',
  speechLang: 'en',
  words: loadWords(words as StoredWord[]),
  letters,
  syllables: [],
  graphemes,
  sightWords,
  extraKeys: [],
  phrases: {
    find: 'Where is the {x}?',
    findLetter: 'Find the letter {x}!',
    findSound: 'Find the sound {x}!',
    findWord: 'Find the word {x}!',
    write: 'Write the word {x}',
    completeDialogue: 'Choose the missing word',
    meaning: 'What does {x} mean?',
    whichWord: 'Which word goes with the picture?',
    firstLetter: 'Which letter does {x} start with?',
    spell: 'Spell the word {x}',
    dictation: 'Listen and choose: {x}',
    memory: 'Find the pairs!',
    discover: 'This is the letter {x}',
    discoverSound: 'This is the sound {x}',
    whichPicture: 'Which picture goes with the sentence?',
    orderWords: 'Put the words in order',
    listenStory: 'Listen to the story',
    readStory: 'Read the story',
    thisIs: 'This is the {x}',
    praise: ['Great job!', 'Well done!', 'Super!', 'You did it!'],
    retry: 'Try again!',
    lessonDone: 'Fantastic! You are a star!',
    timeUp: 'Playtime is over for today. See you tomorrow!',
    hello: 'Hello {x}!',
    chooseLesson: 'Choose a lesson',
    locked: 'Finish the lesson before first'
  },
  firstLetterOf(word: Word) {
    const first = word.text[0]?.toLowerCase();
    return letters.find(letter => letter.char === first)?.id;
  },
  spellingOf(word: Word) {
    return [...word.text.toLowerCase()];
  },
  displayText(word: Word) {
    return word.text;
  }
};
