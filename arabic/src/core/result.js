/** @template T @param {T} value @returns {import('./contracts.js').Result<T>} */
export function ok(value) {
  return { ok: true, value };
}

/** @param {string} code @param {string} message @param {object} [details] */
export function fail(code, message, details) {
  const error = { code, message };
  if (details !== undefined) error.details = details;
  return { ok: false, error };
}

export class FoundationError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'FoundationError';
    this.code = code;
  }
}

const storageErrorCodes = Object.freeze({
  AbortError: 'TRANSACTION_ABORTED',
  ConstraintError: 'CONFLICT',
  DataCloneError: 'INVALID_INPUT',
  DataError: 'INVALID_INPUT',
  InvalidStateError: 'STORAGE_UNAVAILABLE',
  NotFoundError: 'CORRUPT_RECORD',
  QuotaExceededError: 'QUOTA_EXCEEDED',
  SecurityError: 'STORAGE_UNAVAILABLE',
  UnknownError: 'STORAGE_UNAVAILABLE',
  VersionError: 'VERSION_UNSUPPORTED'
});

export function errorResult(error) {
  if (error instanceof FoundationError) return fail(error.code, error.message);
  if (error instanceof DOMException && storageErrorCodes[error.name]) {
    return fail(storageErrorCodes[error.name], error.message || error.name);
  }
  throw error;
}
