import { FoundationError } from '../core/result.js';

export const REVIEW_INTERVAL_DAYS = Object.freeze([1, 3, 7, 14, 30]);
export const REVIEW_RULE_VERSION = '1';

export function dueAfter(instant, intervalIndex) {
  const due = new Date(Date.parse(instant) + REVIEW_INTERVAL_DAYS[intervalIndex] * 24 * 60 * 60 * 1000);
  if (!Number.isFinite(due.valueOf()) || due.getUTCFullYear() > 9999) {
    throw new FoundationError('CLOCK_ANOMALY', 'Review due time is outside the supported clock range');
  }
  return due.toISOString();
}
