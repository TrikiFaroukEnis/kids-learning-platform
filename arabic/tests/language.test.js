import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { describe, it } from 'node:test';
import { arabicPack } from '../src/language/arabic/arabic-pack.js';
import { segmentFallback } from '../src/language/arabic/graphemes.js';
import { createLanguageRegistry } from '../src/language/registry.js';
import { renderReader } from '../src/reading/reader.js';
import { systemClock } from '../src/core/clock.js';
import { FoundationError, errorResult, fail, ok } from '../src/core/result.js';
import { isInstant, isJsonData } from '../src/core/validation.js';
import { ltrContractPack, readerContractItem } from './fixtures/ltr-contract-pack.js';

const require = createRequire(import.meta.url);
const v1Policy = require('../../tools/corpus/v1/arabic-letter-policy.js');
const v1Words = require('../../tools/corpus/v1/word-data.js');

function value(result) {
  assert.equal(result.ok, true, JSON.stringify(result));
  return result.value;
}

function registeredContractPacks(ltrPack = ltrContractPack) {
  const registry = createLanguageRegistry();
  assert.equal(registry.register(arabicPack).ok, true);
  assert.equal(registry.register(ltrPack).ok, true);
  return {
    registry,
    arabic: value(registry.get({ id: 'ar', version: 1 })),
    ltr: value(registry.get({ id: 'en', version: 1 }))
  };
}

function fakeReaderContainer() {
  const ranges = [];
  const document = {
    createTextNode: text => ({ textContent: text }),
    createRange() {
      const range = {
        setStart(node, offset) { this.startContainer = node; this.startOffset = offset; },
        setEnd(node, offset) { this.endContainer = node; this.endOffset = offset; },
        getClientRects() { return []; }
      };
      ranges.push(range);
      return range;
    }
  };
  document.createElement = () => ({
    ownerDocument: document,
    children: [],
    style: {},
    classList: { add() {}, remove() {} },
    append(...nodes) { this.children.push(...nodes); },
    replaceChildren(...nodes) { this.children = nodes; },
    setAttribute() {},
    getBoundingClientRect() { return { left: 0, top: 0 }; },
    scrollLeft: 0,
    scrollTop: 0
  });
  return { container: document.createElement('section'), ranges };
}

describe('language registry', () => {
  it('registers versioned packs and rejects duplicates and malformed packs', () => {
    const registry = createLanguageRegistry();
    assert.equal(registry.register(arabicPack).ok, true);
    assert.equal(value(registry.get({ id: 'ar', version: 1 })).direction, 'rtl');
    assert.equal(registry.register(arabicPack).error.code, 'CONFLICT');
    assert.equal(registry.register({ id: 'bad' }).error.code, 'INVALID_INPUT');
    assert.equal(registry.get({ id: 'ar', version: 2 }).error.code, 'NOT_FOUND');
    assert.equal(registry.get({ id: '', version: 1 }).error.code, 'INVALID_INPUT');
    assert.equal(registry.get(null).error.code, 'INVALID_INPUT');
  });
});

describe('future LTR language contract', () => {
  it('registers independent Arabic and LTR packs by identity and version', () => {
    const { registry, arabic, ltr } = registeredContractPacks();
    assert.equal(arabic.direction, 'rtl');
    assert.equal(ltr.id, 'en');
    assert.equal(ltr.locale, 'en');
    assert.equal(ltr.direction, 'ltr');
    assert.deepEqual(ltr.supportedMatchModes, ['exact', 'phonics']);
    assert.equal(registry.get({ id: 'en', version: 2 }).error.code, 'NOT_FOUND');
  });

  it('separates written graphemes from the fixture phonics rule and syllables', () => {
    const { ltr } = registeredContractPacks();
    assert.equal(ltr.supportsFeature('graphemes'), true);
    assert.equal(ltr.supportsFeature('phonics'), true);
    assert.equal(ltr.supportsFeature('syllables'), false);
    assert.equal(ltr.supportsFeature('arabic-syllables'), false);
    assert.deepEqual(value(ltr.segmentGraphemes('sha\u0338')), ['s', 'h', 'a\u0338']);
    assert.deepEqual(value(ltr.segmentGraphemes('ba')), ['b', 'a']);
    assert.deepEqual(value(ltr.segmentGraphemes('a\u0301')), ['a\u0301']);
    const sound = { target: 'ʃ', mode: 'phonics', position: 'start' };
    assert.equal(value(ltr.match({ ...sound, text: 'sh' })), true);
    assert.equal(value(ltr.match({ ...sound, text: 'xsh' })), false);
    assert.equal(value(ltr.match({ ...sound, text: 'xsh', position: 'contains' })), true);
    assert.equal(value(ltr.match({ ...sound, text: 'hs' })), false);
    assert.equal(ltr.match({ ...sound, text: 'sh', target: 's' }).error.code, 'INVALID_TARGET');
  });

  it('uses exact grapheme matching and independently validates boundaries', () => {
    const { ltr } = registeredContractPacks();
    const exact = { mode: 'exact', position: 'start' };
    assert.equal(value(ltr.match({ ...exact, text: 'a', target: 'A' })), false);
    assert.equal(value(ltr.match({ ...exact, text: 'a\u0301', target: 'a' })), false);
    assert.equal(value(ltr.match({ ...exact, text: 'a\u0301', target: 'á' })), false);
    assert.equal(value(ltr.match({ ...exact, text: 'a\u0301', target: 'a\u0301' })), true);
    assert.equal(value(ltr.match({ ...exact, text: 'sh', target: 'h', position: 'contains' })), true);
    assert.equal(ltr.match({ ...exact, text: 'sh', target: 'sh' }).error.code, 'INVALID_TARGET');
    const item = {
      languagePackId: 'en', languagePackVersion: 1, displayText: 'a\u0301', exactGraphemes: ['a\u0301']
    };
    assert.equal(ltr.validateContent(item).ok, true);
    assert.equal(ltr.validateContent({ ...item, exactGraphemes: ['a', '\u0301'] }).error.code, 'INVALID_TEXT');
    assert.equal(ltr.validateContent({ ...item, exactGraphemes: Array(1) }).error.code, 'INVALID_TEXT');
    assert.equal(ltr.validateContent({ ...item, displayText: '', exactGraphemes: [] }).error.code, 'INVALID_TEXT');
    assert.equal(ltr.validateContent({ ...item, languagePackId: 'ar' }).error.code, 'UNSUPPORTED_FEATURE');
    assert.equal(ltr.validateContent({ ...item, languagePackVersion: 2 }).error.code, 'UNSUPPORTED_FEATURE');
    assert.equal(ltr.normalizeForStorage('\ud800').error.code, 'INVALID_TEXT');
  });

  it('does not inherit Arabic normalization, mark stripping or family matching', () => {
    const { arabic, ltr } = registeredContractPacks();
    const decomposed = 'ا\u0654';
    assert.equal(value(ltr.normalizeForStorage(decomposed)), decomposed);
    assert.equal(value(arabic.normalizeForStorage(decomposed)), 'أ');
    const marked = { text: 'بَ', target: 'ب', mode: 'exact', position: 'start' };
    assert.equal(value(ltr.match(marked)), false);
    assert.equal(value(arabic.match(marked)), true);
    const families = [
      { text: 'أ', target: 'ا', mode: 'alif-family', position: 'start' },
      { text: 'ة', target: 'ت', mode: 'ta-family', position: 'start' }
    ];
    for (const request of families) {
      assert.equal(value(arabic.match(request)), true);
      assert.equal(ltr.supportsFeature(request.mode), false);
      assert.equal(ltr.match(request).error.code, 'UNSUPPORTED_MODE');
      assert.equal(value(ltr.match({ ...request, mode: 'exact' })), false);
    }
    assert.equal(ltr.match({ ...marked, mode: 'syllables' }).error.code, 'UNSUPPORTED_MODE');
  });

  it('returns explicit errors for unsupported operations instead of falling back to Arabic', () => {
    const { ltr } = registeredContractPacks();
    const unsupported = ltr.match({ text: 'sh', target: 'ʃ', mode: 'phonics', position: 'end' });
    assert.equal(unsupported.error.code, 'UNSUPPORTED_FEATURE');
    assert.ok(unsupported.error.message);
    const segmenter = Intl.Segmenter;
    try {
      Intl.Segmenter = undefined;
      assert.equal(ltr.segmentGraphemes('sh').error.code, 'UNSUPPORTED_FEATURE');
    } finally {
      Intl.Segmenter = segmenter;
    }
  });
});

describe('language-neutral reader contract', () => {
  it('uses each registered pack and its grapheme boundaries without approving the fixture', () => {
    const calls = [];
    const tracedPack = {
      ...ltrContractPack,
      validateContent(item) {
        calls.push(['validate', item.displayText]);
        return ltrContractPack.validateContent(item);
      },
      segmentGraphemes(text) {
        calls.push(['segment', text]);
        return ltrContractPack.segmentGraphemes(text);
      }
    };
    const { arabic, ltr } = registeredContractPacks(tracedPack);
    const { container, ranges } = fakeReaderContainer();
    const item = readerContractItem(ltr, 'sha\u0338', ['s', 'h', 'a\u0338']);
    const input = { container, item, languagePack: ltr, mode: 'guided' };
    assert.equal(renderReader(input).error.code, 'REVIEW_REQUIRED');
    assert.equal(renderReader({ ...input, unreviewedPreview: true, languagePack: arabic }).error.code,
      'INVALID_INPUT');
    assert.equal(renderReader({
      ...input, unreviewedPreview: true, item: { ...item, exactGraphemes: ['sh', 'a\u0338'] }
    }).error.code, 'INVALID_TEXT');

    calls.length = 0;
    const reader = value(renderReader({ ...input, unreviewedPreview: true }));
    assert.ok(calls.some(([operation, text]) => operation === 'validate' && text === item.displayText));
    assert.ok(calls.some(([operation, text]) => operation === 'segment' && text === item.displayText));
    const textNode = container.children[0].children[0];
    assert.equal(container.lang, 'en');
    assert.equal(container.dir, 'ltr');
    assert.equal(textNode.textContent, item.displayText);
    value(reader.setHighlight({ start: 0, end: 1 }));
    assert.equal(ranges.at(-1).startOffset, 0);
    assert.equal(ranges.at(-1).endOffset, 1);
    value(reader.setHighlight({ start: 2, end: 3 }));
    assert.equal(ranges.at(-1).startContainer, textNode);
    assert.equal(ranges.at(-1).startOffset, 2);
    assert.equal(ranges.at(-1).endOffset, 4);
    assert.equal(reader.setHighlight({ start: 0, end: 4 }).error.code, 'INVALID_INPUT');
    reader.destroy();

    const arabicItem = readerContractItem(arabic, 'بَ', ['بَ']);
    const arabicReader = value(renderReader({
      container, item: arabicItem, languagePack: arabic, mode: 'guided', unreviewedPreview: true
    }));
    assert.equal(container.lang, 'ar');
    assert.equal(container.dir, 'rtl');
    value(arabicReader.setHighlight({ start: 0, end: 1 }));
    assert.equal(ranges.at(-1).startOffset, 0);
    assert.equal(ranges.at(-1).endOffset, 2);
    arabicReader.destroy();
  });
});

describe('Arabic language pack', () => {
  it('normalizes canonical equivalents without stripping written marks', () => {
    const normalized = value(arabicPack.normalizeForStorage('ا\u0654َسَد'));
    assert.equal(normalized, 'أَسَد'.normalize('NFC'));
    assert.ok(normalized.includes('َ'));
    assert.equal(arabicPack.normalizeForStorage(null).error.code, 'INVALID_TEXT');
    assert.equal(arabicPack.normalizeForStorage('\ud800').error.code, 'INVALID_TEXT');
  });

  it('keeps Arabic marks with their bases in native and fallback segmentation', () => {
    const text = 'ا\u0654َسَد ب\u0651\u064e';
    const expected = ['أَ', 'سَ', 'د', ' ', 'ب\u0651\u064e'.normalize('NFC')];
    assert.deepEqual(value(arabicPack.segmentGraphemes(text)), expected);
    assert.deepEqual(value(segmentFallback(text)), expected);
    assert.deepEqual(value(segmentFallback('')), []);
    assert.equal(segmentFallback('👩‍👩').error.code, 'UNSUPPORTED_FEATURE');
    assert.equal(segmentFallback('\u0600ب').error.code, 'UNSUPPORTED_FEATURE');
    assert.deepEqual(value(segmentFallback('\u064e\u064f\r\n')), ['\u064e\u064f', '\r\n']);
    const segmenter = Intl.Segmenter;
    try {
      Intl.Segmenter = undefined;
      assert.deepEqual(value(arabicPack.segmentGraphemes('بَ')), ['بَ']);
    } finally {
      Intl.Segmenter = segmenter;
    }
  });

  it('matches the frozen V1 rules for the retained vocabulary', () => {
    const modes = [
      ['exact', 'exact', ['ا', 'أ', 'إ', 'آ', 'ء', 'ؤ', 'ئ', 'ت', 'ة', 'ب', 'و', 'ي']],
      ['alif-family', 'family', ['ا', 'أ', 'إ', 'آ']],
      ['ta-family', 'ta-family', ['ت', 'ة']]
    ];
    for (const word of v1Words.words) {
      for (const [mode, oldMode, targets] of modes) {
        for (const target of targets) {
          for (const position of ['start', 'contains']) {
            const result = arabicPack.match({ text: word.vocalizedText, target, mode, position });
            assert.equal(value(result), v1Policy.matches(word.vocalizedText, target, oldMode, position),
              `${word.id}: ${mode}/${target}/${position}`);
          }
        }
      }
    }
  });

  it('rejects invalid modes, positions and targets rather than folding silently', () => {
    assert.equal(arabicPack.match(null).error.code, 'INVALID_TEXT');
    assert.equal(arabicPack.match({ text: null, target: 'ا', mode: 'exact', position: 'start' }).error.code,
      'INVALID_TEXT');
    assert.equal(arabicPack.match({ text: 'أسد', target: 'ا', mode: 'family', position: 'start' }).error.code,
      'UNSUPPORTED_MODE');
    assert.equal(arabicPack.match({ text: 'أسد', target: 'ب', mode: 'alif-family', position: 'start' }).error.code,
      'INVALID_TARGET');
    assert.equal(arabicPack.match({ text: 'نحلة', target: 'ب', mode: 'ta-family', position: 'contains' }).error.code,
      'INVALID_TARGET');
    assert.equal(arabicPack.match({ text: 'أسد', target: 'اب', mode: 'exact', position: 'start' }).error.code,
      'INVALID_TARGET');
    assert.equal(arabicPack.match({ text: 'أسد', target: 'ا', mode: 'exact', position: 'end' }).error.code,
      'UNSUPPORTED_FEATURE');
  });

  it('validates storage normalization and grapheme metadata without claiming review', () => {
    const item = { languagePackId: 'ar', languagePackVersion: 1, displayText: 'بَ', exactGraphemes: ['بَ'] };
    assert.equal(arabicPack.validateContent(item).ok, true);
    assert.equal(arabicPack.validateContent({ ...item, displayText: 'ا\u0654' }).error.code, 'INVALID_TEXT');
    assert.equal(arabicPack.validateContent({ ...item, exactGraphemes: ['ب', 'َ'] }).error.code, 'INVALID_TEXT');
    assert.equal(arabicPack.validateContent({ ...item, languagePackId: 'en' }).error.code, 'UNSUPPORTED_FEATURE');
    assert.equal(arabicPack.validateContent({ ...item, displayText: '\uFE8F' }).error.code, 'INVALID_TEXT');
    assert.equal(arabicPack.supportsFeature('graphemes'), true);
    assert.equal(arabicPack.supportsFeature('unrecognized'), false);
  });
});

describe('foundation primitives', () => {
  it('distinguishes known storage failures from unexpected programming errors', () => {
    assert.deepEqual(ok(3), { ok: true, value: 3 });
    assert.deepEqual(fail('INVALID_INPUT', 'bad', { field: 'id' }),
      { ok: false, error: { code: 'INVALID_INPUT', message: 'bad', details: { field: 'id' } } });
    assert.equal(errorResult(new FoundationError('INVALID_INPUT', 'bad')).error.code, 'INVALID_INPUT');
    assert.equal(errorResult(new DOMException('full', 'QuotaExceededError')).error.code, 'QUOTA_EXCEEDED');
    assert.throws(() => errorResult(new Error('unexpected')), /unexpected/u);
  });

  it('requires real UTC instants and JSON-safe records', () => {
    assert.equal(isInstant(systemClock.now()), true);
    assert.equal(isInstant('2026-02-30T12:00:00Z'), false);
    assert.equal(isInstant('2026-01-01T10:00:00+01:00'), false);
    assert.equal(isJsonData({ nested: ['ok', null] }), true);
    assert.equal(isJsonData(Array(1)), false);
    const cyclic = {};
    cyclic.self = cyclic;
    assert.equal(isJsonData(cyclic), false);
  });
});
