import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';

/** A tiny shared value kept on this device (AsyncStorage), readable from any screen with a hook. */
export function persisted<T>(key: string, initial: T) {
  let value = initial;
  const subs = new Set<() => void>();
  let loaded = false;
  const load = AsyncStorage.getItem(key)
    .then((raw) => {
      if (raw) value = { ...initial, ...JSON.parse(raw) };
    })
    .catch(() => {})
    .finally(() => {
      loaded = true;
      subs.forEach((f) => f());
    });
  const set = (next: T | ((v: T) => T)) => {
    value = typeof next === 'function' ? (next as (v: T) => T)(value) : next;
    subs.forEach((f) => f());
    AsyncStorage.setItem(key, JSON.stringify(value)).catch(() => {});
  };
  const subscribe = (f: () => void) => {
    subs.add(f);
    return () => subs.delete(f);
  };
  const use = () => useSyncExternalStore(subscribe, () => value, () => value);
  return { get: () => value, set, use, ready: () => loaded, load };
}
