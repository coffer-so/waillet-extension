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
const AAVE = new RegExp(`^aave (supply|withdraw) ${AMOUNT} (usdc)$`, 'i')
const TRANSFER = new RegExp(
  `^send ${AMOUNT} (avax|usdc) to (0x[0-9a-f]{40})$`,
  'i'
)

const isPositive = (amount: string) => /[1-9]/.test(amount)

const isEvmAddress = (value: string): value is EvmAddress =>
  /^0x[0-9a-f]{40}$/i.test(value)

const parseCoffer = (command: string): ActionIntent | null => {
  const [, rawAmount, tokenIn, tokenOut] =
    SWAP.exec(command) ?? NL_SWAP.exec(command.toLowerCase()) ?? []
  if (!rawAmount || !tokenIn || !tokenOut || !isPositive(rawAmount))
    return null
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
  if (family === 'coffer') return parseCoffer(command)
  if (family === 'avalanche')
    return parseAave(command) ?? parseTransfer(command)
  return null
}
