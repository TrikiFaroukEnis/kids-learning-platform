import { FoundationError, errorResult, ok } from '../core/result.js';
import { isId, isIdArray, isObject, isRef, requireValid } from '../core/validation.js';
import { validateStoredRecord } from '../storage/validate-record.js';

const modes = new Set(['model', 'guided', 'independent', 'assessment', 'review']);
const soundConstructs = new Set(['sound-mapping', 'listening-comprehension']);
const contexts = new Set(['isolated', 'connected', 'phrase', 'syllable']);

function localeOf(value) {
  requireValid(isId(value), 'A locale is required');
  try {
    return Intl.getCanonicalLocales(value)[0];
  } catch (error) {
    if (error instanceof RangeError) throw new FoundationError('INVALID_INPUT', 'Invalid locale');
    throw error;
  }
}

export function isCompatibleLocale(actual, requested) {
  const review = localeOf(actual);
  const language = localeOf(requested);
  return review === language || review.startsWith(`${language}-`);
}

export function contextForContent(item) {
  requireValid(isObject(item) && isId(item.kind), 'Content kind is required for pronunciation');
  if (item.kind === 'syllable') return 'syllable';
  return ['phrase', 'sentence', 'story', 'question'].includes(item.kind) ? 'phrase' : 'isolated';
}

export function reviewedAudioContexts(item, requested) {
  // Previously reviewed questions used the isolated context.
  return item.kind === 'question' && requested === 'phrase' ? ['phrase', 'isolated'] : [requested];
}

function localVoices(synthesis, locale) {
  if (!synthesis || typeof synthesis.getVoices !== 'function') {
    throw new FoundationError('AUDIO_UNAVAILABLE', 'Device voices are unavailable');
  }
  return synthesis.getVoices().filter(voice => {
    if (!voice.localService || !isId(voice.voiceURI) || !isId(voice.name) || !isId(voice.lang)) return false;
    let language;
    try {
      language = localeOf(voice.lang);
    } catch (error) {
      if (error instanceof FoundationError && error.code === 'INVALID_INPUT') return false;
      throw error;
    }
    return language === locale || language.startsWith(`${locale}-`);
  }).sort((left, right) => left.voiceURI < right.voiceURI ? -1 : left.voiceURI > right.voiceURI ? 1 : 0);
}

function validateRequest(request) {
  requireValid(isObject(request) && isRef(request.content) && isId(request.text)
    && contexts.has(request.context) && modes.has(request.mode) && isId(request.construct)
    && typeof request.responded === 'boolean' && typeof request.audioEnabled === 'boolean'
    && isIdArray(request.allowedStimuli) && request.allowedStimuli.every(value => ['text', 'image', 'audio'].includes(value))
    && (request.voiceId === undefined || isId(request.voiceId))
    && (request.onSegment === undefined || typeof request.onSegment === 'function'), 'Invalid pronunciation request');
  const locale = localeOf(request.locale);
  if (['independent', 'assessment', 'review'].includes(request.mode) && !request.responded
    && !(soundConstructs.has(request.construct) && request.allowedStimuli.includes('audio'))) {
    throw new FoundationError('CUE_PROHIBITED', 'Audio cannot reveal the answer before the first response');
  }
  return locale;
}

function matches(asset, request, locale, context) {
  return asset.status === 'reviewed' && asset.contentId === request.content.id
    && asset.contentVersion === request.content.version && asset.context === context
    && isCompatibleLocale(asset.locale, locale);
}

function hexDigest(buffer) {
  return [...new Uint8Array(buffer)].map(value => value.toString(16).padStart(2, '0')).join('');
}

function playSpeech(operation, synthesis, Utterance, voice, text, locale) {
  return new Promise(resolve => {
    const utterance = new Utterance(text);
    utterance.lang = locale;
    utterance.voice = voice;
    let finished = false;
    const finish = outcome => {
      if (finished) return;
      finished = true;
      operation.finish = undefined;
      resolve(outcome);
    };
    utterance.onend = () => finish('finished');
    utterance.onerror = () => finish('failed');
    operation.finish = finish;
    operation.cancelPlayback = () => synthesis.cancel();
    try {
      synthesis.speak(utterance);
    } catch (error) {
      finish('failed');
    }
  });
}

async function recordingBytes(options, operation, asset) {
  const base = new URL(options.baseUrl);
  const url = new URL(asset.uri, base);
  requireValid(url.origin === base.origin && url.pathname.startsWith(base.pathname), 'Recording must remain inside V2');
  if (typeof options.fetch !== 'function' || !options.crypto?.subtle) {
    throw new FoundationError('PLAYBACK_FAILED', 'Recording verification is unavailable');
  }
  let response;
  let bytes;
  try {
    response = await options.fetch(url.href, { signal: operation.controller.signal });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    bytes = await response.arrayBuffer();
  } catch (error) {
    if (operation.cancelled) return undefined;
    throw new FoundationError('PLAYBACK_FAILED', `Recording could not be loaded: ${error.message}`);
  }
  let digest;
  try {
    digest = await options.crypto.subtle.digest('SHA-256', bytes);
  } catch (error) {
    throw new FoundationError('PLAYBACK_FAILED', `Recording checksum could not be calculated: ${error.message}`);
  }
  if (`sha256:${hexDigest(digest)}` !== asset.checksum) {
    throw new FoundationError('PLAYBACK_FAILED', 'Recording checksum does not match');
  }
  return bytes;
}

async function playRecording(options, operation, asset, onSegment) {
  const bytes = await recordingBytes(options, operation, asset);
  if (operation.cancelled) return 'stopped';
  if (!options.Audio || !options.objectUrls?.createObjectURL || !options.objectUrls?.revokeObjectURL) {
    throw new FoundationError('PLAYBACK_FAILED', 'Recording playback is unavailable');
  }
  const url = options.objectUrls.createObjectURL(new Blob([bytes]));
  try {
    return await new Promise(resolve => {
      const audio = new options.Audio(url);
      let finished = false;
      let highlighted;
      const finish = outcome => {
        if (finished) return;
        finished = true;
        operation.finish = undefined;
        if (highlighted && onSegment) onSegment(null);
        resolve(outcome);
      };
      if (onSegment && asset.segmentTimings) {
        audio.ontimeupdate = () => {
          const time = audio.currentTime * 1000;
          const segment = asset.segmentTimings.find(item => item.startMs <= time && time < item.endMs)?.segmentId;
          if (segment !== highlighted) {
            highlighted = segment;
            onSegment(segment ?? null);
          }
        };
      }
      audio.onended = () => finish('finished');
      audio.onerror = () => finish('failed');
      operation.finish = finish;
      operation.cancelPlayback = () => audio.pause();
      try {
        Promise.resolve(audio.play()).catch(() => finish('failed'));
      } catch (error) {
        finish('failed');
      }
    });
  } finally {
    options.objectUrls.revokeObjectURL(url);
  }
}

export function createPronunciationService(input) {
  requireValid(isObject(input) && input.catalog && typeof input.catalog.get === 'function'
    && Array.isArray(input.assets) && isId(input.baseUrl)
    && (input.unreviewedPreview !== true || input.catalog.unreviewedPreview === true),
  'Pronunciation catalog, assets and base URL are required');
  const base = new URL(input.baseUrl);
  requireValid(['http:', 'https:'].includes(base.protocol) && base.pathname.endsWith('/'), 'Invalid V2 base URL');
  const assets = structuredClone(input.assets);
  const keys = new Set();
  for (const asset of assets) {
    validateStoredRecord('pronunciationAssets', asset);
    localeOf(asset.locale);
    const key = JSON.stringify([asset.id, asset.version]);
    requireValid(!keys.has(key), 'Duplicate pronunciation asset revision');
    keys.add(key);
  }
  assets.sort((left, right) => left.id < right.id ? -1 : left.id > right.id ? 1 : left.version - right.version);
  const options = {
    ...input, synthesis: input.synthesis ?? globalThis.speechSynthesis,
    Utterance: input.Utterance ?? globalThis.SpeechSynthesisUtterance,
    Audio: input.Audio ?? globalThis.Audio, crypto: input.crypto ?? globalThis.crypto,
    fetch: input.fetch ?? globalThis.fetch, objectUrls: input.objectUrls ?? globalThis.URL
  };
  let current;
  function stop() {
    if (current) {
      current.cancelled = true;
      current.controller.abort();
      current.finish?.('stopped');
      current.cancelPlayback?.();
      current = undefined;
    }
    return ok({ stopped: true });
  }
  return Object.freeze({
    async listVoices(request) {
      try {
        requireValid(isObject(request), 'Voice request is required');
        return ok(localVoices(options.synthesis, localeOf(request.locale)).map(voice =>
          ({ id: voice.voiceURI, name: voice.name, locale: localeOf(voice.lang) })));
      } catch (error) {
        return errorResult(error);
      }
    },
    async speak(request) {
      try {
        const locale = validateRequest(request);
        const content = input.catalog.get(request.content);
        if (!content.ok) throw new FoundationError(content.error.code, content.error.message);
        requireValid(content.value.pronunciationText === request.text, 'Text does not match the reviewed content revision');
        if (!request.audioEnabled) {
          stop();
          return ok('unavailable');
        }
        stop();
        const operation = { controller: new AbortController(), cancelled: false };
        current = operation;
        try {
          const voices = typeof options.synthesis?.getVoices === 'function' && options.Utterance
            ? localVoices(options.synthesis, locale) : [];
          let speechFailed = false;
          for (const context of reviewedAudioContexts(content.value, request.context)) {
            const eligible = assets.filter(asset => matches(asset, request, locale, context));
            const ttsAssets = eligible.filter(asset => asset.source === 'browser-tts'
              && (!request.voiceId || asset.voiceId === request.voiceId));
            for (const tts of ttsAssets) {
              const reviewedLocale = localeOf(tts.locale);
              const voice = voices.find(candidate => candidate.voiceURI === tts.voiceId
                && localeOf(candidate.lang) === reviewedLocale);
              if (!voice) continue;
              const outcome = await playSpeech(operation, options.synthesis, options.Utterance, voice, request.text, reviewedLocale);
              if (operation.cancelled || outcome === 'stopped') return ok('unavailable');
              if (outcome === 'finished') return ok('tts');
              speechFailed = true;
            }
            const recording = eligible.find(asset => asset.source === 'human-recording' && asset.educationallyCritical);
            if (recording) {
              const outcome = await playRecording(options, operation, recording, request.onSegment);
              if (outcome === 'finished') return ok('human');
              if (outcome === 'stopped') return ok('unavailable');
              throw new FoundationError('PLAYBACK_FAILED', 'Reviewed recording playback failed');
            }
          }
          if (speechFailed) throw new FoundationError('PLAYBACK_FAILED', 'Reviewed voice playback failed');
          const draft = input.unreviewedPreview === true && assets.find(asset =>
            asset.status === 'draft' && asset.source === 'browser-tts'
            && asset.contentId === request.content.id && asset.contentVersion === request.content.version
            && asset.transcriptVersion === request.content.version && asset.context === request.context
            && isCompatibleLocale(asset.locale, locale) && asset.authoring?.transcript === request.text);
          if (draft) {
            const draftVoices = request.voiceId
              ? voices.filter(voice => voice.voiceURI === request.voiceId).slice(0, 1) : voices;
            for (const draftVoice of draftVoices) {
              const outcome = await playSpeech(
                operation, options.synthesis, options.Utterance, draftVoice, request.text, localeOf(draftVoice.lang)
              );
              if (operation.cancelled || outcome === 'stopped') return ok('unavailable');
              if (outcome === 'finished') return ok('tts-preview');
            }
            if (draftVoices.length) {
              throw new FoundationError('PLAYBACK_FAILED', 'Unreviewed preview voice playback failed');
            }
          }
          return ok('unavailable');
        } finally {
          if (current === operation) current = undefined;
        }
      } catch (error) {
        return errorResult(error);
      }
    },
    stop
  });
}
