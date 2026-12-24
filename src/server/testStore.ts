import type { Store } from './People'

/** Storage of a hub in tests. Copies values, as the real one does. */
export function memory(): Store {
  const data = new Map<string, string>()
  return {
    get: (key) => (data.has(key) ? JSON.parse(data.get(key)!) : undefined),
    put: (key, value) => void data.set(key, JSON.stringify(value)),
    delete: (key) => void data.delete(key),
    list: (prefix) => [...data].filter(([k]) => k.startsWith(prefix)).map(([k, v]) => [k, JSON.parse(v)]),
  }
}
