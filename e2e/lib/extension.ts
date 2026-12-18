import path from 'node:path'

import { chromium } from '@playwright/test'
import type { BrowserContext, Page } from '@playwright/test'

export const extensionPath = path.resolve('.output/chrome-mv3')

export const TEST_PASSWORD = 'correct horse battery'

export const TEST_MNEMONIC =
  'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about'

export const launchExtension = async () => {
  const context = await chromium.launchPersistentContext('', {
    channel: 'chromium',
    viewport: { width: 380, height: 720 },
    args: [
      `--disable-extensions-except=${extensionPath}`,
      `--load-extension=${extensionPath}`,
    ],
  })
  const worker =
    context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'))
  const extensionId = new URL(worker.url()).host
  return { context, worker, extensionId }
}

export const openSidePanel = async (
  context: BrowserContext,
  extensionId: string
): Promise<Page> => {
  const page = await context.newPage()
  await page.goto(`chrome-extension://${extensionId}/sidepanel.html`)
  return page
}

export const importTestWallet = async (page: Page) => {
  await page.getByRole('button', { name: 'I already have a wallet' }).click()
  await page.getByLabel('Recovery phrase').fill(TEST_MNEMONIC)
  await page.getByRole('button', { name: 'Continue' }).click()
  await page.getByLabel('Password', { exact: true }).fill(TEST_PASSWORD)
  await page.getByLabel('Confirm password').fill(TEST_PASSWORD)
  await page.getByRole('button', { name: 'Create wallet' }).click()
}
