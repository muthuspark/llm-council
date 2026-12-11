import { useSyncExternalStore } from "react";

const pending = new Map();
const listeners = new Set();
let unavailable = false;

function reportUnavailable() {
  if (unavailable) return;
  unavailable = true;
  queueMicrotask(() => listeners.forEach((notify) => notify()));
}

export function readStoredItem(key) {
  if (pending.has(key)) return pending.get(key);
  try {
    return localStorage.getItem(key);
  } catch {
    reportUnavailable();
    return null;
  }
}

function persist(key, value) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
    pending.delete(key);
    return true;
  } catch {
    // Keep the latest edit or removal available in this tab until storage recovers.
    pending.set(key, value);
    reportUnavailable();
    return false;
  }
}

export const writeStoredItem = (key, value) => persist(key, value);
export const removeStoredItem = (key) => persist(key, null);

export function retryStorage() {
  try {
    localStorage.getItem("council.theme");
    for (const [key, value] of pending) {
      if (!persist(key, value)) return;
    }
    unavailable = false;
    listeners.forEach((notify) => notify());
  } catch {
    reportUnavailable();
  }
}

function subscribe(notify) {
  listeners.add(notify);
  return () => listeners.delete(notify);
}

export function useStorageUnavailable() {
  return useSyncExternalStore(subscribe, () => unavailable, () => false);
}
