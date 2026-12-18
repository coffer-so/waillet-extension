import path from 'node:path'

import { chromium, expect, test } from '@playwright/test'

const extensionPath = path.resolve('.output/chrome-mv3')

test('side panel page loads from the unpacked build', async () => {
  const context = await chromium.launchPersistentContext('', {
    channel: 'chromium',
    args: [
      `--disable-extensions-except=${extensionPath}`,
      `--load-extension=${extensionPath}`,
    ],
  })
  const worker =
    context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'))
  const extensionId = new URL(worker.url()).host
  const page = await context.newPage()
  await page.goto(`chrome-extension://${extensionId}/sidepanel.html`)
  await expect(page.locator('#root')).not.toBeEmpty()
  const behavior = await worker.evaluate(() =>
    (
      globalThis as unknown as {
        chrome: {
          sidePanel: {
            getPanelBehavior(): Promise<{ openPanelOnActionClick?: boolean }>
          }
        }
      }
    ).chrome.sidePanel.getPanelBehavior()
  )
  expect(behavior.openPanelOnActionClick).toBe(true)
  await context.close()
})
