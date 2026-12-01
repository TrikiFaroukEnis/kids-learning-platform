import { renderPictogram, sceneFor } from './pictograms.js';

const ILLUSTRATED_PRINT_TYPES = new Set(['page', 'cover', 'spread']);
const PROMPT_TARGETS = Object.freeze({
  'ar.prompt.print.find-picture': 'picture',
  'ar.prompt.print.find-text': 'text',
  'ar.prompt.print.find-title': 'title',
  'ar.prompt.print.first-page': 'first-page'
});
const TARGET_LABELS = Object.freeze({
  picture: 'الصورة', text: 'الكلمات', title: 'عنوان الكتاب', 'first-page': 'الصفحة اليمنى', 'second-page': 'الصفحة اليسرى'
});

export function isIllustratedPrint(item) {
  return item?.kind === 'print-example' && ILLUSTRATED_PRINT_TYPES.has(item.authoring?.printType);
}

/** @returns {string | undefined} the region a child should point at for a print-concept prompt. */
export function expectedPrintTarget(promptId) {
  return PROMPT_TARGETS[promptId];
}

function storySlug(item) {
  const source = item.authoring?.basedOn || item.id;
  return String(source).split('.').pop();
}

function region(document, target, className, interactive) {
  const element = document.createElement(interactive ? 'button' : 'div');
  if (interactive) element.type = 'button';
  element.className = `print-region ${className}`;
  element.dataset.printTarget = target;
  return element;
}

function sceneElement(document, item, className) {
  const scene = document.createElement('span');
  scene.className = className;
  scene.setAttribute('aria-hidden', 'true');
  for (const symbol of sceneFor(storySlug(item))) scene.append(renderPictogram(document, { kind: 'emoji', symbol }));
  return scene;
}

function arabicText(document, text, className) {
  const words = document.createElement('span');
  if (className) words.className = className;
  words.lang = 'ar';
  words.dir = 'rtl';
  words.textContent = text;
  return words;
}

function pictureElement(document, item, interactive) {
  const picture = region(document, 'picture', 'print-picture', interactive);
  if (!interactive) picture.setAttribute('role', 'img');
  picture.setAttribute('aria-label', TARGET_LABELS.picture);
  picture.append(sceneElement(document, item, 'print-scene'));
  return picture;
}

/** The region's own text is its accessible name, so no label is added. */
function textElement(document, text, target, className, interactive) {
  const element = region(document, target, className, interactive);
  element.append(arabicText(document, text));
  return element;
}

function coverBook(document, item, interactive) {
  const book = document.createElement('div');
  book.className = 'print-book print-book-cover';
  book.append(textElement(document, item.displayText, 'title', 'print-title', interactive),
    pictureElement(document, item, interactive));
  return book;
}

function pageBook(document, item, interactive) {
  const book = document.createElement('div');
  book.className = 'print-book print-book-page';
  book.append(pictureElement(document, item, interactive),
    textElement(document, item.displayText, 'text', 'print-text', interactive));
  return book;
}

function spreadPage(document, item, text, target, interactive) {
  const page = region(document, target, 'print-spread-page', interactive);
  const position = TARGET_LABELS[target];
  page.append(sceneElement(document, item, 'print-scene print-scene-small'), arabicText(document, text, 'print-text'));
  if (interactive) {
    page.setAttribute('aria-label', text ? `${position}: ${text}` : position);
  } else {
    page.setAttribute('role', 'group');
    page.setAttribute('aria-label', position);
  }
  return page;
}

/** Pages are appended right page first so reading order and layout both run right to left. */
function spreadBook(document, item, interactive) {
  const book = document.createElement('div');
  book.className = 'print-book print-book-spread';
  book.dir = 'rtl';
  const [right, left] = item.authoring.rightPage && item.authoring.leftPage
    ? [item.authoring.rightPage, item.authoring.leftPage] : item.displayText.split('\n');
  book.append(spreadPage(document, item, right, 'first-page', interactive),
    spreadPage(document, item, left || '', 'second-page', interactive));
  return book;
}

/**
 * Draws a book cover, page or spread with an offline pictogram scene in place of the missing illustration.
 * @param {Document} document
 * @param {object} item print-example content record
 * @param {{ interactive?: boolean, onSelect?: (target: string, element: HTMLElement) => void }} [options]
 */
export function renderPrintExample(document, item, options = {}) {
  const interactive = Boolean(options.interactive);
  const type = item.authoring.printType;
  const book = type === 'cover' ? coverBook(document, item, interactive)
    : type === 'spread' ? spreadBook(document, item, interactive) : pageBook(document, item, interactive);
  book.setAttribute('role', 'group');
  book.setAttribute('aria-label', type === 'cover' ? 'غلاف كتاب' : type === 'spread' ? 'صفحتان من كتاب' : 'صفحة من كتاب');
  if (interactive && options.onSelect) {
    for (const element of book.querySelectorAll('[data-print-target]')) {
      element.addEventListener('click', () => options.onSelect(element.dataset.printTarget, element));
    }
  }
  return book;
}

export function printTargetLabel(target) {
  return TARGET_LABELS[target];
}
