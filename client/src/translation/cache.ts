import { TRANSLATION_CACHE_VERSION } from "./catalog";

const DB_NAME = `rin-translation-${TRANSLATION_CACHE_VERSION}`;
const STORE = "articles";
const MODEL_CACHE_PREFIX = `rin-bergamot-models-${TRANSLATION_CACHE_VERSION}`;

export type CachedArticle = {
  title: string;
  content: string;
  source: string;
  cachedAt: number;
};

function hasIndexedDb(): boolean {
  return typeof indexedDB !== "undefined";
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE);
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("无法打开翻译缓存数据库"));
  });
}

async function withStore<T>(mode: IDBTransactionMode, task: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDatabase();

  return new Promise<T>((resolve, reject) => {
    const transaction = db.transaction(STORE, mode);
    const request = task(transaction.objectStore(STORE));

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("翻译缓存读写失败"));
    transaction.oncomplete = () => db.close();
  });
}

export async function readArticleCache(key: string): Promise<CachedArticle | null> {
  if (!hasIndexedDb()) {
    return null;
  }

  try {
    const value = await withStore<CachedArticle | undefined>("readonly", (store) => store.get(key));
    return value ?? null;
  } catch {
    return null;
  }
}

export async function writeArticleCache(key: string, value: CachedArticle): Promise<void> {
  if (!hasIndexedDb()) {
    return;
  }

  try {
    await withStore("readwrite", (store) => store.put(value, key) as IDBRequest<IDBValidKey>);
  } catch {
    // A full quota should not break the page; the translation still renders.
  }
}

export async function clearArticleCache(): Promise<void> {
  if (!hasIndexedDb()) {
    return;
  }

  try {
    await withStore("readwrite", (store) => store.clear() as IDBRequest<undefined>);
  } catch {
    // Ignore: clearing is best-effort.
  }
}

export async function getModelCacheStats(): Promise<{ files: number; bytes: number }> {
  if (typeof caches === "undefined") {
    return { files: 0, bytes: 0 };
  }

  const names = await caches.keys();
  let files = 0;
  let bytes = 0;

  for (const name of names) {
    if (!name.startsWith(MODEL_CACHE_PREFIX)) continue;

    const cache = await caches.open(name);
    const requests = await cache.keys();
    files += requests.length;

    for (const request of requests) {
      const response = await cache.match(request);
      const length = Number(response?.headers.get("content-length") ?? 0);
      bytes += Number.isFinite(length) ? length : 0;
    }
  }

  return { files, bytes };
}

export async function clearModelCache(): Promise<void> {
  if (typeof caches === "undefined") {
    return;
  }

  const names = await caches.keys();
  await Promise.all(
    names.filter((name) => name.startsWith(MODEL_CACHE_PREFIX)).map((name) => caches.delete(name)),
  );
}
