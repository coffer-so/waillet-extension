import { expect, test } from '@playwright/test'

import { importTestWallet, launchExtension, openSidePanel } from './lib/extension'

test('imports the public vector and shows both addresses', async () => {
  const { context, extensionId } = await launchExtension()
  const page = await openSidePanel(context, extensionId)
  await importTestWallet(page)
  await expect(page.getByText('HAgk…Kpqk')).toBeVisible({ timeout: 20_000 })
  await page.screenshot({ path: 'test-results/home-solana.png' })
  await page.getByRole('tab', { name: 'Avalanche' }).click()
  await expect(page.getByText('0x98…Da94')).toBeVisible()
  await page.waitForTimeout(4000)
  await page.screenshot({ path: 'test-results/home-avalanche.png' })
  await context.close()
})
