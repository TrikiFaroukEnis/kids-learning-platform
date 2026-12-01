const tests = [];
let setup = async () => {};
let teardown = async () => {};

export function describe(_name, define) {
  define();
}

export function beforeEach(action) {
  setup = action;
}

export function afterEach(action) {
  teardown = action;
}

export function it(name, action) {
  tests.push({ name, action });
}

export function expect(actual, message = '') {
  function check(condition, expected) {
    if (!condition) throw new Error(`${message} expected ${JSON.stringify(actual)} ${expected}`);
  }
  return {
    toBe(expected) { check(Object.is(actual, expected), `to be ${JSON.stringify(expected)}`); },
    toEqual(expected) { check(JSON.stringify(actual) === JSON.stringify(expected), `to equal ${JSON.stringify(expected)}`); },
    toHaveLength(expected) { check(actual.length === expected, `to have length ${expected}`); },
    toContain(expected) { check(actual.includes(expected), `to contain ${JSON.stringify(expected)}`); },
    not: { toBe(expected) { check(!Object.is(actual, expected), `not to be ${JSON.stringify(expected)}`); } }
  };
}

export async function run() {
  const results = document.getElementById('results');
  let failures = 0;
  for (const test of tests) {
    try {
      await setup();
      await test.action();
      results.textContent += `PASS ${test.name}\n`;
    } catch (error) {
      failures++;
      results.textContent += `FAIL ${test.name}: ${error.stack || error.message}\n`;
    } finally {
      try {
        await teardown();
      } catch (error) {
        failures++;
        results.textContent += `FAIL cleanup: ${error.stack || error.message}\n`;
      }
    }
  }
  document.body.dataset.status = failures ? 'failed' : 'passed';
  if (location.hostname === '127.0.0.1' && new URLSearchParams(location.search).has('automated')) {
    const response = await fetch('/__test_done__', { method: 'POST' });
    if (!response.ok) throw new Error('Test runner did not receive completion');
  }
}
