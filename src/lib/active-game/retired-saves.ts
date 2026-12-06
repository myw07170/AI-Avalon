export const ACTIVE_GAME_KEY_PREFIX = "avalon:active-game:v1:";

const cleanupByStorage = new WeakMap<Storage, Promise<void>>();

export function cleanRetiredSaves(storage: Storage): Promise<void> {
  const pending = cleanupByStorage.get(storage);
  if (pending) return pending;
  const cleanup = cleanStorage(storage).finally(() => { cleanupByStorage.delete(storage); });
  cleanupByStorage.set(storage, cleanup);
  return cleanup;
}

async function cleanStorage(storage: Storage) {
  const keys = Array.from({ length: storage.length }, (_, index) => storage.key(index));
  for (const key of keys) {
    if (!key?.startsWith(ACTIVE_GAME_KEY_PREFIX)) continue;
    await cleanRetiredSave(storage, key);
  }
}

export async function cleanRetiredSave(storage: Storage, key: string) {
  const removeIfRetired = () => {
    const raw = storage.getItem(key);
    if (!raw) return;
    let value;
    try { value = JSON.parse(raw); } catch { return; }
    if (value?.snapshot?.checkpoint?.state?.config?.playerCount === 10) storage.removeItem(key);
  };
  // Re-read under the same per-save lock as local starts and writes.
  if (typeof navigator !== "undefined" && navigator.locks) await navigator.locks.request(key, removeIfRetired);
  else removeIfRetired();
}
