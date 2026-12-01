import assert from 'node:assert/strict';
import { createHash, webcrypto } from 'node:crypto';
import { describe, it } from 'node:test';
import { contextForContent, createPronunciationService } from '../src/audio/pronunciation.js';

const bytes = new TextEncoder().encode('reviewed test audio');
const checksum = `sha256:${createHash('sha256').update(bytes).digest('hex')}`;
const item = { id: 'item', version: 1, pronunciationText: 'بَ' };
const baseAsset = {
  id: 'voice', version: 1, contentId: 'item', contentVersion: 1, transcriptVersion: 1,
  context: 'isolated', locale: 'ar-SA', source: 'browser-tts', status: 'reviewed',
  voiceId: 'local', reviewerId: 'reviewer', reviewedAt: '2026-01-01T00:00:00Z'
};
const human = {
  ...baseAsset, id: 'human', source: 'human-recording', uri: 'assets/audio/item.ogg',
  educationallyCritical: true, checksum, rights: { license: 'permission', consentReference: 'consent-1' }
};

function fixture(assets = [baseAsset, human], catalogItem = item, unreviewedPreview = false) {
  const spoken = [];
  const played = [];
  const synthesis = {
    getVoices: () => [
      { voiceURI: 'local', name: 'Local Arabic', lang: 'ar-SA', localService: true },
      { voiceURI: 'remote', name: 'Remote Arabic', lang: 'ar-SA', localService: false },
      { voiceURI: 'english', name: 'English', lang: 'en-US', localService: true }
    ],
    speak(utterance) { spoken.push(utterance); queueMicrotask(() => utterance.onend()); },
    cancel() {}
  };
  class Utterance {
    constructor(text) { this.text = text; }
  }
  class Audio {
    constructor(url) { this.url = url; played.push(url); }
    play() {
      queueMicrotask(() => {
        this.currentTime = 0.15;
        this.ontimeupdate?.();
        this.onended();
      });
      return Promise.resolve();
    }
    pause() {}
  }
  const service = createPronunciationService({
    catalog: { unreviewedPreview, get: reference => reference.id === catalogItem.id && reference.version === catalogItem.version
      ? { ok: true, value: catalogItem } : { ok: false, error: { code: 'NOT_FOUND', message: 'missing' } } },
    assets, unreviewedPreview,
    synthesis, Utterance, Audio, crypto: webcrypto,
    fetch: async () => ({ ok: true, arrayBuffer: async () => bytes.buffer }),
    objectUrls: { createObjectURL: () => 'blob:audio', revokeObjectURL() {} },
    baseUrl: 'https://example.test/project/v2/'
  });
  return { service, synthesis, spoken, played };
}

function localVoice(id, locale = 'ar-SA') {
  return { voiceURI: id, name: id, lang: locale, localService: true };
}

function failSpeechFor(synthesis, spoken, voiceIds) {
  const failing = new Set(voiceIds);
  synthesis.speak = utterance => {
    spoken.push(utterance);
    queueMicrotask(() => {
      if (failing.has(utterance.voice.voiceURI)) utterance.onerror({ error: 'synthesis-failed' });
      else utterance.onend();
    });
  };
}

const request = {
  content: { id: 'item', version: 1 }, text: 'بَ', context: 'isolated', locale: 'ar-SA',
  mode: 'guided', construct: 'decoding', responded: false, allowedStimuli: ['text'], audioEnabled: true
};

describe('reviewed pronunciation', () => {
  it('still selects a reviewed isolated letter using its derived context', async () => {
    const letter = { ...item, kind: 'letter' };
    const { service, spoken } = fixture([baseAsset], letter);
    const context = contextForContent(letter);
    assert.equal(context, 'isolated');
    assert.equal((await service.speak({ ...request, context })).value, 'tts');
    assert.equal(spoken[0].text, item.pronunciationText);
    assert.equal((await service.speak({ ...request, context: 'phrase' })).value, 'unavailable');
  });

  it('preserves previously reviewed isolated question audio when requesting its phrase context', async () => {
    const question = { ...item, kind: 'question' };
    const { service, spoken } = fixture([baseAsset], question);
    const context = contextForContent(question);
    assert.equal(context, 'phrase');
    assert.equal((await service.speak({ ...request, context })).value, 'tts');
    assert.equal(spoken[0].text, question.pronunciationText);
    assert.equal((await service.speak({ ...request, context: 'connected' })).value, 'unavailable');
    assert.equal((await service.speak({ ...request, context, locale: 'en-US' })).value, 'unavailable');
    assert.equal((await service.speak({ ...request, context, text: 'تَ' })).error.code, 'INVALID_INPUT');
    const stale = fixture([{ ...baseAsset, contentVersion: 2, transcriptVersion: 2 }], question);
    assert.equal((await stale.service.speak({ ...request, context })).value, 'unavailable');
  });

  it('prefers reviewed phrase audio over a legacy isolated question asset', async () => {
    const question = { ...item, kind: 'question' };
    const isolated = { ...baseAsset, id: 'a-isolated', voiceId: 'legacy-local' };
    const phrase = { ...baseAsset, id: 'z-phrase', context: 'phrase' };
    const { service, synthesis, spoken } = fixture([isolated, phrase], question);
    synthesis.getVoices = () => [
      { voiceURI: 'legacy-local', name: 'Legacy', lang: 'ar-SA', localService: true },
      { voiceURI: 'local', name: 'Phrase', lang: 'ar-SA', localService: true }
    ];
    assert.equal((await service.speak({ ...request, context: contextForContent(question) })).value, 'tts');
    assert.equal(spoken[0].voice.voiceURI, 'local');
  });

  it('can play a reviewed legacy isolated question recording', async () => {
    const question = { ...item, kind: 'question' };
    const { service, spoken, played } = fixture([human], question);
    assert.equal((await service.speak({ ...request, context: contextForContent(question) })).value, 'human');
    assert.equal(spoken.length, 0);
    assert.equal(played.length, 1);
  });

  it('prefers a reviewed phrase recording to a legacy isolated question voice', async () => {
    const question = { ...item, kind: 'question' };
    const recording = { ...human, id: 'phrase-recording', context: 'phrase' };
    const { service, spoken, played } = fixture([baseAsset, recording], question);
    assert.equal((await service.speak({ ...request, context: contextForContent(question) })).value, 'human');
    assert.equal(spoken.length, 0);
    assert.equal(played.length, 1);
  });

  it('does not use legacy question compatibility for a draft isolated asset', async () => {
    const question = { ...item, kind: 'question' };
    const asset = { ...baseAsset, status: 'draft', authoring: { transcript: question.pronunciationText } };
    delete asset.reviewerId;
    delete asset.reviewedAt;
    const { service } = fixture([asset], question, true);
    assert.equal((await service.speak({ ...request, context: contextForContent(question) })).value, 'unavailable');
    assert.equal((await service.speak(request)).value, 'tts-preview');
  });

  it('uses only the exact reviewed local voice and never the network voice', async () => {
    const { service, spoken, played } = fixture();
    assert.deepEqual((await service.listVoices({ locale: 'ar' })).value.map(voice => voice.id), ['local']);
    assert.deepEqual(await service.speak(request), { ok: true, value: 'tts' });
    assert.equal(spoken[0].voice.voiceURI, 'local');
    assert.equal(spoken[0].text, item.pronunciationText);
    assert.equal(played.length, 0);
    assert.deepEqual(await service.speak({ ...request, context: 'connected' }), { ok: true, value: 'unavailable' });
  });

  it('uses a reviewed regional Arabic voice for the Arabic pack without mixing voice locales', async () => {
    const { service, spoken } = fixture([baseAsset]);
    assert.equal((await service.speak({ ...request, locale: 'ar' })).value, 'tts');
    assert.equal(spoken[0].lang, 'ar-SA');
    const otherRegion = fixture([{ ...baseAsset, locale: 'ar-EG' }]);
    assert.equal((await otherRegion.service.speak({ ...request, locale: 'ar' })).value, 'unavailable');
  });

  it('tries another reviewed local voice before falling back to a recording', async () => {
    const first = { ...baseAsset, id: 'a-first', voiceId: 'broken' };
    const second = { ...baseAsset, id: 'b-second' };
    const { service, synthesis, spoken, played } = fixture([second, human, first]);
    synthesis.getVoices = () => [localVoice('local'), localVoice('broken')];
    failSpeechFor(synthesis, spoken, ['broken']);

    assert.deepEqual(await service.speak(request), { ok: true, value: 'tts' });
    assert.deepEqual(spoken.map(utterance => utterance.voice.voiceURI), ['broken', 'local']);
    assert.equal(played.length, 0);
  });

  it('retries only reviewed local voices for the same content, context and voice locale', async () => {
    const draft = { ...baseAsset, id: 'b-draft', voiceId: 'draft', status: 'draft' };
    const rejected = { ...baseAsset, id: 'c-rejected', voiceId: 'rejected', status: 'rejected' };
    delete draft.reviewerId;
    delete draft.reviewedAt;
    delete rejected.reviewerId;
    delete rejected.reviewedAt;
    const assets = [
      { ...baseAsset, id: 'a-first', voiceId: 'broken' },
      draft,
      rejected,
      { ...baseAsset, id: 'd-remote', voiceId: 'remote' },
      { ...baseAsset, id: 'e-context', voiceId: 'other-context', context: 'connected' },
      { ...baseAsset, id: 'f-locale', voiceId: 'other-region', locale: 'ar-EG' },
      { ...baseAsset, id: 'g-content', voiceId: 'stale', contentVersion: 2, transcriptVersion: 2 },
      { ...baseAsset, id: 'z-second' }
    ];
    const { service, synthesis, spoken } = fixture(assets);
    synthesis.getVoices = () => [
      ...['broken', 'draft', 'rejected', 'other-context', 'other-region', 'stale', 'local'].map(id => localVoice(id)),
      { ...localVoice('remote'), localService: false }
    ];
    failSpeechFor(synthesis, spoken, ['broken']);

    assert.equal((await service.speak({ ...request, locale: 'ar' })).value, 'tts');
    assert.deepEqual(spoken.map(utterance => utterance.voice.voiceURI), ['broken', 'local']);
    assert.equal(spoken[1].lang, 'ar-SA');
  });

  it('tries the next reviewed local voice when synthesis throws synchronously', async () => {
    const first = { ...baseAsset, id: 'a-first', voiceId: 'broken' };
    const second = { ...baseAsset, id: 'b-second' };
    const { service, synthesis, spoken } = fixture([first, second]);
    synthesis.getVoices = () => [localVoice('broken'), localVoice('local')];
    synthesis.speak = utterance => {
      spoken.push(utterance);
      if (utterance.voice.voiceURI === 'broken') throw new Error('device failed');
      queueMicrotask(() => utterance.onend());
    };

    assert.equal((await service.speak(request)).value, 'tts');
    assert.deepEqual(spoken.map(utterance => utterance.voice.voiceURI), ['broken', 'local']);
  });

  it('exhausts reviewed voices before a recording or a playback failure, not a draft preview', async () => {
    const first = { ...baseAsset, id: 'a-first', voiceId: 'first' };
    const second = { ...baseAsset, id: 'b-second', voiceId: 'second' };
    const draft = {
      ...baseAsset, id: 'c-draft', status: 'draft', authoring: { transcript: item.pronunciationText }
    };
    delete draft.reviewerId;
    delete draft.reviewedAt;
    for (const withRecording of [true, false]) {
      const assets = [first, second, draft, ...(withRecording ? [human] : [])];
      const { service, synthesis, spoken, played } = fixture(assets, item, true);
      synthesis.getVoices = () => [localVoice('first'), localVoice('second'), localVoice('draft')];
      failSpeechFor(synthesis, spoken, ['first', 'second']);

      const result = await service.speak(request);
      if (withRecording) assert.deepEqual(result, { ok: true, value: 'human' });
      else assert.equal(result.error.code, 'PLAYBACK_FAILED');
      assert.deepEqual(spoken.map(utterance => utterance.voice.voiceURI), ['first', 'second']);
      assert.equal(played.length, withRecording ? 1 : 0);
    }
  });

  it('does not silently substitute another reviewed voice for a failed explicit preference', async () => {
    const other = { ...baseAsset, id: 'a-other', voiceId: 'other' };
    const preferred = { ...baseAsset, id: 'b-preferred', voiceId: 'preferred' };
    for (const withRecording of [true, false]) {
      const { service, synthesis, spoken, played } = fixture([other, preferred, ...(withRecording ? [human] : [])]);
      synthesis.getVoices = () => [localVoice('other'), localVoice('preferred')];
      failSpeechFor(synthesis, spoken, ['preferred']);

      const result = await service.speak({ ...request, voiceId: 'preferred' });
      if (withRecording) assert.deepEqual(result, { ok: true, value: 'human' });
      else assert.equal(result.error.code, 'PLAYBACK_FAILED');
      assert.deepEqual(spoken.map(utterance => utterance.voice.voiceURI), ['preferred']);
      assert.equal(played.length, withRecording ? 1 : 0);
    }
  });

  it('exhausts phrase voices before phrase recordings or legacy isolated question audio', async () => {
    const question = { ...item, kind: 'question' };
    const legacy = { ...baseAsset, id: 'a-legacy', voiceId: 'legacy' };
    const first = { ...baseAsset, id: 'b-first', voiceId: 'first', context: 'phrase' };
    const second = { ...baseAsset, id: 'c-second', voiceId: 'second', context: 'phrase' };
    const recording = { ...human, id: 'phrase-recording', context: 'phrase' };
    const scenarios = [
      { withRecording: true, failing: ['first'], result: 'tts', attempted: ['first', 'second'], played: 0 },
      { withRecording: true, failing: ['first', 'second'], result: 'human', attempted: ['first', 'second'], played: 1 },
      { withRecording: false, failing: ['first', 'second'], result: 'tts', attempted: ['first', 'second', 'legacy'], played: 0 }
    ];
    for (const scenario of scenarios) {
      const assets = [legacy, first, second, ...(scenario.withRecording ? [recording] : [])];
      const { service, synthesis, spoken, played } = fixture(assets, question);
      synthesis.getVoices = () => ['legacy', 'first', 'second'].map(id => localVoice(id));
      failSpeechFor(synthesis, spoken, scenario.failing);

      assert.equal((await service.speak({ ...request, context: 'phrase' })).value, scenario.result);
      assert.deepEqual(spoken.map(utterance => utterance.voice.voiceURI), scenario.attempted);
      assert.equal(played.length, scenario.played);
    }
  });

  it('stops during a retry without playing later voices or a recording', async () => {
    const assets = [
      { ...baseAsset, id: 'a-first', voiceId: 'first' },
      { ...baseAsset, id: 'b-second', voiceId: 'second' },
      { ...baseAsset, id: 'c-third', voiceId: 'third' },
      human
    ];
    const { service, synthesis, spoken, played } = fixture(assets);
    synthesis.getVoices = () => ['first', 'second', 'third'].map(id => localVoice(id));
    let cancellations = 0;
    synthesis.cancel = () => { cancellations += 1; };
    synthesis.speak = utterance => {
      spoken.push(utterance);
      queueMicrotask(() => {
        if (utterance.voice.voiceURI === 'first') utterance.onerror({ error: 'synthesis-failed' });
        else if (utterance.voice.voiceURI === 'second') service.stop();
        else utterance.onend();
      });
    };

    assert.deepEqual(await service.speak(request), { ok: true, value: 'unavailable' });
    assert.deepEqual(spoken.map(utterance => utterance.voice.voiceURI), ['first', 'second']);
    assert.equal(played.length, 0);
    assert.equal(cancellations, 1);
  });

  it('does not retry after cancellation between a speech error and its continuation', async () => {
    const first = { ...baseAsset, id: 'a-first', voiceId: 'first' };
    const second = { ...baseAsset, id: 'b-second', voiceId: 'second' };
    const { service, synthesis, spoken } = fixture([first, second]);
    synthesis.getVoices = () => [localVoice('first'), localVoice('second')];
    synthesis.speak = utterance => {
      spoken.push(utterance);
      queueMicrotask(() => {
        utterance.onerror({ error: 'synthesis-failed' });
        service.stop();
      });
    };

    assert.deepEqual(await service.speak(request), { ok: true, value: 'unavailable' });
    assert.deepEqual(spoken.map(utterance => utterance.voice.voiceURI), ['first']);
  });

  it('falls back to a checked, rights-cleared local recording when TTS fails', async () => {
    const { service, synthesis, played } = fixture();
    synthesis.speak = utterance => queueMicrotask(() => utterance.onerror({ error: 'synthesis-failed' }));
    assert.deepEqual(await service.speak(request), { ok: true, value: 'human' });
    assert.equal(played.length, 1);
  });

  it('uses a reviewed recording, not an unreviewed preferred voice', async () => {
    const { service, spoken, played } = fixture();
    assert.deepEqual(await service.speak({ ...request, voiceId: 'other' }), { ok: true, value: 'human' });
    assert.equal(spoken.length, 0);
    assert.equal(played.length, 1);
  });

  it('reports unsupported voice discovery while retaining reviewed or silent fallback', async () => {
    const withRecording = fixture();
    delete withRecording.synthesis.getVoices;
    assert.equal((await withRecording.service.listVoices({ locale: 'ar' })).error.code, 'AUDIO_UNAVAILABLE');
    assert.deepEqual(await withRecording.service.speak({ ...request, voiceId: 'local' }), { ok: true, value: 'human' });
    assert.equal(withRecording.spoken.length, 0);
    assert.equal(withRecording.played.length, 1);

    const withoutRecording = fixture([baseAsset]);
    delete withoutRecording.synthesis.getVoices;
    assert.deepEqual(await withoutRecording.service.speak(request), { ok: true, value: 'unavailable' });
    assert.equal(withoutRecording.spoken.length, 0);
  });

  it('blocks answer audio before decoding and rejects changed text or revisions', async () => {
    const { service, spoken } = fixture();
    assert.equal((await service.speak({ ...request, mode: 'assessment' })).error.code, 'CUE_PROHIBITED');
    assert.equal((await service.speak({ ...request, text: 'تَ' })).error.code, 'INVALID_INPUT');
    assert.equal((await service.speak({ ...request, content: { id: 'item', version: 2 } })).error.code, 'NOT_FOUND');
    assert.equal(spoken.length, 0);
    assert.equal((await service.speak({
      ...request, mode: 'assessment', construct: 'listening-comprehension', allowedStimuli: ['audio']
    })).value, 'tts');
  });

  it('reports a corrupted recording instead of playing it', async () => {
    const { service, synthesis, played } = fixture([baseAsset, { ...human, checksum: `sha256:${'0'.repeat(64)}` }]);
    synthesis.speak = utterance => queueMicrotask(() => utterance.onerror({ error: 'synthesis-failed' }));
    assert.equal((await service.speak(request)).error.code, 'PLAYBACK_FAILED');
    assert.equal(played.length, 0);
  });

  it('uses only reviewed recording timings and permits stop and replay', async () => {
    const timed = { ...human, segmentTimings: [{ startMs: 100, endMs: 200, segmentId: 'segment-1' }] };
    const { service, synthesis } = fixture([baseAsset, timed]);
    synthesis.speak = utterance => queueMicrotask(() => utterance.onerror({ error: 'synthesis-failed' }));
    const segments = [];
    assert.equal((await service.speak({ ...request, onSegment: id => segments.push(id) })).value, 'human');
    assert.deepEqual(segments, ['segment-1', null]);
    let cancelled = false;
    synthesis.speak = () => {};
    synthesis.cancel = () => { cancelled = true; };
    const pending = service.speak(request);
    assert.equal(service.stop().value.stopped, true);
    assert.equal((await pending).value, 'unavailable');
    assert.equal(cancelled, true);
    synthesis.speak = utterance => queueMicrotask(() => utterance.onend());
    assert.equal((await service.speak(request)).value, 'tts');
  });

  it('fails explicitly when a recording lacks rights or a voice request is malformed', async () => {
    assert.throws(() => fixture([{ ...human, rights: {} }]), { code: 'INVALID_INPUT' });
    const { service } = fixture();
    assert.equal((await service.listVoices()).error.code, 'INVALID_INPUT');
  });
});

describe('unreviewed pronunciation preview', () => {
  const draftAsset = {
    id: 'draft', version: 1, contentId: 'item', contentVersion: 1, transcriptVersion: 1,
    context: 'isolated', locale: 'ar', source: 'browser-tts', status: 'draft',
    authoring: { transcript: item.pronunciationText }
  };
  const previewRequest = { ...request, locale: 'ar' };

  it('tries another compatible local voice after a draft preview voice fails', async () => {
    const { service, synthesis, spoken } = fixture([draftAsset], item, true);
    synthesis.getVoices = () => [
      localVoice('c-working', 'ar-EG'),
      { ...localVoice('a-remote'), localService: false },
      localVoice('d-english', 'en-US'),
      localVoice('b-broken')
    ];
    failSpeechFor(synthesis, spoken, ['b-broken']);

    assert.deepEqual(await service.speak(previewRequest), { ok: true, value: 'tts-preview' });
    assert.deepEqual(spoken.map(utterance => [utterance.voice.voiceURI, utterance.lang]), [
      ['b-broken', 'ar-SA'], ['c-working', 'ar-EG']
    ]);
    assert.ok(spoken.every(utterance => utterance.text === item.pronunciationText));
  });

  it('retries a draft preview when synthesis throws synchronously', async () => {
    const { service, synthesis, spoken } = fixture([draftAsset], item, true);
    synthesis.getVoices = () => [localVoice('a-broken'), localVoice('b-working')];
    synthesis.speak = utterance => {
      spoken.push(utterance);
      if (utterance.voice.voiceURI === 'a-broken') throw new Error('device failed');
      queueMicrotask(() => utterance.onend());
    };

    assert.equal((await service.speak(previewRequest)).value, 'tts-preview');
    assert.deepEqual(spoken.map(utterance => utterance.voice.voiceURI), ['a-broken', 'b-working']);
  });

  it('reports playback failure only after all compatible preview voices fail', async () => {
    const { service, synthesis, spoken } = fixture([draftAsset], item, true);
    synthesis.getVoices = () => [
      localVoice('b-second'), localVoice('a-first'),
      { ...localVoice('c-remote'), localService: false },
      localVoice('d-english', 'en-US')
    ];
    failSpeechFor(synthesis, spoken, ['a-first', 'b-second']);

    assert.deepEqual(await service.speak(previewRequest), {
      ok: false, error: { code: 'PLAYBACK_FAILED', message: 'Unreviewed preview voice playback failed' }
    });
    assert.deepEqual(spoken.map(utterance => utterance.voice.voiceURI), ['a-first', 'b-second']);

    synthesis.getVoices = () => [{ ...localVoice('remote'), localService: false }, localVoice('english', 'en-US')];
    spoken.length = 0;
    assert.deepEqual(await service.speak(previewRequest), { ok: true, value: 'unavailable' });
    assert.equal(spoken.length, 0);
  });

  it('does not replace or retry an explicit preview voice preference', async () => {
    const { service, synthesis, spoken } = fixture([draftAsset], item, true);
    synthesis.getVoices = () => [
      localVoice('z-preferred'), localVoice('z-preferred', 'ar-EG'), localVoice('a-other'),
      { ...localVoice('remote'), localService: false }
    ];
    failSpeechFor(synthesis, spoken, ['z-preferred']);

    const failed = await service.speak({ ...previewRequest, voiceId: 'z-preferred' });
    assert.equal(failed.error.code, 'PLAYBACK_FAILED');
    assert.deepEqual(spoken.map(utterance => [utterance.voice.voiceURI, utterance.lang]), [['z-preferred', 'ar-SA']]);

    spoken.length = 0;
    assert.equal((await service.speak({ ...previewRequest, voiceId: 'a-other' })).value, 'tts-preview');
    assert.deepEqual(spoken.map(utterance => utterance.voice.voiceURI), ['a-other']);

    for (const voiceId of ['missing', 'remote']) {
      spoken.length = 0;
      assert.deepEqual(await service.speak({ ...previewRequest, voiceId }), { ok: true, value: 'unavailable' });
      assert.equal(spoken.length, 0);
    }
  });

  it('keeps draft playback gated by preview opt-in and its exact context and transcript', async () => {
    const question = { ...item, kind: 'question' };
    const cases = [
      { asset: draftAsset, enabled: false, context: 'isolated' },
      { asset: draftAsset, enabled: true, context: 'phrase' },
      { asset: { ...draftAsset, transcriptVersion: 2 }, enabled: true, context: 'isolated' },
      { asset: { ...draftAsset, authoring: { transcript: 'تَ' } }, enabled: true, context: 'isolated' }
    ];
    for (const scenario of cases) {
      const { service, synthesis, spoken } = fixture([scenario.asset], question, scenario.enabled);
      synthesis.getVoices = () => [localVoice('a-first'), localVoice('b-second')];
      failSpeechFor(synthesis, spoken, ['a-first']);

      assert.deepEqual(await service.speak({ ...previewRequest, context: scenario.context }),
        { ok: true, value: 'unavailable' });
      assert.equal(spoken.length, 0);
    }
  });

  it('stops during a draft preview retry without trying later voices', async () => {
    const { service, synthesis, spoken } = fixture([draftAsset], item, true);
    synthesis.getVoices = () => ['a-first', 'b-second', 'c-third'].map(id => localVoice(id));
    let cancellations = 0;
    synthesis.cancel = () => { cancellations += 1; };
    synthesis.speak = utterance => {
      spoken.push(utterance);
      queueMicrotask(() => {
        if (utterance.voice.voiceURI === 'a-first') utterance.onerror({ error: 'synthesis-failed' });
        else if (utterance.voice.voiceURI === 'b-second') service.stop();
        else utterance.onend();
      });
    };

    assert.deepEqual(await service.speak(previewRequest), { ok: true, value: 'unavailable' });
    assert.deepEqual(spoken.map(utterance => utterance.voice.voiceURI), ['a-first', 'b-second']);
    assert.equal(cancellations, 1);
  });

  it('honors cancellation between a preview speech event and its continuation', async () => {
    for (const event of ['onerror', 'onend']) {
      const { service, synthesis, spoken } = fixture([draftAsset], item, true);
      synthesis.getVoices = () => [localVoice('a-first'), localVoice('b-second')];
      synthesis.speak = utterance => {
        spoken.push(utterance);
        queueMicrotask(() => {
          utterance[event]();
          service.stop();
        });
      };

      assert.deepEqual(await service.speak(previewRequest), { ok: true, value: 'unavailable' });
      assert.deepEqual(spoken.map(utterance => utterance.voice.voiceURI), ['a-first']);
    }
  });
});
