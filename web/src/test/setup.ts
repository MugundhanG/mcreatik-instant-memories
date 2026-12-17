import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach } from 'vitest'

afterEach(() => cleanup())

// jsdom lacks these browser APIs used by the gallery.
class NoopIntersectionObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
  takeRecords() { return [] }
}
Object.defineProperty(window, 'IntersectionObserver', { writable: true, value: NoopIntersectionObserver })
window.scrollTo = () => {}

// Unit tests never reach a real server. Tests stub fetch themselves; once a test ends its stub is removed, and a
// request still in flight (started just before) would otherwise go to whatever runs on localhost:8080 and its 401
// could sign out the next test.
globalThis.fetch = () => Promise.reject(new TypeError('No network in unit tests'))
