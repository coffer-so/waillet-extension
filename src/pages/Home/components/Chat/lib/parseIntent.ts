import { parseSendText } from './sendText'

export { parseAaveIntent } from './aaveIntent'
export type { AaveIntent } from './aaveIntent'
export { parseSwapIntent } from './swapIntent'
export type { SwapIntent } from './swapIntent'

export type SendIntent = {
  kind: 'send'
  amount: string
  asset: string
  recipient: string
}

// Natural-language send directive; addresses come only from the user's text.
export const parseSendIntent = (text: string): SendIntent | null => {
  const parts = parseSendText(text)
  return parts ? { kind: 'send', ...parts } : null
}
