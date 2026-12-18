import type {
  ChallengeReply,
  ChatReply,
  LoginReply,
  ResetReply,
  WalletReply,
} from '@/shared/types/agent'
import type {
  BalancesResult,
  ChainId,
  DerivedKeys,
  EvmAddress,
} from '@/shared/types/chain'
import type {
  ChainAdapter,
  ExecuteResult,
  Review,
  SignRequest,
} from '@/shared/types/review'

const fromHex = (hex: string) =>
  Uint8Array.from(hex.match(/.{2}/g) ?? [], (byte) => parseInt(byte, 16))

export const TEST_MNEMONIC =
  'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about'

export const TEST_ADDRESSES = {
  solana: 'HAgk14JpMQLgt6rVgv7cBQFJWFto5Dqxi472uT3DKpqk',
  avalanche: '0x9858EfFD232B4033E47d90003D41EC34EcaEda94' as EvmAddress,
} as const

export const createFakeKeys = (): DerivedKeys => ({
  solana: {
    address: TEST_ADDRESSES.solana,
    secretKey: fromHex(
      '37df573b3ac4ad5b522e064e25b63ea16bcbe79d449e81a0268d1047948bb445f036276246a75b9de3349ed42b15e232f6518fc20f5fcd4f1d64e81f9bd258f7'
    ),
  },
  avalanche: {
    address: TEST_ADDRESSES.avalanche,
    privateKey: fromHex(
      '1ab42cc412b618bdea3a599e3c9bae199ebf030895b039e9db1e30dafb12b727'
    ),
  },
})

export const fakeKeys: DerivedKeys = createFakeKeys()

const usdc = {
  solana: {
    chain: 'solana',
    id: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
    symbol: 'USDC',
    decimals: 6,
  },
  avalanche: {
    chain: 'avalanche',
    id: '0xB97EF9Ef8734C71904D8002F8b6Bc66Dd9c48a6E',
    symbol: 'USDC',
    decimals: 6,
  },
} as const

const native = {
  solana: { chain: 'solana', id: 'native', symbol: 'SOL', decimals: 9 },
  avalanche: { chain: 'avalanche', id: 'native', symbol: 'AVAX', decimals: 18 },
} as const

export const fakeBalances = (chain: ChainId): BalancesResult => ({
  status: 'ok',
  balances: [
    {
      ...native[chain],
      raw: chain === 'solana' ? 1_500_000_000n : 2_000_000_000_000_000_000n,
    },
    { ...usdc[chain], raw: 42_000_000n },
  ],
})

export const fakeReview = (request: SignRequest, chain: ChainId): Review => ({
  request,
  status: 'ok',
  effects: [{ type: 'balance', token: usdc[chain], delta: -1_000_000n }],
  warnings: [],
  fee: {
    ...native[chain],
    raw: chain === 'solana' ? 5_000n : 21_000_000_000_000n,
  },
  counterparty: request.source.type === 'dapp' ? request.source.origin : null,
  undeterminedReason: null,
  reviewedAt: Date.now(),
})

export const fakeSolanaRequest: SignRequest = {
  kind: 'solana.transaction',
  source: { type: 'agent', chatSession: 'fake-session' },
  transaction: 'AQ==',
  submit: true,
}

export const fakeEvmRequest: SignRequest = {
  kind: 'evm.transaction',
  source: { type: 'agent', chatSession: 'fake-session' },
  transaction: { to: '0xB97EF9Ef8734C71904D8002F8b6Bc66Dd9c48a6E', data: '0x' },
}

export const createFakeAdapter = (
  chain: ChainId,
  overrides: Partial<ChainAdapter> = {}
): ChainAdapter => ({
  chain,
  getBalances: async () => fakeBalances(chain),
  buildAction: async () => [
    chain === 'solana' ? fakeSolanaRequest : fakeEvmRequest,
  ],
  review: async (request) => fakeReview(request, chain),
  execute: async (): Promise<ExecuteResult> =>
    chain === 'solana'
      ? { kind: 'solana.submitted', signature: 'fakeSig' }
      : { kind: 'evm.submitted', hash: '0xfake' },
  confirm: async () => 'confirmed',
  ...overrides,
})

export type FakeSession = {
  get(): Promise<number[] | null>
  set(key: number[]): Promise<void>
  touch(): Promise<void>
  clear(): Promise<void>
  key: number[] | null
}

export const createFakeSession = (
  initial: number[] | null = null
): FakeSession => {
  const state: FakeSession = {
    key: initial,
    get: async () => state.key,
    set: async (key) => {
      state.key = key
    },
    touch: async () => {},
    clear: async () => {
      state.key = null
    },
  }
  return state
}

export type AgentApi = {
  getChallenge(body: {
    address: string
    device: string
  }): Promise<ChallengeReply>
  createLogin(body: {
    address: string
    device: string
    nonce: string
    signature: string
  }): Promise<LoginReply>
  getWallet(): Promise<WalletReply>
  createChatMessage(body: {
    session: string
    message: string
    chain: ChainId
    evm_address?: EvmAddress
  }): Promise<ChatReply>
  createReset(): Promise<ResetReply>
}

export const createFakeAgentApi = (
  overrides: Partial<AgentApi> = {}
): AgentApi => ({
  getChallenge: async () => ({ nonce: '0123456789abcdef0123456789abcdef' }),
  createLogin: async () => ({
    token: 'fake-token',
    session: 'fake-session',
    history: [],
  }),
  getWallet: async () => ({
    network: 'mainnet',
    address: TEST_ADDRESSES.solana,
    assets: [],
  }),
  createChatMessage: async (body) => ({
    session: body.session,
    answer: `echo: ${body.message}`,
    plan: null,
    action: null,
    suggestions: [],
    ui: {
      version: 1,
      id: '00000000-0000-4000-8000-000000000000',
      chain: body.chain,
      account: TEST_ADDRESSES[body.chain],
      issuedAt: 0,
      blocks: [{ type: 'text', source: 'answer' }],
    },
  }),
  createReset: async () => ({ session: 'fake-session-2' }),
  ...overrides,
})
