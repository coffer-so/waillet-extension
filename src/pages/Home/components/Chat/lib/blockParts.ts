import { TokenDictionary } from '@/shared/constants/tokens'
import type {
  BuilderFamily,
  WalletUiBlockOf,
  WalletUiReply,
} from '@/shared/lib/walletUi'
import type {
  BalancesResult,
  ChainId,
  WalletAddresses,
} from '@/shared/types/chain'
import type { ActionIntent, SignRequest } from '@/shared/types/review'
import { formatRawAmount, parseDecimalAmount } from '@/shared/utils/amount'

import type { SendPrefill } from '../../SendModal'

import { buildTransaction } from './buildTransaction'
import type { AgentDataPart } from './createAgentTransport'
import { externalBuilder } from './externalBuilder'
import { parseCommand } from './parseCommand'
import { sendPrefillFromText } from './sendPrefill'

export const intentSummary = (intent: ActionIntent): string => {
  if (intent.op === 'swap')
    return intent.amount + ' ' + intent.tokenIn + ' → ' + intent.tokenOut
  if (intent.op === 'lp')
    return intent.wavax + ' WAVAX + ' + intent.usdc + ' USDC'
  if (intent.op === 'create')
    return intent.sol + ' SOL + ' + intent.usdc + ' USDC'
  return intent.amount + ' ' + ('asset' in intent ? intent.asset : intent.token)
}

export type TransactionRecord = {
  cardId: string
  requests: SignRequest[]
  expiresAtMs: number
}

export type BuilderRecord = {
  cardId: string
  chain: ChainId
  prefill: SendPrefill | null
  intent: ActionIntent | null
}

export type ReplyParts = {
  parts: AgentDataPart[]
  transactions: TransactionRecord[]
  builders: BuilderRecord[]
}

type ReplyPartsInput = {
  reply: WalletUiReply
  balances?: BalancesResult | null
  message: string | null
  // User text for the editable send form; defaults to `message`.
  sendMessage?: string | null
  addresses: WalletAddresses
  receivedAt: number
  nextId: () => string
}

type Quote = WalletUiBlockOf<'quotes'>
type Asset = Quote['input']
type Venue = Quote['routes'][number]['protocol']
const venues: readonly Venue[] = ['coffer', 'jupiter']

const swapUnits = (value: string, asset: Asset): bigint | null => {
  // A non-zero whole number followed by three digits after a comma
  // could be a thousands group. Never guess which amount was intended.
  if (!value || value.length > 30 || /^0*[1-9]\d*,\d{3}$/.test(value.trim()))
    return null
  try {
    const raw = parseDecimalAmount(
      value.replace(',', '.'),
      TokenDictionary.solana[asset].decimals
    )
    return raw > 0n && raw < 1n << 64n ? raw : null
  } catch {
    return null
  }
}

export const validSwapAmount = (value: string, asset: Asset) =>
  swapUnits(value, asset) !== null

// The provider can suggest a value for an editable field, never an executable amount.
export const resolveBuilderIntent = (
  record: BuilderRecord,
  amount?: string
): ActionIntent | null => {
  const { intent } = record
  if (intent?.op !== 'swap' || intent.amount !== '')
    return amount === undefined ? intent : null
  if (!amount || record.chain !== 'solana' || intent.slippageBps !== 50)
    return null
  const { tokenIn, tokenOut } = intent
  if (tokenIn !== 'SOL' && tokenIn !== 'USDC') return null
  if (tokenOut !== (tokenIn === 'SOL' ? 'USDC' : 'SOL')) return null
  const raw = swapUnits(amount, tokenIn)
  return raw
    ? {
        ...intent,
        amount: formatRawAmount(raw, TokenDictionary.solana[tokenIn].decimals),
      }
    : null
}

const venuePattern = '(coffer|кофф?ер|jupiter|юпитер)'
const assetPattern =
  '(sol|сол|сола|соланы|солану|солана|solana|usdc|юсдс|юсдси)'
const half = ['half', 'половину', 'половина', 'половинку', 'полбаланса']
const all = [
  'all',
  'max',
  'everything',
  'все',
  'всё',
  'весь',
  'всю',
  'полностью',
  'максимум',
]
const sizePattern = ['\\d{1,3}(?:[.,]\\d{1,2})?%', ...half, ...all].join('|')
const relativeQualifier =
  '(?:of |от |из )?(?:my |мой |моих |моего )?' +
  '(?:available |доступный |доступного )?(?:balance (?:of )?|баланс |баланса )?'
const swapPattern = new RegExp(
  '^(?:' +
    venuePattern +
    ' )?' +
    '(?:(?:(?:я )?хочу|можешь|пожалуйста|i want to|can you|please) )?' +
    '(?:swap|exchange|convert|trade|обмен|обменяй(?:те)?|обменять|св[ао]п(?:ни|нуть)?|поменяй|поменять|сконвертируй|cambia|convierte|échange|convertis|tausche|troque) ' +
    '(?:(\\d+(?:[.,]\\d+)?) |(' +
    sizePattern +
    ') ' +
    relativeQualifier +
    ')?' +
    assetPattern +
    ' (?:to|for|in|into|->|→|на|в|за|por|a|contre|en|gegen) ' +
    assetPattern +
    '(?: (?:on|via|through|на|через) ' +
    venuePattern +
    ')?$'
)

const swapRequest = (message: string) => {
  const command = message
    .trim()
    .toLowerCase()
    .replace(/->|→/g, ' → ')
    .replace(/\s+/g, ' ')
    .replace(/[!.]$/, '')
  if (/^(?:swap|св[ао]п(?:ни)?|(?:я )?хочу св[ао]пнуть)$/.test(command))
    return {
      input: 'SOL' as const,
      output: 'USDC' as const,
      family: null,
      exact: null,
      share: null,
    }
  const match = swapPattern.exec(command.replace(/\?$/, ''))
  if (!match) return null
  const [, prefix, size, relative, from, to, suffix] = match
  if (prefix && suffix) return null
  const asset = (word = ''): Asset =>
    ['usdc', 'юсдс', 'юсдси'].includes(word) ? 'USDC' : 'SOL'
  const input = asset(from)
  const output = asset(to)
  if (input === output) return null
  const venue = prefix || suffix
  const family: Venue | null = !venue
    ? null
    : venue === 'jupiter' || venue === 'юпитер'
      ? 'jupiter'
      : 'coffer'
  const share = !relative
    ? null
    : half.includes(relative)
      ? 5000n
      : all.includes(relative)
        ? 10000n
        : parseDecimalAmount(relative.slice(0, -1).replace(',', '.'), 2)
  if (share !== null && (share <= 0n || share > 10000n)) return null
  const exact = size ? swapUnits(size, input) : null
  if (size && !exact) return null
  return { input, output, family, exact, share }
}

const suggestedAmount = (
  input: Asset,
  raw: bigint | null,
  share: bigint | null,
  balances: ReplyPartsInput['balances']
) => {
  if (!raw) return ''
  const token = TokenDictionary.solana[input]
  if (balances?.status !== 'ok')
    return share ? '' : formatRawAmount(raw, token.decimals)
  const balanceOf = (asset: Asset) =>
    balances.balances.find(
      (item) =>
        item.chain === 'solana' &&
        item.id === TokenDictionary.solana[asset].id &&
        item.decimals === TokenDictionary.solana[asset].decimals
    )?.raw ?? 0n
  const availableSol = balanceOf('SOL') - 10_000_000n
  if (availableSol < 0n) return ''
  const spendable = input === 'SOL' ? availableSol : balanceOf('USDC')
  const cap = (spendable * (share ?? 1000n)) / 10000n
  return cap > 0n ? formatRawAmount(raw < cap ? raw : cap, token.decimals) : ''
}

// Only the wallet's copy of this turn's complete command can enable a swap.
// Quotes are indicative. The adapter rebuilds and checks the chosen route locally.
const addSwapCards = (
  turn: ReplyPartsInput,
  result: ReplyParts,
  block: Quote | WalletUiBlockOf<'builder'>
): boolean => {
  const { reply, message, balances, addresses, nextId } = turn
  if (
    !message ||
    reply.ui.chain !== 'solana' ||
    reply.ui.account !== addresses.solana ||
    reply.plan !== null
  )
    return false
  const command = swapRequest(message)
  if (!command) return false
  const { input, output, family, exact, share } = command
  const routes = block.type === 'quotes' ? block.routes : []
  const quoted = block.type === 'quotes' ? swapUnits(block.amount, input) : null
  if (block.type === 'quotes') {
    if (
      block.input !== input ||
      block.output !== output ||
      block.slippageBps !== 50 ||
      !quoted ||
      (exact && exact !== quoted) ||
      new Set(routes.map((route) => route.protocol)).size !== routes.length
    )
      return false
  } else if (
    block.operation !== 'swap' ||
    (block.family !== 'jupiter' && block.family !== 'coffer') ||
    (family && family !== block.family)
  )
    return false

  const amount = exact
    ? formatRawAmount(exact, TokenDictionary.solana[input].decimals)
    : ''
  const suggested = suggestedAmount(input, quoted, share, balances)
  const ordered =
    !family && routes.length ? routes.map((route) => route.protocol) : venues
  for (const venue of ordered) {
    if (family && venue !== family) continue
    if (block.type === 'builder' && block.family !== venue) continue
    const route = routes.find((item) => item.protocol === venue)
    const cardId = `builder-${venue}-${nextId()}`
    const intent: ActionIntent = {
      family: venue,
      op: 'swap',
      tokenIn: input,
      tokenOut: output,
      slippageBps: 50,
      amount,
    }
    const expected = route && swapUnits(route.expected, output)
    const minimum = route && swapUnits(route.minimum, output)
    const estimate =
      expected &&
      minimum &&
      minimum <= expected &&
      minimum >= (expected * 9950n) / 10000n
        ? formatRawAmount(expected, TokenDictionary.solana[output].decimals)
        : null
    result.builders.push({ cardId, chain: 'solana', prefill: null, intent })
    result.parts.push({
      type: 'data-builder',
      id: cardId,
      data: {
        cardId,
        family: venue,
        operation: 'swap',
        chain: 'solana',
        status: 'available',
        summary: exact
          ? estimate
            ? `${amount} ${input} → ≈${estimate} ${output}`
            : intentSummary(intent)
          : `${input} → ${output}`,
        ...(!exact ? { swapDraft: { input, suggested } } : {}),
        ...(block.type === 'quotes'
          ? { swapAction: estimate ? 'Review' : 'Recheck' }
          : {}),
      },
    })
  }
  return true
}

const BuilderChainDictionary = {
  coffer: 'solana',
  kamino: 'solana',
  jupiter: 'solana',
  avalanche: 'avalanche',
  send: null,
} as const satisfies Record<BuilderFamily, ChainId | null>

const portfolioTokens = (reply: WalletUiReply) =>
  reply.ui.blocks.flatMap((block) =>
    block.type === 'portfolio' ? block.tokens : []
  )

const builderRecord = (
  block: WalletUiBlockOf<'builder'>,
  chain: ChainId,
  message: string | null,
  cardId: string,
  sendMessage: string | null,
  owner: string
): BuilderRecord => {
  if (block.family === 'send')
    return {
      cardId,
      chain,
      prefill:
        sendMessage === null
          ? null
          : sendPrefillFromText(sendMessage, chain, owner),
      intent: null,
    }
  const parsed = message ? parseCommand(message, block.family) : null
  const intent =
    parsed && parsed.family === block.family && parsed.op === block.operation
      ? parsed
      : null
  return { cardId, chain, prefill: null, intent }
}

const isBuilderAvailable = (
  block: WalletUiBlockOf<'builder'>,
  record: BuilderRecord
) => block.family === 'send' || record.intent !== null

export const replyParts = (input: ReplyPartsInput): ReplyParts => {
  const { reply, message, addresses, receivedAt, nextId } = input
  const { chain } = reply.ui
  const result: ReplyParts = { parts: [], transactions: [], builders: [] }
  for (const block of reply.ui.blocks) {
    switch (block.type) {
      case 'text':
        break
      case 'portfolio':
        result.parts.push({ type: 'data-portfolio', data: { chain, block } })
        break
      case 'positions':
        result.parts.push({ type: 'data-positions', data: { chain, block } })
        break
      case 'priceChanges':
        result.parts.push({
          type: 'data-priceChanges',
          data: { chain, block, tokens: portfolioTokens(reply) },
        })
        break
      case 'opportunities':
        result.parts.push({
          type: 'data-opportunities',
          data: { chain, block },
        })
        break
      case 'quotes':
        if (!addSwapCards(input, result, block))
          result.parts.push({ type: 'data-quotes', data: { chain, block } })
        break
      case 'suggestions':
        if (reply.suggestions.length > 0)
          result.parts.push({
            type: 'data-suggestions',
            data: { chain, block, items: reply.suggestions },
          })
        break
      case 'builder': {
        if (
          block.operation === 'swap' &&
          (block.family === 'jupiter' || block.family === 'coffer')
        ) {
          if (
            reply.ui.account !== addresses.solana ||
            reply.plan !== null ||
            reply.ui.blocks.some((item) => item.type === 'quotes') ||
            addSwapCards(input, result, block)
          )
            break
        }
        const cardId = `builder-${nextId()}`
        const builderChain = BuilderChainDictionary[block.family] ?? chain
        if (builderChain !== chain || message === null) break
        const record = builderRecord(
          block,
          builderChain,
          message,
          cardId,
          input.sendMessage === undefined ? message : input.sendMessage,
          addresses[builderChain]
        )
        if (
          record.intent?.op === 'swap' &&
          ['SOL', 'USDC'].includes(record.intent.tokenIn) &&
          ['SOL', 'USDC'].includes(record.intent.tokenOut)
        )
          break
        const local = isBuilderAvailable(block, record)
        if (local) result.builders.push(record)
        else if (
          !externalBuilder(block.family, block.operation) ||
          message.trim().toLowerCase().replace(/\s+/g, ' ') !==
            [block.family, block.operation].join(' ')
        )
          break
        result.parts.push({
          type: 'data-builder',
          id: cardId,
          data: {
            cardId,
            family: block.family,
            operation: block.operation,
            chain: builderChain,
            ...(record.intent ? { summary: intentSummary(record.intent) } : {}),
            status: 'available',
          },
        })
        break
      }
      case 'transaction': {
        const cardId = `transaction-${nextId()}`
        const built = buildTransaction({
          reply,
          block,
          message,
          addresses,
          receivedAt,
        })
        if (built.data.status === 'ready')
          result.transactions.push({
            cardId,
            requests: built.requests,
            expiresAtMs: built.data.expiresAtMs,
          })
        result.parts.push({
          type: 'data-transaction',
          id: cardId,
          data: { ...built.data, cardId },
        })
        break
      }
    }
  }
  return result
}
