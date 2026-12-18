import type { ChatFamily } from '@/shared/types/agent'
import type { EvmAddress } from '@/shared/types/chain'
import type { ActionIntent } from '@/shared/types/review'

const SLIPPAGE_BPS = 50
const AMOUNT = '(\\d+(?:\\.\\d+)?)'
const SYMBOL = '([a-z0-9]+)'

const SWAP = new RegExp(`^coffer swap ${AMOUNT} ${SYMBOL} to ${SYMBOL}$`, 'i')
// Natural-language Coffer swap; must stay equivalent to backend swap_intent.rs.
const NL_AMOUNT = '(\\d+(?:[.,]\\d+)?)'
const NL_SWAP = new RegExp(
  `^(?:swap|обменяй|свапни) ${NL_AMOUNT} ${SYMBOL} (?:to|на) ${SYMBOL} (?:on|via|through|на|через) (?:coffer|кофер|коффер)$`
)
const JUPITER = new RegExp(
  '^jupiter swap ' + NL_AMOUNT + ' (sol|usdc) to (sol|usdc)$',
  'i'
)
const VIA_JUPITER = new RegExp(
  '^(?:swap|обменяй|свапни) ' +
    NL_AMOUNT +
    ' (sol|usdc) (?:to|на) (sol|usdc) (?:on|via|through|на|через) (?:jupiter|юпитер)$',
  'i'
)
const KAMINO = new RegExp(
  '^kamino (supply|borrow|repay|withdraw) ' + NL_AMOUNT + ' (sol|usdc)$',
  'i'
)
const VIA_KAMINO = new RegExp(
  '^(supply|borrow|repay|withdraw|внеси|займи|погаси|выведи) ' +
    NL_AMOUNT +
    ' (sol|usdc) (?:to|from|on|в|из|на) (?:kamino|камино)$',
  'i'
)
const POOL = '([1-9A-HJ-NP-Za-km-z]{32,44})'
const ADD_LP = new RegExp(
  '^coffer add ' + NL_AMOUNT + ' (sol|wsol|usdc) to ' + POOL + '$',
  'i'
)
const REMOVE_LP = new RegExp(
  '^coffer remove ' + NL_AMOUNT + ' (lp) from ' + POOL + '$',
  'i'
)
const CREATE = new RegExp(
  '^coffer create ' + NL_AMOUNT + ' sol ' + NL_AMOUNT + ' usdc$',
  'i'
)
const LP = new RegExp(
  '^uniswap lp ' + NL_AMOUNT + ' wavax ' + NL_AMOUNT + ' usdc$',
  'i'
)
const AAVE = new RegExp(`^aave (supply|withdraw) ${AMOUNT} (usdc)$`, 'i')
const TRANSFER = new RegExp(
  `^send ${AMOUNT} (avax|usdc) to (0x[0-9a-f]{40})$`,
  'i'
)

const isPositive = (amount: string) => /[1-9]/.test(amount)

const parseJupiter = (command: string): ActionIntent | null => {
  const [, amount, from, to] =
    JUPITER.exec(command) ?? VIA_JUPITER.exec(command) ?? []
  if (
    !amount ||
    !isPositive(amount) ||
    !from ||
    !to ||
    from.toUpperCase() === to.toUpperCase()
  )
    return null
  return {
    family: 'jupiter',
    op: 'swap',
    amount: amount.replace(',', '.'),
    tokenIn: from.toUpperCase(),
    tokenOut: to.toUpperCase(),
    slippageBps: SLIPPAGE_BPS,
  }
}

const lendingVerbs = {
  supply: 'supply',
  borrow: 'borrow',
  repay: 'repay',
  withdraw: 'withdraw',
  внеси: 'supply',
  займи: 'borrow',
  погаси: 'repay',
  выведи: 'withdraw',
} as const

const parseKamino = (command: string): ActionIntent | null => {
  const [, verb, amount, token] =
    KAMINO.exec(command) ?? VIA_KAMINO.exec(command) ?? []
  if (!verb || !amount || !isPositive(amount) || !token) return null
  const op = lendingVerbs[verb.toLowerCase() as keyof typeof lendingVerbs]
  return {
    family: 'kamino',
    op,
    amount: amount.replace(',', '.'),
    asset: token.toUpperCase() === 'SOL' ? 'SOL' : 'USDC',
  }
}

const parseLiquidity = (command: string): ActionIntent | null => {
  const [, sol, usdc] = CREATE.exec(command) ?? []
  if (sol && usdc && isPositive(sol) && isPositive(usdc))
    return {
      family: 'coffer',
      op: 'create',
      sol: sol.replace(',', '.'),
      usdc: usdc.replace(',', '.'),
    }
  const add = ADD_LP.exec(command)
  const [, amount, asset, pool] = add ?? REMOVE_LP.exec(command) ?? []
  if (
    !amount ||
    !asset ||
    !pool ||
    !isPositive(amount) ||
    !/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(pool)
  )
    return null
  return {
    family: 'coffer',
    op: add ? 'add' : 'remove',
    amount: amount.replace(',', '.'),
    asset: asset.toUpperCase(),
    pool,
  }
}

const parseUniswap = (command: string): ActionIntent | null => {
  const [, wavax, usdc] = LP.exec(command) ?? []
  if (!wavax || !usdc || !isPositive(wavax) || !isPositive(usdc)) return null
  return {
    family: 'avalanche',
    op: 'lp',
    wavax: wavax.replace(',', '.'),
    usdc: usdc.replace(',', '.'),
  }
}

const isEvmAddress = (value: string): value is EvmAddress =>
  /^0x[0-9a-f]{40}$/i.test(value)

const parseCoffer = (command: string): ActionIntent | null => {
  const [, rawAmount, tokenIn, tokenOut] =
    SWAP.exec(command) ?? NL_SWAP.exec(command.toLowerCase()) ?? []
  if (!rawAmount || !tokenIn || !tokenOut || !isPositive(rawAmount)) return null
  return {
    family: 'coffer',
    op: 'swap',
    amount: rawAmount.replace(',', '.'),
    tokenIn: tokenIn.toUpperCase(),
    tokenOut: tokenOut.toUpperCase(),
    slippageBps: SLIPPAGE_BPS,
  }
}

const parseAave = (command: string): ActionIntent | null => {
  const [, verb, amount] = AAVE.exec(command) ?? []
  if (!verb || !amount || !isPositive(amount)) return null
  return {
    family: 'avalanche',
    op: verb.toLowerCase() === 'supply' ? 'aaveSupply' : 'aaveWithdraw',
    amount,
    token: 'USDC',
  }
}

const parseTransfer = (command: string): ActionIntent | null => {
  const [, amount, token, to] = TRANSFER.exec(command) ?? []
  if (!amount || !token || !to || !isEvmAddress(to) || !isPositive(amount))
    return null
  return {
    family: 'avalanche',
    op: 'transfer',
    amount,
    token: token.toUpperCase() === 'AVAX' ? 'AVAX' : 'USDC',
    to,
  }
}

export const parseCommand = (
  message: string,
  family: ChatFamily
): ActionIntent | null => {
  const command = message.trim().replace(/\s+/g, ' ')
  if (family === 'coffer')
    return parseCoffer(command) ?? parseLiquidity(command)
  if (family === 'jupiter') return parseJupiter(command)
  if (family === 'kamino') return parseKamino(command)
  if (family === 'avalanche')
    return parseAave(command) ?? parseTransfer(command) ?? parseUniswap(command)
  return null
}
