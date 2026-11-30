const DATABASE = "omega-graphics-benchmark";
const STORE = "snapshots";

function openDatabase() {
  return new Promise((resolve,reject) => {
    if (!globalThis.indexedDB) {
      reject(new Error("IndexedDB unavailable"));
      return;
    }

    const request = indexedDB.open(DATABASE,1);

    request.onupgradeneeded = () => {
      const db = request.result;

      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE);
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error("Database blocked"));
  });
}

async function transaction(mode, action) {
  const db = await openDatabase();

  try {
    return await new Promise((resolve,reject) => {
      const tx = db.transaction(STORE,mode);
      const request = action(tx.objectStore(STORE));

      tx.oncomplete = () => resolve(request.result);
      tx.onerror = () => reject(tx.error || new Error("Storage error"));
      tx.onabort = () => reject(tx.error || new Error("Storage aborted"));
    });
  } finally {
    db.close();
  }
}

export function validSnapshot(value) {
  return Boolean(
    value && value.version === "0.2.1" &&
    Array.isArray(value.runs) && value.runs.length <= 40 &&
    Array.isArray(value.validations) && value.validations.length <= 35
  );
}

export function saveSnapshot(value) {
  if (!validSnapshot(value)) {
    return Promise.reject(new Error("Invalid local snapshot"));
  }

  return transaction("readwrite",store=>store.put(value,"latest"));
}

export async function loadSnapshot() {
  const value = await transaction(
    "readonly",store=>store.get("latest")
  );

  if (value === undefined) return null;

  if (!validSnapshot(value)) {
    throw new Error("Stored snapshot is not compatible");
  }

  return value;
}

export function clearSnapshot() {
  return transaction("readwrite",store=>store.delete("latest"));
}

export function summarizeRun(run) {
  const {
    frameTimesMs,
    cpuSubmissionTimesMs,
    gpuRenderTimesMs,
    batchTimesMs,
    batchFrameCounts,
    waitTimesMs,
    batchSubmissionTimesMs,
    ...summary
  } = run;

  return summary;
}

export function summarizeValidation(value) {
  const {previews,...summary} = value;
  return summary;
}
