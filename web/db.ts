import type { CableSpan } from "../src/types.js";

const DB_NAME = "nrco_phase2a_v1";
const DB_VERSION = 1;
const STORE_SPANS = "spans";
const STORE_PHOTOS = "photos";

export interface StoredPhotoRecord {
  spanId: string;
  sha256: string;
  stampLine: string;
  blob: Blob;
  savedAt: string;
  syncState: "local_only_offline_queue";
}

// Graceful fallback when IndexedDB is unavailable (e.g. restricted private tabs)
const memorySpans = new Map<string, CableSpan>();
const memoryPhotos = new Map<string, StoredPhotoRecord>();
let dbPromise: Promise<IDBDatabase | null> | null = null;

function openDb(): Promise<IDBDatabase | null> {
  if (dbPromise) return dbPromise;
  if (typeof indexedDB === "undefined") {
    dbPromise = Promise.resolve(null);
    return dbPromise;
  }

  dbPromise = new Promise((resolve) => {
    let settled = false;
    const finish = (db: IDBDatabase | null): void => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      resolve(db);
    };
    const timer = window.setTimeout(() => finish(null), 2500);
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_SPANS)) {
          db.createObjectStore(STORE_SPANS, { keyPath: "id" });
        }
        if (!db.objectStoreNames.contains(STORE_PHOTOS)) {
          db.createObjectStore(STORE_PHOTOS, { keyPath: "spanId" });
        }
      };
      req.onsuccess = () => finish(req.result);
      req.onerror = () => finish(null);
      req.onblocked = () => finish(null);
    } catch {
      finish(null);
    }
  });

  return dbPromise;
}

export async function isIndexedDbAvailable(): Promise<boolean> {
  return (await openDb()) !== null;
}

export async function loadSavedSpans(): Promise<CableSpan[]> {
  const db = await openDb();
  if (!db) return Array.from(memorySpans.values());

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_SPANS, "readonly");
      const req = tx.objectStore(STORE_SPANS).getAll();
      req.onsuccess = () => resolve((req.result as CableSpan[]) ?? []);
      req.onerror = () => resolve(Array.from(memorySpans.values()));
    } catch {
      resolve(Array.from(memorySpans.values()));
    }
  });
}

export async function saveSpanRecord(span: CableSpan): Promise<void> {
  memorySpans.set(span.id, span);
  const db = await openDb();
  if (!db) return;

  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_SPANS, "readwrite");
    tx.objectStore(STORE_SPANS).put(span);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("IndexedDB write failed."));
  });
}

export async function savePhotoRecord(record: StoredPhotoRecord): Promise<void> {
  memoryPhotos.set(record.spanId, record);
  const db = await openDb();
  if (!db) return;

  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_PHOTOS, "readwrite");
    tx.objectStore(STORE_PHOTOS).put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("IndexedDB photo write failed."));
  });
}

export async function loadPhotoRecord(spanId: string): Promise<StoredPhotoRecord | undefined> {
  const db = await openDb();
  if (!db) return memoryPhotos.get(spanId);

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_PHOTOS, "readonly");
      const req = tx.objectStore(STORE_PHOTOS).get(spanId);
      req.onsuccess = () => resolve(req.result as StoredPhotoRecord | undefined);
      req.onerror = () => resolve(memoryPhotos.get(spanId));
    } catch {
      resolve(memoryPhotos.get(spanId));
    }
  });
}

export async function countQueuedPhotos(): Promise<number> {
  const db = await openDb();
  if (!db) return memoryPhotos.size;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_PHOTOS, "readonly");
      const req = tx.objectStore(STORE_PHOTOS).count();
      req.onsuccess = () => resolve(Number(req.result ?? 0));
      req.onerror = () => resolve(memoryPhotos.size);
    } catch {
      resolve(memoryPhotos.size);
    }
  });
}

export async function replaceSavedSpans(nextSpans: CableSpan[]): Promise<void> {
  memorySpans.clear();
  for (const s of nextSpans) {
    memorySpans.set(s.id, s);
  }
  const db = await openDb();
  if (!db) return;

  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_SPANS, "readwrite");
    const store = tx.objectStore(STORE_SPANS);
    store.clear();
    for (const s of nextSpans) {
      store.put(s);
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("IndexedDB replace failed."));
  });
}

export async function clearLocalDatabase(): Promise<void> {
  memorySpans.clear();
  memoryPhotos.clear();
  const db = await openDb();
  if (!db) return;

  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction([STORE_SPANS, STORE_PHOTOS], "readwrite");
    tx.objectStore(STORE_SPANS).clear();
    tx.objectStore(STORE_PHOTOS).clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("IndexedDB clear failed."));
  });
}

export async function loadInitialStoreSnapshot(): Promise<{
  available: boolean;
  spans: CableSpan[];
  photoCount: number;
}> {
  const db = await openDb();
  if (!db) {
    return {
      available: false,
      spans: Array.from(memorySpans.values()),
      photoCount: memoryPhotos.size
    };
  }

  return new Promise((resolve) => {
    try {
      const tx = db.transaction([STORE_SPANS, STORE_PHOTOS], "readonly");
      const spanReq = tx.objectStore(STORE_SPANS).getAll();
      const countReq = tx.objectStore(STORE_PHOTOS).count();
      let spansOut: CableSpan[] = [];
      let countOut = 0;

      spanReq.onsuccess = () => {
        spansOut = (spanReq.result as CableSpan[]) ?? [];
      };
      countReq.onsuccess = () => {
        countOut = Number(countReq.result ?? 0);
      };
      tx.oncomplete = () =>
        resolve({ available: true, spans: spansOut, photoCount: countOut });
      tx.onerror = () =>
        resolve({
          available: true,
          spans: Array.from(memorySpans.values()),
          photoCount: memoryPhotos.size
        });
    } catch {
      resolve({
        available: true,
        spans: Array.from(memorySpans.values()),
        photoCount: memoryPhotos.size
      });
    }
  });
}
