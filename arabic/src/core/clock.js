/** @type {import('./contracts.js').Clock} */
export const systemClock = Object.freeze({
  now: () => new Date().toISOString()
});
