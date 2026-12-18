import avalancheAave from './fixtures/avalanche-aave.json'
import avalanchePortfolio from './fixtures/avalanche-portfolio.json'
import avalancheSend from './fixtures/avalanche-send.json'
import avalancheSwap from './fixtures/avalanche-swap.json'
import builder from './fixtures/builder.json'
import quotes from './fixtures/quotes.json'
import solanaPortfolio from './fixtures/solana-portfolio.json'
import solanaSend from './fixtures/solana-send.json'
import unavailable from './fixtures/unavailable.json'
import walletOpenUnavailable from './fixtures/wallet-open-unavailable.json'
import walletOpen from './fixtures/wallet-open.json'
import {
  BLOCK_TYPES,
  BuilderOperations,
  TRANSACTION_KINDS,
  walletOpenRequestSchema,
  walletUiReplySchema,
} from './schema'
import { parseWalletUiReply, WalletUiMismatchError } from './validate'
import jsonSchema from './wallet-ui.schema.json'

const fixtures = {
  'avalanche-aave': avalancheAave,
  'avalanche-portfolio': avalanchePortfolio,
  'avalanche-send': avalancheSend,
  'avalanche-swap': avalancheSwap,
  builder,
  quotes,
  'solana-portfolio': solanaPortfolio,
  'solana-send': solanaSend,
  unavailable,
  'wallet-open-unavailable': walletOpenUnavailable,
  'wallet-open': walletOpen,
}

type Json = Record<string, unknown> & {
  ui: Record<string, unknown> & { blocks: Record<string, unknown>[] }
}

const clone = (value: unknown): Json => structuredClone(value) as Json

const accepts = (value: unknown) => walletUiReplySchema.safeParse(value).success

describe('wallet UI v1 schema', () => {
  it.each(Object.entries(fixtures))('accepts the %s example', (_, value) => {
    const result = walletUiReplySchema.safeParse(value)
    expect(result.error?.issues ?? []).toEqual([])
  })

  it('rejects an unknown block kind', () => {
    const reply = clone(solanaPortfolio)
    reply.ui.blocks.push({ type: 'chart', source: 'answer' })
    expect(accepts(reply)).toBe(false)
  })

  it('rejects an unknown transaction kind', () => {
    const reply = clone(solanaSend)
    const block = reply.ui.blocks[1] as Record<string, unknown>
    block.kind = 'solana-swap'
    expect(accepts(reply)).toBe(false)
  })

  it('rejects unknown properties at every level', () => {
    const top = clone(builder)
    top.extra = true
    expect(accepts(top)).toBe(false)

    const block = clone(builder)
    ;(block.ui.blocks[1] as Record<string, unknown>).url = 'https://x.test'
    expect(accepts(block)).toBe(false)

    const plan = clone(solanaSend)
    ;(plan.plan as Record<string, unknown>).signer = 'x'
    expect(accepts(plan)).toBe(false)
  })

  it('rejects a builder operation outside its family', () => {
    const reply = clone(builder)
    ;(reply.ui.blocks[1] as Record<string, unknown>).operation = 'borrow'
    expect(accepts(reply)).toBe(false)
  })

  it('rejects a transaction block without a plan and a builder with a plan', () => {
    const orphan = clone(solanaSend)
    orphan.plan = null
    expect(accepts(orphan)).toBe(false)

    const mixed = clone(solanaSend)
    mixed.ui.blocks[1] = {
      type: 'builder',
      family: 'send',
      operation: 'send',
      control: 'open',
    }
    expect(accepts(mixed)).toBe(false)
  })

  it('rejects a plan on the wrong chain or without its block', () => {
    const chain = clone(avalancheSend)
    chain.ui.chain = 'solana'
    chain.ui.account = 'AKnL4NNf3DGWZJS6cPknBuEGnVsV4A4m5tgebLHaRSZ9'
    expect(accepts(chain)).toBe(false)

    const kind = clone(avalancheSend)
    ;(kind.ui.blocks[1] as Record<string, unknown>).kind = 'avalanche-swap'
    expect(accepts(kind)).toBe(false)
  })

  it('requires a preview control for an underfunded plan', () => {
    const reply = clone(avalancheSwap)
    ;(reply.ui.blocks[1] as Record<string, unknown>).control = 'review'
    expect(accepts(reply)).toBe(false)
  })

  it('rejects multiple steps on a single-step kind', () => {
    const reply = clone(avalancheSend)
    ;(reply.ui.blocks[1] as Record<string, unknown>).steps = [
      'approval',
      'plan',
    ]
    expect(accepts(reply)).toBe(false)
  })

  it('rejects inconsistent token pricing', () => {
    const flagged = clone(avalanchePortfolio)
    const flaggedTokens = (flagged.ui.blocks[1] as { tokens: Json[] }).tokens
    ;(flaggedTokens[0] as Record<string, unknown>).flagged = true
    expect(accepts(flagged)).toBe(false)

    const total = clone(avalanchePortfolio)
    ;(total.ui.blocks[1] as Record<string, unknown>).totalUsd = '28.50'
    expect(accepts(total)).toBe(false)

    const native = clone(solanaPortfolio)
    const nativeTokens = (native.ui.blocks[1] as { tokens: Json[] }).tokens
    ;(nativeTokens[0] as Record<string, unknown>).asset =
      'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'
    expect(accepts(native)).toBe(false)
  })

  it('rejects Solana sources and token programs on Avalanche', () => {
    const sources = clone(avalanchePortfolio)
    sources.ui.blocks[2] = solanaPortfolio.ui.blocks[2] as unknown as Record<
      string,
      unknown
    >
    expect(accepts(sources)).toBe(false)

    const programs = clone(avalanchePortfolio)
    const tokens = (programs.ui.blocks[1] as { tokens: Json[] }).tokens
    ;(tokens[1] as Record<string, unknown>).program = 'spl'
    expect(accepts(programs)).toBe(false)
  })

  it('enforces the welcome sequence and its null plan', () => {
    const short = clone(walletOpen)
    short.ui.blocks.pop()
    expect(accepts(short)).toBe(false)

    const reordered = clone(walletOpen)
    reordered.ui.blocks.reverse()
    expect(accepts(reordered)).toBe(false)

    const action = clone(walletOpen)
    action.action = 'coffer'
    expect(accepts(action)).toBe(false)

    const storage = clone(walletOpen)
    delete storage.storageVersion
    expect(accepts(storage)).toBe(false)
  })

  it('rejects welcome-only blocks in a chat reply', () => {
    const reply = clone(solanaPortfolio)
    reply.ui.blocks[3] = walletOpen.ui.blocks[3] as Record<string, unknown>
    expect(accepts(reply)).toBe(false)
  })

  it('rejects more than two opportunities per category', () => {
    const reply = clone(walletOpen)
    const block = reply.ui.blocks[4] as { items: Json[] }
    const dex = block.items[0] as Json
    block.items = [dex, dex, dex]
    expect(accepts(reply)).toBe(false)
  })

  it('rejects a suggestions block when there are no suggestions', () => {
    const reply = clone(solanaPortfolio)
    reply.suggestions = []
    expect(accepts(reply)).toBe(false)
  })

  it('rejects a legacy reply without ui', () => {
    const reply = clone(solanaSend)
    delete (reply as Record<string, unknown>).ui
    expect(accepts(reply)).toBe(false)
  })

  it('mirrors the enumerations of the bundled JSON schema', () => {
    const defs = jsonSchema.$defs
    expect([...TRANSACTION_KINDS]).toEqual(
      defs.transaction.properties.kind.enum
    )
    expect(Object.keys(BuilderOperations).sort()).toEqual(
      [...defs.builder.properties.family.enum].sort()
    )
    const operations = Object.fromEntries(
      defs.builder.oneOf.map((option) => [
        option.properties.family.const,
        option.properties.operation.enum,
      ])
    )
    expect(operations).toEqual(BuilderOperations)
    const blockRefs = new Set(
      [
        ...defs.welcomeBlocks.prefixItems,
        ...defs.chatBlocks.prefixItems,
        ...defs.chatBlocks.items.oneOf,
      ].map((ref) => ref.$ref.replace('#/$defs/', ''))
    )
    expect([...blockRefs].sort()).toEqual([...BLOCK_TYPES].sort())
  })
})

describe('parseWalletUiReply', () => {
  const solana = {
    session: '7df217dc-d131-4f34-8148-6abc3ae50000',
    chain: 'solana' as const,
    account: 'AKnL4NNf3DGWZJS6cPknBuEGnVsV4A4m5tgebLHaRSZ9',
  }

  it('accepts a welcome bound to the expected session, chain and account', () => {
    expect(
      parseWalletUiReply(walletOpen, { ...solana, kind: 'open' }).event
    ).toBe('wallet_open')
  })

  it('accepts an Avalanche account regardless of checksum case', () => {
    const reply = parseWalletUiReply(avalancheSend, {
      session: solana.session,
      chain: 'avalanche',
      account: '0x1111111111111111111111111111111111111111'
        .toUpperCase()
        .replace('0X', '0x'),
      kind: 'message',
    })
    expect(reply.ui.chain).toBe('avalanche')
  })

  it.each([
    ['session', { ...solana, session: '00000000-0000-4000-8000-000000000000' }],
    ['chain', { ...solana, chain: 'avalanche' as const }],
    [
      'account',
      { ...solana, account: '9hSR6S7WPtxmTojgo6GG3k4yDPecgJY292j7xrsUGWBu' },
    ],
  ])('discards a reply with another %s', (_, expected) => {
    expect(() =>
      parseWalletUiReply(walletOpen, { ...expected, kind: 'open' })
    ).toThrow(WalletUiMismatchError)
  })

  it('discards a welcome answering a message and a message answering an open', () => {
    expect(() =>
      parseWalletUiReply(walletOpen, { ...solana, kind: 'message' })
    ).toThrow(WalletUiMismatchError)
    expect(() =>
      parseWalletUiReply(solanaPortfolio, { ...solana, kind: 'open' })
    ).toThrow(WalletUiMismatchError)
  })

  it('discards a schema failure', () => {
    expect(() =>
      parseWalletUiReply(
        { ...walletOpen, ui: null },
        { ...solana, kind: 'open' }
      )
    ).toThrow(WalletUiMismatchError)
  })
})

describe('walletOpenRequestSchema', () => {
  it('accepts the documented requests', () => {
    for (const example of jsonSchema.$defs.walletOpenRequest.examples)
      expect(walletOpenRequestSchema.safeParse(example).success).toBe(true)
  })

  it('rejects unknown Avalanche capability versions and use on other chains', () => {
    const [solana, avalanche] = jsonSchema.$defs.walletOpenRequest.examples
    expect(
      walletOpenRequestSchema.safeParse({ ...solana, avalancheActions: 1 })
        .success
    ).toBe(false)
    expect(
      walletOpenRequestSchema.safeParse({ ...avalanche, avalancheActions: 2 })
        .success
    ).toBe(false)
  })

  it('requires an EVM address only on Avalanche and rejects the zero address', () => {
    const base = {
      event: 'wallet_open',
      uiVersion: 1,
      storageVersion: 1,
      session: '7df217dc-d131-4f34-8148-6abc3ae50000',
    }
    expect(
      walletOpenRequestSchema.safeParse({
        ...base,
        chain: 'solana',
        evm_address: '0x1111111111111111111111111111111111111111',
      }).success
    ).toBe(false)
    expect(
      walletOpenRequestSchema.safeParse({ ...base, chain: 'avalanche' }).success
    ).toBe(false)
    expect(
      walletOpenRequestSchema.safeParse({
        ...base,
        chain: 'avalanche',
        evm_address: '0x0000000000000000000000000000000000000000',
      }).success
    ).toBe(false)
  })
})
