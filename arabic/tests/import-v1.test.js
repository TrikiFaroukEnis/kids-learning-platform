import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { describe, it } from 'node:test';
import { importV1Words } from '../scripts/import-v1.js';
import { arabicPack } from '../src/language/arabic/arabic-pack.js';

const require = createRequire(import.meta.url);
const v1 = require('../../tools/corpus/v1/word-data.js');
const importedAt = '2026-01-01T00:00:00.000Z';

describe('read-only V1 content import', () => {
  it('preserves every canonical ID and spelling without approving curriculum or imagery', () => {
    const result = importV1Words({ words: v1.words, sourceRevision: 'sha256:fixture', importedAt });
    assert.equal(result.length, 130);
    for (let index = 0; index < result.length; index++) {
      const source = v1.words[index];
      const draft = result[index];
      assert.equal(draft.id, source.id);
      assert.equal(draft.displayText, source.displayText);
      assert.equal(draft.vocalizedText, source.vocalizedText);
      assert.equal(draft.pronunciationText, source.pronunciationText);
      assert.deepEqual(draft.exactGraphemes, arabicPack.segmentGraphemes(source.displayText).value);
      assert.deepEqual(draft.skillIds, []);
      assert.deepEqual(draft.mediaIds, []);
      assert.equal(draft.theme, null);
      assert.equal(draft.authoring.lifecycleStatus, 'draft');
      assert.ok(Object.values(draft.review).every(decision => decision.status === 'pending'));
    }
    assert.doesNotThrow(() => v1.validate(v1));
  });

  it('rejects duplicate IDs, missing provenance and invalid text', () => {
    assert.throws(() => importV1Words({ words: [v1.words[0], v1.words[0]], sourceRevision: 'x', importedAt }));
    assert.throws(() => importV1Words({ words: [v1.words[0]], sourceRevision: '', importedAt }));
    assert.throws(() => importV1Words({
      words: [{ ...v1.words[0], displayText: '' }], sourceRevision: 'x', importedAt
    }));
  });
});
