import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { describe, it } from 'node:test';
import { pronunciationModel } from '../tools/corpus/lib/phonology.js';
import { countSequentialSessions, rebalanceForTwoSessions, supportsTwoSessions } from '../tools/corpus/lib/pools.js';
import { validateSchema } from '../tools/corpus/lib/schemas.js';

const require = createRequire(import.meta.url);
const v1 = require('../../tools/corpus/v1/word-data.js');
const contentRoot = new URL('../content/', import.meta.url);
const readContent = path => readFileSync(new URL(path, contentRoot), 'utf8');

describe('corpus phonology', () => {
  it('reproduces every V1 pause and connected pronunciation model', () => {
    for (const word of v1.words) {
      const model = pronunciationModel(word.vocalizedText.normalize('NFC'));
      assert.equal(model.pausePronunciation, word.pronunciationModel.pausePronunciation, word.id);
      assert.equal(model.connectedPronunciation, word.pronunciationModel.connectedPronunciation, word.id);
    }
  });

  it('applies diphthong, shadda, article, tanwin and ta marbuta rules', () => {
    const cases = [
      ['بَيْتٌ', '/bajt/', '/wa.baj.tun/'],
      ['يَوْمٌ', '/jawm/', '/wa.jaw.mun/'],
      ['فِيلٌ', '/fiːl/', '/wa.fiː.lun/'],
      ['سُكَّرٌ', '/suk.kar/', '/wa.suk.ka.run/'],
      ['الشَّمْسُ', '/ʔaʃ.ʃams/', '/waʃ.ʃam.su/'],
      ['الْقَمَرُ', '/ʔal.qa.mar/', '/wal.qa.ma.ru/'],
      ['كِتَابًا', '/ki.taː.baː/', '/wa.ki.taː.ban/'],
      ['مَدْرَسَةٌ', '/mad.ra.sah/', '/wa.mad.ra.sa.tun/'],
      ['مُوسَى', '/muː.saː/', '/wa.muː.saː/'],
      ['وَاشْتَرَى', '/waʃ.ta.raː/', '/wa.waʃ.ta.raː/']
    ];
    for (const [word, pause, connected] of cases) {
      const model = pronunciationModel(word);
      assert.equal(model.pausePronunciation, pause, word);
      assert.equal(model.connectedPronunciation, connected, word);
    }
  });
});

describe('corpus pool allocation', () => {
  const entry = (contentId, ...featureTags) => ({ contentId, featureTags });
  const requirements = [{ feature: 'final', minCount: 2 }];

  it('detects when the first selector path starves the second session', () => {
    const core = [entry('a', 'final'), entry('b', 'final'), entry('c', 'final'), entry('h', 'final'),
      entry('d'), entry('e'), entry('g')];
    assert.equal(supportsTwoSessions(core, 3, requirements), false);
  });

  it('borrows only scarce-feature alternates until two disjoint sessions exist', () => {
    const core = [entry('a', 'final'), entry('b', 'final'), entry('c', 'final'), entry('h', 'final'),
      entry('d'), entry('e'), entry('g')];
    const own = [];
    const donor = [entry('x'), entry('y', 'final')];
    assert.equal(rebalanceForTwoSessions(core, own, donor, 3, requirements), true);
    assert.deepEqual(own.map(item => item.contentId), ['y']);
    assert.deepEqual(donor.map(item => item.contentId), ['x']);
    assert.equal(rebalanceForTwoSessions(core.slice(0, 1), [], [entry('z')], 3, requirements), false);
  });

  it('counts successive fresh sessions until a scarce feature runs out', () => {
    const pool = [entry('a', 'final'), entry('b', 'final'), entry('c', 'final'), entry('d', 'final'), entry('e', 'final'),
      ...['f', 'g', 'h', 'i', 'j', 'k'].map(id => entry(id))];
    assert.equal(countSequentialSessions(pool, 3, requirements, 10), 2);
    assert.equal(countSequentialSessions(pool, 3, [], 10), 3);
    assert.equal(countSequentialSessions(pool, 3, [], 1), 1);
  });
});

describe('corpus schemas', () => {
  it('accept the published valid example and reject every published invalid example', () => {
    const manifest = JSON.parse(readContent('publication/manifest.json'));
    const schemaFiles = manifest.files.map(file => file.path).filter(path => path.startsWith('schemas/'));
    assert.ok(schemaFiles.length >= 16);
    for (const path of schemaFiles) {
      const schema = JSON.parse(readContent(path));
      assert.equal(schema.$schema, 'https://json-schema.org/draft/2020-12/schema', path);
      assert.equal(schema.examples.length, 1, path);
      assert.deepEqual(validateSchema(schema, schema.examples[0]), [], path);
      assert.ok(schema['x-invalidExamples'].length > 0, path);
      for (const invalid of schema['x-invalidExamples']) {
        assert.notDeepEqual(validateSchema(schema, invalid.instance), [], `${path}: ${invalid.description}`);
      }
    }
  });
});

describe('generated corpus outputs', () => {
  it('match the checksums in the release-candidate manifest', () => {
    const manifest = JSON.parse(readContent('publication/manifest.json'));
    assert.ok(manifest.files.length > 50);
    for (const file of manifest.files) {
      const text = readContent(file.path);
      assert.equal(`sha256:${createHash('sha256').update(text).digest('hex')}`, file.sha256, file.path);
    }
  });

  it('pass every structural gate while staying unapproved and unpublishable', () => {
    const status = JSON.parse(readContent('publication/status.json'));
    assert.equal(status.reviewReady, true);
    assert.equal(status.publicationReady, false);
    assert.equal(status.structural.blockerCount, 0);
    for (const [metric, value] of Object.entries(status.structural)) {
      if (metric !== 'blockerCount') assert.equal(value, 100, metric);
    }
    const manifest = JSON.parse(readContent('publication/manifest.json'));
    for (const file of manifest.files) {
      assert.doesNotMatch(readContent(file.path), /"status":\s*"approved"/u, file.path);
    }
  });

  it('cover every curriculum level 0–13', () => {
    const skills = JSON.parse(readContent('curriculum/skills.json')).records;
    assert.deepEqual([...new Set(skills.map(skill => skill.level))].sort((a, b) => a - b),
      Array.from({ length: 14 }, (unused, level) => level));
  });
});
