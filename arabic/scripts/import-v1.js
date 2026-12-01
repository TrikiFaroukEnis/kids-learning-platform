import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isId, isInstant } from '../src/core/validation.js';
import { arabicPack } from '../src/language/arabic/arabic-pack.js';
import { contentDigest } from './content-hash.js';

const dimensions = [
  'spelling', 'vocalization', 'grammar', 'ageSuitability', 'decodability', 'illustration', 'pronunciation'
];

export function importV1Words({ words, sourceRevision, importedAt }) {
  if (!Array.isArray(words) || !isId(sourceRevision) || !isInstant(importedAt)) {
    throw new Error('Words, source revision and UTC import time are required');
  }
  const seen = new Set();
  return words.map(word => {
    if (!word || !isId(word.id) || seen.has(word.id)) throw new Error('Invalid or duplicate V1 word ID');
    seen.add(word.id);
    for (const key of ['displayText', 'vocalizedText', 'pronunciationText', 'category', 'stage']) {
      if (!isId(word[key]) || word[key].normalize('NFC') !== word[key]) throw new Error(`Invalid V1 ${key}: ${word.id}`);
    }
    const segmentation = arabicPack.segmentGraphemes(word.displayText);
    if (!segmentation.ok) throw new Error(`Cannot segment ${word.id}: ${segmentation.error.message}`);
    const record = {
      id: word.id, version: 1, kind: 'word', languagePackId: 'ar', languagePackVersion: 1,
      displayText: word.displayText, vocalizedText: word.vocalizedText, pronunciationText: word.pronunciationText,
      exactGraphemes: segmentation.value, skillIds: [], datasetIds: [], theme: null, features: [],
      prerequisiteSkillIds: [], mediaIds: [], source: { authorId: 'v1-import', provenance: 'V1 word-data.js', sourceRevision },
      review: Object.fromEntries(dimensions.map(dimension => [dimension, { status: 'pending', contentVersion: 1 }]))
    };
    record.authoring = {
      lifecycleStatus: 'draft', createdAt: importedAt, updatedAt: importedAt, contentHash: contentDigest(record),
      legacyCategory: word.category, legacyStage: word.stage, legacyEmoji: word.emoji,
      legacyPronunciationModel: structuredClone(word.pronunciationModel),
      requiredActions: ['assign-curriculum-skill', 'select-theme', 'complete-human-review'],
      audit: [{ action: 'imported-v1', actor: 'v1-import', at: importedAt, sourceRevision }]
    };
    if (word.imageRecommendation) record.authoring.legacyImageRecommendation = structuredClone(word.imageRecommendation);
    return record;
  });
}

async function main(args) {
  if (args.length !== 2 || args[0] !== '--output' || !isId(args[1])) {
    throw new Error('Usage: node scripts/import-v1.js --output <new-draft-file.json>');
  }
  const wordFile = new URL('../tools/corpus/v1/word-data.js', import.meta.url);
  const policyFile = new URL('../tools/corpus/v1/arabic-letter-policy.js', import.meta.url);
  const sourceHash = createHash('sha256');
  for (const source of [wordFile, policyFile]) sourceHash.update(await readFile(source));
  const sourceRevision = `sha256:${sourceHash.digest('hex')}`;
  const require = createRequire(import.meta.url);
  const dataset = require(fileURLToPath(wordFile));
  dataset.validate(dataset);
  const items = importV1Words({ words: dataset.words, sourceRevision, importedAt: new Date().toISOString() });
  const output = { formatVersion: 1, sourceRevision, items };
  await writeFile(path.resolve(args[1]), `${JSON.stringify(output, null, 2)}\n`, { flag: 'wx' });
  console.log(`Created ${items.length} pending drafts. No V1 data was changed.`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch(error => {
    console.error(`V1 import failed: ${error.message}`);
    process.exitCode = 1;
  });
}
