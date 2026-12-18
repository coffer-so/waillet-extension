import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import type { BuilderFamily } from '@/shared/lib/walletUi'
import type { ChainId } from '@/shared/types/chain'
import { TEST_ADDRESSES } from '@/test-utils/fakes'

import { ChatActionsContext } from '../../context'
import { replyParts } from '../../lib/blockParts'

import { BuilderCard } from './BuilderCard'

const partsFor = (
  family: BuilderFamily,
  operation: string,
  chain: ChainId = 'solana',
  message: string | null = 'Kamino supply 123 USDC'
) =>
  replyParts({
    reply: {
      answer: 'https://example.invalid/injected',
      action: family === 'send' ? null : family,
      session: 'session-1',
      plan: null,
      suggestions: [],
      ui: {
        version: 1,
        id: '00000000-0000-4000-8000-000000000000',
        chain,
        account: TEST_ADDRESSES[chain],
        issuedAt: 0,
        blocks: [
          { type: 'text', source: 'answer' },
          { type: 'builder', family, operation, control: 'open' },
        ],
      },
    },
    addresses: TEST_ADDRESSES,
    message,
    receivedAt: 0,
    nextId: () => 'one',
  })

describe('external protocol actions', () => {
  it.each([
    [
      'kamino',
      'supply',
      'Open Kamino',
      'https://kamino.com/earn/lend?tab=lend',
    ],
    ['kamino', 'borrow', 'Open Kamino', 'https://kamino.com/borrow'],
    ['jupiter', 'swap', 'Open Jupiter', 'https://jup.ag/swap'],
  ] as const)(
    'opens only the local destination for %s %s',
    async (family, operation, label, href) => {
      const result = partsFor(
        family,
        operation,
        'solana',
        family + ' ' + operation
      )
      expect(result.builders).toEqual([])
      expect(result.transactions).toEqual([])
      const part = result.parts[0]
      if (part?.type !== 'data-builder')
        throw new Error('Missing external action')
      const actions = {
        openBuilder: vi.fn(),
        reviewTransaction: vi.fn(),
        prefill: vi.fn(),
      }
      render(
        <ChatActionsContext value={actions}>
          <BuilderCard {...part.data} />
        </ChatActionsContext>
      )
      const link = screen.getByRole('link', { name: label })
      expect(link).toHaveAttribute('href', href)
      expect(link).toHaveAttribute('rel', 'noopener noreferrer')
      expect(link).toHaveAttribute('target', '_blank')
      expect(link).toHaveAttribute('referrerpolicy', 'no-referrer')
      link.addEventListener('click', (event) => event.preventDefault(), {
        once: true,
      })
      await userEvent.click(link)
      expect(actions.openBuilder).not.toHaveBeenCalled()
      expect(actions.reviewTransaction).not.toHaveBeenCalled()
      expect(actions.prefill).not.toHaveBeenCalled()
    }
  )

  it('omits unsupported, cross-chain and unsolicited forms', () => {
    for (const result of [
      partsFor('coffer', 'create'),
      partsFor('kamino', 'https://example.invalid'),
      partsFor('kamino', 'supply', 'avalanche'),
      partsFor('jupiter', 'swap', 'solana', null),
      partsFor('avalanche', 'lp', 'avalanche'),
      partsFor('kamino', 'repay', 'solana', 'kamino borrow 1 SOL'),
      partsFor('kamino', 'borrow', 'solana', 'kamino borrow 1 SOL?'),
      partsFor('jupiter', 'swap', 'solana', 'swap 1 SOL to USDC on Coffer'),
    ])
      expect(result).toEqual({ parts: [], builders: [], transactions: [] })
  })

  it.each([
    ['kamino', 'supply', 'Kamino supply 1 USDC'],
    ['kamino', 'borrow', 'Kamino borrow 1 SOL'],
    ['jupiter', 'swap', 'Jupiter swap 1 SOL to USDC'],
    [
      'coffer',
      'add',
      'Coffer add 1 USDC to 6NjpZAqu5BHnNf9xMKgesVS6WBGE4ZLT8DvrdsGCjLg5',
    ],
  ] as const)(
    'uses the wallet for a complete %s %s command',
    async (family, operation, command) => {
      const result = partsFor(family, operation, 'solana', command)
      const part = result.parts[0]
      if (part?.type !== 'data-builder') throw new Error('Missing local action')
      const actions = {
        openBuilder: vi.fn(),
        reviewTransaction: vi.fn(),
        prefill: vi.fn(),
      }
      render(
        <ChatActionsContext value={actions}>
          <BuilderCard {...part.data} />
        </ChatActionsContext>
      )
      expect(screen.queryByRole('link')).toBeNull()
      await userEvent.click(
        screen.getByRole('button', { name: 'Review transaction' })
      )
      expect(actions.openBuilder).toHaveBeenCalledWith(
        result.builders[0]?.cardId
      )
      expect(result.builders[0]?.intent).toMatchObject({
        family,
        op: operation,
        amount: '1',
      })
    }
  )

  it('keeps local Coffer swaps and send forms in the wallet', () => {
    const coffer = partsFor(
      'coffer',
      'swap',
      'solana',
      'Coffer swap 1 SOL to USDC'
    )
    expect(coffer.builders[0]?.intent).toMatchObject({
      family: 'coffer',
      op: 'swap',
    })
    expect(partsFor('send', 'send', 'solana', 'send').builders).toHaveLength(1)
  })
})
