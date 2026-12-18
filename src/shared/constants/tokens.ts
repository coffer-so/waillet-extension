import type { EvmAddress, TokenRef } from '@/shared/types/chain'

export const SolanaMints = {
  USDC: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
  wSOL: 'So11111111111111111111111111111111111111112',
} as const

export const AvalancheAddresses = {
  USDC: '0xB97EF9Ef8734C71904D8002F8b6Bc66Dd9c48a6E',
  USDT: '0x9702230A8Ea53601f5cD2dc00fDBc13d4dF4A8c7',
  'WETH.e': '0x49D5c2BdFfac6CE2BFdB6640F4F80f226bc10bAB',
  'BTC.b': '0x152b9d0FdC40C096757F570A51E494bd4b943E50',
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
    USDT: {
      chain: 'avalanche',
      id: AvalancheAddresses.USDT,
      symbol: 'USDT',
      decimals: 6,
    },
    'WETH.e': {
      chain: 'avalanche',
      id: AvalancheAddresses['WETH.e'],
      symbol: 'WETH.e',
      decimals: 18,
    },
    'BTC.b': {
      chain: 'avalanche',
      id: AvalancheAddresses['BTC.b'],
      symbol: 'BTC.b',
      decimals: 8,
    },
  },
} as const satisfies Record<string, Record<string, TokenRef>>

// Exact Avalanche C-Chain deployments. Never infer a bridged token from ETH or BTC.
export const AVALANCHE_SWAP_OUTPUTS = [
  'USDC',
  'USDT',
  'WETH.e',
  'BTC.b',
] as const
export type AvalancheSwapOutput = (typeof AVALANCHE_SWAP_OUTPUTS)[number]
export const AVALANCHE_POOL_FEES = [100, 500, 3000, 10000] as const
