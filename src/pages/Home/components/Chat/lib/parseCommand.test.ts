import { parseCommand } from './parseCommand'

const recipient = '0x9858EfFD232B4033E47d90003D41EC34EcaEda94'

describe('parseCommand', () => {
  it('parses a Coffer swap', () => {
    expect(parseCommand('coffer swap 0.1 SOL to USDC', 'coffer')).toEqual({
      family: 'coffer',
      op: 'swap',
      amount: '0.1',
      tokenIn: 'SOL',
      tokenOut: 'USDC',
      slippageBps: 50,
    })
  })

  it('ignores case and extra spaces', () => {
    expect(parseCommand('  Coffer  SWAP 2 sol TO usdc ', 'coffer')).toEqual({
      family: 'coffer',
      op: 'swap',
      amount: '2',
      tokenIn: 'SOL',
      tokenOut: 'USDC',
      slippageBps: 50,
    })
  })

  it('parses Aave supply and withdraw of USDC', () => {
    expect(parseCommand('aave supply 20 USDC', 'avalanche')).toEqual({
      family: 'avalanche',
      op: 'aaveSupply',
      amount: '20',
      token: 'USDC',
    })
    expect(parseCommand('AAVE withdraw 5 usdc', 'avalanche')).toEqual({
      family: 'avalanche',
      op: 'aaveWithdraw',
      amount: '5',
      token: 'USDC',
    })
  })

  it('parses an Avalanche transfer', () => {
    expect(parseCommand(`send 1 AVAX to ${recipient}`, 'avalanche')).toEqual({
      family: 'avalanche',
      op: 'transfer',
      amount: '1',
      token: 'AVAX',
      to: recipient,
    })
    expect(
      parseCommand(`Send 2.5 usdc to ${recipient}`, 'avalanche')
    ).toMatchObject({ op: 'transfer', amount: '2.5', token: 'USDC' })
  })

  it.each([
    ['jupiter swap 1 SOL to SOL', 'jupiter'],
    ['kamino supply 1 USDC and borrow 10 SOL', 'kamino'],
    ['aave supply max USDC', 'avalanche'],
    ['aave supply 20 USDT', 'avalanche'],
    ['aave supply 0 USDC', 'avalanche'],
    ['aave supply 0.000 USDC', 'avalanche'],
    ['aave supply -1 USDC', 'avalanche'],
    ['aave supply 1e3 USDC', 'avalanche'],
    ['coffer swap 0.1 SOL to USDC', 'avalanche'],
    ['aave supply 20 USDC', 'coffer'],
    ['send 1 AVAX to 0x1234', 'avalanche'],
    ['send 1 SOL to 0x9858EfFD232B4033E47d90003D41EC34EcaEda94', 'avalanche'],
    ['please aave supply 20 USDC', 'avalanche'],
  ] as const)('returns null for %s (%s)', (message, family) => {
    expect(parseCommand(message, family)).toBeNull()
  })
  it.each([
    'swap 0.1 SOL to USDC on Coffer',
    'обменяй 0,1 SOL на USDC на Coffer',
    'свапни 0.1 SOL на USDC через кофер',
    'Coffer swap 0.1 SOL to USDC',
    '  ОБМЕНЯЙ  0,1 sol на usdc на КОФЕР ',
  ])('parses natural-language Coffer swap %s', (message) => {
    expect(parseCommand(message, 'coffer')).toEqual({
      family: 'coffer',
      op: 'swap',
      amount: '0.1',
      tokenIn: 'SOL',
      tokenOut: 'USDC',
      slippageBps: 50,
    })
  })

  it('parses the reverse natural-language swap', () => {
    expect(parseCommand('swap 2,5 USDC to SOL via coffer', 'coffer')).toEqual({
      family: 'coffer',
      op: 'swap',
      amount: '2.5',
      tokenIn: 'USDC',
      tokenOut: 'SOL',
      slippageBps: 50,
    })
  })

  it.each([
    'swap 0.1 SOL to USDC',
    'swap 0.1 SOL to USDC on Jupiter',
    'please swap 0.1 SOL to USDC on Coffer',
    'swap 0.1 SOL to USDC on Coffer now',
    'swap 0 SOL to USDC on Coffer',
    'swap 0,1,2 SOL to USDC on Coffer',
    'swap all SOL to USDC on Coffer',
    'обменяй 0,1 SOL в USDC на Coffer',
    'coffer swap 0,1 SOL to USDC',
    'swap 0.1 SOL to USDC on Coffer.',
  ])('rejects partial Coffer swap %s', (message) => {
    expect(parseCommand(message, 'coffer')).toBeNull()
  })

  it('does not parse natural-language swap outside Coffer chat', () => {
    expect(
      parseCommand('swap 0.1 SOL to USDC on Coffer', 'avalanche')
    ).toBeNull()
  })

  it.each([
    ['jupiter swap 1 SOL to USDC', 'jupiter', 'swap'],
    ['обменяй 0,1 SOL на USDC через юпитер', 'jupiter', 'swap'],
    ['kamino supply 1 USDC', 'kamino', 'supply'],
    ['займи 1 USDC в Kamino', 'kamino', 'borrow'],
    ['погаси 5 USDC в Камино', 'kamino', 'repay'],
    ['withdraw 0.1 SOL from Kamino', 'kamino', 'withdraw'],
    ['Coffer create 1 SOL 50 USDC', 'coffer', 'create'],
    ['Uniswap lp 0.25 WAVAX 5 USDC', 'avalanche', 'lp'],
  ] as const)('binds only the complete command %s', (message, family, op) => {
    expect(parseCommand(message, family)).toMatchObject({ family, op })
    expect(parseCommand(message + ' now', family)).toBeNull()
    expect(parseCommand(message + '?', family)).toBeNull()
  })

  it('preserves LP address case, avoids changing asset or direction', () => {
    const pool = '6NjpZAqu5BHnNf9xMKgesVS6WBGE4ZLT8DvrdsGCjLg5'
    expect(parseCommand('Coffer add 1.5 USDC to ' + pool, 'coffer')).toEqual({
      family: 'coffer',
      op: 'add',
      pool,
      amount: '1.5',
      asset: 'USDC',
    })
    expect(
      parseCommand('Coffer remove 1 LP from ' + pool, 'coffer')
    ).toMatchObject({ pool, op: 'remove' })
    expect(
      parseCommand('Coffer remove 5 USDC from ' + pool, 'coffer')
    ).toBeNull()
    expect(
      parseCommand(
        'Coffer remove 1 LP from ' + pool.replace('6', '0'),
        'coffer'
      )
    ).toBeNull()
  })
})
