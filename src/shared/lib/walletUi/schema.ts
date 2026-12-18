import { z } from 'zod'

import {
  AVALANCHE_POOL_FEES,
  AVALANCHE_SWAP_OUTPUTS,
} from '@/shared/constants/tokens'

z.config({ jitless: true })

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
const SOLANA_ADDRESS = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/
const EVM_ADDRESS = /^0x[0-9a-fA-F]{40}$/
const UNITS = /^(0|[1-9][0-9]{0,77})$/
const POSITIVE_UNITS = /^[1-9][0-9]{0,77}$/
const DECIMAL = /^[0-9]+(\.[0-9]+)?$/
const DOLLARS = /^(0|[1-9][0-9]*)\.[0-9]{2}$/
const QUANTITY = /^0x(0|[1-9a-fA-F][0-9a-fA-F]*)$/
const HEX_DATA = /^0x([a-fA-F0-9]{2})*$/
const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/
const TRANSFER_DATA = /^0xa9059cbb[0-9a-f]{128}$/
const APPROVE_DATA = /^0x095ea7b3[0-9a-f]{128}$/
const ALLOWANCE_HEX = /^0x[0-9a-f]{64}$/
const LABEL = /^[a-zA-Z0-9 ._-]{0,48}$/
const IDENTIFIER = /^[a-zA-Z0-9_-]{1,48}$/

export const WALLET_UI_VERSION = 1
export const STORAGE_VERSION = 1
export const ZERO_EVM_ADDRESS = '0x0000000000000000000000000000000000000000'

const uuid = z.string().regex(UUID)
const solanaAddress = z.string().regex(SOLANA_ADDRESS)
const evmAddress = z.string().regex(EVM_ADDRESS)
const units = z.string().regex(UNITS)
const positiveUnits = z.string().regex(POSITIVE_UNITS)
const decimal = z.string().regex(DECIMAL)
const dollars = z.string().regex(DOLLARS)
const quantity = z.string().regex(QUANTITY)
const hexData = z.string().regex(HEX_DATA)
const unixSeconds = z.number().int().min(0)

const isSolanaAddress = (value: unknown) =>
  typeof value === 'string' && SOLANA_ADDRESS.test(value)
const isEvmAddress = (value: unknown) =>
  typeof value === 'string' && EVM_ADDRESS.test(value)
const isDollars = (value: unknown) =>
  typeof value === 'string' && DOLLARS.test(value)

type Issues = { addIssue: (issue: z.core.$ZodRawIssue) => void }

const fail = (ctx: Issues, message: string, path: PropertyKey[] = []) =>
  ctx.addIssue({ code: 'custom', message, path, input: undefined })

export const chainSchema = z.enum(['solana', 'avalanche'])

const tokenSchema = z
  .strictObject({
    symbol: z.string().max(48).nullable(),
    asset: z.union([solanaAddress, evmAddress]).nullable(),
    amount: units,
    decimals: z.number().int().min(0).max(255),
    program: z.enum(['native', 'spl', 'token2022', 'erc20']),
    flagged: z.boolean(),
    priceUsd: decimal.nullable(),
    priceAt: unixSeconds.nullable(),
    valueUsd: dollars.nullable(),
  })
  .superRefine((token, ctx) => {
    if (token.program === 'native' && token.asset !== null)
      fail(ctx, 'native asset', ['asset'])
    if (token.program === 'erc20' && !isEvmAddress(token.asset))
      fail(ctx, 'erc20 asset', ['asset'])
    if (
      (token.program === 'spl' || token.program === 'token2022') &&
      !isSolanaAddress(token.asset)
    )
      fail(ctx, 'token asset', ['asset'])
    if (token.flagged && token.priceUsd !== null)
      fail(ctx, 'flagged price', ['priceUsd'])
    if (token.priceUsd === null) {
      if (token.valueUsd !== null) fail(ctx, 'unpriced value', ['valueUsd'])
      if (token.priceAt !== null) fail(ctx, 'unpriced time', ['priceAt'])
    } else {
      if (!isDollars(token.valueUsd)) fail(ctx, 'priced value', ['valueUsd'])
      if (token.priceAt === null) fail(ctx, 'priced time', ['priceAt'])
    }
  })

const textBlockSchema = z.strictObject({
  type: z.literal('text'),
  source: z.literal('answer'),
})

const portfolioBlockSchema = z
  .strictObject({
    type: z.literal('portfolio'),
    coverage: z.enum(['complete', 'partial', 'unavailable']),
    tokens: z.array(tokenSchema).max(512),
    knownUsd: dollars.nullable(),
    unpriced: z.number().int().min(0).max(512),
    totalUsd: dollars.nullable(),
  })
  .superRefine((block, ctx) => {
    if (block.coverage === 'complete' && block.unpriced === 0) {
      if (block.totalUsd === null) fail(ctx, 'complete total', ['totalUsd'])
      if (block.knownUsd === null) fail(ctx, 'complete known', ['knownUsd'])
    } else if (block.totalUsd !== null) {
      fail(ctx, 'incomplete total', ['totalUsd'])
    }
  })

const stakeSchema = z.strictObject({
  account: solanaAddress,
  state: z.enum(['initialized', 'delegated']),
  lamports: units,
  validator: solanaAddress.nullable(),
  delegatedLamports: units,
  activationEpoch: units.nullable(),
  deactivationEpoch: units.nullable(),
})

const nonNegative = z.number().min(0)

const solanaSourcesSchema = z.strictObject({
  coffer: z
    .strictObject({
      count: z.number().int().min(0),
      items: z
        .array(
          z.strictObject({
            label: z.string().regex(LABEL),
            pool: solanaAddress.nullable(),
            valueUsd: nonNegative.nullable(),
          })
        )
        .max(64),
      usd: nonNegative,
    })
    .nullable(),
  kamino: z
    .strictObject({
      count: z.number().int().min(0),
      depositsUsd: nonNegative.nullable(),
      debtUsd: nonNegative.nullable(),
    })
    .nullable(),
  staking: z
    .strictObject({
      count: z.number().int().min(0),
      items: z.array(stakeSchema).max(64),
    })
    .nullable(),
  indexed: z
    .strictObject({
      count: z.number().int().min(0),
      items: z
        .array(
          z.strictObject({
            platformId: z.string().regex(IDENTIFIER),
            type: z.string().regex(IDENTIFIER),
            valueUsd: z.number().nullable(),
          })
        )
        .max(64),
    })
    .nullable(),
})

const avalancheSourcesSchema = z.strictObject({
  aaveReserves: z
    .strictObject({
      USDC: z.strictObject({
        decimals: z.literal(6),
        supplied: units,
        borrowed: units,
      }),
      WAVAX: z.strictObject({
        decimals: z.literal(18),
        supplied: units,
        borrowed: units,
      }),
    })
    .optional(),
  aave: z
    .strictObject({
      collateralUsd8: units,
      debtUsd8: units,
      availableUsd8: units,
      healthFactor: decimal.nullable(),
    })
    .nullable(),
  uniswapNfts: units.nullable(),
})

const positionsBlockSchema = z.strictObject({
  type: z.literal('positions'),
  sources: z.union([solanaSourcesSchema, avalancheSourcesSchema]),
})

export const TRANSACTION_KINDS = [
  'solana-send',
  'avalanche-send',
  'avalanche-swap',
  'avalanche-aave',
] as const

const SINGLE_STEP_KINDS: ReadonlySet<string> = new Set([
  'solana-send',
  'avalanche-send',
  'avalanche-swap',
])

const transactionBlockSchema = z
  .strictObject({
    type: z.literal('transaction'),
    kind: z.enum(TRANSACTION_KINDS),
    source: z.literal('plan'),
    control: z.enum(['review', 'preview']),
    steps: z.union([
      z.tuple([z.literal('plan')]),
      z.tuple([z.literal('approval'), z.literal('plan')]),
      z.tuple([
        z.literal('approvalReset'),
        z.literal('approval'),
        z.literal('plan'),
      ]),
    ]),
    expiresAt: unixSeconds,
  })
  .superRefine((block, ctx) => {
    if (SINGLE_STEP_KINDS.has(block.kind) && block.steps.length !== 1)
      fail(ctx, 'single step', ['steps'])
  })

export const BuilderOperations = {
  coffer: ['swap', 'add', 'remove', 'create'],
  kamino: ['supply', 'withdraw', 'repay', 'borrow'],
  avalanche: ['wrap', 'unwrap', 'swap', 'lp'],
  jupiter: ['swap'],
  send: ['send'],
} as const

export type BuilderFamily = keyof typeof BuilderOperations

const builderFamilies = Object.keys(BuilderOperations) as [
  BuilderFamily,
  ...BuilderFamily[],
]

const builderBlockSchema = z
  .strictObject({
    type: z.literal('builder'),
    family: z.enum(builderFamilies),
    operation: z.string().min(1),
    control: z.literal('open'),
  })
  .superRefine((block, ctx) => {
    const operations: readonly string[] = BuilderOperations[block.family]
    if (!operations.includes(block.operation))
      fail(ctx, 'builder operation', ['operation'])
  })

const suggestionsBlockSchema = z.strictObject({
  type: z.literal('suggestions'),
  source: z.literal('suggestions'),
  control: z.literal('prefill'),
})

const quoteAsset = z.enum(['SOL', 'USDC'])

const quotesBlockSchema = z
  .strictObject({
    type: z.literal('quotes'),
    input: quoteAsset,
    output: quoteAsset,
    amount: decimal,
    slippageBps: z.literal(50),
    routes: z
      .array(
        z.strictObject({
          protocol: z.enum(['coffer', 'jupiter']),
          expected: decimal,
          minimum: decimal,
        })
      )
      .max(2),
  })
  .superRefine((block, ctx) => {
    const expected = block.input === 'SOL' ? 'USDC' : 'SOL'
    if (block.output !== expected) fail(ctx, 'quote pair', ['output'])
  })

const priceChangesBlockSchema = z.strictObject({
  type: z.literal('priceChanges'),
  periodHours: z.literal(24),
  items: z
    .array(
      z.strictObject({
        asset: z.union([solanaAddress, evmAddress]).nullable(),
        priceThenUsd: decimal,
        thenAt: unixSeconds,
        changePct: z.number(),
      })
    )
    .max(30),
})

const MAX_PER_CATEGORY = 2

const opportunitiesBlockSchema = z
  .strictObject({
    type: z.literal('opportunities'),
    source: z.literal('defillama'),
    asOf: unixSeconds.nullable(),
    items: z
      .array(
        z.strictObject({
          protocol: z.string().min(1),
          category: z.enum(['lending', 'dex']),
          symbol: z.string().min(1),
          apyPct: z.number().gt(0).max(100),
          tvlUsd: z.number().min(250_000).max(1_000_000_000_000),
          pool: uuid,
          held: z.boolean(),
        })
      )
      .max(4),
  })
  .superRefine((block, ctx) => {
    for (const category of ['lending', 'dex'] as const) {
      const count = block.items.filter(
        (item) => item.category === category
      ).length
      if (count > MAX_PER_CATEGORY) fail(ctx, `${category} count`, ['items'])
    }
  })

export const blockSchema = z.discriminatedUnion('type', [
  textBlockSchema,
  portfolioBlockSchema,
  positionsBlockSchema,
  transactionBlockSchema,
  builderBlockSchema,
  suggestionsBlockSchema,
  quotesBlockSchema,
  priceChangesBlockSchema,
  opportunitiesBlockSchema,
])

export const BLOCK_TYPES = [
  'text',
  'portfolio',
  'positions',
  'transaction',
  'builder',
  'suggestions',
  'quotes',
  'priceChanges',
  'opportunities',
] as const

const WELCOME_SEQUENCE = [
  'text',
  'portfolio',
  'positions',
  'priceChanges',
  'opportunities',
] as const

const CHAT_TAIL_TYPES: ReadonlySet<string> = new Set([
  'portfolio',
  'positions',
  'transaction',
  'builder',
  'suggestions',
  'quotes',
])

const MAX_CHAT_BLOCKS = 4

const uiSchema = z.strictObject({
  version: z.literal(WALLET_UI_VERSION),
  id: uuid,
  chain: chainSchema,
  account: z.string().min(1),
  issuedAt: unixSeconds,
  blocks: z.array(blockSchema),
})

const solanaSendPlanSchema = z
  .strictObject({
    id: uuid,
    network: z.literal('mainnet'),
    sender: solanaAddress,
    recipient: solanaAddress,
    amount: positiveUnits,
    decimals: z.number().int().min(0).max(19),
    mint: solanaAddress.nullable(),
    source: solanaAddress.nullable(),
    destination: solanaAddress.nullable(),
    fee: positiveUnits,
    program: z.enum(['native', 'spl', 'token2022']),
    createDestination: z.boolean(),
    rent: units,
    message: z.string().regex(BASE64),
    lastValidBlockHeight: z.number().int().min(0),
  })
  .superRefine((plan, ctx) => {
    if (plan.program === 'native') {
      if (plan.decimals !== 9) fail(ctx, 'native decimals', ['decimals'])
      if (
        plan.mint !== null ||
        plan.source !== null ||
        plan.destination !== null
      )
        fail(ctx, 'native accounts', ['mint'])
      if (plan.createDestination)
        fail(ctx, 'native create', ['createDestination'])
      if (plan.rent !== '0') fail(ctx, 'native rent', ['rent'])
      return
    }
    if (plan.mint === null || plan.source === null || plan.destination === null)
      fail(ctx, 'token accounts', ['mint'])
  })

const avalancheSendPlanSchema = z
  .strictObject({
    chainId: z.literal(43114),
    from: evmAddress,
    to: evmAddress,
    value: quantity,
    data: hexData,
    kind: z.literal('avalanche-send'),
    asset: z.enum(['AVAX', 'USDC', 'WAVAX', 'ERC20']),
    token: evmAddress.nullable(),
    recipient: evmAddress,
    amount: positiveUnits,
    decimals: z.number().int().min(0).max(255),
    block: z.number().int().min(0),
    balance: units,
    nativeBalance: units,
    gasPrice: quantity,
    gasEstimate: quantity,
    feeWei: units,
    preflight: z.strictObject({
      status: z.literal('simulated'),
      funded: z.literal(true),
      simulated: z.literal(true),
    }),
  })
  .superRefine((plan, ctx) => {
    if (plan.asset === 'AVAX') {
      if (plan.decimals !== 18) fail(ctx, 'native decimals', ['decimals'])
      if (plan.token !== null) fail(ctx, 'native token', ['token'])
      if (plan.data !== '0x') fail(ctx, 'native data', ['data'])
      return
    }
    if (plan.token === null) fail(ctx, 'token', ['token'])
    if (plan.value !== '0x0') fail(ctx, 'token value', ['value'])
    if (!TRANSFER_DATA.test(plan.data)) fail(ctx, 'transfer data', ['data'])
  })

const avalancheSwapPlanSchema = z
  .strictObject({
    chainId: z.literal(43114),
    from: evmAddress,
    to: evmAddress,
    value: quantity,
    data: hexData,
    kind: z.literal('avalanche-swap'),
    tokenIn: z.enum(['AVAX', 'WAVAX']),
    tokenOut: z.enum(AVALANCHE_SWAP_OUTPUTS),
    fee: z.literal(AVALANCHE_POOL_FEES).optional(),
    amountIn: positiveUnits,
    expectedOut: positiveUnits,
    minOut: positiveUnits,
    slippageBps: z.number().int().min(0).max(500),
    deadline: unixSeconds,
    balance: units,
    blockNumber: quantity,
    gasPrice: quantity,
    gasEstimate: quantity.nullable(),
    preflight: z.enum([
      'insufficient-balance',
      'insufficient-avax-for-gas',
      'gas-estimated',
      'gas-estimate-unavailable',
    ]),
  })
  .refine((p) => p.fee !== undefined || p.tokenOut === 'USDC', {
    path: ['fee'],
    message: 'Missing swap fee tier',
  })

const approvalSchema = z.strictObject({
  chainId: z.literal(43114),
  from: evmAddress,
  to: evmAddress,
  value: z.literal('0x0'),
  data: z.string().regex(APPROVE_DATA),
  spender: evmAddress,
  amount: units,
})

const avalancheAavePlanSchema = z
  .strictObject({
    chainId: z.literal(43114),
    from: evmAddress,
    to: evmAddress,
    value: z.literal('0x0'),
    data: hexData,
    kind: z.literal('avalanche-aave'),
    operation: z.enum(['supply', 'withdraw', 'borrow', 'repay']),
    withdrawAll: z.literal(true).optional(),
    asset: z.enum(['USDC', 'WAVAX']),
    token: evmAddress,
    decimals: z.union([z.literal(6), z.literal(18)]),
    amount: positiveUnits,
    block: z.number().int().min(0),
    balance: units,
    balanceKind: z.enum(['wallet', 'reserveLiquidity', 'supplied']),
    approval: approvalSchema.nullable(),
    approvalReset: approvalSchema.nullable(),
    risk: z.string().min(1),
    preflight: z.enum([
      'insufficient-balance',
      'allowance-reset-required',
      'approval-required',
      'balance-and-allowance-checked',
      'balance-and-risk-checked',
    ]),
    variableDebt: units.optional(),
    allowanceHex: z.string().regex(ALLOWANCE_HEX).optional(),
    priceUsd8: units.optional(),
    estimatedHealthFloor: decimal.nullable().optional(),
  })
  .superRefine((plan, ctx) => {
    if (
      plan.withdrawAll &&
      (plan.operation !== 'withdraw' ||
        plan.amount !== plan.balance ||
        plan.balanceKind !== 'supplied' ||
        plan.approval !== null ||
        plan.approvalReset !== null ||
        plan.preflight !== 'balance-and-risk-checked')
    )
      fail(ctx, 'full withdrawal', ['withdrawAll'])
    if (plan.operation === 'repay' && plan.variableDebt === undefined)
      fail(ctx, 'variable debt', ['variableDebt'])
    if (plan.operation === 'supply' || plan.operation === 'repay') {
      if (plan.allowanceHex === undefined)
        fail(ctx, 'allowance', ['allowanceHex'])
      return
    }
    if (plan.priceUsd8 === undefined) fail(ctx, 'price', ['priceUsd8'])
    if (plan.estimatedHealthFloor === undefined)
      fail(ctx, 'health floor', ['estimatedHealthFloor'])
  })

const planSchema = z.union([
  z.null(),
  solanaSendPlanSchema,
  avalancheSendPlanSchema,
  avalancheSwapPlanSchema,
  avalancheAavePlanSchema,
])

const suggestionSchema = z.strictObject({
  command: z.string().min(1),
  demo: z.boolean(),
})

const PREVIEW_PREFLIGHTS: ReadonlySet<string> = new Set([
  'insufficient-balance',
  'insufficient-avax-for-gas',
  'gas-estimate-unavailable',
])

type RawReply = {
  plan: z.infer<typeof planSchema>
  action: string | null
  suggestions: unknown[]
  ui: z.infer<typeof uiSchema>
  event?: string
  storageVersion?: number
}

const planKind = (plan: RawReply['plan']) => {
  if (plan === null) return null
  return 'kind' in plan ? plan.kind : 'solana-send'
}

const checkUiChain = (ui: RawReply['ui'], ctx: Issues) => {
  const solana = ui.chain === 'solana'
  if (solana ? !isSolanaAddress(ui.account) : !isEvmAddress(ui.account))
    fail(ctx, 'account format', ['ui', 'account'])
  for (const [index, block] of ui.blocks.entries()) {
    if (block.type === 'positions') {
      const solanaSources = 'coffer' in block.sources
      if (solanaSources !== solana)
        fail(ctx, 'sources chain', ['ui', 'blocks', index, 'sources'])
    }
    if (block.type === 'portfolio') {
      const allowed = solana
        ? ['native', 'spl', 'token2022']
        : ['native', 'erc20']
      if (block.tokens.some((token) => !allowed.includes(token.program)))
        fail(ctx, 'token program chain', ['ui', 'blocks', index, 'tokens'])
    }
  }
}

const checkPlanBlocks = (reply: RawReply, ctx: Issues) => {
  const { blocks, chain } = reply.ui
  const kind = planKind(reply.plan)
  const has = (type: string) => blocks.some((block) => block.type === type)
  if (kind === null) {
    if (has('transaction')) fail(ctx, 'transaction without plan', ['ui'])
  } else {
    if (has('builder')) fail(ctx, 'builder with plan', ['ui'])
    const expectedChain = kind === 'solana-send' ? 'solana' : 'avalanche'
    if (chain !== expectedChain) fail(ctx, 'plan chain', ['ui', 'chain'])
    const matching = blocks.some(
      (block) => block.type === 'transaction' && block.kind === kind
    )
    if (!matching) fail(ctx, 'plan block', ['ui', 'blocks'])
  }
  const preflight =
    reply.plan !== null && 'preflight' in reply.plan
      ? reply.plan.preflight
      : null
  if (typeof preflight === 'string' && PREVIEW_PREFLIGHTS.has(preflight)) {
    const preview = blocks.some(
      (block) => block.type === 'transaction' && block.control === 'preview'
    )
    if (!preview) fail(ctx, 'preview control', ['ui', 'blocks'])
  }
  if (reply.suggestions.length === 0 && has('suggestions'))
    fail(ctx, 'suggestions block', ['ui', 'blocks'])
}

const checkWelcomeBlocks = (reply: RawReply, ctx: Issues) => {
  if (reply.plan !== null) fail(ctx, 'welcome plan', ['plan'])
  if (reply.action !== null) fail(ctx, 'welcome action', ['action'])
  const types = reply.ui.blocks.map((block) => block.type)
  const ordered =
    types.length === WELCOME_SEQUENCE.length &&
    WELCOME_SEQUENCE.every((type, index) => types[index] === type)
  if (!ordered) fail(ctx, 'welcome blocks', ['ui', 'blocks'])
}

const checkChatBlocks = (reply: RawReply, ctx: Issues) => {
  const types = reply.ui.blocks.map((block) => block.type)
  const [first, ...rest] = types
  if (first !== 'text' || types.length > MAX_CHAT_BLOCKS)
    fail(ctx, 'chat blocks', ['ui', 'blocks'])
  if (rest.some((type) => !CHAT_TAIL_TYPES.has(type)))
    fail(ctx, 'chat block type', ['ui', 'blocks'])
  if (new Set(rest).size !== rest.length)
    fail(ctx, 'duplicate block', ['ui', 'blocks'])
}

export const walletUiReplySchema = z
  .strictObject({
    session: uuid,
    answer: z.string().min(1),
    plan: planSchema,
    action: z.enum(['coffer', 'jupiter', 'kamino', 'avalanche']).nullable(),
    suggestions: z.array(suggestionSchema).max(3),
    ui: uiSchema,
    event: z.literal('wallet_open').optional(),
    storageVersion: z.literal(STORAGE_VERSION).optional(),
  })
  .superRefine((reply, ctx) => {
    if ((reply.event === undefined) !== (reply.storageVersion === undefined))
      fail(ctx, 'event and storage version', ['event'])
    checkUiChain(reply.ui, ctx)
    checkPlanBlocks(reply, ctx)
    if (reply.event === undefined) checkChatBlocks(reply, ctx)
    else checkWelcomeBlocks(reply, ctx)
  })

export const walletOpenRequestSchema = z
  .strictObject({
    event: z.literal('wallet_open'),
    avalancheActions: z.literal(1).optional(),
    uiVersion: z.literal(WALLET_UI_VERSION),
    storageVersion: z.literal(STORAGE_VERSION),
    session: uuid,
    chain: chainSchema.optional(),
    evm_address: evmAddress
      .refine((value) => value !== ZERO_EVM_ADDRESS)
      .optional(),
    locale: z.enum(['en', 'ru']).optional(),
  })
  .superRefine((request, ctx) => {
    const avalanche = request.chain === 'avalanche'
    if (!avalanche && request.avalancheActions !== undefined)
      fail(ctx, 'avalanche actions', ['avalancheActions'])
    if (avalanche !== (request.evm_address !== undefined))
      fail(ctx, 'evm address', ['evm_address'])
  })

export type WalletUiReply = z.infer<typeof walletUiReplySchema>
export type WalletUiBlock = z.infer<typeof blockSchema>
export type WalletUiBlockType = WalletUiBlock['type']
export type WalletUiBlockOf<Type extends WalletUiBlockType> = Extract<
  WalletUiBlock,
  { type: Type }
>
export type WalletUiToken = z.infer<typeof tokenSchema>
export type SolanaSources = z.infer<typeof solanaSourcesSchema>
export type AvalancheSources = z.infer<typeof avalancheSourcesSchema>
export type WalletUiPlan = z.infer<typeof planSchema>
export type SolanaSendPlan = z.infer<typeof solanaSendPlanSchema>
export type AvalancheSendPlan = z.infer<typeof avalancheSendPlanSchema>
export type AvalancheSwapPlan = z.infer<typeof avalancheSwapPlanSchema>
export type AvalancheAavePlan = z.infer<typeof avalancheAavePlanSchema>
export type AvalanchePlan =
  AvalancheSendPlan | AvalancheSwapPlan | AvalancheAavePlan
export type AvalancheApproval = z.infer<typeof approvalSchema>
export type TransactionStep = WalletUiBlockOf<'transaction'>['steps'][number]
export type WalletUiSuggestion = z.infer<typeof suggestionSchema>
export type WalletOpenRequest = z.infer<typeof walletOpenRequestSchema>
