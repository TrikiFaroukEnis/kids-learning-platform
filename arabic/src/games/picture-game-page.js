import { PICTURE_WORDS } from '../media/picture-words.js';
import { renderPictogram } from '../media/pictograms.js';
import { buildPictureRounds, isCorrectChoice, pictureCategories, picturableWords } from './picture-game.js';

const CATEGORY_LABELS = Object.freeze({
  animal: 'الحيوانات', home: 'البيت', food: 'الطعام', family: 'الناس والعائلة', clothing: 'الملابس',
  nature: 'الطبيعة', transport: 'المواصلات', body: 'الجسم', number: 'الأعداد', color: 'الألوان',
  toy: 'الألعاب', school: 'المدرسة'
});
const ROUND_COUNT = 8;
const RETRY_MESSAGES = Object.freeze(['ليست هذه. حاول مرة أخرى.', 'ليست هذه أيضًا. جرّب خيارًا آخر.']);

const words = picturableWords(PICTURE_WORDS);

/**
 * Mounts the picture game inside the given document facade. The facade restricts every
 * lookup to the game's own subtree, so the same module runs standalone and embedded.
 */
export function startPictureGame(document) {
  const byId = id => document.getElementById(id);
  const game = { rounds: [], index: 0, score: 0, misses: 0, mode: 'picture-to-word' };

  function arabicVoice() {
    return globalThis.speechSynthesis?.getVoices().find(voice => voice.lang?.toLowerCase().startsWith('ar'));
  }

  function speak(text) {
    const status = byId('game-audio-status');
    const voice = arabicVoice();
    if (!voice) {
      status.textContent = 'لا يتوفر صوت عربي على هذا الجهاز؛ يمكن المتابعة بالقراءة.';
      return;
    }
    speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.voice = voice;
    utterance.lang = voice.lang;
    utterance.rate = 0.85;
    speechSynthesis.speak(utterance);
    status.textContent = 'صوت آلي تجريبي غير مراجع.';
  }

  function stopSpeaking() {
    globalThis.speechSynthesis?.cancel();
  }

  function isPictureToWord() {
    return game.mode === 'picture-to-word';
  }

  function wordLabel(word) {
    const span = document.createElement('span');
    span.lang = 'ar';
    span.dir = 'rtl';
    span.className = 'game-word';
    span.textContent = word.text;
    return span;
  }

  function renderStimulus(round) {
    byId('game-stimulus').replaceChildren(isPictureToWord()
      ? renderPictogram(document, round.target.pictogram, 'صورة') : wordLabel(round.target));
    byId('game-question').textContent = isPictureToWord()
      ? 'ما اسم هذه الصورة؟ اقرأ الكلمات واختر.' : 'اقرأ الكلمة، ثم اختر الصورة المناسبة.';
  }

  function pictureOptionContent(word, position) {
    const number = document.createElement('span');
    number.className = 'game-option-number';
    number.setAttribute('aria-hidden', 'true');
    number.textContent = String(position);
    return [number, renderPictogram(document, word.pictogram)];
  }

  function optionButton(round, word, position) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'game-option';
    button.dataset.wordId = word.id;
    if (isPictureToWord()) {
      button.append(wordLabel(word));
    } else {
      button.append(...pictureOptionContent(word, position));
      button.setAttribute('aria-label', `صورة ${position}`);
    }
    button.addEventListener('click', () => choose(round, word, button));
    return button;
  }

  function showProgress(completedRounds) {
    byId('game-progress').textContent = `الجولة ${game.index + 1} من ${game.rounds.length} — النقاط: ${game.score}`;
    const bar = byId('game-progress-bar');
    bar.max = game.rounds.length;
    bar.value = completedRounds;
  }

  function isLastRound() {
    return game.index === game.rounds.length - 1;
  }

  function renderRound() {
    const round = game.rounds[game.index];
    game.misses = 0;
    stopSpeaking();
    showProgress(game.index);
    byId('game-feedback').textContent = '';
    byId('game-feedback').dataset.status = '';
    byId('game-audio-status').textContent = '';
    byId('game-next').hidden = true;
    byId('game-next').textContent = isLastRound() ? 'عرض النتيجة' : 'الجولة التالية';
    byId('game-listen').hidden = true;
    renderStimulus(round);
    byId('game-options').replaceChildren(...round.options.map((word, index) => optionButton(round, word, index + 1)));
    byId('game-question').focus();
  }

  function choose(round, word, button) {
    if (button.getAttribute('aria-disabled') === 'true') return;
    if (isCorrectChoice(round, word)) acceptAnswer(round, button);
    else rejectAnswer(button);
  }

  function rejectAnswer(button) {
    const feedback = byId('game-feedback');
    game.misses += 1;
    button.setAttribute('aria-disabled', 'true');
    button.dataset.result = 'wrong';
    feedback.dataset.status = 'retry';
    // Alternating wording makes screen readers announce every retry, even two in a row.
    feedback.textContent = RETRY_MESSAGES[(game.misses - 1) % RETRY_MESSAGES.length];
  }

  function acceptAnswer(round, button) {
    const feedback = byId('game-feedback');
    if (game.misses === 0) game.score += 1;
    button.dataset.result = 'correct';
    byId('game-options').querySelectorAll('button').forEach(option => { option.disabled = true; });
    feedback.dataset.status = 'correct';
    feedback.replaceChildren('أحسنت! ', wordLabel(round.target));
    showProgress(game.index + 1);
    byId('game-listen').hidden = false;
    byId('game-next').hidden = false;
    byId('game-next').focus();
  }

  function finish() {
    stopSpeaking();
    byId('game-round').hidden = true;
    byId('game-summary').hidden = false;
    byId('game-summary-text').textContent = `أنهيت ${game.rounds.length} جولات، وأجبت من المحاولة الأولى في ${game.score} منها.`;
    byId('game-summary-title').focus();
  }

  function start() {
    game.mode = byId('game-mode').value;
    game.rounds = buildPictureRounds(words, { rounds: ROUND_COUNT, category: byId('game-category').value || undefined });
    game.index = 0;
    game.score = 0;
    if (!game.rounds.length) {
      byId('game-setup-status').textContent = 'لا توجد صور كافية لهذه المجموعة؛ اختر مجموعة أخرى.';
      return;
    }
    byId('game-setup-status').textContent = '';
    byId('game-setup').hidden = true;
    byId('game-summary').hidden = true;
    byId('game-round').hidden = false;
    renderRound();
  }

  function next() {
    game.index += 1;
    if (game.index >= game.rounds.length) finish();
    else renderRound();
  }

  function returnToSetup() {
    stopSpeaking();
    byId('game-round').hidden = true;
    byId('game-summary').hidden = true;
    byId('game-setup').hidden = false;
    byId('game-setup-status').textContent = 'عدت إلى اختيار طريقة اللعب.';
    byId('game-mode').focus();
  }

  function returnToSetupOnEscape(event) {
    if (event.key !== 'Escape' || event.defaultPrevented || !byId('game-setup').hidden) return;
    event.preventDefault();
    returnToSetup();
  }

  function populateCategories() {
    const select = byId('game-category');
    for (const category of pictureCategories(words)) {
      const option = document.createElement('option');
      option.value = category;
      option.textContent = CATEGORY_LABELS[category] || category;
      select.append(option);
    }
  }

  populateCategories();
  byId('game-word-count').textContent = `${words.length} كلمة مصوّرة من مسودة المحتوى.`;
  byId('game-start').addEventListener('click', start);
  byId('game-again').addEventListener('click', start);
  byId('game-settings').addEventListener('click', returnToSetup);
  byId('game-exit').addEventListener('click', returnToSetup);
  byId('game-next').addEventListener('click', next);
  byId('game-listen').addEventListener('click', () => {
    const { target } = game.rounds[game.index];
    speak(target.speech || target.text);
  });
  document.addEventListener('keydown', returnToSetupOnEscape);
}

if (typeof document !== 'undefined' && document.getElementById('game-setup') && !globalThis.__embeddedPictureGame) {
  startPictureGame(document);
}

