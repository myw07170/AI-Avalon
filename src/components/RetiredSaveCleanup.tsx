"use client";

import { useEffect } from "react";
import { ACTIVE_GAME_KEY_PREFIX, cleanRetiredSave, cleanRetiredSaves } from "@/lib/active-game/retired-saves";

export function RetiredSaveCleanup() {
  useEffect(() => {
    let storage: Storage;
    try { storage = window.localStorage; } catch { return; }
    void cleanRetiredSaves(storage).catch(() => {});
    const onStorage = (event: StorageEvent) => {
      if (event.storageArea === storage && event.key?.startsWith(ACTIVE_GAME_KEY_PREFIX) && event.newValue !== null) {
        void cleanRetiredSave(storage, event.key).catch(() => {});
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);
  return null;
}
