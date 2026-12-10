/**
 * Miniature JPEG delle sessioni. Stanno in IndexedDB (`aequan-tsrm-session-images`),
 * non in localStorage. Se il database non si apre, le immagini restano in memoria
 * per la vita della pagina e i metadati della sessione non vengono persi.
 */

const DB_NAME = "aequan-tsrm-session-images";
const STORE = "images";

type ImageRow = {
  id: string;
  blob: Blob;
};

const memory = new Map<string, string>();
let dbPromise: Promise<IDBDatabase | null> | null = null;
let unavailable = false;

function remember(id: string, dataUrl: string): void {
  if (id && dataUrl.startsWith("data:image/")) memory.set(id, dataUrl);
}

function openDb(): Promise<IDBDatabase | null> {
  if (unavailable || typeof indexedDB === "undefined") {
    unavailable = true;
    return Promise.resolve(null);
  }
  if (!dbPromise) {
    dbPromise = new Promise((resolve) => {
      try {
        const request = indexedDB.open(DB_NAME, 1);
        request.onupgradeneeded = () => {
          const db = request.result;
          if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: "id" });
        };
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => {
          unavailable = true;
          resolve(null);
        };
      } catch {
        unavailable = true;
        resolve(null);
      }
    });
  }
  return dbPromise;
}

function dataUrlToBlob(dataUrl: string): Blob | null {
  const comma = dataUrl.indexOf(",");
  if (comma < 0) return null;
  const mime = /^data:([^;,]+)/.exec(dataUrl.slice(0, comma))?.[1] ?? "image/jpeg";
  try {
    const binary = atob(dataUrl.slice(comma + 1));
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    return new Blob([bytes], { type: mime });
  } catch {
    return null;
  }
}

function blobToDataUrl(blob: Blob): Promise<string | null> {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : null);
    reader.onerror = () => resolve(null);
    reader.readAsDataURL(blob);
  });
}

/** Scrive subito la copia in memoria, poi il Blob su IndexedDB. Non rilancia. */
export function putSessionImage(id: string, dataUrl: string): Promise<void> {
  remember(id, dataUrl);
  const blob = dataUrlToBlob(dataUrl);
  if (!id || !blob) return Promise.resolve();
  return openDb().then(
    (db) =>
      new Promise((resolve) => {
        if (!db) {
          resolve();
          return;
        }
        try {
          const tx = db.transaction(STORE, "readwrite");
          tx.objectStore(STORE).put({ id, blob } satisfies ImageRow);
          tx.oncomplete = () => resolve();
          tx.onerror = () => resolve();
          tx.onabort = () => resolve();
        } catch {
          resolve();
        }
      }),
  );
}

export async function getSessionImage(id: string): Promise<string | null> {
  if (!id) return null;
  const cached = memory.get(id);
  if (cached) return cached;
  const db = await openDb();
  if (!db) return null;
  const row = await new Promise<ImageRow | null>((resolve) => {
    try {
      const tx = db.transaction(STORE, "readonly");
      const request = tx.objectStore(STORE).get(id);
      request.onsuccess = () => resolve((request.result as ImageRow | undefined) ?? null);
      request.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  if (!row?.blob) return null;
  const dataUrl = await blobToDataUrl(row.blob);
  if (dataUrl) memory.set(id, dataUrl);
  return dataUrl;
}

/** Elimina le miniature il cui id non è più nell'archivio. */
export async function pruneSessionImages(keep: ReadonlySet<string>): Promise<void> {
  for (const id of [...memory.keys()]) {
    if (!keep.has(id)) memory.delete(id);
  }
  const db = await openDb();
  if (!db) return;
  const keys = await new Promise<string[]>((resolve) => {
    try {
      const tx = db.transaction(STORE, "readonly");
      const request = tx.objectStore(STORE).getAllKeys();
      request.onsuccess = () => resolve((request.result as IDBValidKey[]).map(String));
      request.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
  await Promise.all(
    keys
      .filter((id) => !keep.has(id))
      .map(
        (id) =>
          new Promise<void>((resolve) => {
            try {
              const tx = db.transaction(STORE, "readwrite");
              tx.objectStore(STORE).delete(id);
              tx.oncomplete = () => resolve();
              tx.onerror = () => resolve();
              tx.onabort = () => resolve();
            } catch {
              resolve();
            }
          }),
      ),
  );
}
