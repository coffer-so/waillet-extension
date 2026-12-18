import { expect, test } from '@playwright/test'
import type { BrowserContext, Page } from '@playwright/test'

import { SolanaMints } from '../src/shared/constants/tokens'

import { startDappServer } from './lib/dappServer'
import {
  TEST_PASSWORD,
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

const unlockApproval = async (popup: Page) => {
  await popup.getByLabel('Password', { exact: true }).fill(TEST_PASSWORD)
  await popup.getByRole('button', { name: 'Unlock', exact: true }).click()
}

test('imports the public vector and shows both addresses', async () => {
  const { context, extensionId } = await launchExtension()
  await mockSolanaRpc(context)
  await blockAvalancheRpc(context)
  await mockAgentApi(context)
  const page = await openSidePanel(context, extensionId)
  await importTestWallet(page)
  await expect(page.getByText('HAgk…Kpqk')).toBeVisible({ timeout: 20_000 })
  await page.getByRole('button', { name: /Account 1/ }).click()
  await page.getByRole('menuitem', { name: /Avalanche/ }).click()
  await expect(page.getByText('0x98…da94')).toBeVisible()
  await page.getByRole('button', { name: 'Tokens', exact: true }).click()
  const tokens = page.getByRole('dialog', { name: 'Tokens' })
  await expect(tokens.getByText('Unavailable').first()).toBeVisible({
    timeout: 20_000,
  })
  await context.close()
})

test('connects a dApp through Wallet Standard and EIP-6963', async () => {
  const { context, extensionId } = await launchExtension()
  await mockSolanaRpc(context)
  await blockAvalancheRpc(context)
  await mockAgentApi(context)
  const dapp = await startDappServer()
  const panel = await openSidePanel(context, extensionId)
  await importTestWallet(panel)
  await expect(panel.getByText('HAgk…Kpqk')).toBeVisible({ timeout: 20_000 })

  const site = await context.newPage()
  await site.goto(dapp.url)
  await site.getByRole('button', { name: 'Connect Solana' }).click()
  const solanaPopup = await waitForPopup(context)
  await unlockApproval(solanaPopup)
  await solanaPopup.getByRole('button', { name: 'Approve' }).click()
  await expect(site.locator('#sol-result')).toHaveText(OWNER)

  await site.getByRole('button', { name: 'Connect Avalanche' }).click()
  const evmPopup = await waitForPopup(context)
  await unlockApproval(evmPopup)
  await evmPopup.getByRole('button', { name: 'Approve' }).click()
  await expect(site.locator('#evm-result')).toHaveText(
    '0x9858EfFD232B4033E47d90003D41EC34EcaEda94'
  )
  await expect(site.locator('#evm-chain')).toHaveText('0xa86a')

  await context.close()
  await dapp.close()
})

test('one Russian swap message offers local Coffer review without signing', async () => {
  const { context, extensionId } = await launchExtension()
  try {
    // Playwright matches the latest route first. Deny all unmocked traffic.
    await context.route(/^https?:/, (route) => route.abort())
    await mockSolanaRpc(context)
    await blockAvalancheRpc(context)
    await mockAgentApi(context)
    const sentBefore = sentTransactions.length
    const messages: string[] = []
    context.on('request', (request) => {
      if (
        request.method() !== 'POST' ||
        request.url() !== 'https://waillet-be.coffer.so/v1/chat'
      )
        return
      const { message } = request.postDataJSON() as { message?: string }
      if (message) messages.push(message)
    })
    const page = await openSidePanel(context, extensionId)
    await importTestWallet(page)
    await expect(page.getByText('HAgk…Kpqk')).toBeVisible({ timeout: 20_000 })
    const command = 'свапни 0,1 SOL на USDC'
    await page.getByPlaceholder('Ask the agent').fill(command)
    await page.getByRole('button', { name: 'Send', exact: true }).click()
    const card = page.getByRole('article', { name: 'Coffer swap' })
    await expect(card).toBeVisible({ timeout: 15_000 })
    await expect(card.getByText('0.1 SOL → ≈15 USDC')).toBeVisible()
    const review = card.getByRole('button', { name: 'Review Coffer' })
    await expect(review).toBeEnabled()
    await review.click({ trial: true })
    await expect(
      page.getByRole('button', { name: 'Sign', exact: true })
    ).toHaveCount(0)
    expect(messages).toEqual([command])
    expect(sentTransactions).toHaveLength(sentBefore)
  } finally {
    await context.close()
  }
})

// Override only the public test wallet's parsed SPL account query. All other
// requests fall through to the existing RPC mocks or the network deny rule.
const mockUsdcBalance = (context: BrowserContext) =>
  context.route('https://api.mainnet-beta.solana.com/**', (route) => {
    const request = route.request()
    if (request.method() !== 'POST') return route.fallback()
    const body = request.postDataJSON() as {
      id: string | number
      method: string
      params?: [string, { programId?: string }, { encoding?: string }]
    }
    const spl = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA'
    if (
      body.method !== 'getTokenAccountsByOwner' ||
      body.params?.[0] !== OWNER ||
      body.params[1]?.programId !== spl ||
      body.params[2]?.encoding !== 'jsonParsed'
    )
      return route.fallback()
    const info = {
      owner: OWNER,
      mint: SolanaMints.USDC,
      state: 'initialized',
      tokenAmount: {
        amount: '10000000',
        decimals: 6,
        uiAmount: 10,
        uiAmountString: '10',
      },
    }
    const account = {
      executable: false,
      lamports: 2_039_280,
      owner: spl,
      rentEpoch: 0,
      data: {
        program: 'spl-token',
        parsed: { type: 'account', info },
        space: 165,
      },
    }
    const pubkey = '5N3f1tj9v1vc5TUZ8S7mCAnVmjVKrfnzXWhxLaxyZAgt'
    return route.fulfill({
      json: {
        jsonrpc: '2.0',
        id: body.id,
        result: { context: { slot: 1 }, value: [{ pubkey, account }] },
      },
    })
  })

const russianSend = `0.01 сол отправь сюда ${RECIPIENT}`
const solDraft = { amount: '0.01', token: 'SOL' }
for (const [label, commands, draft] of [
  ['Russian amount first', [russianSend], solDraft],
  ['English here', [`send 0.01 sol here ${RECIPIENT}`], solDraft],
  ['immediate Russian follow-up', [russianSend, 'делай'], solDraft],
  [
    'USDC instead of default SOL',
    [`send 2.75 USDC to ${RECIPIENT}`],
    { amount: '2.75', token: 'USDC' },
  ],
  ['negated command', [`do not send 0.01 SOL to ${RECIPIENT}`], null],
  ['ambiguous amounts', [`send 0.01 or 0.02 SOL to ${RECIPIENT}`], null],
] as const) {
  test(`send form ${draft ? 'prefills' : 'refuses'} the local draft without signing — ${label}`, async () => {
    const { context, extensionId } = await launchExtension()
    try {
      await context.route(/^https?:/, (route) => route.abort())
      await mockSolanaRpc(context)
      if (draft?.token === 'USDC') await mockUsdcBalance(context)
      await blockAvalancheRpc(context)
      await mockAgentApi(context)
      const sentBefore = sentTransactions.length
      const messages: string[] = []
      await context.route('https://waillet-be.coffer.so/v1/chat', (route) => {
        const request = route.request()
        if (request.method() !== 'POST') return route.fallback()
        const body = request.postDataJSON() as {
          message?: string
          session: string
          chain: string
          uiVersion: number
        }
        if (!body.message) return route.fallback()
        if (body.chain !== 'solana' || body.uiVersion !== 1)
          return route.abort()
        messages.push(body.message)
        // The API can open a form, but supplies no amount or destination.
        return route.fulfill({
          json: {
            session: body.session,
            answer: 'Check the transfer details in your wallet.',
            plan: null,
            action: null,
            suggestions: [],
            ui: {
              version: 1,
              id: crypto.randomUUID(),
              chain: 'solana',
              account: OWNER,
              issuedAt: Math.floor(Date.now() / 1000),
              blocks: [
                { type: 'text', source: 'answer' },
                {
                  type: 'builder',
                  family: 'send',
                  operation: 'send',
                  control: 'open',
                },
              ],
            },
          },
        })
      })
      const page = await openSidePanel(context, extensionId)
      await importTestWallet(page)
      await expect(page.getByText('HAgk…Kpqk')).toBeVisible({ timeout: 20_000 })
      const cards = page.getByRole('article', { name: 'Send form' })
      for (const [index, command] of commands.entries()) {
        await page.getByPlaceholder('Ask the agent').fill(command)
        await page.getByRole('button', { name: 'Send', exact: true }).click()
        await expect(cards).toHaveCount(index + 1, { timeout: 15_000 })
      }
      const form = page.getByRole('dialog', { name: 'Send', exact: true })
      await expect(form).toHaveCount(0)
      await cards.last().getByRole('button', { name: 'Open form' }).click()
      await expect(form.getByLabel('Amount', { exact: true })).toHaveValue(
        draft?.amount ?? ''
      )
      await expect(form.getByLabel('Recipient', { exact: true })).toHaveValue(
        draft ? RECIPIENT : ''
      )
      const submit = form.getByRole('button', { name: 'Send', exact: true })
      if (draft) {
        await expect(
          form.getByRole('button', {
            name: draft.token,
            exact: true,
            pressed: true,
          })
        ).toBeVisible()
        await expect(submit).toBeEnabled()
      } else {
        await expect(form.getByLabel('Amount', { exact: true })).toBeEnabled()
        await expect(submit).toBeDisabled()
      }
      await expect(
        page.getByRole('button', { name: 'Sign', exact: true })
      ).toHaveCount(0)
      expect(messages).toEqual(commands)
      expect(sentTransactions).toHaveLength(sentBefore)
    } finally {
      await context.close()
    }
  })
}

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
  await page
    .getByRole('button', { name: 'Review', exact: true })
    .click({ timeout: 15_000 })
  expect(sentTransactions).toHaveLength(0)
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

test('production health and private wallet routes require no signing to probe', async ({
  request,
}) => {
  const origin = 'https://waillet-be.coffer.so'
  for (const [path, status] of [
    ['/health', 204],
    ['/ready', 204],
    ['/v1/wallet', 401],
  ] as const) {
    const response = await request.get(origin + path, {
      maxRedirects: 0,
      timeout: 10_000,
    })
    expect(response.status()).toBe(status)
  }
})
