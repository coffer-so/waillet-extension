import type { BrowserContext, Route } from '@playwright/test'
import bs58 from 'bs58'

import quotes from '../../src/shared/lib/walletUi/fixtures/quotes.json' with { type: 'json' }
import transfer from '../../src/shared/lib/walletUi/fixtures/solana-send.json' with { type: 'json' }
import solanaWelcome from '../../src/shared/lib/walletUi/fixtures/wallet-open.json' with { type: 'json' }
import avalancheWelcome from '../../src/shared/lib/walletUi/fixtures/wallet-open-unavailable.json' with { type: 'json' }

export const OWNER = 'HAgk14JpMQLgt6rVgv7cBQFJWFto5Dqxi472uT3DKpqk'
export const RECIPIENT = '9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM'
const SYSTEM_PROGRAM = '11111111111111111111111111111111'
const BLOCKHASH = 'GHtXQBsoZHVnNFa9YevAzFr17DJjgHXk3ycTKD5xD3Zi'
const GENESIS = '5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d'
const SESSION = '6f1c2b8e-3a4d-4c5e-9f60-718293a4b5c6'
const AMOUNT = 100_000_000
const START_LAMPORTS = 2_000_000_000

const u32 = (value: number) => {
  const bytes = Buffer.alloc(4)
  bytes.writeUInt32LE(value)
  return bytes
}

const u64 = (value: number) => {
  const bytes = Buffer.alloc(8)
  bytes.writeBigUInt64LE(BigInt(value))
  return bytes
}

const transferMessage = () => {
  const data = Buffer.concat([u32(2), u64(AMOUNT)])
  return Buffer.concat([
    Buffer.from([1, 0, 1]),
    Buffer.from([3]),
    Buffer.from(bs58.decode(OWNER)),
    Buffer.from(bs58.decode(RECIPIENT)),
    Buffer.from(bs58.decode(SYSTEM_PROGRAM)),
    Buffer.from(bs58.decode(BLOCKHASH)),
    Buffer.from([1, 2, 2, 0, 1, data.length]),
    data,
  ]).toString('base64')
}

const account = (lamports: number) => ({
  data: ['', 'base64'],
  executable: false,
  lamports,
  owner: '11111111111111111111111111111111',
  rentEpoch: 0,
  space: 0,
})

const context = { slot: 1 }

type RpcCall = { id: number | string; method: string; params?: unknown[] }

export const sentTransactions: string[] = []

const rpcResult = (call: RpcCall): unknown => {
  switch (call.method) {
    case 'getGenesisHash':
      return GENESIS
    case 'getBalance':
      return { context, value: START_LAMPORTS }
    case 'getParsedTokenAccountsByOwner':
    case 'getTokenAccountsByOwner':
      return { context, value: [] }
    case 'getMultipleAccounts': {
      const addresses = (call.params?.[0] ?? []) as string[]
      return {
        context,
        value: addresses.map((address) =>
          address === OWNER ? account(START_LAMPORTS) : null
        ),
      }
    }
    case 'simulateTransaction': {
      const config = (call.params?.[1] ?? {}) as {
        accounts?: { addresses: string[] }
      }
      const addresses = config.accounts?.addresses ?? []
      return {
        context,
        value: {
          err: null,
          logs: [],
          unitsConsumed: 150,
          accounts: addresses.map((address) => {
            if (address === OWNER) return account(START_LAMPORTS - AMOUNT)
            if (address === RECIPIENT) return account(AMOUNT)
            return null
          }),
        },
      }
    }
    case 'getFeeForMessage':
      return { context, value: 5000 }
    case 'isBlockhashValid':
      return { context, value: true }
    case 'getBlockHeight':
      return 100
    case 'getLatestBlockhash':
      return {
        context,
        value: { blockhash: BLOCKHASH, lastValidBlockHeight: 200 },
      }
    case 'sendTransaction': {
      const raw = Buffer.from(call.params?.[0] as string, 'base64')
      sentTransactions.push(raw.toString('base64'))
      return bs58.encode(raw.subarray(1, 65))
    }
    case 'getSignatureStatuses':
      return {
        context,
        value: [
          {
            slot: 1,
            confirmations: null,
            err: null,
            confirmationStatus: 'finalized',
          },
        ],
      }
    default:
      throw new Error(`Unmocked RPC ${call.method}`)
  }
}

const answerRpc = async (route: Route) => {
  const body = route.request().postDataJSON() as RpcCall | RpcCall[]
  const calls = Array.isArray(body) ? body : [body]
  const replies = calls.map((call) => {
    try {
      return { jsonrpc: '2.0', id: call.id, result: rpcResult(call) }
    } catch (error) {
      return {
        jsonrpc: '2.0',
        id: call.id,
        error: { code: -32601, message: (error as Error).message },
      }
    }
  })
  await route.fulfill({
    contentType: 'application/json',
    body: JSON.stringify(Array.isArray(body) ? replies : replies[0]),
  })
}

const json = (route: Route, body: unknown, status = 200) =>
  route.fulfill({
    status,
    contentType: 'application/json',
    body: JSON.stringify(body),
  })

const answerAgent = async (route: Route) => {
  const url = new URL(route.request().url())
  if (route.request().method() === 'OPTIONS')
    return route.fulfill({ status: 204 })
  if (url.pathname === '/v1/challenge')
    return json(route, { nonce: '0123456789abcdef0123456789abcdef' })
  if (url.pathname === '/v1/login')
    return json(route, { token: 'e2e-token', session: SESSION, history: [] })
  if (url.pathname === '/v1/reset') return json(route, { session: SESSION })
  if (url.pathname === '/v1/chat') {
    const body = route.request().postDataJSON() as {
      event?: string
      message?: string
      session: string
      uiVersion: number
      storageVersion?: number
      chain: string
      evm_address?: string
    }
    if (body.uiVersion !== 1 || body.session !== SESSION)
      return json(route, { error: 400 }, 400)
    const issuedAt = Math.floor(Date.now() / 1000)
    if (body.event === 'wallet_open' && body.storageVersion === 1) {
      const isEvm = body.chain === 'avalanche'
      const welcome = isEvm ? avalancheWelcome : solanaWelcome
      return json(route, {
        ...welcome,
        session: SESSION,
        ui: {
          ...welcome.ui,
          issuedAt,
          account: isEvm ? body.evm_address : OWNER,
        },
      })
    }
    if (body.chain === 'solana' && body.message === 'свапни 0,1 SOL на USDC') {
      return json(route, {
        ...quotes,
        answer: 'Обмен 0,1 SOL на USDC.',
        session: SESSION,
        ui: { ...quotes.ui, account: OWNER, issuedAt },
      })
    }
    if (
      body.chain === 'solana' &&
      body.message === 'send 0.1 SOL to ' + RECIPIENT
    ) {
      return json(route, {
        ...transfer,
        session: SESSION,
        plan: {
          ...transfer.plan,
          sender: OWNER,
          recipient: RECIPIENT,
          amount: String(AMOUNT),
          message: transferMessage(),
          lastValidBlockHeight: 200,
        },
        ui: {
          ...transfer.ui,
          issuedAt,
          account: OWNER,
          blocks: transfer.ui.blocks.map((block) =>
            block.type === 'transaction'
              ? { ...block, expiresAt: issuedAt + 45 }
              : block
          ),
        },
      })
    }
  }
  return json(route, { error: 404 }, 404)
}

export const mockSolanaRpc = (target: BrowserContext) =>
  target.route('https://api.mainnet-beta.solana.com/**', answerRpc)

export const blockAvalancheRpc = (target: BrowserContext) =>
  target.route('https://api.avax.network/**', (route) => route.abort())

export const mockAgentApi = (target: BrowserContext) =>
  target.route('https://waillet-be.coffer.so/**', answerAgent)
