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
    ['jupiter swap 1 SOL to USDC', 'jupiter'],
    ['kamino supply 1 USDC', 'kamino'],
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
})
