import type { EvmAddress, TokenRef } from '@/shared/types/chain'

export const SolanaMints = {
  USDC: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
  wSOL: 'So11111111111111111111111111111111111111112',
} as const

export const AvalancheAddresses = {
  USDC: '0xB97EF9Ef8734C71904D8002F8b6Bc66Dd9c48a6E',
  WAVAX: '0xB31f66AA3C1e785363F0875A1B74E27b85FD66c7',
  aavePool: '0x794a61358D6845594F94dc1DB02A252b5b4814aD',
  swapRouter: '0xbb00FF08d01D300023C629E8fFfFcb65A5a578cE',
} as const satisfies Record<string, EvmAddress>

export const TokenDictionary = {
  solana: {
    SOL: { chain: 'solana', id: 'native', symbol: 'SOL', decimals: 9 },
    USDC: {
      chain: 'solana',
      id: SolanaMints.USDC,
      symbol: 'USDC',
      decimals: 6,
    },
  },
  avalanche: {
    AVAX: { chain: 'avalanche', id: 'native', symbol: 'AVAX', decimals: 18 },
    USDC: {
      chain: 'avalanche',
      id: AvalancheAddresses.USDC,
      symbol: 'USDC',
      decimals: 6,
    },
    WAVAX: {
      chain: 'avalanche',
      id: AvalancheAddresses.WAVAX,
      symbol: 'WAVAX',
      decimals: 18,
    },
  },
} as const satisfies Record<string, Record<string, TokenRef>>
