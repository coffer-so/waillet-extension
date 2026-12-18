import { describe, expect, it } from 'vitest'
import { browser } from 'wxt/browser'

import { injectScript } from './injectScript'

describe('injectScript', () => {
  it('adds the injected script tag and removes it after load', () => {
    injectScript()
    const script = document.querySelector<HTMLScriptElement>('script')
    expect(script?.src).toBe(browser.runtime.getURL('/injected.js'))
    script?.dispatchEvent(new Event('load'))
    expect(document.querySelector('script')).toBeNull()
  })
})
