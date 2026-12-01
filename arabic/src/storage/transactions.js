import { FoundationError } from '../core/result.js';

export function withWriteLock(databaseName, lockManager, operation) {
  if (!lockManager || typeof lockManager.request !== 'function') {
    throw new FoundationError('STORAGE_UNAVAILABLE', 'Cross-tab storage locking is unavailable');
  }
  return lockManager.request(`${databaseName}:write`, { mode: 'exclusive' }, operation);
}

export function requestValue(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new FoundationError('STORAGE_UNAVAILABLE', 'IndexedDB request failed'));
  });
}

function transactionCompletion(transaction) {
  return new Promise(resolve => {
    transaction.oncomplete = () => resolve(null);
    transaction.onabort = () => resolve(transaction.error || new DOMException('Transaction aborted', 'AbortError'));
  });
}

export async function runTransaction(database, storeNames, mode, action) {
  const transaction = database.transaction([...new Set(storeNames)], mode);
  const completion = transactionCompletion(transaction);
  let value;
  try {
    value = await action(transaction);
  } catch (error) {
    try {
      transaction.abort();
    } catch (abortError) {
      if (!(abortError instanceof DOMException) || abortError.name !== 'InvalidStateError') throw abortError;
    }
    await completion;
    throw error;
  }
  const error = await completion;
  if (error) throw error;
  return value;
}
