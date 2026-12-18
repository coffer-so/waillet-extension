import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach } from 'vitest'
import { fakeBrowser } from 'wxt/testing/fake-browser'

afterEach(() => {
  cleanup()
  fakeBrowser.reset()
})

// jsdom does not expose Chromium's Web Locks API.
Object.defineProperty(navigator, 'locks', {
  configurable: true,
  value: {
    request: (
      name: string,
      options: LockOptions | LockGrantedCallback<unknown>,
      run?: LockGrantedCallback<unknown>
    ) => {
      const callback = typeof options === 'function' ? options : run
      return callback?.({ name, mode: 'exclusive' })
    },
  },
})
