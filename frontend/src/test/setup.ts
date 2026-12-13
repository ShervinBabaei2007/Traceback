import '@testing-library/jest-dom/vitest'
import { afterEach } from 'vitest'
import { cleanup } from '@testing-library/react'

// Unmount rendered components and clear storage between tests so state
// (settings, localStorage) never leaks from one test into the next.
afterEach(() => {
  cleanup()
  localStorage.clear()
})

// jsdom does not implement matchMedia. SettingsProvider uses it for the
// "system" theme preference, so every test environment needs a stub.
// Default: the system prefers light mode.
if (!window.matchMedia) {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: (query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    }),
  })
}

// Node >= 22 defines its own experimental `localStorage` getter on globalThis
// (it yields undefined unless --localstorage-file is set). Because the key
// already exists, vitest's jsdom environment does not overwrite it with
// jsdom's Storage, leaving `localStorage` undefined in tests. Provide a small
// deterministic in-memory Storage instead — the app only uses the standard
// Storage API, and per-test isolation is handled by the afterEach cleanup.
function createMemoryStorage(): Storage {
  const store = new Map<string, string>()
  return {
    get length() {
      return store.size
    },
    clear: () => store.clear(),
    getItem: (key: string) => (store.has(key) ? (store.get(key) as string) : null),
    key: (index: number) => [...store.keys()][index] ?? null,
    removeItem: (key: string) => {
      store.delete(key)
    },
    setItem: (key: string, value: string) => {
      store.set(key, String(value))
    },
  }
}

if (typeof localStorage === 'undefined' || localStorage === null) {
  Object.defineProperty(globalThis, 'localStorage', {
    value: createMemoryStorage(),
    configurable: true,
    writable: true,
  })
}
