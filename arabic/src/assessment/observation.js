import { isId, isObject, requireValid } from '../core/validation.js';

function assertOptions(label, options) {
  requireValid(isId(label) && Array.isArray(options) && options.length >= 2
    && options.every(option => isObject(option) && isId(option.value) && isId(option.label)),
  'Adult observation requires a reviewed label and choices');
  const values = options.map(option => option.value);
  const labels = options.map(option => option.label.normalize('NFC').trim());
  requireValid(new Set(values).size === values.length && new Set(labels).size === labels.length,
    'Adult observation choices must be distinct');
}

export function assertAdultObservationRubric(rubric) {
  const rule = rubric.evidence;
  requireValid(isObject(rule), 'Adult observation requires a reviewed rubric');
  if (rule.type === 'dimensions') {
    requireValid(Array.isArray(rule.dimensions) && rule.dimensions.length > 0,
      'Adult observation dimensions are required');
    for (const dimension of rule.dimensions) {
      assertOptions(dimension.label, dimension.options);
      const values = dimension.options.map(option => option.value);
      const passing = dimension.passingValues;
      requireValid(Array.isArray(passing) && passing.length > 0
        && new Set(passing).size === passing.length && passing.every(value => values.includes(value))
        && values.some(value => !passing.includes(value)), 'Rubric choices must include passing and other observations');
    }
    return;
  }
  requireValid(rule.type === 'accuracy' && isObject(rule.observation), 'Adult observation instructions are required');
  assertOptions(rule.observation.label, rule.observation.options);
  const values = rule.observation.options.map(option => option.value);
  requireValid(values.length === 2 && values.includes('correct') && values.includes('incorrect'),
    'Adult observations must provide both accuracy outcomes');
}
