import {
  CLOUD_CACHE_PREFIX,
  type StorageBackend,
  type StorageBackendMode,
} from "./types";

interface ProxyBackendDeps {
  getMode: () => StorageBackendMode;
  realStorage: Storage | null;
  cloudMap: Map<string, string>;
  touchedKeys: Set<string>;
  markCloudDirty: () => void;
  onCloudRead?: (key: string, value: string | null) => void;
}

export function visibleLocalKeys(realStorage: Storage | null): string[] {
  if (!realStorage) return [];
  const keys: string[] = [];
  for (let i = 0; i < realStorage.length; i++) {
    const k = realStorage.key(i);
    if (k !== null && !k.startsWith(CLOUD_CACHE_PREFIX)) keys.push(k);
  }
  return keys;
}

export function createStorageBackend(deps: ProxyBackendDeps): StorageBackend {
  const {
    getMode,
    realStorage,
    cloudMap,
    touchedKeys,
    markCloudDirty,
    onCloudRead,
  } = deps;

  return {
    getItem(key: string): string | null {
      if (key.startsWith(CLOUD_CACHE_PREFIX)) return null;
      if (getMode() === "cloud") {
        const val = cloudMap.has(key) ? cloudMap.get(key)! : null;
        onCloudRead?.(key, val);
        return val;
      }
      touchedKeys.add(key);
      try {
        return realStorage ? realStorage.getItem(key) : null;
      } catch {
        return null;
      }
    },
    setItem(key: string, value: string): void {
      if (key.startsWith(CLOUD_CACHE_PREFIX)) return;
      if (getMode() === "cloud") {
        if (cloudMap.get(key) === value) return;
        cloudMap.set(key, value);
        markCloudDirty();
        return;
      }
      touchedKeys.add(key);
      realStorage?.setItem(key, value);
    },
    removeItem(key: string): void {
      if (key.startsWith(CLOUD_CACHE_PREFIX)) return;
      if (getMode() === "cloud") {
        if (!cloudMap.has(key)) return;
        cloudMap.delete(key);
        markCloudDirty();
        return;
      }
      touchedKeys.add(key);
      realStorage?.removeItem(key);
    },
    clear(): void {
      if (getMode() === "cloud") {
        if (cloudMap.size === 0) return;
        cloudMap.clear();
        markCloudDirty();
        return;
      }
      for (const k of visibleLocalKeys(realStorage)) realStorage?.removeItem(k);
      touchedKeys.clear();
    },
    keys(): string[] {
      return getMode() === "cloud"
        ? Array.from(cloudMap.keys())
        : visibleLocalKeys(realStorage);
    },
    key(index: number): string | null {
      if (index < 0) return null;
      if (getMode() === "cloud") {
        if (index >= cloudMap.size) return null;
        let i = 0;
        for (const k of cloudMap.keys()) {
          if (i++ === index) return k;
        }
        return null;
      }
      if (!realStorage) return null;
      let visibleIndex = 0;
      for (let i = 0; i < realStorage.length; i++) {
        const k = realStorage.key(i);
        if (k !== null && !k.startsWith(CLOUD_CACHE_PREFIX)) {
          if (visibleIndex++ === index) return k;
        }
      }
      return null;
    },
    length(): number {
      if (getMode() === "cloud") return cloudMap.size;
      if (!realStorage) return 0;
      let count = 0;
      for (let i = 0; i < realStorage.length; i++) {
        const k = realStorage.key(i);
        if (k !== null && !k.startsWith(CLOUD_CACHE_PREFIX)) count++;
      }
      return count;
    },
  };
}

export function installLocalStorageProxy(storageBackend: StorageBackend): void {
  const storageTarget = Object.create(
    typeof Storage !== "undefined" ? Storage.prototype : Object.prototype,
  ) as Storage;

  const methods: Record<string, unknown> = {
    getItem: (k: string) => storageBackend.getItem(String(k)),
    setItem: (k: string, v: string) =>
      storageBackend.setItem(String(k), String(v)),
    removeItem: (k: string) => storageBackend.removeItem(String(k)),
    clear: () => storageBackend.clear(),
    key: (i: number) => storageBackend.key(Number(i)),
  };

  const storageProxy = new Proxy(storageTarget, {
    get(_target, prop) {
      if (prop === "length") return storageBackend.length();
      if (typeof prop === "string" && Object.hasOwn(methods, prop)) {
        return methods[prop];
      }
      if (typeof prop === "symbol") return Reflect.get(Object.prototype, prop);
      if (prop in Object.prototype) return Reflect.get(Object.prototype, prop);
      const val = storageBackend.getItem(prop);
      return val === null ? undefined : val;
    },
    set(_target, prop, value) {
      if (
        typeof prop !== "string" ||
        Object.hasOwn(methods, prop) ||
        prop === "length"
      ) {
        return false;
      }
      storageBackend.setItem(prop, String(value));
      return true;
    },
    deleteProperty(_target, prop) {
      if (typeof prop === "string") storageBackend.removeItem(prop);
      return true;
    },
    has(_target, prop) {
      if (typeof prop !== "string") return false;
      return (
        prop === "length" ||
        Object.hasOwn(methods, prop) ||
        storageBackend.getItem(prop) !== null
      );
    },
    ownKeys() {
      return storageBackend.keys();
    },
    getOwnPropertyDescriptor(_target, prop) {
      if (typeof prop !== "string") return undefined;
      const val = storageBackend.getItem(prop);
      if (val === null) return undefined;
      return {
        enumerable: true,
        configurable: true,
        writable: true,
        value: val,
      };
    },
  });

  try {
    Object.defineProperty(window, "localStorage", {
      configurable: true,
      enumerable: true,
      get: () => storageProxy,
    });
  } catch {
    // Fallback if a restricted browser disallows redefining window.localStorage.
  }
}
