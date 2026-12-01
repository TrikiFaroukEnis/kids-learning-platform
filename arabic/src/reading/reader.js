import { FoundationError, errorResult, ok } from '../core/result.js';
import { isObject, requireValid } from '../core/validation.js';
import { validateStoredRecord } from '../storage/validate-record.js';

const readingKinds = new Set(['letter', 'syllable', 'word', 'phrase', 'sentence', 'story', 'print-example']);
const modes = new Set(['model', 'guided', 'independent', 'assessment', 'review']);
const protectedModes = new Set(['independent', 'assessment', 'review']);

function assertReadable(input) {
  requireValid(isObject(input) && input.container?.ownerDocument && isObject(input.languagePack)
    && typeof input.languagePack.segmentGraphemes === 'function'
    && typeof input.languagePack.validateContent === 'function'
    && modes.has(input.mode), 'Reader, language pack and activity mode are required');
  validateStoredRecord('content', input.item);
  requireValid(readingKinds.has(input.item.kind)
    && input.item.languagePackId === input.languagePack.id
    && input.item.languagePackVersion === input.languagePack.version, 'Content is not readable by this pack');
  const validation = input.languagePack.validateContent(input.item);
  if (!validation.ok) throw new FoundationError(validation.error.code, validation.error.message);
  if (Object.values(input.item.review).some(decision => !['approved', 'not-applicable'].includes(decision.status)
    && !(input.unreviewedPreview === true && decision.status === 'pending'))) {
    throw new FoundationError('REVIEW_REQUIRED', 'Reader content is not approved');
  }
}

function createOverlay(container, textNode, offsets) {
  const document = container.ownerDocument;
  const layer = document.createElement('div');
  layer.className = 'reader-highlights';
  layer.setAttribute('aria-hidden', 'true');
  container.append(layer);
  let selected;
  function refresh() {
    layer.replaceChildren();
    if (!selected) return;
    const range = document.createRange();
    range.setStart(textNode, offsets[selected.start]);
    range.setEnd(textNode, offsets[selected.end]);
    const parent = container.getBoundingClientRect();
    for (const rect of range.getClientRects()) {
      const marker = document.createElement('span');
      marker.className = 'reader-highlight';
      marker.style.left = `${rect.left - parent.left + container.scrollLeft}px`;
      marker.style.top = `${rect.top - parent.top + container.scrollTop}px`;
      marker.style.width = `${rect.width}px`;
      marker.style.height = `${rect.height}px`;
      layer.append(marker);
    }
  }
  return {
    refresh,
    select(value) { selected = value; refresh(); }
  };
}

export function renderReader(input) {
  try {
    assertReadable(input);
    const field = input.textField === undefined ? 'displayText' : input.textField;
    requireValid(['displayText', 'vocalizedText'].includes(field) && typeof input.item[field] === 'string',
      'The requested presentation text is unavailable');
    const segmentation = input.languagePack.segmentGraphemes(input.item[field]);
    if (!segmentation.ok) throw new FoundationError(segmentation.error.code, segmentation.error.message);
    const offsets = [0];
    for (const grapheme of segmentation.value) offsets.push(offsets.at(-1) + grapheme.length);

    const { container, languagePack } = input;
    const document = container.ownerDocument;
    const text = document.createElement('p');
    text.className = 'reader-text';
    const textNode = document.createTextNode(input.item[field]);
    text.append(textNode);
    container.replaceChildren(text);
    container.classList.add('reader');
    container.lang = languagePack.locale;
    container.dir = languagePack.direction;
    const overlay = createOverlay(container, textNode, offsets);
    const view = document.defaultView;
    const observer = view?.ResizeObserver ? new view.ResizeObserver(overlay.refresh) : undefined;
    observer?.observe(container);
    view?.addEventListener('resize', overlay.refresh);
    document.fonts?.addEventListener('loadingdone', overlay.refresh);
    let responded = false;
    return ok(Object.freeze({
      setHighlight(range) {
        try {
          if (range === null) {
            overlay.select(undefined);
            return ok(undefined);
          }
          requireValid(isObject(range) && Number.isInteger(range.start) && Number.isInteger(range.end)
            && range.start >= 0 && range.start < range.end && range.end < offsets.length,
          'Highlight must use complete grapheme boundaries');
          if (protectedModes.has(input.mode) && !responded) {
            throw new FoundationError('CUE_NOT_ALLOWED', 'Highlights are unavailable before the first response');
          }
          overlay.select({ start: range.start, end: range.end });
          return ok(undefined);
        } catch (error) {
          return errorResult(error);
        }
      },
      markResponded() { responded = true; },
      refresh: overlay.refresh,
      destroy() {
        observer?.disconnect();
        view?.removeEventListener('resize', overlay.refresh);
        document.fonts?.removeEventListener('loadingdone', overlay.refresh);
        container.replaceChildren();
        container.classList.remove('reader');
      }
    }));
  } catch (error) {
    return errorResult(error);
  }
}
