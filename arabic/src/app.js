import { createActivityRunner } from './activity/runner.js';
import { contextForContent, createPronunciationService } from './audio/pronunciation.js';
import { createContentCatalog } from './content/catalog.js';
import { corpusPracticeAudioPrompt, createCorpusPools, loadCorpusPreview } from './content/corpus-preview.js';
import { verifyRelease } from './content/release.js';
import { FoundationError } from './core/result.js';
import { isId, isIdArray, isRef } from './core/validation.js';
import { createCurriculumRegistry } from './curriculum/registry.js';
import { summarizeFamilyProgress } from './family/insights.js';
import { expectedPrintTarget, isIllustratedPrint, printTargetLabel, renderPrintExample } from './media/print-illustration.js';
import { arabicPack } from './language/arabic/arabic-pack.js';
import { createLanguageRegistry } from './language/registry.js';
import { isSupportedMasteryEngineVersion } from './mastery/mastery.js';
import { renderReader } from './reading/reader.js';
import { recommendActivities } from './recommendation/recommendations.js';
import { REVIEW_RULE_VERSION } from './review/scheduling.js';
import { exportProfile, restoreProfile } from './storage/backup.js';
import { openDatabase } from './storage/database.js';
import { installCorpusPreview } from './storage/corpus-preview.js';
import { createRepositories } from './storage/repositories.js';
import { installRelease } from './storage/release.js';

const byId = id => document.getElementById(id);
const requestedMode = new URLSearchParams(location.search).get('preview');
// The plain URL uses the local corpus while the published release is still empty; ?preview=release forces it off.
let unreviewedPreview = requestedMode === 'corpus';
// V2 lets families explore any skill freely; learning-path obligations return in V4/V5.
const EXPLORE_BY_DEFAULT = true;
const defaults = Object.freeze({ textScale: 1, reducedMotion: false, highContrast: false, audioEnabled: true });
const messages = Object.freeze({
  INVALID_INPUT: 'البيانات غير صالحة. راجع اختيارك وحاول مجددًا.',
  INVALID_BACKUP: 'النسخة الاحتياطية غير صالحة أو تغيرت بعد إنشائها.',
  VERSION_UNSUPPORTED: 'تستخدم الأدلة المحفوظة إصدارًا مختلفًا من المهارة أو التقييم أو الإتقان أو المراجعة. لم تُحذف البيانات.',
  CONFLICT: 'هذا الملف موجود بالفعل، ولم تُستبدل أي بيانات.',
  NOT_FOUND: 'تعذر العثور على البيانات المطلوبة.',
  STORAGE_UNAVAILABLE: 'التخزين المحلي غير متاح. تحقق من إعدادات المتصفح.',
  STORAGE_BLOCKED: 'أغلق علامات التبويب الأخرى للتطبيق ثم حاول مجددًا.',
  QUOTA_EXCEEDED: 'مساحة التخزين غير كافية. حرر مساحة ثم حاول مجددًا.',
  CORRUPT_RECORD: 'تعذر قراءة بعض البيانات المحلية. احتفظ بنسختك الاحتياطية.',
  MIGRATION_FAILED: 'تعذر تحديث البيانات؛ لم يُؤكَّد التحديث.',
  PACK_UNAVAILABLE: 'حزمة اللغة المطلوبة غير متاحة.',
  REVIEW_REQUIRED: 'تحتوي الحزمة على محتوى لم تكتمل مراجعته، ولن يُعرض للمتعلم.',
  INSUFFICIENT_CONTENT: 'لا توجد عناصر معتمدة كافية لهذا النشاط حاليًا.',
  INSUFFICIENT_EVIDENCE: 'لا توجد أدلة كافية لبدء هذه المراجعة.',
  PREREQUISITE_UNMET: 'يتطلب التحقق إثبات المهارات السابقة أولًا. يمكنك اختيار استكشاف حر بلا تقييم.',
  NOT_DUE: 'لم يحن موعد المراجعة بعد.',
  CLOCK_ANOMALY: 'تحقق من تاريخ الجهاز ووقته قبل المتابعة.',
  CUE_FORBIDDEN: 'تتوفر المساعدة بعد تسجيل الإجابة الأولى.',
  STIMULUS_REQUIRED: 'استمع إلى الصوت المطلوب قبل تسجيل الإجابة.',
  PLAYBACK_FAILED: 'تعذر تشغيل الصوت المعتمد. حاول مجددًا أو عد إلى الرئيسية.'
});

const skillNames = Object.freeze({
  'ar.print.text-vs-picture': 'تمييز الكتابة من الصور',
  'ar.print.book-orientation': 'التعرّف على الكتاب',
  'ar.print.line-direction': 'اتجاه القراءة من اليمين إلى اليسار',
  'ar.vowel.fatha-kasra': 'الفتحة والكسرة',
  'ar.vowel.fatha-damma': 'الفتحة والضمة',
  'ar.vowel.kasra-damma': 'الكسرة والضمة',
  'ar.vowel.three-way': 'الحركات الثلاث',
  'ar.long.alif': 'المد بالألف',
  'ar.long.waw': 'المد بالواو',
  'ar.long.ya': 'المد بالياء',
  'ar.sukun.closed': 'المقاطع مع السكون',
  'ar.sukun.diphthong': 'الواو والياء مع السكون',
  'ar.shadda.recognition': 'التعرّف على الشدة',
  'ar.shadda.decode': 'قراءة كلمات فيها شدة',
  'ar.blend.cv': 'المقاطع القصيرة',
  'ar.blend.cvv': 'مقاطع فيها مد',
  'ar.blend.cvc': 'مقاطع تنتهي بحرف ساكن',
  'ar.blend.cvvc': 'مقاطع فيها مد وحرف ساكن',
  'ar.blend.cvcc': 'مقاطع تنتهي بحرفين ساكنين',
  'ar.blend.mixed': 'مقاطع متنوعة',
  'ar.word.recognize-familiar': 'التعرّف على كلمات مألوفة',
  'ar.decode.word.open': 'قراءة كلمات بمقاطع مفتوحة',
  'ar.decode.word.long-vowel': 'قراءة كلمات فيها مد',
  'ar.decode.word.closed': 'قراءة كلمات فيها سكون',
  'ar.decode.word.shadda': 'قراءة كلمات فيها شدة',
  'ar.decode.word.mixed': 'قراءة كلمات متنوعة',
  'ar.form.tanwin-damm': 'تنوين الضم',
  'ar.form.tanwin-kasr': 'تنوين الكسر',
  'ar.form.tanwin-fath': 'تنوين الفتح',
  'ar.form.ta-marbuta': 'التاء المربوطة ة',
  'ar.form.hamza-alif-above': 'الهمزة فوق الألف أ',
  'ar.form.hamzat-wasl': 'همزة الوصل والقطع',
  'ar.form.lam-qamariyya': 'اللام القمرية',
  'ar.form.lam-shamsiyya': 'اللام الشمسية',
  'ar.form.hamza-standalone': 'الهمزة المفردة ء',
  'ar.form.alif-maqsura': 'الألف المقصورة ى',
  'ar.form.hamza-alif-below': 'الهمزة تحت الألف إ',
  'ar.form.hamza-ya': 'الهمزة على الياء ئ',
  'ar.form.alif-madda': 'الألف الممدودة آ',
  'ar.form.hamza-waw': 'الهمزة على الواو ؤ',
  'ar.connected.pause-vs-connected': 'القراءة عند الوقف والوصل',
  'ar.connected.endings-in-context': 'حركات أواخر الكلمات في الجملة',
  'ar.connected.wasl-across-words': 'الوصل بين الكلمات',
  'ar.connected.phrase-grouping': 'قراءة مجموعة كلمات معًا',
  'ar.sentence.read-nominal': 'قراءة جملة اسمية',
  'ar.sentence.read-verbal': 'قراءة جملة فعلية',
  'ar.sentence.read-extended': 'قراءة جمل أطول',
  'ar.comp.word-meaning': 'فهم معنى كلمة',
  'ar.comp.sentence-meaning': 'فهم جملة',
  'ar.comp.text-literal': 'فهم نص قصير',
  'ar.comp.story-sequence': 'ترتيب أحداث قصة',
  'ar.comp.listening': 'الاستماع والفهم',
  'ar.fluency.familiar-passage': 'إعادة قراءة نص مألوف',
  'ar.fluency.new-passage': 'قراءة نص جديد'
});
const skillGroups = Object.freeze([
  ['print', 'الكتاب واتجاه القراءة'],
  ['letters', 'الحروف'],
  ['sounds', 'أصوات الحروف'],
  ['marks', 'الحركات والمد والسكون'],
  ['syllables', 'المقاطع'],
  ['words', 'الكلمات وأشكالها'],
  ['texts', 'الجمل والقصص والفهم']
]);
const practiceModes = new Set(['model', 'guided']);
const activityLabels = Object.freeze({
  model: 'نكتشف', guided: 'نتدرب معًا', independent: 'نتدرب باستقلال',
  assessment: 'نتحقق من التقدم', review: 'مراجعة مجدولة'
});

let database;
let repositories;
let curriculum;
let catalog;
let publishedRelease;
let runner;
let pronunciation;
let selectedProfile;
let selectedProfileLabel;
let installPrompt;
let activeSession;
let completedActivityState;
let activeItem;
let activeReader;
let previewPools;
let activeFreePractice = false;
let homeChoice = 'home';
let focusedSkillId;
let prerequisiteTrail = [];
let responsePhase;
let highlightIndex = -1;
let activityViewRevision = 0;
let homeViewRevision = 0;
let dashboardViewRevision = 0;
let voiceListRevision = 0;
let dismissedActivityIds = new Set();

function skillName(skill) {
  const letter = skill.objective.match(/[\u0621-\u064a]/u)?.[0];
  if (letter && skill.id.startsWith('ar.recognize.')) return `التعرّف على الحرف ${letter}`;
  if (letter && skill.id.startsWith('ar.sound.')) return `صوت الحرف ${letter}`;
  return skillNames[skill.id] || skill.objective;
}

function skillFor(id) {
  return publishedRelease.skills.find(skill => skill.id === id);
}

function skillGroup(skill) {
  if (skill.level === 0) return 'print';
  if (skill.level === 1) return 'letters';
  if (skill.level === 2) return 'sounds';
  if (skill.level <= 6) return 'marks';
  if (skill.level === 7) return 'syllables';
  if (skill.level <= 9) return 'words';
  return 'texts';
}

function unwrap(result) {
  if (!result.ok) {
    const error = new Error(result.error.message);
    error.code = result.error.code;
    throw error;
  }
  return result.value;
}

function showError(error) {
  console.error('V2 error:', error);
  const notice = byId('notice');
  notice.textContent = unreviewedPreview && error.code === 'INSUFFICIENT_CONTENT'
    ? error.message.startsWith('Corpus review set is missing')
      ? 'لا توجد مجموعة مراجعة لهذه الفترة في المسودة بعد. اختر «مراجعة تدريبية» من قائمة المراجعات المستحقة.'
      : 'لا توجد عناصر تجريبية كافية لهذا النشاط حاليًا.'
    : unreviewedPreview && error.code === 'STORAGE_UNAVAILABLE' && error.snapshotRecovery === 'recover-network'
      ? 'تعذر الاتصال لتنزيل نسخة جديدة. تحقق من الإنترنت أو افتح النسخة القديمة إن توفرت.'
    : unreviewedPreview && error.code === 'PLAYBACK_FAILED'
      ? 'تعذر تشغيل الصوت التجريبي غير المراجع. حاول مجددًا أو اختر نشاطًا آخر.'
    : messages[error.code] || `حدث خطأ. حاول مجددًا. (${error.code || 'UNEXPECTED_ERROR'})`;
  notice.hidden = false;
  notice.focus();
}

async function perform(action, button) {
  byId('notice').hidden = true;
  if (button) button.disabled = true;
  try {
    await action();
  } catch (error) {
    showError(error);
  } finally {
    if (button) button.disabled = false;
  }
}

function applyPreferences(preferences) {
  document.documentElement.style.setProperty('--text-scale', preferences.textScale);
  document.documentElement.dataset.contrast = preferences.highContrast ? 'high' : 'normal';
  document.documentElement.dataset.motion = preferences.reducedMotion ? 'reduced' : 'normal';
}

function showHomeChoice() {
  const overview = homeChoice === 'home';
  for (const choice of ['letters', 'decoding', 'reading', 'review', 'free']) {
    byId(`choose-${choice}`).setAttribute('aria-expanded', String(homeChoice === choice));
  }
  byId('home-choices').hidden = !overview;
  byId('review-panel').hidden = homeChoice !== 'review';
  byId('activity-chooser').hidden = homeChoice === 'review'
    || (overview && (unreviewedPreview || publishedRelease.id === null));
  byId('chooser-back').hidden = overview;
  byId('return-to-skill').hidden = prerequisiteTrail.length === 0;
  byId('free-practice-control').hidden = overview;
  byId('free-practice-help').hidden = overview;
  byId('preview-category-control').hidden = homeChoice === 'letters';
  byId('chooser-title').textContent = homeChoice === 'letters' ? 'نتعلم الحروف معًا'
    : homeChoice === 'decoding' ? 'نقرأ المقاطع والكلمات'
      : homeChoice === 'reading' ? 'نقرأ حكاية معًا'
      : homeChoice === 'prerequisite' ? 'نستكشف المهارة السابقة'
      : homeChoice === 'family-skill' ? 'نتعلم المهارة المختارة'
    : homeChoice === 'free' ? 'اختيار حر بلا تقييم' : 'الأنشطة المتاحة';
  byId('chooser-description').textContent = homeChoice === 'letters'
    ? 'اختر حرفًا، ثم اكتشفه أو تدرب عليه مع طفلك.'
    : homeChoice === 'decoding'
      ? 'اختر مقطعًا أو كلمة وابدأ بالاستكشاف الحر. يمكنك إيقاف الاستكشاف الحر إذا أردت.'
    : homeChoice === 'reading'
      ? 'ابدأ بقصة، أو اختر جملة أو مهارة أخرى للقراءة مع طفلك.'
    : homeChoice === 'prerequisite'
      ? 'اختر التدريب، ثم افتح التحقق المستقل عندما تكون مستعدًا. التدريب وحده لا يثبت الإتقان.'
    : homeChoice === 'family-skill'
      ? 'اختر نشاطًا للتعلّم، أو جرّب الاستكشاف الحر. يبقى التحقق المستقل خاضعًا لشروطه.'
    : homeChoice === 'free'
      ? 'اختر المجموعة والمهارة التي تريدها. لا يلزم اتباع ترتيب الاقتراحات.'
      : 'اختر نشاطًا متاحًا؛ يمكنك التوقف والعودة متى شئت.';
}

function selectSkillGroup(groupId, preferredSkillId) {
  const select = byId('preview-skill');
  for (const group of select.querySelectorAll('optgroup')) group.hidden = group.dataset.group !== groupId;
  const options = [...select.options].filter(option => option.dataset.group === groupId);
  const chosen = options.find(option => option.value === preferredSkillId) || options[0];
  if (chosen) select.value = chosen.value;
  byId('preview-category').value = groupId;
}

async function chooseHome(choice) {
  homeChoice = choice;
  focusedSkillId = undefined;
  prerequisiteTrail = [];
  if (choice === 'home') byId('free-practice').checked = EXPLORE_BY_DEFAULT;
  if (['letters', 'decoding', 'reading', 'free'].includes(choice)) {
    byId('free-practice').checked = EXPLORE_BY_DEFAULT || choice !== 'letters';
    if (unreviewedPreview && choice === 'letters') {
      const current = skillFor(byId('preview-skill').value);
      selectSkillGroup('letters', current?.level === 1 ? current.id : 'ar.recognize.ba');
    }
    if (unreviewedPreview && choice === 'decoding') {
      const current = skillFor(byId('preview-skill').value);
      const groups = [...byId('preview-category').options].map(option => option.value);
      const currentGroup = current && skillGroup(current);
      const group = ['syllables', 'words'].includes(currentGroup) ? currentGroup
        : groups.find(id => ['syllables', 'words'].includes(id));
      if (group) selectSkillGroup(group, currentGroup === group ? current.id : 'ar.blend.cv');
      else {
        byId('preview-category').value = '';
        byId('preview-skill').value = '';
      }
    }
    if (unreviewedPreview && choice === 'reading') {
      selectSkillGroup('texts', 'ar.fluency.familiar-passage');
    }
  }
  showHomeChoice();
  await updateHome();
  if (homeChoice === choice && !byId('home-page').hidden) {
    byId(choice === 'home' ? 'home-title' : choice === 'review' ? 'review-panel-title' : 'chooser-title').focus();
  }
}

async function choosePrerequisite(skillId) {
  const skill = skillFor(skillId);
  if (!skill) throw new FoundationError('NOT_FOUND', 'The prerequisite skill is unavailable');
  prerequisiteTrail.push({
    choice: homeChoice, targetSkillId: focusedSkillId,
    category: byId('preview-category').value, skillId: byId('preview-skill').value,
    freePractice: byId('free-practice').checked, checksOpen: byId('checks-disclosure').open
  });
  homeChoice = 'prerequisite';
  focusedSkillId = skillId;
  byId('free-practice').checked = EXPLORE_BY_DEFAULT;
  if (unreviewedPreview) selectSkillGroup(skillGroup(skill), skillId);
  showHomeChoice();
  byId('checks-disclosure').open = true;
  await updateHome();
  if (homeChoice === 'prerequisite' && focusedSkillId === skillId && !byId('home-page').hidden) {
    byId('chooser-title').focus();
  }
}

async function chooseFamilySkill(skillId) {
  const skill = skillFor(skillId);
  if (!skill) throw new FoundationError('NOT_FOUND', 'The selected skill is unavailable');
  homeChoice = 'family-skill';
  focusedSkillId = skillId;
  prerequisiteTrail = [];
  byId('free-practice').checked = EXPLORE_BY_DEFAULT;
  if (unreviewedPreview) selectSkillGroup(skillGroup(skill), skillId);
  showPage('home');
  await updateHome();
  if (homeChoice === 'family-skill' && focusedSkillId === skillId && !byId('home-page').hidden) {
    byId('chooser-title').focus();
  }
}

async function returnToPreviousSkill() {
  const previous = prerequisiteTrail.pop();
  if (!previous) throw new FoundationError('NOT_FOUND', 'The previous skill choice is unavailable');
  homeChoice = previous.choice;
  focusedSkillId = previous.targetSkillId;
  byId('free-practice').checked = previous.freePractice;
  if (unreviewedPreview && previous.category) selectSkillGroup(previous.category, previous.skillId);
  showHomeChoice();
  byId('checks-disclosure').open = previous.checksOpen;
  await updateHome();
  if (homeChoice === previous.choice && !byId('home-page').hidden) {
    byId(homeChoice === 'home' ? 'home-title' : homeChoice === 'review' ? 'review-panel-title' : 'chooser-title').focus();
  }
}

function showPage(name) {
  homeViewRevision++;
  if (name !== 'activity') clearActivityView();
  if (name === 'home') {
    byId('activity-list').replaceChildren();
    byId('checks-list').replaceChildren();
    byId('due-review-list').replaceChildren();
    byId('recommendations').replaceChildren();
    byId('content-status').textContent = 'جارٍ التحقق من المحتوى…';
    showHomeChoice();
  }
  for (const page of ['home', 'activity', 'play', 'pictures', 'dashboard', 'settings']) {
    byId(`${page}-page`).hidden = page !== name;
    const button = document.querySelector(`[data-page="${page}"]`);
    if (button && page === name) button.setAttribute('aria-current', 'page');
    else if (button) button.removeAttribute('aria-current');
  }
}

function clearActivityView() {
  activityViewRevision++;
  pronunciation?.stop();
  clearActivityContents();
  activeSession = undefined;
  completedActivityState = undefined;
  activeFreePractice = false;
}

function clearActivityContents() {
  activeReader?.destroy();
  activeReader = undefined;
  activeItem = undefined;
  responsePhase = undefined;
  highlightIndex = -1;
  for (const id of ['activity-prompt', 'activity-reader', 'activity-options']) byId(id).replaceChildren();
  delete byId('activity-options').dataset.readingPractice;
  byId('activity-progress').textContent = '';
  delete byId('activity-progress').dataset.index;
  byId('activity-feedback').textContent = '';
  byId('activity-feedback').dataset.status = '';
  byId('activity-mode-description').textContent = '';
  byId('activity-audio-status').textContent = '';
  byId('activity-adult-reading')?.remove();
  byId('activity-media-missing').hidden = true;
  byId('activity-next').disabled = false;
  byId('activity-highlight').dataset.used = '';
  for (const id of ['activity-next', 'activity-audio', 'activity-stop-audio', 'activity-highlight']) {
    byId(id).hidden = true;
  }
}

function isCurrentActivity(revision, profileId, sessionId) {
  return activityViewRevision === revision && selectedProfile?.id === profileId && activeSession?.id === sessionId;
}

function voiceOption(value, label, disabled = false) {
  const option = document.createElement('option');
  option.value = value;
  option.textContent = label;
  option.disabled = disabled;
  return option;
}

function renderVoiceOptions(voices, voiceId) {
  const select = byId('voice-id');
  const automatic = select.querySelector('option[value=""]');
  const choices = voices.map(voice => voiceOption(voice.id, `${voice.name} (${voice.locale})`));
  const unavailable = Boolean(voiceId && !voices.some(voice => voice.id === voiceId));
  if (unavailable) choices.push(voiceOption(voiceId, 'الصوت المختار غير متاح حاليًا', true));
  select.replaceChildren(automatic, ...choices);
  select.value = voiceId;
  return unavailable;
}

function fillSettings(preferences) {
  const form = byId('settings-form');
  form.elements.textScale.value = String(preferences.textScale);
  form.elements.highContrast.checked = preferences.highContrast;
  form.elements.reducedMotion.checked = preferences.reducedMotion;
  form.elements.audioEnabled.checked = preferences.audioEnabled;
  voiceListRevision++;
  renderVoiceOptions([], preferences.voiceId || '');
  byId('voice-status').textContent = '';
  byId('settings-message').textContent = '';
}

async function refreshVoices() {
  const profileId = selectedProfile?.id;
  if (!profileId || byId('settings-page').hidden) return;
  const revision = ++voiceListRevision;
  const result = await pronunciation.listVoices({ locale: arabicPack.locale });
  if (revision !== voiceListRevision || selectedProfile?.id !== profileId || byId('settings-page').hidden) return;
  if (!result.ok && result.error.code !== 'AUDIO_UNAVAILABLE') unwrap(result);
  const voices = result.ok ? result.value : [];
  const unavailable = renderVoiceOptions(voices, byId('voice-id').value);
  byId('voice-status').textContent = !result.ok ? 'المتصفح لا يدعم عرض الأصوات المحلية على هذا الجهاز.'
    : unavailable ? 'الصوت المختار غير متاح حاليًا؛ يمكنك اختيار صوت آخر أو التلقائي.'
      : voices.length ? 'يمكن اختيار صوت عربي محلي متاح.' : 'لا تتوفر أصوات عربية محلية حاليًا.';
}

async function showProfiles() {
  clearActivityView();
  homeViewRevision++;
  selectedProfile = undefined;
  selectedProfileLabel = undefined;
  dismissedActivityIds = new Set();
  homeChoice = 'home';
  focusedSkillId = undefined;
  prerequisiteTrail = [];
  byId('free-practice').checked = EXPLORE_BY_DEFAULT;
  if (unreviewedPreview) {
    const category = byId('preview-category');
    const group = [...category.options].some(option => option.value === 'letters') ? 'letters' : category.value;
    selectSkillGroup(group, 'ar.recognize.ba');
  }
  applyPreferences(defaults);
  let profiles = unwrap(await repositories.profiles.list());
  if (profiles.some(profile => profile.displayName === undefined)) {
    profiles = unwrap(await repositories.profiles.ensureDisplayNames());
  }
  const list = byId('profiles-list');
  list.replaceChildren();
  byId('empty-profiles').hidden = profiles.length > 0;
  profiles.forEach((profile, index) => {
    const label = profile.displayName || `Child ${index + 1}`;
    const item = document.createElement('li');
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'secondary';
    button.dir = 'auto';
    button.textContent = label;
    button.addEventListener('click', () => perform(() => selectProfile(profile.id, label), button));
    item.append(button);
    list.append(item);
  });
  byId('workspace').hidden = true;
  byId('profiles-page').hidden = false;
}

async function selectProfile(profileId, label) {
  selectedProfile = unwrap(await repositories.profiles.get({ profileId }));
  selectedProfileLabel = selectedProfile.displayName || label;
  applyPreferences(selectedProfile.preferences);
  fillSettings(selectedProfile.preferences);
  byId('selected-profile').textContent = selectedProfileLabel;
  byId('profile-display-name').value = selectedProfileLabel;
  byId('profile-name-status').textContent = '';
  byId('profiles-page').hidden = true;
  byId('workspace').hidden = false;
  showPage('home');
  const revision = activityViewRevision;
  await Promise.all([updateDashboard(), updateHome()]);
  if (activityViewRevision === revision && selectedProfile?.id === profileId
    && homeChoice === 'home' && !byId('home-page').hidden) {
    byId('workspace-title').focus();
  }
}

function supportedActivities(progress, incompatible, allSkills = false) {
  if (publishedRelease.id === null) return [];
  const previewOrder = { model: 0, guided: 1, independent: 2, assessment: 3, review: 4 };
  return publishedRelease.activityDefinitions.filter(activity => {
    if (unreviewedPreview && !allSkills && activity.primarySkillId !== byId('preview-skill').value) return false;
    if (!unreviewedPreview && !allSkills && ['prerequisite', 'family-skill'].includes(homeChoice)
      && activity.primarySkillId !== focusedSkillId) return false;
    if (incompatible.has(activity.primarySkillId)) return false;
    if (['model', 'guided'].includes(activity.mode)) return true;
    const blueprint = publishedRelease.assessments.find(record => record.id === activity.assessment?.id
      && record.version === activity.assessment?.version);
    return ['independent', 'assessment', 'review'].includes(activity.mode)
      && ['choice', 'adult-observed'].includes(blueprint?.responseMode)
      && blueprint.items.every(item => ['text', 'audio'].includes(item.stimulus))
      && !progress.attempts.some(attempt => attempt.skill.id === activity.primarySkillId
        && ['independent', 'assessment', 'review'].includes(attempt.mode)
        && (attempt.rubricId !== blueprint.rubricId || attempt.rubricVersion !== blueprint.rubricVersion));
  }).sort((left, right) => (unreviewedPreview ? previewOrder[left.mode] - previewOrder[right.mode] : 0)
    || left.id.localeCompare(right.id));
}

async function progressForProfile() {
  const scoped = unwrap(repositories.forProfile({ profileId: selectedProfile.id }));
  const names = ['skillStates', 'reviewSchedules', 'reviewEvents', 'sessions', 'attempts'];
  const records = await Promise.all(names.map(store => scoped.list(['skillStates', 'reviewSchedules', 'reviewEvents'].includes(store)
    ? { store, allowUnsupportedForDisplay: true } : { store })));
  return Object.fromEntries(names.map((name, index) => [name, unwrap(records[index])]));
}

function currentProgress(progress) {
  const versions = new Map(publishedRelease.skills.map(skill => [skill.id, skill.version]));
  const rules = new Map();
  for (const assessment of publishedRelease.assessments || []) {
    if (versions.get(assessment.primarySkill.id) !== assessment.primarySkill.version) continue;
    const key = assessment.primarySkill.id;
    if (!rules.has(key)) rules.set(key, new Set());
    rules.get(key).add(JSON.stringify([assessment.rubricId, assessment.rubricVersion]));
  }
  const incompatible = new Set();
  const check = (id, version) => {
    if (!versions.has(id) || (version !== undefined && versions.get(id) !== version)) incompatible.add(id);
  };
  for (const state of progress.skillStates) {
    check(state.skillId, state.skillVersion);
    if (!isSupportedMasteryEngineVersion(state.engineVersion)) incompatible.add(state.skillId);
  }
  for (const schedule of progress.reviewSchedules) {
    check(schedule.skillId, schedule.skillVersion);
    if (schedule.ruleVersion !== REVIEW_RULE_VERSION) incompatible.add(schedule.skillId);
  }
  for (const event of progress.reviewEvents) {
    check(event.skillId);
    if (event.ruleVersion !== REVIEW_RULE_VERSION) incompatible.add(event.skillId);
  }
  for (const attempt of progress.attempts) {
    check(attempt.skill.id, attempt.skill.version);
    const availableRules = rules.get(attempt.skill.id);
    if (['independent', 'assessment', 'review'].includes(attempt.mode) && availableRules?.size
      && !availableRules.has(JSON.stringify([attempt.rubricId, attempt.rubricVersion]))) {
      incompatible.add(attempt.skill.id);
    }
  }
  for (const session of progress.sessions) {
    if (session.selection?.skill && session.selection.skill.id !== session.skillId) {
      const error = new Error('Saved session skill does not match');
      error.code = 'CORRUPT_RECORD';
      throw error;
    }
    check(session.skillId, session.selection?.skill?.version);
  }
  const compatible = Object.fromEntries(Object.entries(progress).map(([name, records]) =>
    [name, records.filter(record => !incompatible.has(record.skill?.id || record.skillId))]));
  return { compatible, incompatible };
}

function suggestionsFor(progress, allSkills = false) {
  const { compatible, incompatible } = currentProgress(progress);
  const activities = supportedActivities(compatible, incompatible, allSkills);
  const result = recommendActivities({
    explorationMode: EXPLORE_BY_DEFAULT,
    profileId: selectedProfile.id, now: new Date().toISOString(), skills: publishedRelease.skills,
    activities, states: compatible.skillStates, schedules: compatible.reviewSchedules,
    reviewEvents: compatible.reviewEvents, sessions: compatible.sessions, attempts: compatible.attempts,
    dismissedActivityIds: [...dismissedActivityIds],
    catalog, corpusPools: previewPools, assessments: publishedRelease.assessments || [],
    rubrics: publishedRelease.rubrics
  });
  if (!result.ok && result.error.code === 'INSUFFICIENT_CONTENT') return [];
  return unwrap(result).slice(0, 2);
}

function demonstratedSkills(progress) {
  return new Set(progress.skillStates.filter(state => isSupportedMasteryEngineVersion(state.engineVersion)
    && (['demonstrated', 'retain'].includes(state.state)
      || (state.state === 'review-needed' && state.demonstratedAt))).map(state => state.skillId));
}

function hasActiveSession(progress, activity, freePractice = false) {
  return progress.sessions.some(session => session.activity?.id === activity.id
    && session.activity.version === activity.version && !session.completedAt && !session.abandonedAt
    && (session.bypassPrerequisites === true) === freePractice);
}

function missingAssessmentPrerequisites(activity, progress) {
  const skill = skillFor(activity.primarySkillId);
  const blueprint = publishedRelease.assessments.find(record => record.id === activity.assessment?.id
    && record.version === activity.assessment?.version);
  const ready = demonstratedSkills(progress);
  return [...new Set([...skill.prerequisiteSkillIds, ...(blueprint?.prerequisiteSkillIds || [])])]
    .filter(id => !ready.has(id));
}

function practiceAvailability(activity, progress, freePractice) {
  if (!previewPools) return {};
  const ready = demonstratedSkills(progress);
  const reserved = new Set(freePractice ? progress.sessions
    .filter(session => session.skillId === activity.primarySkillId
      && ['independent', 'assessment', 'review'].includes(session.mode)
      && !session.completedAt && !session.abandonedAt)
    .flatMap(session => (session.selection?.items || []).map(item => item.content?.id).filter(Boolean)) : []);
  const entries = previewPools.practice(activity.primarySkillId, activity.mode).map(entry => ({
    content: unwrap(catalog.get(entry.content)),
    prompt: unwrap(catalog.get(entry.prompt))
  }));
  const eligible = entries.filter(({ content, prompt }) => !reserved.has(content.id) && (freePractice
    || [...content.prerequisiteSkillIds, ...prompt.prerequisiteSkillIds].every(id => ready.has(id))));
  if (!eligible.length && !hasActiveSession(progress, activity, freePractice)) {
    return {
      disabled: true,
      message: !entries.length ? 'لا توجد عناصر لهذا التدريب في الحزمة الحالية.'
        : freePractice ? 'عناصر التدريب محجوزة لتحقق مستقل جارٍ. أكمل التحقق أو اختر مهارة أخرى.'
          : 'عناصر هذا التدريب تحتاج مهارات سابقة في المسار المعتاد. اختر الاستكشاف الحر لتجربتها بلا تقييم.'
    };
  }
  return {};
}

function reviewAvailability(activity, progress) {
  const schedule = progress.reviewSchedules.find(record => record.skillId === activity.primarySkillId);
  const state = progress.skillStates.find(record => record.skillId === activity.primarySkillId);
  if (!schedule || !['demonstrated', 'retain', 'review-needed'].includes(state?.state)) {
    return { disabled: true, message: 'تبدأ المراجعة المجدولة بعد ظهور أدلة مستقلة كافية على المهارة.' };
  }
  const now = Date.now();
  if (now < Date.parse(schedule.lastSuccessfulAt)) {
    return { disabled: true, message: 'تحقق من تاريخ الجهاز ووقته قبل المراجعة.' };
  }
  if (now < Date.parse(schedule.dueAt)) {
    const date = new Intl.DateTimeFormat('ar', { dateStyle: 'medium' }).format(new Date(schedule.dueAt));
    return { disabled: true, message: `لم يحن موعد المراجعة بعد. الموعد: ${date}.` };
  }
  if (previewPools) {
    try {
      previewPools.review(activity.primarySkillId, schedule.intervalIndex);
    } catch (error) {
      if (error.code !== 'INSUFFICIENT_CONTENT') throw error;
      return { missingReview: true, message: 'لا توجد مجموعة مراجعة جديدة لهذه الفترة بعد؛ تتوفر «مراجعة تدريبية» بلا تقييم في قائمة المراجعات المستحقة، ولم يتغير التقدم.' };
    }
  }
  return {};
}

function activityAvailability(activity, progress, freePractice) {
  if (practiceModes.has(activity.mode)) return practiceAvailability(activity, progress, freePractice);
  if (hasActiveSession(progress, activity)) return {};
  if (activity.mode === 'review') {
    const review = reviewAvailability(activity, progress);
    if (review.disabled || review.missingReview) return review;
  }
  const missing = EXPLORE_BY_DEFAULT ? [] : missingAssessmentPrerequisites(activity, progress);
  return missing.length ? {
    disabled: true,
    missingPrerequisites: missing,
    message: 'يلزم أولًا ظهور أدلة مستقلة على المهارات السابقة. افتح مهارة للتدرب عليها والتحقق منها، أو استكشف بحرية دون تقييم.'
  } : {};
}

function appendPrerequisiteLinks(container, missing, availableSkillIds, incompatible) {
  if (!missing?.length) return;
  const list = document.createElement('ul');
  list.className = 'prerequisite-list';
  list.setAttribute('aria-label', 'المهارات السابقة المطلوبة');
  for (const skillId of missing) {
    const skill = skillFor(skillId);
    const name = skill ? skillName(skill) : 'مهارة سابقة';
    const item = document.createElement('li');
    if (incompatible.has(skillId)) {
      item.textContent = `${name}: الأدلة محفوظة بإصدار مختلف ولا تُحتسب تلقائيًا.`;
    } else if (!skill || !availableSkillIds.has(skillId)) {
      item.textContent = `${name}: لا يتوفر نشاط لهذه المهارة في الحزمة الحالية.`;
    } else {
      const link = document.createElement('button');
      link.type = 'button';
      link.className = 'secondary prerequisite-link';
      link.dataset.prerequisiteSkillId = skillId;
      link.textContent = `افتح: ${name}`;
      link.addEventListener('click', () => perform(() => choosePrerequisite(skillId), link));
      item.append(link);
    }
    list.append(item);
  }
  container.append(list);
}

function activityModeDescription(mode, freePractice) {
  if (freePractice && practiceModes.has(mode)) return 'استكشاف حر بلا تقييم؛ لا يُحتسب دليلًا على الإتقان.';
  return {
    model: 'شاهد الأمثلة مع طفلك؛ هذا ليس تقييمًا.',
    guided: 'تدريب بمساعدة، وليس دليلًا على الإتقان.',
    independent: 'تدريب مستقل يمكن أن يسهم في إثبات الإتقان.',
    assessment: 'تحقق مستقل وفق شروط المهارة والمحتوى المتاح.',
    review: 'مراجعة مجدولة للتقدم الذي ظهرت عليه أدلة مستقلة.'
  }[mode];
}

function activityButton(activity, progress, index, availableSkillIds, incompatible) {
  const skill = skillFor(activity.primarySkillId);
  const freePractice = byId('free-practice').checked && practiceModes.has(activity.mode);
  const status = activityAvailability(activity, progress, freePractice);
  const item = document.createElement('li');
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'secondary';
  button.dataset.activityId = activity.id;
  button.disabled = Boolean(status.disabled);
  const objective = document.createElement('bdi');
  objective.dir = 'auto';
  objective.textContent = skillName(skill);
  button.append(`${activityLabels[activity.mode]}: `, objective);
  const note = document.createElement('p');
  note.id = `activity-note-${index}`;
  note.className = 'activity-note';
  note.textContent = [activityModeDescription(activity.mode, freePractice), status.message].filter(Boolean).join(' ');
  button.setAttribute('aria-describedby', note.id);
  button.addEventListener('click', () => perform(() => openActivity(
    activity, practiceModes.has(activity.mode) && byId('free-practice').checked
  ), button));
  item.append(button, note);
  appendPrerequisiteLinks(item, status.missingPrerequisites, availableSkillIds, incompatible);
  return item;
}

// The corpus lacks fresh items for some later review intervals; an unscored practice review keeps the
// learner reviewing without fabricating retention evidence, and the scheduled review stays due.
function appendPracticeReview(container, skillId, activities, progress) {
  const note = document.createElement('p');
  note.className = 'activity-note';
  const practice = ['guided', 'model'].map(mode => activities.find(record =>
    record.primarySkillId === skillId && record.mode === mode)).find(Boolean);
  const status = practice ? activityAvailability(practice, progress, true) : { disabled: true };
  if (!practice || status.disabled) {
    note.textContent = 'لا تتوفر مجموعة مراجعة جديدة لهذه الفترة بعد؛ لم يتغير التقدم.';
    container.append(note);
    return;
  }
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'secondary';
  button.dataset.practiceReviewActivityId = practice.id;
  const name = document.createElement('bdi');
  name.dir = 'auto';
  name.textContent = skillName(skillFor(skillId));
  button.append('مراجعة تدريبية: ', name);
  button.addEventListener('click', () => perform(() => openActivity(practice, true), button));
  note.textContent = 'مراجعة تدريبية بلا تقييم بعناصر سبق التدرب عليها؛ تبقى المراجعة المجدولة مستحقة حتى تتوفر عناصر جديدة، ولم يتغير التقدم.';
  container.append(button, note);
}

function renderDueReviews(progress, activities, availableSkillIds, incompatible) {
  const list = byId('due-review-list');
  list.replaceChildren();
  const ready = demonstratedSkills(progress);
  const schedules = progress.reviewSchedules.filter(schedule => ready.has(schedule.skillId))
    .sort((left, right) => Date.parse(left.dueAt) - Date.parse(right.dueAt));
  const due = schedules.filter(schedule => Date.parse(schedule.dueAt) <= Date.now());
  if (!due.length) {
    const next = schedules.find(schedule => Date.parse(schedule.dueAt) > Date.now());
    byId('review-status').textContent = next
      ? `لا توجد مراجعة مستحقة الآن. الموعد الأقرب: ${new Intl.DateTimeFormat('ar', { dateStyle: 'medium' })
        .format(new Date(next.dueAt))}.`
      : 'لا توجد مراجعة مجدولة الآن. تظهر بعد تحقق أدلة مستقلة كافية على المهارة.';
    return;
  }
  byId('review-status').textContent = 'هذه مراجعات مستحقة. يمكنك اختيار التدريب الحر بدلًا منها.';
  for (const schedule of due) {
    const skill = skillFor(schedule.skillId);
    const activity = activities.find(record => record.primarySkillId === schedule.skillId && record.mode === 'review');
    const status = activity ? activityAvailability(activity, progress, false)
      : { disabled: true, message: 'لا يتوفر نشاط مراجعة لهذه المهارة في الحزمة الحالية.' };
    const item = document.createElement('li');
    const name = document.createElement('bdi');
    name.dir = 'auto';
    name.textContent = skillName(skill);
    if (status.missingReview) {
      item.append(name);
      appendPracticeReview(item, schedule.skillId, activities, progress);
      list.append(item);
      continue;
    }
    if (status.disabled) {
      item.append(name);
    } else {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'secondary';
      button.dataset.dueActivityId = activity.id;
      button.append('ابدأ المراجعة: ', name);
      button.addEventListener('click', () => perform(() => openActivity(activity), button));
      item.append(button);
    }
    if (status.message) {
      const note = document.createElement('p');
      note.className = 'activity-note';
      note.textContent = status.message;
      item.append(note);
    }
    appendPrerequisiteLinks(item, status.missingPrerequisites, availableSkillIds, incompatible);
    list.append(item);
  }
}

async function updateHome() {
  const revision = ++homeViewRevision;
  const profileId = selectedProfile.id;
  const progress = await progressForProfile();
  if (revision !== homeViewRevision || selectedProfile?.id !== profileId || byId('home-page').hidden) return;
  const { compatible, incompatible } = currentProgress(progress);
  const compatibleActivities = supportedActivities(compatible, incompatible);
  let activities = compatibleActivities;
  if (!unreviewedPreview && ['letters', 'decoding', 'reading'].includes(homeChoice)) {
    activities = activities.filter(activity => {
      const skill = skillFor(activity.primarySkillId);
      return homeChoice === 'letters' ? skill.level === 1 || skill.construct === 'recognition'
        : homeChoice === 'decoding' ? ['syllables', 'words'].includes(skillGroup(skill))
          : skillGroup(skill) === 'texts';
    });
  }
  const allActivities = supportedActivities({ attempts: [] }, incompatible);
  const allCompatibleActivities = supportedActivities(compatible, incompatible, true);
  const availableSkillIds = new Set(allCompatibleActivities.map(activity => activity.primarySkillId));
  const list = byId('activity-list');
  const checks = byId('checks-list');
  const recommendations = byId('recommendations');
  list.replaceChildren();
  checks.replaceChildren();
  recommendations.replaceChildren();
  byId('content-status').textContent = unreviewedPreview
    ? 'اختر ما يناسب طفلك؛ يمكنكما استكشاف أي مهارة بحرية ودون ترتيب.'
    : publishedRelease.items.length === 0
    ? 'لا توجد دروس معتمدة في هذه الحزمة بعد. يمكنك إعداد الملف والعودة لاحقًا.'
    : activities.length ? 'اختر نشاطًا متاحًا؛ يمكنك التوقف والعودة متى شئت.'
      : 'لا يوجد نشاط متاح لهذه الحزمة حتى الآن.';
  if (incompatible.size || compatibleActivities.length < allActivities.length) {
    byId('content-status').textContent += ' بعض الأدلة محفوظة لإصدار مختلف؛ لم تُحذف ولن تُنقل تلقائيًا.';
  }
  renderDueReviews(compatible, allCompatibleActivities, availableSkillIds, incompatible);
  byId('activity-empty').hidden = activities.length > 0;
  byId('activity-empty').textContent = activities.length ? ''
    : 'لا توجد أنشطة متاحة لهذا الاختيار في الحزمة الحالية.';
  byId('checks-disclosure').hidden = !unreviewedPreview;
  if (!activities.length) return;
  for (const [index, suggestion] of suggestionsFor(progress).entries()) {
    const activity = compatibleActivities.find(record => record.id === suggestion.activityId);
    if (!activity) throw new Error('Recommended activity is unavailable');
    const freePractice = byId('free-practice').checked && practiceModes.has(activity.mode);
    const status = activityAvailability(activity, compatible, freePractice);
    const row = document.createElement('div');
    const wording = document.createElement('span');
    wording.id = `recommendation-note-${index}`;
    wording.textContent = [suggestion.parentWording, status.message].filter(Boolean).join(' ');
    const start = document.createElement('button');
    start.type = 'button';
    start.className = 'secondary';
    start.dataset.recommendationActivityId = activity.id;
    start.disabled = Boolean(status.disabled || status.missingReview);
    start.setAttribute('aria-describedby', wording.id);
    const objective = document.createElement('bdi');
    objective.dir = 'auto';
    objective.textContent = skillName(skillFor(activity.primarySkillId));
    start.append(`${activityLabels[activity.mode]}: `, objective);
    start.addEventListener('click', () => perform(() => openActivity(
      activity, practiceModes.has(activity.mode) && byId('free-practice').checked
    ), start));
    const dismiss = document.createElement('button');
    dismiss.type = 'button';
    dismiss.className = 'secondary';
    dismiss.textContent = 'إخفاء الاقتراح';
    dismiss.addEventListener('click', () => perform(async () => {
      dismissedActivityIds.add(suggestion.activityId);
      await updateHome();
    }, dismiss));
    row.append(wording, ' ', start, ' ', dismiss);
    appendPrerequisiteLinks(row, status.missingPrerequisites, availableSkillIds, incompatible);
    recommendations.append(row);
  }
  for (const [index, activity] of activities.entries()) {
    const target = unreviewedPreview && !practiceModes.has(activity.mode) ? checks : list;
    target.append(activityButton(activity, compatible, index, availableSkillIds, incompatible));
  }
}

async function openActivity(activity, bypassPrerequisites = false) {
  const revision = ++activityViewRevision;
  const profileId = selectedProfile.id;
  const freePractice = bypassPrerequisites && practiceModes.has(activity.mode);
  const session = unwrap(await runner.start({
    profileId, activity: { id: activity.id, version: activity.version },
    ...(freePractice ? { bypassPrerequisites: true } : {})
  }));
  if (activityViewRevision !== revision || selectedProfile?.id !== profileId) return;
  activeSession = session;
  completedActivityState = undefined;
  activeFreePractice = freePractice;
  clearActivityContents();
  showPage('activity');
  byId('activity-title').textContent = skillName(skillFor(activity.primarySkillId));
  byId('activity-mode-description').textContent = activityModeDescription(activity.mode, freePractice);
  await presentActivity();
  if (isCurrentActivity(revision, profileId, session.id)) byId('activity-title').focus();
}

function showCompletedActivity() {
  const readingPractice = byId('activity-options').dataset.readingPractice === 'true';
  pronunciation.stop();
  clearActivityContents();
  byId('activity-progress').textContent = 'اكتمل النشاط.';
  byId('activity-feedback').dataset.status = 'completed';
  byId('activity-feedback').textContent = readingPractice
    ? 'اكتمل التدريب. حُفظت تأكيدات التدريب فقط؛ لم تُحفظ الاختيارات ولم تُحتسب درجة.'
    : activeFreePractice
    ? 'اكتمل الاستكشاف الحر. ليس تقييمًا أو دليلًا على الإتقان.'
    : 'حُفظت الإجابات على هذا الجهاز. يمكنك اختيار نشاط آخر.';
  if (completedActivityState && ['independent', 'assessment', 'review'].includes(activeSession.mode)) {
    const updates = {
      practicing: 'ما زلنا بحاجة إلى أدلة مستقلة كافية.',
      learning: 'يتطلب إثبات المهارة أدلة مستقلة كافية في جلستين تفصل بينهما 24 ساعة على الأقل.',
      demonstrated: 'ظهرت أدلة مستقلة كافية؛ ستظهر المراجعة في موعدها.',
      retain: 'حُفظت مراجعة ناجحة وموعد المراجعة التالية.',
      'review-needed': 'يمكن العودة إلى التدريب أو مراجعة المهارة معًا.'
    };
    const update = updates[completedActivityState.state];
    if (update) byId('activity-feedback').textContent += ` ${update}`;
  }
}

function sameContentRevision(left, right) {
  return isRef(left) && isRef(right) && left.id === right.id && left.version === right.version;
}

function uniqueIds(ids) {
  return isIdArray(ids) && new Set(ids).size === ids.length;
}

function validReadingChoices(entry, question) {
  if (!question) return false;
  const { optionIds, correctOptionIds } = entry;
  const { correctAnswerIds, distractorIds } = question;
  if (![optionIds, correctOptionIds, correctAnswerIds, distractorIds].every(uniqueIds)
    || optionIds.length < 2 || correctOptionIds.length === 0 || correctOptionIds.length >= optionIds.length
    || correctOptionIds.some(id => !optionIds.includes(id))
    || correctAnswerIds.some(id => distractorIds.includes(id))) return false;
  const correct = new Set(correctOptionIds);
  const answers = new Set(correctAnswerIds);
  const distractors = new Set(distractorIds);
  return optionIds.every(id => correct.has(id) ? answers.has(id) : distractors.has(id) && !answers.has(id));
}

function readingOption(id, question) {
  const matches = publishedRelease.items.filter(item => item.id === id);
  if (matches.length !== 1) return;
  const result = catalog.get({ id, version: matches[0].version });
  if (!result.ok || !isId(result.value.displayText)
    || result.value.languagePackId !== question.languagePackId
    || result.value.languagePackVersion !== question.languagePackVersion) return;
  return { id, text: result.value.displayText };
}

function previewReadingPractice(selected, item) {
  if (!unreviewedPreview || activeSession.mode !== 'guided' || item.kind !== 'question'
    || (selected.stimulus !== undefined && selected.stimulus !== 'text')) return;
  const skill = publishedRelease.skills.find(record => sameContentRevision(record, activeSession.selection.skill));
  if (skill?.construct !== 'reading-comprehension') return;
  let matches;
  try {
    matches = previewPools.practice(skill.id, 'guided').filter(entry =>
      sameContentRevision(entry.content, selected.content) && sameContentRevision(entry.prompt, selected.prompt));
  } catch (error) {
    if (error instanceof FoundationError && error.code === 'INVALID_INPUT') return { unavailable: true };
    throw error;
  }
  if (matches.length !== 1) return { unavailable: true };
  const entry = matches[0];
  if (entry.stimulus !== 'text') {
    if (selected.stimulus === undefined && ['audio', 'image'].includes(entry.stimulus)) return;
    return { unavailable: true };
  }
  if (!validReadingChoices(entry, item.question)) return { unavailable: true };
  const options = entry.optionIds.map(id => readingOption(id, item));
  if (options.some(option => !option) || new Set(options.map(option => option.text)).size !== options.length) {
    return { unavailable: true };
  }
  return { options, correctOptionIds: entry.correctOptionIds };
}

function renderReadingPractice(container, practice) {
  const explanation = document.createElement('p');
  if (practice.unavailable) {
    explanation.id = 'activity-practice-unavailable';
    explanation.textContent = 'لا يمكن عرض الاختيارات لأن بيانات السؤال ناقصة أو غير متسقة. يمكنك تخطّي السؤال أو تأكيد التدريب.';
    container.append(explanation);
    return;
  }
  explanation.textContent = 'جرّب الإجابة. لا تُحفظ الاختيارات ولا تُحتسب درجة؛ يمكن للشخص البالغ تخطّي السؤال أو تأكيد التدريب.';
  const group = document.createElement('div');
  group.className = 'actions';
  group.setAttribute('role', 'group');
  group.setAttribute('aria-label', 'اختيارات التدريب دون حفظ');
  const retry = document.createElement('button');
  retry.id = 'activity-practice-retry';
  retry.type = 'button';
  retry.className = 'secondary';
  retry.textContent = 'حاول مجددًا';
  retry.hidden = true;
  for (const option of practice.options) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'secondary activity-option';
    button.dataset.practiceOptionId = option.id;
    button.textContent = option.text;
    button.addEventListener('click', () => {
      const correct = practice.correctOptionIds.includes(option.id);
      byId('activity-feedback').dataset.status = correct ? 'practice-correct' : 'practice-incorrect';
      byId('activity-feedback').textContent = correct
        ? 'أحسنت! إجابة صحيحة في التدريب. يمكنك المحاولة مجددًا أو تأكيد التدريب.'
        : 'لا بأس، أعد قراءة النص وحاول مجددًا.';
      retry.hidden = false;
    });
    group.append(button);
  }
  retry.addEventListener('click', () => {
    const restoreFocus = document.activeElement === retry;
    retry.hidden = true;
    byId('activity-feedback').textContent = '';
    byId('activity-feedback').dataset.status = '';
    if (restoreFocus) group.querySelector('button').focus();
  });
  container.append(explanation, group, retry);
}

function markExpectedPrintTarget(prompt) {
  const expected = expectedPrintTarget(prompt?.id);
  const element = expected && byId('activity-reader').querySelector(`[data-print-target="${expected}"]`);
  if (element) element.dataset.expected = 'true';
}

function showPrintFeedback(prompt, target, element) {
  const expected = expectedPrintTarget(prompt?.id);
  const feedback = byId('activity-feedback');
  byId('activity-reader').querySelectorAll('[data-print-feedback]')
    .forEach(region => { delete region.dataset.printFeedback; });
  if (!expected) {
    feedback.textContent = `هذه ${printTargetLabel(target)}.`;
    return;
  }
  const correct = target === expected;
  element.dataset.printFeedback = correct ? 'correct' : 'retry';
  feedback.dataset.status = correct ? 'correct' : 'retry';
  feedback.textContent = correct ? `أحسنت! هذه ${printTargetLabel(target)}.`
    : `هذه ${printTargetLabel(target)}. حاول مرة أخرى: أين ${printTargetLabel(expected)}؟`;
}

function renderActivityItem(selected) {
  const item = unwrap(catalog.get(selected.content));
  const prompt = selected.prompt ? unwrap(catalog.get(selected.prompt)) : undefined;
  const promptContainer = byId('activity-prompt');
  promptContainer.replaceChildren();
  if (selected.stimulus !== 'audio') {
    const hiddenSource = item.kind === 'question' && item.question.type === 'word-meaning'
      ? item.question.source : undefined;
    const source = item.kind === 'question' && !hiddenSource ? unwrap(catalog.get(item.question.source)) : undefined;
    const displayed = new Set([JSON.stringify([item.id, item.version])]);
    for (const context of [prompt, source]) {
      if (!context) continue;
      if (hiddenSource && sameContentRevision(context, hiddenSource)) continue;
      const key = JSON.stringify([context.id, context.version]);
      if (displayed.has(key)) continue;
      displayed.add(key);
      const text = document.createElement('p');
      if (source && context.id === source.id && context.version === source.version) text.className = 'reader-text';
      text.textContent = context.displayText;
      promptContainer.append(text);
    }
  }
  activeReader?.destroy();
  if (selected.stimulus === 'audio' && item.kind !== 'question') {
    const text = document.createElement('p');
    text.textContent = 'استمع ثم اختر.';
    byId('activity-reader').replaceChildren(text);
    activeReader = undefined;
  } else if (isIllustratedPrint(item)) {
    byId('activity-reader').replaceChildren(renderPrintExample(document, item, {
      interactive: ['model', 'guided'].includes(activeSession.mode),
      onSelect: (target, element) => showPrintFeedback(prompt, target, element)
    }));
    if (activeSession.mode === 'model') markExpectedPrintTarget(prompt);
    activeReader = undefined;
  } else if (item.kind === 'question') {
    const text = document.createElement('p');
    text.className = 'reader-text';
    text.textContent = item.displayText;
    byId('activity-reader').replaceChildren(text);
    activeReader = undefined;
  } else {
    activeReader = unwrap(renderReader({
      container: byId('activity-reader'), languagePack: arabicPack, item, mode: activeSession.mode, unreviewedPreview
    }));
  }
  activeItem = item;
  const options = byId('activity-options');
  options.replaceChildren();
  delete options.dataset.readingPractice;
  if (activeSession.mode === 'guided') {
    const practice = previewReadingPractice(selected, item);
    if (practice) {
      options.dataset.readingPractice = 'true';
      renderReadingPractice(options, practice);
    }
    const acknowledge = document.createElement('button');
    acknowledge.id = 'activity-acknowledge';
    acknowledge.type = 'button';
    acknowledge.textContent = practice
      ? 'للشخص البالغ: تأكيد التدريب أو تخطّي السؤال' : 'أنهيت التدريب على هذا العنصر';
    acknowledge.addEventListener('click', () => chooseResponse({ response: 'acknowledged' }));
    options.append(acknowledge);
    if (practice) return;
  }
  const assessment = publishedRelease.assessments.find(record => record.id === activeSession.selection.assessment?.id
    && record.version === activeSession.selection.assessment?.version);
  if (assessment?.responseMode === 'adult-observed') {
    renderObservationControl(options, assessment);
    return;
  }
  for (const id of selected.optionIds || []) {
    const candidate = publishedRelease.items.find(content => content.id === id);
    if (!candidate) throw new Error('Assessment option is missing');
    const option = unwrap(catalog.get({ id: candidate.id, version: candidate.version }));
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'secondary activity-option';
    button.dataset.optionId = id;
    button.textContent = option.displayText;
    button.addEventListener('click', () => chooseResponse({ response: id }));
    options.append(button);
  }
}

function setResponseControlsEnabled(enabled) {
  byId('activity-options').querySelectorAll('button, select, input')
    .forEach(control => { control.disabled = !enabled; });
}

function requireActivityMedia() {
  if (!byId('activity-media-missing').hidden) {
    const error = new Error('Required corpus visual is unavailable');
    error.code = 'INSUFFICIENT_CONTENT';
    throw error;
  }
}

function restoreResponseFocus(control) {
  if (!control || !document.hasFocus() || document.activeElement !== document.body) return;
  if (control.isConnected && !control.disabled) control.focus();
  if (document.activeElement === document.body) byId('activity-next').focus();
}

function observationSelect(field) {
  const group = document.createElement('fieldset');
  const legend = document.createElement('legend');
  legend.textContent = field.label;
  const select = document.createElement('select');
  select.required = true;
  select.dataset.dimensionId = field.id;
  select.setAttribute('aria-label', field.label);
  const placeholder = document.createElement('option');
  placeholder.value = '';
  placeholder.textContent = 'اختر ملاحظة';
  select.append(placeholder);
  for (const choice of field.options) {
    const option = document.createElement('option');
    option.value = choice.value;
    option.textContent = choice.label;
    select.append(option);
  }
  group.append(legend, select);
  return group;
}

function observationSupport() {
  const group = document.createElement('fieldset');
  group.dataset.observationSupport = '';
  const legend = document.createElement('legend');
  legend.textContent = 'المساعدة قبل استجابة المتعلم';
  group.append(legend);
  for (const [kind, wording] of [
    ['hint', 'قُدّم تلميح قبل الاستجابة'],
    ['audio', 'استُخدم صوت يكشف الإجابة قبل الاستجابة']
  ]) {
    const label = document.createElement('label');
    label.className = 'check';
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.value = kind;
    label.append(input, document.createTextNode(wording));
    group.append(label);
  }
  return group;
}

function renderObservationControl(container, assessment) {
  const rubric = publishedRelease.rubrics.find(record => record.id === assessment.rubricId
    && record.version === assessment.rubricVersion);
  const gate = document.createElement('button');
  gate.id = 'activity-observation';
  gate.type = 'button';
  gate.textContent = ['sound-mapping', 'listening-comprehension'].includes(assessment.construct)
    ? 'للشخص البالغ: تسجيل الملاحظة بعد الاستجابة'
    : 'للشخص البالغ: تسجيل الملاحظة بعد القراءة';
  gate.addEventListener('click', () => {
    gate.hidden = true;
    const form = document.createElement('form');
    form.id = 'activity-observation-form';
    form.setAttribute('aria-label', 'ملاحظة الشخص البالغ');
    const rule = rubric.evidence;
    const fields = rule.type === 'dimensions' ? rule.dimensions : [{ ...rule.observation, id: 'outcome' }];
    for (const field of fields) form.append(observationSelect(field));
    form.append(observationSupport());
    const submit = document.createElement('button');
    submit.type = 'submit';
    submit.textContent = 'حفظ الملاحظة';
    form.append(submit);
    form.addEventListener('submit', event => {
      event.preventDefault();
      if (!form.reportValidity()) return;
      const selects = [...form.querySelectorAll('select')];
      const input = rule.type === 'dimensions'
        ? { dimensions: selects.map(select => ({ id: select.dataset.dimensionId, value: select.value })) }
        : { response: selects[0].value };
      if (responsePhase === 'first') {
        input.reportedSupport = [...form.querySelectorAll('[data-observation-support] input:checked')]
          .map(checkbox => checkbox.value);
      }
      chooseResponse(input);
    });
    container.append(form);
    form.querySelector('select').focus();
  }, { once: true });
  container.append(gate);
}

async function presentActivity() {
  const revision = activityViewRevision;
  const profileId = selectedProfile.id;
  const sessionId = activeSession.id;
  pronunciation.stop();
  if (activeSession.completedAt) {
    showCompletedActivity();
    return;
  }
  const presented = unwrap(await runner.presentNext({ profileId, sessionId }));
  if (!isCurrentActivity(revision, profileId, sessionId)) return;
  activeSession = presented;
  const attempts = unwrap(await runner.attempts({ profileId, sessionId }));
  if (!isCurrentActivity(revision, profileId, sessionId)) return;
  const selected = activeSession.selection.items.find(item => item.content.id === activeSession.current.item.id
    && item.content.version === activeSession.current.item.version);
  if (!selected) throw new Error('Selected assessment item is missing');
  responsePhase = 'first';
  const index = attempts.length + (activeSession.modelEvents?.length || 0) + 1;
  byId('activity-progress').dataset.index = String(index);
  byId('activity-progress').textContent = `العنصر ${index} من ${activeSession.selection.items.length}`;
  byId('activity-feedback').textContent = '';
  byId('activity-feedback').dataset.status = '';
  byId('activity-audio-status').textContent = '';
  byId('activity-adult-reading')?.remove();
  byId('activity-media-missing').hidden = true;
  byId('activity-next').disabled = false;
  const practice = ['model', 'guided'].includes(activeSession.mode);
  byId('activity-next').hidden = activeSession.mode !== 'model';
  byId('activity-audio').hidden = true;
  byId('activity-stop-audio').hidden = true;
  byId('activity-highlight').hidden = true;
  byId('activity-highlight').dataset.used = '';
  highlightIndex = -1;
  renderActivityItem(selected);
  const practiceAudioPrompt = practice ? corpusPracticeAudioPrompt(previewPools, activeSession, selected) : undefined;
  if (practice && activeReader) byId('activity-highlight').hidden = false;
  if (selected.stimulus === 'audio') {
    setResponseControlsEnabled(Boolean(activeSession.current.requiredStimulus));
    byId('activity-audio').textContent = 'الاستماع';
    byId('activity-audio').hidden = false;
    byId('activity-stop-audio').hidden = false;
    byId('activity-audio-status').textContent = activeSession.current.requiredStimulus
      ? 'تم تشغيل الصوت. يمكنك الإجابة أو الاستماع مجددًا.'
      : 'استمع إلى الصوت قبل الإجابة. إذا كان الصوت معطّلًا، فعّله من الإعدادات.';
  } else if (practice && (practiceAudioPrompt
    ? unwrap(catalog.get(practiceAudioPrompt)).pronunciationText : activeItem.pronunciationText)
    && selectedProfile.preferences.audioEnabled) {
    byId('activity-audio').textContent = 'الاستماع';
    byId('activity-audio').hidden = false;
    byId('activity-stop-audio').hidden = false;
  } else if (practiceAudioPrompt) {
    byId('activity-audio-status').textContent = selectedProfile.preferences.audioEnabled
      ? 'الصوت غير متاح؛ يمكن متابعة التدريب مع النص أو مساعدة شخص بالغ.'
      : 'الصوت معطّل؛ يمكن متابعة التدريب مع النص أو تفعيله من الإعدادات.';
  }
}

async function chooseResponse(response) {
  const revision = activityViewRevision;
  const item = activeItem;
  const readingPractice = byId('activity-options').dataset.readingPractice === 'true';
  const controls = [...byId('activity-options').querySelectorAll('button, select, input')];
  const focusedControl = controls.find(control => control === document.activeElement);
  controls.forEach(control => { control.disabled = true; });
  await perform(async () => {
    requireActivityMedia();
    const request = {
      profileId: selectedProfile.id, sessionId: activeSession.id,
      item: { id: item.id, version: item.version }, ...response
    };
    if (responsePhase === 'first') {
      const saved = unwrap(await runner.submit(request));
      if (!isCurrentActivity(revision, request.profileId, request.sessionId) || activeItem !== item) return;
      activeSession = saved.session;
      if (activeSession.completedAt) completedActivityState = saved.state;
      activeReader?.markResponded();
      responsePhase = activeSession.mode === 'guided' ? 'done' : 'correction';
      const form = byId('activity-observation-form');
      if (form) {
        form.reset();
        form.querySelector('[data-observation-support]').hidden = true;
        form.querySelector('button[type="submit"]').textContent = 'حفظ إعادة الملاحظة';
      }
      byId('activity-feedback').dataset.status = 'answered';
      byId('activity-feedback').textContent = activeSession.mode === 'guided'
        ? readingPractice
          ? 'حُفظ تأكيد التدريب فقط؛ لم تُحفظ الاختيارات ولم تُحتسب درجة. يمكنك المتابعة.'
          : 'حُفظ التدريب دون درجة. يمكنك المتابعة.'
        : 'حُفظت الإجابة الأولى. يمكنك المحاولة مجددًا أو المتابعة.';
      byId('activity-next').hidden = false;
      if (activeReader) byId('activity-highlight').hidden = false;
      const selected = activeSession.selection.items.find(item => item.content.id === activeItem.id
        && item.content.version === activeItem.version);
      if ((selected.stimulus === 'audio' || activeItem.pronunciationText) && selectedProfile.preferences.audioEnabled) {
        byId('activity-audio').textContent = 'الاستماع بعد الإجابة';
        byId('activity-audio').hidden = false;
        byId('activity-stop-audio').hidden = false;
      }
    } else {
      const saved = unwrap(await runner.correct(request));
      if (!isCurrentActivity(revision, request.profileId, request.sessionId) || activeItem !== item) return;
      activeSession = saved;
      responsePhase = 'done';
      byId('activity-feedback').dataset.status = 'corrected';
      byId('activity-feedback').textContent = 'حُفظت المحاولة الإضافية دون تغيير الإجابة الأولى.';
    }
  });
  if (activityViewRevision !== revision || activeItem !== item) return;
  if (responsePhase !== 'done' && byId('activity-media-missing').hidden) {
    const selected = activeSession?.selection.items.find(item => item.content.id === activeItem?.id
      && item.content.version === activeItem?.version);
    const waitingForAudio = responsePhase === 'first' && selected?.stimulus === 'audio'
      && !activeSession.current?.requiredStimulus;
    controls.forEach(control => { control.disabled = waitingForAudio; });
  }
  restoreResponseFocus(focusedControl);
}

async function playActivityAudio() {
  const revision = activityViewRevision;
  const session = activeSession;
  const item = activeItem;
  const profile = selectedProfile;
  const selected = session.selection.items.find(candidate => candidate.content.id === item.id
    && candidate.content.version === item.version);
  const required = selected.stimulus === 'audio' && responsePhase === 'first';
  const practiceAudioPrompt = corpusPracticeAudioPrompt(previewPools, session, selected);
  const audioPrompt = selected.stimulus === 'audio' ? selected.prompt : practiceAudioPrompt;
  const audioItem = audioPrompt ? unwrap(catalog.get(audioPrompt)) : item;
  const blueprint = publishedRelease.assessments.find(record => record.id === session.selection.assessment?.id
    && record.version === session.selection.assessment?.version);
  const skill = publishedRelease.skills.find(record => record.id === session.skillId);
  const responded = !session.current && session.mode !== 'model';
  const sameView = () => isCurrentActivity(revision, profile.id, session.id) && activeItem === item;
  if (required) setResponseControlsEnabled(false);
  try {
    const playback = await pronunciation.speak({
      content: { id: audioItem.id, version: audioItem.version }, text: audioItem.pronunciationText,
      context: contextForContent(audioItem), mode: session.mode, construct: skill.construct, responded,
      audioEnabled: profile.preferences.audioEnabled, allowedStimuli: blueprint?.allowedStimuli || [],
      locale: arabicPack.locale, voiceId: profile.preferences.voiceId
    });
    if (!sameView()) return;
    const alreadyPresented = Boolean(activeSession.current?.requiredStimulus);
    if (!playback.ok && required && !alreadyPresented) {
      byId('activity-audio-status').textContent = 'تعذر تشغيل الصوت.';
      offerAdultReading(audioItem, { revision, session, item, profile });
      return;
    }
    if (!playback.ok && required) {
      byId('activity-audio-status').textContent = alreadyPresented
        ? 'تعذرت إعادة تشغيل الصوت؛ يمكنك الإجابة أو المحاولة مجددًا.'
        : 'تعذر تشغيل الصوت؛ لن تُسجّل الإجابة قبل الاستماع.';
    } else if (!playback.ok && practiceAudioPrompt) {
      byId('activity-audio-status').textContent = 'تعذر تشغيل الصوت؛ يمكن متابعة التدريب مع النص أو المحاولة مجددًا.';
    }
    const outcome = unwrap(playback);
    if (outcome === 'unavailable') {
      let message = 'الصوت غير متاح؛ يمكن المتابعة مع النص أو مساعدة شخص بالغ.';
      if (required && !alreadyPresented) {
        byId('activity-audio-status').textContent = 'لا يتوفر صوت عربي على هذا الجهاز.';
        offerAdultReading(audioItem, { revision, session, item, profile });
        return;
      }
      if (required) message = 'إعادة تشغيل الصوت غير متاحة؛ يمكنك الإجابة أو المحاولة مجددًا.';
      byId('activity-audio-status').textContent = message;
      return;
    }
    if (!practiceAudioPrompt) {
      const request = {
        profileId: profile.id, sessionId: session.id, item: { id: item.id, version: item.version }
      };
      const saved = unwrap(required ? await runner.recordStimulus(request)
        : await runner.recordHelp({ ...request, kind: 'audio' }));
      if (!sameView()) return;
      activeSession = saved;
    }
    byId('activity-audio-status').textContent = outcome === 'tts-preview'
      ? 'تم تشغيل صوت تجريبي غير مراجع.' : 'تم تشغيل الصوت.';
  } finally {
    if (required && sameView() && responsePhase === 'first') {
      setResponseControlsEnabled(Boolean(activeSession.current?.requiredStimulus));
    }
  }
}

// Silent fallback (no Arabic voice): an adult reads the stimulus aloud; that presentation is recorded like playback.
function offerAdultReading(audioItem, view) {
  const status = byId('activity-audio-status');
  if (status.parentElement.querySelector('#activity-adult-reading')) return;
  const panel = document.createElement('div');
  panel.id = 'activity-adult-reading';
  panel.className = 'adult-reading';
  const reveal = document.createElement('details');
  const summary = document.createElement('summary');
  summary.textContent = 'للشخص البالغ: افتح لترى النص واقرأه للطفل بصوت واضح';
  const text = document.createElement('p');
  text.lang = 'ar';
  text.dir = 'rtl';
  text.className = 'adult-reading-text';
  text.textContent = audioItem.pronunciationText || audioItem.displayText;
  const done = document.createElement('button');
  done.type = 'button';
  done.id = 'activity-adult-read';
  done.textContent = 'قرأتُ النص للطفل';
  done.addEventListener('click', () => perform(async () => {
    const saved = unwrap(await runner.recordStimulus({
      profileId: view.profile.id, sessionId: view.session.id, item: { id: view.item.id, version: view.item.version }
    }));
    if (!isCurrentActivity(view.revision, view.profile.id, view.session.id) || activeItem !== view.item) return;
    activeSession = saved;
    panel.remove();
    status.textContent = 'قرأ شخص بالغ النص. يمكن للطفل أن يجيب الآن.';
    setResponseControlsEnabled(true);
  }, done));
  reveal.append(summary, text);
  panel.append(reveal, done);
  status.after(panel);
}

async function highlightActivity() {
  const revision = activityViewRevision;
  const sessionId = activeSession.id;
  const profileId = selectedProfile.id;
  const item = activeItem;
  const saved = unwrap(await runner.recordHelp({
    profileId, sessionId, item: { id: item.id, version: item.version }, kind: 'highlight'
  }));
  if (!isCurrentActivity(revision, profileId, sessionId) || activeItem !== item) return;
  activeSession = saved;
  highlightIndex = (highlightIndex + 1) % item.exactGraphemes.length;
  unwrap(activeReader.setHighlight({ start: highlightIndex, end: highlightIndex + 1 }));
  byId('activity-highlight').dataset.used = 'true';
}

async function nextActivity() {
  requireActivityMedia();
  const revision = activityViewRevision;
  const profileId = selectedProfile.id;
  const session = activeSession;
  if (session.mode === 'model' && session.current) {
    const saved = unwrap(await runner.advanceModel({
      profileId, sessionId: session.id, item: session.current.item
    }));
    if (!isCurrentActivity(revision, profileId, session.id)) return;
    activeSession = saved.session;
  }
  await presentActivity();
}

const strengthWording = Object.freeze({
  demonstrated: 'ظهرت أدلة مستقلة على الإتقان',
  retain: 'نجحت المراجعة الأخيرة',
  accurate: 'إجابات دقيقة في التدريب'
});
const supportWording = Object.freeze({
  'conflicting-evidence': 'الأدلة متباينة؛ يفيد تدريب موجه قصير',
  'review-due': 'حان موعد المراجعة',
  'low-accuracy': 'إجابات غير دقيقة غالبًا؛ يفيد التدريب الموجه'
});

function dueReviewSkillIds(progress) {
  const now = Date.now();
  return progress.reviewSchedules.filter(schedule => Date.parse(schedule.dueAt) <= now
    && progress.skillStates.some(state => state.skillId === schedule.skillId
      && ['demonstrated', 'retain', 'review-needed'].includes(state.state)))
    .map(schedule => schedule.skillId);
}

function insightList(title, entries, wording, emptyText) {
  const section = document.createElement('section');
  section.className = 'family-insight';
  const heading = document.createElement('h3');
  heading.textContent = title;
  section.append(heading);
  if (!entries.length) {
    const empty = document.createElement('p');
    empty.className = 'hint';
    empty.textContent = emptyText;
    section.append(empty);
    return section;
  }
  const list = document.createElement('ul');
  for (const entry of entries) {
    const item = document.createElement('li');
    const name = document.createElement('bdi');
    name.dir = 'auto';
    name.textContent = skillName(skillFor(entry.skillId));
    const accuracy = entry.accuracy === undefined ? '' : ` (${Math.round(entry.accuracy * 100)}٪ صحيحة)`;
    item.append(name, `: ${wording[entry.reason]}${accuracy}`);
    list.append(item);
  }
  section.append(list);
  return section;
}

function familyOverview(progress, skills) {
  const insights = summarizeFamilyProgress({
    skillIds: skills.map(skill => skill.id), skillStates: progress.skillStates, attempts: progress.attempts,
    sessions: progress.sessions, dueSkillIds: dueReviewSkillIds(progress)
  });
  const { counts } = insights;
  const overview = document.createElement('section');
  overview.id = 'family-overview';
  overview.setAttribute('aria-label', 'نظرة عامة على التقدم');
  const totals = document.createElement('p');
  totals.className = 'family-totals';
  totals.textContent = `التقدم العام: ${counts.demonstrated} من ${counts.total} مهارة ظهرت عليها أدلة مستقلة، `
    + `${counts.practicing} قيد التدريب، و${counts.started} مهارة بدأ العمل عليها.`;
  const meter = document.createElement('progress');
  meter.max = Math.max(counts.total, 1);
  meter.value = counts.demonstrated;
  meter.setAttribute('aria-label', 'نسبة المهارات التي ظهرت عليها أدلة مستقلة');
  overview.append(totals, meter,
    insightList('نقاط القوة', insights.strengths, strengthWording,
      'ستظهر نقاط القوة بعد بعض الإجابات أو التحققات المستقلة.'),
    insightList('تحتاج إلى دعم', insights.needsSupport, supportWording,
      'لا توجد مهارة تحتاج إلى دعم خاص حاليًا.'));
  return overview;
}

async function updateDashboard() {
  const revision = ++dashboardViewRevision;
  const profileId = selectedProfile.id;
  const summary = byId('dashboard-summary');
  summary.textContent = 'جارٍ تحميل ملخص الأسرة…';
  const progress = await progressForProfile();
  if (revision !== dashboardViewRevision || selectedProfile?.id !== profileId) return;
  const { compatible, incompatible } = currentProgress(progress);
  const skills = unwrap(curriculum.list());
  summary.replaceChildren();
  if (skills.length === 0) {
    summary.textContent = 'لا توجد مهارات منشورة ومعتمدة في هذه الحزمة بعد.'
      + (incompatible.size ? ' توجد أدلة محفوظة لإصدار مختلف ولم تُحذف.' : '');
    return;
  }
  summary.append(familyOverview(compatible, skills));
  const stateById = new Map(progress.skillStates.map(state => [state.skillId, state]));
  const startedSkillIds = new Set([
    ...progress.sessions.map(session => session.skillId),
    ...progress.attempts.map(attempt => attempt.skill.id)
  ]);
  const availableSkillIds = new Set(supportedActivities(compatible, incompatible, true)
    .map(activity => activity.primarySkillId));
  const started = document.createElement('ul');
  const notStarted = document.createElement('ul');
  const labels = {
    'not-introduced': 'لم تُقدَّم بعد', introduced: 'مقدمة', practicing: 'قيد التدريب',
    learning: 'قيد التعلم', demonstrated: 'ظهرت أدلة مستقلة', retain: 'مراجعة ناجحة',
    'review-needed': 'تحتاج إلى مراجعة'
  };
  for (const skill of skills) {
    const state = stateById.get(skill.id);
    const item = document.createElement('li');
    if (incompatible.has(skill.id)) {
      item.textContent = `${skillName(skill)}: الأدلة محفوظة لإصدار مختلف ولا تُحتسب تلقائيًا لهذا الإصدار.`;
      started.append(item);
      continue;
    }
    const schedule = progress.reviewSchedules.find(record => record.skillId === skill.id);
    const due = schedule && Date.parse(schedule.dueAt) <= Date.now()
      && ['demonstrated', 'retain', 'review-needed'].includes(state?.state);
    const status = due ? 'review-needed' : state?.state || 'not-introduced';
    const evidence = state?.independentAttemptIds.length || 0;
    const sessions = state?.sessionIds.length || 0;
    const supported = progress.attempts.filter(attempt => attempt.skill.id === skill.id
      && attempt.independence !== 'independent').length;
    const detail = evidence ? `${evidence} إجابات مستقلة في ${sessions} جلسات` : 'أدلة مستقلة محدودة';
    const support = supported ? `، ${supported} بمساعدة أو في تدريب موجه` : '';
    const demonstrated = state?.demonstratedAt
      ? `، ظهر الدليل المستقل في: ${new Intl.DateTimeFormat('ar', { dateStyle: 'medium', timeZone: 'UTC' })
        .format(new Date(state.demonstratedAt))}` : '';
    const conflict = state?.reasonCodes.includes('conflicting-evidence') ? '، الأدلة متباينة وتحتاج إلى متابعة' : '';
    const hasStarted = (state && state.state !== 'not-introduced') || startedSkillIds.has(skill.id);
    const statusLabel = status === 'not-introduced' && hasStarted ? 'بدأ نشاط' : labels[status];
    const description = `: ${statusLabel} — ${detail}${support}${demonstrated}${conflict}.`;
    if (availableSkillIds.has(skill.id)) {
      const link = document.createElement('button');
      link.type = 'button';
      link.className = 'family-skill-link';
      link.dataset.familySkillId = skill.id;
      link.textContent = skillName(skill);
      link.addEventListener('click', () => perform(() => chooseFamilySkill(skill.id), link));
      item.append(link, description);
    } else {
      item.textContent = `${skillName(skill)}${description}`;
      if (!hasStarted) item.append(' لا يوجد نشاط متاح لهذه المهارة حاليًا.');
    }
    (hasStarted ? started : notStarted).append(item);
  }
  if ([...incompatible].some(id => !skills.some(skill => skill.id === id))) {
    const notice = document.createElement('p');
    notice.textContent = 'يوجد تقدم محفوظ لإصدار مختلف من مهارة غير موجودة في الحزمة الحالية.';
    summary.append(notice);
  }
  const currentItems = new Set(publishedRelease.items.map(item => `${item.id}\u0000${item.version}`));
  if (progress.attempts.some(attempt => !currentItems.has(`${attempt.item.id}\u0000${attempt.item.version}`))) {
    const notice = document.createElement('p');
    notice.textContent = 'بعض الأدلة مرتبطة بإصدارات محتوى تغيرت أو سُحبت؛ تبقى الإجابات الأصلية محفوظة.';
    summary.append(notice);
  }
  const reviewable = compatible.reviewSchedules.filter(schedule => {
    const state = compatible.skillStates.find(record => record.skillId === schedule.skillId);
    return state?.demonstratedAt && ['demonstrated', 'retain', 'review-needed'].includes(state.state);
  });
  const now = Date.now();
  const due = reviewable.filter(schedule => Date.parse(schedule.dueAt) <= now);
  const upcoming = reviewable.filter(schedule => Date.parse(schedule.dueAt) > now)
    .sort((left, right) => Date.parse(left.dueAt) - Date.parse(right.dueAt));
  const review = document.createElement('p');
  review.textContent = due.length ? `مراجعات حان موعدها: ${due.length}` : 'لا توجد مراجعات جاهزة حاليًا.';
  summary.append(review);
  if (due.length) {
    const openReviews = document.createElement('button');
    openReviews.type = 'button';
    openReviews.className = 'secondary';
    openReviews.textContent = 'عرض المراجعات';
    openReviews.addEventListener('click', () => perform(async () => {
      showPage('home');
      await chooseHome('review');
    }, openReviews));
    summary.append(openReviews);
  }
  if (upcoming.length) {
    const dates = document.createElement('details');
    const title = document.createElement('summary');
    title.textContent = `مواعيد المراجعة القادمة (${upcoming.length})`;
    const list = document.createElement('ul');
    const formatter = new Intl.DateTimeFormat('ar', { dateStyle: 'medium' });
    for (const schedule of upcoming) {
      const item = document.createElement('li');
      const date = document.createElement('time');
      date.dateTime = schedule.dueAt;
      date.textContent = formatter.format(new Date(schedule.dueAt));
      item.append(`${skillName(skillFor(schedule.skillId))}: `, date);
      list.append(item);
    }
    dates.append(title, list);
    summary.append(dates);
  }
  const suggestions = suggestionsFor(progress, true);
  const recommendation = document.createElement('p');
  recommendation.textContent = suggestions.length ? 'اقتراحات اختيارية:' : 'لا يوجد اقتراح إضافي متاح حاليًا.';
  summary.append(recommendation);
  if (suggestions.length) {
    const activities = supportedActivities(compatible, incompatible, true);
    const list = document.createElement('div');
    for (const [index, suggestion] of suggestions.entries()) {
      const activity = activities.find(record => record.id === suggestion.activityId);
      if (!activity) throw new Error('Recommended activity is unavailable');
      const status = activityAvailability(activity, compatible, false);
      const row = document.createElement('p');
      const description = document.createElement('span');
      description.id = `family-recommendation-note-${index}`;
      description.textContent = [suggestion.parentWording, status.message].filter(Boolean).join(' ');
      const start = document.createElement('button');
      start.type = 'button';
      start.className = 'secondary';
      start.dataset.familyRecommendationActivityId = activity.id;
      start.disabled = Boolean(status.disabled || status.missingReview);
      start.setAttribute('aria-describedby', description.id);
      const objective = document.createElement('bdi');
      objective.dir = 'auto';
      objective.textContent = skillName(skillFor(activity.primarySkillId));
      start.append(`${activityLabels[activity.mode]}: `, objective);
      start.addEventListener('click', () => perform(() => openActivity(activity), start));
      row.append(description, ' ', start);
      list.append(row);
    }
    summary.append(list);
  }
  const heading = document.createElement('p');
  heading.textContent = started.children.length
    ? 'مهارات بدأ طفلك العمل عليها:'
    : 'لم تبدأ أي مهارة في الحزمة الحالية بعد. اختر مهارة من القائمة للبدء.';
  summary.append(heading);
  if (started.children.length) summary.append(started);
  if (notStarted.children.length) {
    const details = document.createElement('details');
    const label = document.createElement('summary');
    const hint = document.createElement('p');
    label.textContent = `مهارات لم تبدأ بعد (${notStarted.children.length})`;
    hint.className = 'hint';
    hint.textContent = 'اختر اسم المهارة لفتح أنشطتها والبدء بالتعلّم.';
    details.append(label, hint, notStarted);
    summary.append(details);
  }
}

function updateNetworkStatus() {
  byId('network-status').textContent = navigator.onLine ? 'الجهاز متصل.' : 'الجهاز غير متصل.';
}

async function registerOffline() {
  const status = byId('offline-status');
  if (!('serviceWorker' in navigator)) {
    status.textContent = 'العمل دون اتصال غير مدعوم في هذا المتصفح.';
    return;
  }
  let registration;
  try {
    registration = await navigator.serviceWorker.getRegistration('./');
    if (registration?.active && !navigator.onLine) {
      status.textContent = 'تتوفر حزمة التطبيق المحفوظة للاستخدام دون اتصال.';
      return;
    }
    registration = await navigator.serviceWorker.register('./service-worker.js', { scope: './', type: 'module' });
    if (!registration.active) {
      const worker = registration.installing || registration.waiting;
      if (!worker) throw new Error('No service worker is installing');
      await new Promise((resolve, reject) => {
        function checkState() {
          if (worker.state === 'activated') resolve();
          else if (worker.state === 'redundant') reject(new Error('Offline package installation failed'));
        }
        worker.addEventListener('statechange', checkState);
        checkState();
      });
    }
    status.textContent = 'حُفظت حزمة التطبيق على هذا الجهاز للاستخدام دون اتصال.';
  } catch (error) {
    console.error('Offline installation failed:', error);
    status.textContent = registration?.active
      ? 'تتوفر الحزمة المحفوظة؛ تعذر التحقق من التحديث.'
      : 'تعذر حفظ حزمة العمل دون اتصال. تحقق من الاتصال وأعد تحميل الصفحة.';
  }
}

async function loadRelease(languages) {
  const response = await fetch(new URL('../content/release.json', import.meta.url));
  if (!response.ok) throw new Error(`Content package could not be loaded: ${response.status}`);
  publishedRelease = unwrap(await verifyRelease(await response.json()));
  unwrap(await installRelease({ database, registry: languages, release: publishedRelease }));
  curriculum = unwrap(createCurriculumRegistry({ skills: publishedRelease.skills, rubrics: publishedRelease.rubrics }));
  catalog = unwrap(createContentCatalog({ items: publishedRelease.items, languages, skills: curriculum }));
  runner = createActivityRunner({ database, registry: languages, catalog, explorationMode: EXPLORE_BY_DEFAULT });
  pronunciation = createPronunciationService({
    catalog, assets: publishedRelease.id === null ? [] : publishedRelease.pronunciationAssets,
    baseUrl: new URL('../', import.meta.url).href
  });
  if (publishedRelease.items.some(item => Object.values(item.review)
    .some(decision => !['approved', 'not-applicable'].includes(decision.status)))) {
    const error = new Error('Published content requires completed reviews');
    error.code = 'REVIEW_REQUIRED';
    throw error;
  }
}

async function loadPreview(languages, bundle) {
  publishedRelease = {
    id: bundle.manifest.corpusId, skills: bundle.skills, rubrics: bundle.rubrics, items: bundle.items,
    assessments: bundle.assessments, activityDefinitions: bundle.activityDefinitions,
    pronunciationAssets: bundle.pronunciationAssets
  };
  curriculum = unwrap(createCurriculumRegistry({ skills: bundle.skills, rubrics: bundle.rubrics }));
  catalog = unwrap(createContentCatalog({
    items: bundle.items, languages, skills: curriculum, unreviewedPreview: true
  }));
  previewPools = createCorpusPools({ sets: bundle.sets, reviewPools: bundle.reviewPools });
  unwrap(await installCorpusPreview({ database, registry: languages, bundle }));
  runner = createActivityRunner({
    database, registry: languages, catalog, corpusPools: previewPools, explorationMode: EXPLORE_BY_DEFAULT
  });
  pronunciation = createPronunciationService({
    catalog, assets: bundle.pronunciationAssets, unreviewedPreview: true,
    baseUrl: new URL('../', import.meta.url).href
  });
  const select = byId('preview-skill');
  const category = byId('preview-category');
  const skills = [...bundle.skills].sort((left, right) => left.level - right.level);
  for (const [groupId, label] of skillGroups) {
    const members = skills.filter(skill => skillGroup(skill) === groupId);
    if (!members.length) continue;
    const categoryOption = document.createElement('option');
    categoryOption.value = groupId;
    categoryOption.textContent = label;
    category.append(categoryOption);
    const group = document.createElement('optgroup');
    group.label = label;
    group.dataset.group = groupId;
    for (const skill of members) {
      const option = document.createElement('option');
      option.value = skill.id;
      option.dir = 'auto';
      option.dataset.group = groupId;
      option.textContent = skillName(skill);
      group.append(option);
    }
    select.append(group);
  }
  const initialGroup = [...category.options].some(option => option.value === 'letters') ? 'letters' : category.value;
  selectSkillGroup(initialGroup, 'ar.recognize.ba');
  byId('preview-skill-control').hidden = false;
  byId('preview-cache-status').textContent = bundle.manifestIntegrity === 'unverified-legacy'
    ? 'نسخة قديمة محفوظة؛ لم يتم التحقق من سلامة فهرس المحتوى.'
    : bundle.offline ? 'نسخة محفوظة دون اتصال.' : 'نسخة محفوظة على الجهاز.';
  if (bundle.recoveredFromCorruption) {
    byId('preview-cache-status').textContent += ' تم استرداد نسخة المعاينة بعد تعذر التحقق من نسخة سابقة؛ لم تُحذف النسخ السابقة.';
  }
}

function bindEvents() {
  byId('create-profile-form').addEventListener('submit', event => {
    event.preventDefault();
    perform(async () => {
      const input = byId('new-profile-name');
      unwrap(await repositories.profiles.create({
        languagePackId: 'ar', languagePackVersion: 1, preferences: defaults, displayName: input.value
      }));
      input.value = '';
      await showProfiles();
    }, event.submitter || byId('create-profile'));
  });
  byId('rename-profile-form').addEventListener('submit', event => {
    event.preventDefault();
    byId('profile-name-status').textContent = '';
    perform(async () => {
      const profile = selectedProfile;
      const renamed = unwrap(await repositories.profiles.rename({
        profileId: profile.id, displayName: byId('profile-display-name').value
      }));
      if (selectedProfile?.id !== profile.id) return;
      selectedProfile = renamed;
      selectedProfileLabel = renamed.displayName;
      byId('selected-profile').textContent = selectedProfileLabel;
      byId('profile-display-name').value = selectedProfileLabel;
      byId('profile-name-status').textContent = 'حُفظ الاسم على هذا الجهاز.';
    }, event.submitter || byId('rename-profile-form').querySelector('button'));
  });
  byId('switch-profile').addEventListener('click', event => perform(showProfiles, event.currentTarget));
  for (const [id, choice] of [
    ['choose-letters', 'letters'], ['choose-decoding', 'decoding'], ['choose-reading', 'reading'], ['choose-review', 'review'],
    ['choose-free', 'free'], ['repeat-free', 'free']
  ]) {
    byId(id).addEventListener('click', event => perform(() => chooseHome(choice), event.currentTarget));
  }
  document.querySelectorAll('.home-back').forEach(button =>
    button.addEventListener('click', () => perform(() => chooseHome('home'), button)));
  byId('return-to-skill').addEventListener('click', event => perform(returnToPreviousSkill, event.currentTarget));
  byId('preview-category').addEventListener('change', event => {
    selectSkillGroup(event.currentTarget.value);
    perform(updateHome);
  });
  byId('preview-skill').addEventListener('change', event => {
    const option = event.currentTarget.selectedOptions[0];
    if (option) selectSkillGroup(option.dataset.group, option.value);
    perform(updateHome);
  });
  byId('free-practice').addEventListener('change', () => perform(updateHome));
  document.querySelectorAll('[data-page]').forEach(button => button.addEventListener('click', () => {
    if (button.dataset.page === 'home') {
      homeChoice = 'home';
      focusedSkillId = undefined;
      prerequisiteTrail = [];
      byId('free-practice').checked = EXPLORE_BY_DEFAULT;
    }
    showPage(button.dataset.page);
    if (button.dataset.page === 'dashboard') perform(updateDashboard);
    if (button.dataset.page === 'home') perform(updateHome);
    if (button.dataset.page === 'settings') refreshVoices().catch(showError);
    if (button.dataset.page === 'play' || button.dataset.page === 'pictures') {
      perform(() => openGamePage(button.dataset.page));
    }
  }));
  // The two games open inside the workspace; keep the anchors for no-JS and for tests.
  for (const id of ['choose-play', 'choose-pictures']) {
    byId(id).addEventListener('click', event => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey
        || event.shiftKey || event.altKey) return;
      event.preventDefault();
      perform(() => openGamePage(id === 'choose-play' ? 'play' : 'pictures'));
    });
  }
  globalThis.speechSynthesis?.addEventListener?.('voiceschanged', () => refreshVoices().catch(showError));
  byId('activity-next').addEventListener('click', event => {
    const button = event.currentTarget;
    const revision = activityViewRevision;
    const profileId = selectedProfile?.id;
    const sessionId = activeSession?.id;
    const restoreFocus = document.activeElement === button;
    perform(nextActivity, button).then(() => {
      if (restoreFocus && isCurrentActivity(revision, profileId, sessionId)
        && document.hasFocus() && document.activeElement === document.body) byId('activity-title').focus();
    });
  });
  byId('activity-leave').addEventListener('click', event => perform(async () => {
    showPage('home');
    const revision = activityViewRevision;
    const profileId = selectedProfile.id;
    await updateHome();
    if (activityViewRevision === revision && selectedProfile?.id === profileId && !byId('home-page').hidden) {
      byId('home-title').focus();
    }
  }, event.currentTarget));
  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing || event.repeat
      || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey
      || byId('activity-page').hidden || byId('delete-dialog').open) return;
    const target = event.target;
    if (target instanceof HTMLElement
      && (target.isContentEditable || target.matches('input, select, textarea'))) return;
    event.preventDefault();
    byId('activity-leave').click();
  });
  byId('activity-audio').addEventListener('click', event => {
    const button = event.currentTarget;
    const revision = activityViewRevision;
    const item = activeItem;
    const restoreFocus = document.activeElement === button;
    perform(playActivityAudio, button).then(() => {
      if (restoreFocus && activityViewRevision === revision && activeItem === item && document.hasFocus()
        && document.activeElement === document.body && !button.hidden) {
        button.focus();
      }
    });
  });
  byId('activity-stop-audio').addEventListener('click', () => pronunciation.stop());
  byId('activity-highlight').addEventListener('click', event => perform(highlightActivity, event.currentTarget));
  byId('settings-form').addEventListener('submit', event => {
    event.preventDefault();
    perform(async () => {
      const form = event.currentTarget;
      const profile = selectedProfile;
      const preferences = {
        ...profile.preferences,
        textScale: Number(form.elements.textScale.value),
        highContrast: form.elements.highContrast.checked,
        reducedMotion: form.elements.reducedMotion.checked,
        audioEnabled: form.elements.audioEnabled.checked
      };
      if (form.elements.voiceId.value) preferences.voiceId = form.elements.voiceId.value;
      else delete preferences.voiceId;
      const updatedProfile = unwrap(await repositories.profiles.update({ profileId: profile.id, preferences }));
      if (selectedProfile?.id !== profile.id) return;
      selectedProfile = updatedProfile;
      applyPreferences(preferences);
      byId('settings-message').textContent = 'حُفظت الإعدادات على هذا الجهاز.';
    }, event.submitter);
  });
  byId('export-profile').addEventListener('click', event => perform(async () => {
    const backup = unwrap(await exportProfile({ database, profileId: selectedProfile.id }));
    const url = URL.createObjectURL(new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'arabic-reading-v2-profile.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }, event.currentTarget));
  byId('restore-file').addEventListener('change', event => {
    const input = event.currentTarget;
    perform(async () => {
      const file = input.files[0];
      if (!file) return;
      let backup;
      try {
        backup = JSON.parse(await file.text());
      } catch (error) {
        if (!(error instanceof SyntaxError)) throw error;
        error.code = 'INVALID_BACKUP';
        throw error;
      } finally {
        input.value = '';
      }
      unwrap(await restoreProfile({ database, backup, conflictPolicy: 'reject' }));
      await showProfiles();
    });
  });
  byId('delete-profile').addEventListener('click', () => {
    const dialog = byId('delete-dialog');
    dialog.returnValue = '';
    dialog.showModal();
  });
  byId('delete-dialog').querySelector('[value="confirm"]').addEventListener('click', event => {
    event.preventDefault();
    const profileId = selectedProfile.id;
    byId('delete-dialog').close();
    perform(async () => {
      unwrap(await repositories.profiles.delete({ profileId, confirmed: true }));
      await showProfiles();
    }, event.currentTarget);
  });
  window.addEventListener('online', updateNetworkStatus);
  window.addEventListener('offline', updateNetworkStatus);
  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    if (unreviewedPreview) return;
    installPrompt = event;
    byId('install-app').hidden = false;
  });
  byId('install-app').addEventListener('click', event => perform(async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    installPrompt = undefined;
    byId('install-app').hidden = true;
  }, event.currentTarget));
}

function clearSnapshotChoice() {
  const url = new URL(location.href);
  if (!url.searchParams.has('snapshot')) return;
  url.searchParams.delete('snapshot');
  history.replaceState(history.state, '', url.href);
}

function showPreviewRecovery(error) {
  if (!unreviewedPreview || error.snapshotRecovery !== 'recover-network') return;
  for (const [id, source] of [
    ['preview-recover-network', 'recover-network'], ['preview-recover-legacy', 'legacy-cache']
  ]) {
    const url = new URL(location.href);
    url.searchParams.set('snapshot', source);
    byId(id).href = url.href;
  }
  byId('preview-recover-legacy').hidden = !error.legacySnapshotPresent;
  byId('preview-recovery').hidden = false;
}

let playPageMount;
let picturesPageMount;

const gameLoadFailure = 'تعذّر فتح اللعبة. تحقّق من الاتصال ثم أعد المحاولة.';

function describeGameError(error) {
  return error?.code ? `${error.code}: ${error.message}` : String(error?.message || error);
}

// Both games run inside the workspace: each page is imported then mounted once, so
// switching tabs never reloads the app nor drops the selected profile.
function mountPlayPage() {
  if (playPageMount) return playPageMount;
  playPageMount = (async () => {
    const host = byId('play-embed');
    const [embed, quick] = await Promise.all([import('./games/embed.js'), import('./quick-preview.js')]);
    host.replaceChildren();
    host.append(await embed.importSection('./quick-preview.html', { prefix: 'play-' }));
    embed.embedNavigation(host, page => perform(() => openGamePage(page)));
    // Retry and cache clearing reuse this same host, so a corpus failure stays recoverable.
    let failure;
    const started = await quick.startQuickPreview(embed.scopeDocument(host, 'play-'), {
      embedded: true,
      recoverCache: true,
      onCacheCleared: retryPlayPage,
      onError: error => { failure = error; }
    });
    if (started === false) throw failure || new Error('The quick-preview corpus could not be loaded');
    byId('play-status').textContent = '';
  })().catch(error => {
    playPageMount = undefined;
    byId('play-status').textContent = `${gameLoadFailure} (${describeGameError(error)})`;
  });
  return playPageMount;
}

function retryPlayPage() {
  playPageMount = undefined;
  return mountPlayPage();
}

function mountPicturesPage() {
  if (picturesPageMount) return picturesPageMount;
  picturesPageMount = (async () => {
    const host = byId('pictures-embed');
    const [embed, pictures] = await Promise.all([
      import('./games/embed.js'), import('./games/picture-game-page.js')
    ]);
    host.replaceChildren();
    host.append(await embed.importSection('./picture-game.html', { prefix: 'pictures-' }));
    embed.embedNavigation(host, page => perform(() => openGamePage(page)));
    pictures.startPictureGame(embed.scopeDocument(host, 'pictures-'));
    byId('pictures-status').textContent = '';
  })().catch(error => {
    picturesPageMount = undefined;
    byId('pictures-status').textContent = `${gameLoadFailure} (${describeGameError(error)})`;
  });
  return picturesPageMount;
}

function openGamePage(page) {
  showPage(page);
  if (page === 'home') return updateHome();
  return page === 'play' ? mountPlayPage() : mountPicturesPage();
}

async function publishedReleaseIsEmpty() {
  try {
    const response = await fetch(new URL('../content/release.json', import.meta.url));
    if (!response.ok) return false;
    const release = await response.json();
    return !Array.isArray(release.items) || release.items.length === 0;
  } catch {
    return false;
  }
}

async function start() {
  const languages = createLanguageRegistry();
  unwrap(languages.register(arabicPack));
  let bundle;
  // User decision (2026-11-30 16:37): the plain page is the platform; it explores the corpus until a release ships.
  if (requestedMode === null && await publishedReleaseIsEmpty()) unreviewedPreview = true;
  if (unreviewedPreview) {
    byId('preview-banner').hidden = false;
    byId('restore-label').hidden = true;
    byId('restore-hint').hidden = true;
    byId('restore-file').hidden = true;
    byId('restore-file').disabled = true;
    byId('export-profile').hidden = true;
    byId('export-profile').disabled = true;
    byId('backup-description').textContent = 'تُحفظ المعاينة منفصلة؛ لا يمكن استيراد ملفات الإنتاج أو تصدير نتائج المعاينة.';
    byId('loading').textContent = 'جارٍ تحميل مسودة المحتوى وحفظها على هذا الجهاز…';
    byId('voice-help').textContent = 'في المعاينة يُستخدم صوت محلي غير مراجع عند توفره؛ قد يختلف النطق.';
    const snapshotSource = new URLSearchParams(location.search).get('snapshot');
    bundle = await loadCorpusPreview({
      baseUrl: new URL('../', import.meta.url).href, fetch: globalThis.fetch, caches: globalThis.caches,
      ...(snapshotSource === null ? {} : { snapshotSource })
    });
    clearSnapshotChoice();
  }
  database = unwrap(await openDatabase(bundle ? { name: bundle.databaseName } : {}));
  repositories = createRepositories({ database, registry: languages });
  if (bundle) await loadPreview(languages, bundle);
  else await loadRelease(languages);
  bindEvents();
  await showProfiles();
  updateNetworkStatus();
  byId('loading').hidden = true;
  byId('app').hidden = false;
  registerOffline();
}

start().catch(error => {
  clearSnapshotChoice();
  byId('loading').textContent = 'تعذر بدء التطبيق. يمكن إعادة تحميل الصفحة أو العودة إلى الألعاب الحالية.';
  showError(error);
  showPreviewRecovery(error);
});
