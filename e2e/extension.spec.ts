import { expect, test } from '@playwright/test'
import type { BrowserContext, Page } from '@playwright/test'

import { startDappServer } from './lib/dappServer'
import {
  importTestWallet,
  launchExtension,
  openSidePanel,
} from './lib/extension'
import {
  blockAvalancheRpc,
  mockAgentApi,
  mockSolanaRpc,
  OWNER,
  RECIPIENT,
  sentTransactions,
} from './lib/mocks'

const waitForPopup = async (context: BrowserContext): Promise<Page> => {
  const existing = context
    .pages()
    .find((page) => page.url().includes('popup.html'))
  return (
    existing ??
    context.waitForEvent('page', (page) => page.url().includes('popup.html'))
  )
}

const backendUp = async () => {
  try {
    const response = await fetch('http://127.0.0.1:8787/health')
    return response.status === 204
  } catch {
    return false
  }
}

test('imports the public vector and shows both addresses', async () => {
  const { context, extensionId } = await launchExtension()
  await mockSolanaRpc(context)
  await blockAvalancheRpc(context)
  const page = await openSidePanel(context, extensionId)
  await importTestWallet(page)
  await expect(page.getByText('HAgk…Kpqk')).toBeVisible({ timeout: 20_000 })
  await page.getByRole('button', { name: /Account 1/ }).click()
  await page.getByRole('menuitem', { name: /Avalanche/ }).click()
  await expect(page.getByText('0x98…da94')).toBeVisible()
  await page.getByRole('button', { name: 'Tokens', exact: true }).click()
  const tokens = page.getByRole('dialog', { name: 'Tokens' })
  await expect(
    tokens.getByRole('tab', { name: 'Avalanche', selected: true })
  ).toBeVisible()
  await expect(tokens.getByText('Unavailable').first()).toBeVisible({
    timeout: 20_000,
  })
  await context.close()
})

test('connects a dApp through Wallet Standard and EIP-6963', async () => {
  const { context, extensionId } = await launchExtension()
  await mockSolanaRpc(context)
  await blockAvalancheRpc(context)
  const dapp = await startDappServer()
  const panel = await openSidePanel(context, extensionId)
  await importTestWallet(panel)
  await expect(panel.getByText('HAgk…Kpqk')).toBeVisible({ timeout: 20_000 })

  const site = await context.newPage()
  await site.goto(dapp.url)
  await site.getByRole('button', { name: 'Connect Solana' }).click()
  const solanaPopup = await waitForPopup(context)
  await solanaPopup.getByRole('button', { name: 'Approve' }).click()
  await expect(site.locator('#sol-result')).toHaveText(OWNER)

  await site.getByRole('button', { name: 'Connect Avalanche' }).click()
  const evmPopup = await waitForPopup(context)
  await evmPopup.getByRole('button', { name: 'Approve' }).click()
  await expect(site.locator('#evm-result')).toHaveText(
    '0x9858EfFD232B4033E47d90003D41EC34EcaEda94'
  )
  await expect(site.locator('#evm-chain')).toHaveText('0xa86a')

  await context.close()
  await dapp.close()
})

test('signs an agent transfer plan against an intercepted RPC', async () => {
  const { context, extensionId } = await launchExtension()
  await mockSolanaRpc(context)
  await blockAvalancheRpc(context)
  await mockAgentApi(context)
  const page = await openSidePanel(context, extensionId)
  await importTestWallet(page)
  await expect(page.getByText('HAgk…Kpqk')).toBeVisible({ timeout: 20_000 })

  await page
    .getByPlaceholder('Ask the agent')
    .fill(`send 0.1 SOL to ${RECIPIENT}`)
  await page.getByRole('button', { name: 'Send', exact: true }).click()
  const sign = page.getByRole('button', { name: 'Sign', exact: true })
  await expect(sign).toBeEnabled({ timeout: 20_000 })
  await page.waitForTimeout(600)
  await page.screenshot({ path: 'test-results/review-sheet.png' })
  await sign.click()
  await expect(page.getByText('Transaction confirmed.')).toBeVisible({
    timeout: 30_000,
  })
  expect(sentTransactions).toHaveLength(1)
  await page.screenshot({ path: 'test-results/chat-confirmed.png' })
  await context.close()
})

test('answers a chat message from the local backend', async () => {
  test.skip(
    !(await backendUp()),
    'Local CWallet backend is not running on 127.0.0.1:8787'
  )
  const { context, extensionId } = await launchExtension()
  await mockSolanaRpc(context)
  await blockAvalancheRpc(context)
  const page = await openSidePanel(context, extensionId)
  await importTestWallet(page)
  await page.getByPlaceholder('Ask the agent').fill('What is my balance?')
  await page.getByRole('button', { name: 'Send', exact: true }).click()
  await expect(
    page
      .getByRole('listitem')
      .filter({ hasNotText: 'What is my balance?' })
      .filter({ hasText: /SOL/ })
  ).toBeVisible({ timeout: 45_000 })
  await context.close()
})
