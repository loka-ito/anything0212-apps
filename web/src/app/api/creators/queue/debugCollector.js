// ✅ Optional debug collector (only enabled when processCreatorsFetchQueueBatch({ debug: true }))
let __debugCollector = null;
let __debugLimit = 30;

export function pushDebug(event) {
  try {
    if (!__debugCollector) return;
    if (__debugCollector.length >= __debugLimit) return;
    __debugCollector.push(event);
  } catch {
    // ignore
  }
}

export function enableDebugCollector(debugLimit = 30) {
  __debugCollector = [];
  __debugLimit = Math.max(1, Math.min(Number(debugLimit) || 30, 200));
}

export function disableDebugCollector() {
  __debugCollector = null;
}

export function getDebugCollector() {
  return __debugCollector;
}
