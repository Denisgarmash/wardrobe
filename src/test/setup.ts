import 'fake-indexeddb/auto'
import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach } from 'vitest'

afterEach(() => {
  cleanup()
})

// jsdom has no object URLs; the app only needs them to be strings.
URL.createObjectURL ??= () => 'blob:test'
URL.revokeObjectURL ??= () => {}
