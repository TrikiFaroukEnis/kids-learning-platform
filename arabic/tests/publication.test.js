import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import { contentDigest, jsonDigest } from '../scripts/content-hash.js';
import { buildRelease, writeRelease } from '../scripts/publish-content.js';
import { verifyRelease } from '../src/content/release.js';
import {
  addAdultAccuracyAssessment, addAdultAssessment, addListeningAssessment, addRecording,
  publicationFixture as fixture, reviewedAt, sign
} from './fixtures/publication.js';

describe('static content publication', () => {
  it('creates an immutable release only after exact-revision review and signoff', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'arabic-v2-publication-'));
    try {
      const release = await buildRelease({ draft: fixture(), assetRoot: root });
      assert.equal(release.ok, true, JSON.stringify(release));
      assert.match(release.value.checksum, /^sha256:[a-f0-9]{64}$/u);
      assert.equal((await verifyRelease(release.value)).ok, true);
      const corrupt = structuredClone(release.value);
      corrupt.items[0].displayText = 'ت';
      assert.equal((await verifyRelease(corrupt)).error.code, 'CORRUPT_RECORD');
      const output = path.join(root, 'release.json');
      assert.equal((await writeRelease({ release: release.value, output })).ok, true);
      assert.equal(JSON.parse(await readFile(output, 'utf8')).id, 'release-1');
      assert.equal((await writeRelease({ release: release.value, output })).error.code, 'CONFLICT');
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('rejects stale reviews even when the overall release is signed again', async () => {
    const draft = fixture();
    draft.items[0].displayText = 'ت';
    draft.items[0].exactGraphemes = ['ت'];
    const result = await buildRelease({ draft: sign(draft), assetRoot: os.tmpdir() });
    assert.equal(result.error.code, 'REVIEW_REQUIRED');
  });

  it('rejects pending content, missing signoffs and unresolved media', async () => {
    const draft = fixture();
    draft.items[0].review.grammar.status = 'pending';
    assert.equal((await buildRelease({ draft: sign(draft), assetRoot: os.tmpdir() })).error.code, 'REVIEW_REQUIRED');
    const unsigned = fixture();
    unsigned.signoffs.pop();
    assert.equal((await buildRelease({ draft: unsigned, assetRoot: os.tmpdir() })).error.code, 'REVIEW_REQUIRED');
    const missingMedia = fixture();
    missingMedia.items[0].mediaIds = ['missing'];
    for (const decision of Object.values(missingMedia.items[0].review)) {
      decision.contentHash = contentDigest(missingMedia.items[0]);
    }
    assert.equal((await buildRelease({ draft: sign(missingMedia), assetRoot: os.tmpdir() })).error.code, 'INVALID_INPUT');
  });

  it('rejects an assessment with indistinguishable answer choices', async () => {
    const draft = fixture();
    const other = structuredClone(draft.items[0]);
    other.id = 'other';
    for (const decision of Object.values(other.review)) decision.contentHash = contentDigest(other);
    draft.items.push(other);
    const blueprint = {
      id: 'check', version: 1, languagePackId: 'ar', primarySkill: { id: 'skill', version: 1 },
      construct: 'recognition', prerequisiteSkillIds: [], datasetIds: [], rubricId: 'rubric', rubricVersion: 1,
      responseMode: 'choice', itemCount: 1, featureRequirements: [], hintPolicy: 'no-answer-cues-before-response',
      allowedStimuli: ['text'], items: [{
        content: { id: 'item', version: 1 }, prompt: { id: 'item', version: 1 },
        optionIds: ['item', 'other'], correctOptionIds: ['item'], stimulus: 'text', featureTags: []
      }], review: { status: 'approved', reviewerId: 'reviewer', reviewedAt }
    };
    blueprint.review.contentHash = contentDigest(blueprint);
    draft.rubrics[0].evidence = { type: 'accuracy', itemsPerSession: 1, minimumCorrect: 1 };
    draft.rubrics[0].review.contentHash = contentDigest(draft.rubrics[0]);
    draft.assessments.push(blueprint);
    assert.equal((await buildRelease({ draft: sign(draft), assetRoot: os.tmpdir() })).error.code, 'INVALID_INPUT');
  });

  it('rejects practice definitions that require more reviewed items than the package contains', async () => {
    const draft = fixture();
    const activity = {
      id: 'model', version: 1, primarySkillId: 'skill', mode: 'model', contentKind: 'letter', itemCount: 2
    };
    activity.review = { status: 'approved', reviewerId: 'reviewer', reviewedAt, contentHash: contentDigest(activity) };
    draft.activityDefinitions.push(activity);
    assert.equal((await buildRelease({ draft: sign(draft), assetRoot: os.tmpdir() })).error.code, 'INVALID_INPUT');
  });

  it('requires complete reviewed labels and choices for adult-observed rubrics', async () => {
    const draft = addAdultAssessment(fixture());
    assert.equal((await buildRelease({ draft: sign(draft), assetRoot: os.tmpdir() })).ok, true);
    const invalid = [
      dimension => { delete dimension.label; },
      dimension => { dimension.options = [{ value: 'met', label: 'Critère atteint' }]; },
      dimension => { dimension.options[1].value = 'met'; },
      dimension => { dimension.passingValues = ['missing']; },
      dimension => { dimension.options[1].label = dimension.options[0].label; }
    ];
    for (const change of invalid) {
      const copy = structuredClone(draft);
      const rubric = copy.rubrics.find(record => record.id === 'adult-rubric');
      change(rubric.evidence.dimensions[0]);
      rubric.review.contentHash = contentDigest(rubric);
      assert.equal((await buildRelease({ draft: sign(copy), assetRoot: os.tmpdir() })).error.code, 'INVALID_INPUT');
    }
  });

  it('requires reviewed correct and incorrect descriptions for adult accuracy observations', async () => {
    const draft = addAdultAccuracyAssessment(fixture());
    assert.equal((await buildRelease({ draft: sign(draft), assetRoot: os.tmpdir() })).ok, true);
    for (const change of [
      observation => { delete observation.label; },
      observation => { observation.options[1].value = 'unknown'; },
      observation => { observation.options.pop(); }
    ]) {
      const copy = structuredClone(draft);
      const rubric = copy.rubrics.find(record => record.id === 'adult-accuracy-rubric');
      change(rubric.evidence.observation);
      rubric.review.contentHash = contentDigest(rubric);
      assert.equal((await buildRelease({ draft: sign(copy), assetRoot: os.tmpdir() })).error.code, 'INVALID_INPUT');
    }
  });

  it('requires a linked, reviewed audio stimulus in the correct context and language', async () => {
    for (const construct of ['sound-mapping', 'listening-comprehension']) {
      const draft = addListeningAssessment(fixture(), construct);
      assert.equal(draft.pronunciationAssets.every(asset => asset.source === 'browser-tts'), true);
      const release = await buildRelease({ draft: sign(draft), assetRoot: process.cwd() });
      assert.equal(release.ok, true, JSON.stringify(release));
      assert.equal((await verifyRelease(release.value)).ok, true);
      for (const change of [
        copy => { copy.pronunciationAssets[0].context = 'connected'; },
        copy => { copy.pronunciationAssets[0].locale = 'en-US'; },
        copy => { copy.pronunciationAssets[0].contentVersion = 2; },
        copy => { copy.pronunciationAssets[0].status = 'draft'; },
        copy => {
          const prompt = copy.items.find(item => item.id === copy.pronunciationAssets[0].contentId);
          prompt.mediaIds = [];
          for (const decision of Object.values(prompt.review)) decision.contentHash = contentDigest(prompt);
          copy.pronunciationAssets[0].reviewedContentHash = contentDigest(prompt);
        }
      ]) {
        const copy = structuredClone(draft);
        change(copy);
        assert.equal((await buildRelease({ draft: sign(copy), assetRoot: os.tmpdir() })).error.code, 'INVALID_INPUT');
      }
    }
  });

  it('preserves previously valid fixture releases with reviewed isolated question audio', async () => {
    const draft = addListeningAssessment(fixture(), 'sound-mapping');
    const prompt = draft.items.find(item => item.id === 'sound-prompt');
    prompt.kind = 'question';
    prompt.question = {
      type: 'literal', source: { id: 'item', version: 1 }, sourceStart: 0, sourceEnd: 1,
      correctAnswerIds: ['sound-yes'], acceptableText: [], distractorIds: ['sound-no']
    };
    for (const decision of Object.values(prompt.review)) decision.contentHash = contentDigest(prompt);
    draft.pronunciationAssets[0].reviewedContentHash = contentDigest(prompt);
    const phrase = structuredClone(draft);
    phrase.pronunciationAssets[0].context = 'phrase';
    const phraseRelease = await buildRelease({ draft: sign(phrase), assetRoot: process.cwd() });
    assert.equal(phraseRelease.ok, true, JSON.stringify(phraseRelease));
    assert.equal((await verifyRelease(phraseRelease.value)).ok, true);
    const isolatedRelease = await buildRelease({ draft: sign(draft), assetRoot: process.cwd() });
    assert.equal(isolatedRelease.ok, true, JSON.stringify(isolatedRelease));
    assert.equal((await verifyRelease(isolatedRelease.value)).ok, true);
    for (const change of [
      asset => { asset.context = 'connected'; },
      asset => { asset.locale = 'en-US'; },
      asset => { asset.contentVersion = 2; },
      asset => { asset.status = 'draft'; }
    ]) {
      const invalid = structuredClone(draft);
      change(invalid.pronunciationAssets[0]);
      assert.equal((await buildRelease({ draft: sign(invalid), assetRoot: process.cwd() })).error.code, 'INVALID_INPUT');
    }
    const invalidRelease = structuredClone(isolatedRelease.value);
    invalidRelease.pronunciationAssets[0].context = 'connected';
    const signed = sign(invalidRelease);
    assert.equal((await verifyRelease({ ...signed, checksum: jsonDigest(signed) })).error.code, 'CORRUPT_RECORD');
  });

  it('binds listening questions to their reviewed source and answer key', async () => {
    const draft = addListeningAssessment(fixture(), 'listening-comprehension');
    const wrongSource = structuredClone(draft);
    const question = wrongSource.items.find(item => item.id === 'listening-question');
    question.question.source = { id: 'item', version: 1 };
    for (const decision of Object.values(question.review)) decision.contentHash = contentDigest(question);
    assert.equal((await buildRelease({ draft: sign(wrongSource), assetRoot: os.tmpdir() })).error.code, 'INVALID_INPUT');
    const wrongAnswer = structuredClone(draft);
    const blueprint = wrongAnswer.assessments[0];
    blueprint.items[0].correctOptionIds = ['listening-no'];
    blueprint.review.contentHash = contentDigest(blueprint);
    assert.equal((await buildRelease({ draft: sign(wrongAnswer), assetRoot: os.tmpdir() })).error.code, 'INVALID_INPUT');
  });

  it('pins reviewed recordings to their exact content and checks local file bytes', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'arabic-v2-media-'));
    try {
      const bytes = Buffer.from('audio fixture');
      await writeFile(path.join(root, 'audio.ogg'), bytes);
      const draft = addRecording(fixture(), bytes);
      const item = draft.items[0];
      const release = await buildRelease({ draft: sign(draft), assetRoot: root });
      assert.equal(release.ok, true, JSON.stringify(release));
      assert.equal((await verifyRelease(release.value)).ok, true);
      item.pronunciationText = 'بُ';
      for (const decision of Object.values(item.review)) decision.contentHash = contentDigest(item);
      assert.equal((await buildRelease({ draft: sign(draft), assetRoot: root })).error.code, 'REVIEW_REQUIRED');
      item.pronunciationText = 'بَ';
      for (const decision of Object.values(item.review)) decision.contentHash = contentDigest(item);
      await writeFile(path.join(root, 'audio.ogg'), Buffer.from('modified'));
      assert.equal((await buildRelease({ draft: sign(draft), assetRoot: root })).error.code, 'INVALID_INPUT');
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});
