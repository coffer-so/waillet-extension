import type { BuilderFamily } from '@/shared/lib/walletUi'

// These destinations never receive user, wallet or server-provided parameters.
export const externalBuilder = (family: BuilderFamily, operation: string) => {
  if (family === 'kamino' && operation === 'supply')
    return {
      href: 'https://kamino.com/earn/lend?tab=lend',
      label: 'Open Kamino',
      hint: 'Choose a lending market and confirm your deposit on kamino.com.',
    }
  if (family === 'kamino' && operation === 'borrow')
    return {
      href: 'https://kamino.com/borrow',
      label: 'Open Kamino',
      hint: 'Choose a market, check liquidation risk and confirm on kamino.com.',
    }
  if (family === 'jupiter' && operation === 'swap')
    return {
      href: 'https://jup.ag/swap',
      label: 'Open Jupiter',
      hint: 'Choose the tokens, review the quote and confirm on jup.ag.',
    }
  return null
}
