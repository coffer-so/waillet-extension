import { TEST_ADDRESSES } from '@/test-utils/fakes'

import { mockAgentAdapter } from '../../instances/mockAgentAdapter'

import { sendChatMessage } from './sendChatMessage'

import {
  ChatErrorDictionary,
  createChatMessage,
  SensitiveMessageError,
  validateChatMessage,
} from './index'

const blocked = [
  'abandon ability able about above absent',
  'Coffer? (ABANDON),ability/able\u2003about—above_absent!',
  'ａｂａｎｄｏｎ ability a\u0301ble abóut abOve absent',
  '1. abandon 2. ability 3. able 4. about 5. above 6. absent',
  'abandon '.repeat(6),
  'abandon ability able xyz about above absent xyz '.repeat(2),
  'abandon xyz '.repeat(12),
  'abandon ability x able about x above absent x absorb abstract x absurd abuse x access accident',
  'abandon abili\u200bty able',
  '0x' + 'a'.repeat(64),
  'Z'.repeat(88),
  'ｆ'.repeat(64),
  '[' + Array(32).fill('37').join(',') + ']',
  'PRIVATE KEY',
  'private_key: fixture',
  'My secret key = fixture',
  'Приватный ключ: fixture',
  'сид-фраза: fixture',
  'Authorization: Bearer fixture',
  'sk-proj-fixture',
  'github_pat_fixture',
  'eyJabcdefgh.foo.fixture',
  'crsr_fixture',
  'A+/'.repeat(14) + 'A=',
]

const allowed = [
  'abandon ability able about above',
  'abandon ability able xyz about above absent',
  'abandon xyz '.repeat(11),
  'abandoned above123 '.repeat(12),
  'Can you tell me what happens to my balance if I remove all of my tokens from a pool?',
  'Never share your seed phrase. Your wallet signs transactions locally.',
  'What is the difference between a private key and a seed phrase?',
  'Покажи пул в Коффере с наивысшим APY',
  'A pool holds tokens that traders can swap. Liquidity providers receive a share of swap fees.',
  'Send 1.25 USDC to ' + TEST_ADDRESSES.avalanche,
  'send 0.1 SOL to ' + TEST_ADDRESSES.solana,
  'Jupiter swap 0.1 SOL to USDC',
  'Kamino supply 10 USDC',
]

it('preserves normal questions and public address case', () => {
  for (const text of allowed)
    expect(validateChatMessage(text)).toBe(text.trim())
})

it('rejects credentials without opening a session, calling HTTP or echoing any input', async () => {
  const mock = mockAgentAdapter(() => ({ status: 500 }))
  const agent = {
    ensureSession: vi.fn(async () => 'session'),
    setSession: vi.fn(),
    reloadLogin: vi.fn(async () => 'refreshed'),
  }
  try {
    for (const message of blocked) {
      const params = {
        chain: 'solana' as const,
        message,
        account: TEST_ADDRESSES.solana,
      }
      await expect(sendChatMessage(agent, params)).rejects.toBeInstanceOf(
        SensitiveMessageError
      )
      await expect(
        createChatMessage({ ...params, session: 'session' })
      ).rejects.toMatchObject({
        name: 'SensitiveMessageError',
        message: ChatErrorDictionary.sensitive,
      })
    }
    expect(agent.ensureSession).not.toHaveBeenCalled()
    expect(agent.setSession).not.toHaveBeenCalled()
    expect(mock.calls).toHaveLength(0)
  } finally {
    mock.restore()
  }
})
