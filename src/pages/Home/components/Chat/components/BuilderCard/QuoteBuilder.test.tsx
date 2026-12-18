import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import { TokenDictionary } from '@/shared/constants/tokens'
import { parseWalletUiReply } from '@/shared/lib/walletUi'
import type { WalletUiBlockOf } from '@/shared/lib/walletUi'
import type { BalancesResult } from '@/shared/types/chain'
import { TEST_ADDRESSES } from '@/test-utils/fakes'

import { ChatActionsContext } from '../../context'
import { replyParts, resolveBuilderIntent } from '../../lib/blockParts'

import { BuilderCard } from './BuilderCard'

const session = '00000000-0000-4000-8000-000000000001'
const account = TEST_ADDRESSES.solana
const quote: WalletUiBlockOf<'quotes'> = {
  type: 'quotes',
  input: 'SOL',
  output: 'USDC',
  amount: '0.1',
  slippageBps: 50,
  routes: [
    { protocol: 'jupiter', expected: '5.45', minimum: '5.42275' },
    { protocol: 'coffer', expected: '5.4', minimum: '5.373' },
  ],
}
const balances: BalancesResult = {
  status: 'ok',
  balances: [
    { ...TokenDictionary.solana.SOL, raw: 1_010_000_000n },
    { ...TokenDictionary.solana.USDC, raw: 8_000_000n },
  ],
}
const turn = (
  message: string | null,
  block: WalletUiBlockOf<'quotes'> | WalletUiBlockOf<'builder'> = quote,
  wallet: BalancesResult | null = balances
) => {
  const reply = parseWalletUiReply(
    {
      answer: 'Swap 999 SOL to USDC on Coffer',
      session,
      action: null,
      suggestions: [],
      plan: null,
      ui: {
        version: 1,
        id: session,
        account,
        chain: 'solana',
        issuedAt: 1,
        blocks: [{ type: 'text', source: 'answer' }, block],
      },
    },
    { session, chain: 'solana', account, kind: 'message' }
  )
  return {
    reply,
    message,
    balances: wallet,
    addresses: TEST_ADDRESSES,
    nextId: () => 'test',
    receivedAt: 1,
  }
}

const display = (input: ReturnType<typeof turn>) => {
  const result = replyParts(input)
  const actions = {
    openBuilder: vi.fn(),
    reviewTransaction: vi.fn(),
    prefill: vi.fn(),
  }
  render(
    <ChatActionsContext value={actions}>
      {result.parts.map((part) =>
        part.type === 'data-builder' ? (
          <BuilderCard key={part.id} {...part.data} />
        ) : null
      )}
    </ChatActionsContext>
  )
  expect(result.transactions).toEqual([])
  expect(actions.openBuilder).not.toHaveBeenCalled()
  expect(actions.reviewTransaction).not.toHaveBeenCalled()
  expect(screen.queryByRole('link')).toBeNull()
  return { ...result, ...actions }
}

describe('one-message Solana swap', () => {
  it('uses the exact local command for each route, independently of model text', async () => {
    const result = display(turn('хочу свапнуть 0,10 сол на usdc'))
    expect(result.builders.map((record) => record.intent?.family)).toEqual([
      'jupiter',
      'coffer',
    ])
    expect(screen.queryByRole('textbox')).toBeNull()
    const coffer = result.builders[1]!
    expect(resolveBuilderIntent(coffer)).toEqual({
      family: 'coffer',
      op: 'swap',
      amount: '0.1',
      tokenIn: 'SOL',
      tokenOut: 'USDC',
      slippageBps: 50,
    })
    expect(resolveBuilderIntent(coffer, '500')).toBeNull()
    expect(screen.getByText('0.1 SOL → ≈5.4 USDC')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Review Coffer' }))
    expect(result.openBuilder).toHaveBeenCalledExactlyOnceWith(coffer.cardId)
    expect(result.reviewTransaction).not.toHaveBeenCalled()
  })

  it.each([
    ['please swap 1 SOL to USDC', 'SOL', 'USDC', '1'],
    ['cambia 1 SOL por USDC', 'SOL', 'USDC', '1'],
    ['échange 1 USDC contre SOL', 'USDC', 'SOL', '1'],
    ['tausche 1 SOL gegen USDC', 'SOL', 'USDC', '1'],
    ['troque 1 USDC por SOL', 'USDC', 'SOL', '1'],
  ] as const)(
    'independently binds both sides and exact amounts in %s',
    (message, input, output, amount) => {
      const result = replyParts(
        turn(message, { ...quote, input, output, amount, routes: [] })
      )
      expect(result.builders[0]?.intent).toMatchObject({
        tokenIn: input,
        tokenOut: output,
        amount,
      })
    }
  )

  it.each([
    ['swap 0.1 SOL to USDC via Jupiter', 'jupiter'],
    ['Coffer swap 0.1 SOL to USDC', 'coffer'],
    ['обменяй 0,1 SOL на USDC через кофер', 'coffer'],
  ])('binds venue in %s', (message, family) => {
    const result = replyParts(turn(message))
    expect(result.builders).toHaveLength(1)
    expect(result.builders[0]?.intent?.family).toBe(family)
  })

  it.each([
    'swap 0.1 SOL→USDC',
    'swap 0.1 SOL->USDC',
    'свапни 0,1 SOL на USDC?',
  ])('offers a local review for %s', (message) => {
    const result = display(turn(message))
    expect(screen.getByRole('button', { name: 'Review Coffer' })).toBeEnabled()
    expect(result.builders[0]?.intent).toMatchObject({
      tokenIn: 'SOL',
      tokenOut: 'USDC',
      amount: '0.1',
    })
  })

  it('offers fresh local checks even when pricing is down', async () => {
    const result = display(
      turn('swap 0.1 SOL -> USDC', { ...quote, routes: [] })
    )
    expect(screen.getByRole('button', { name: 'Recheck Coffer' })).toBeEnabled()
    await userEvent.click(
      screen.getByRole('button', { name: 'Recheck Jupiter' })
    )
    expect(result.openBuilder).toHaveBeenCalledExactlyOnceWith(
      result.builders[1]?.cardId
    )
  })

  it.each([
    'quote 0.1 SOL→USDC?',
    'swap 0.1 SOL→USDC→SOL',
    'swap?',
    'can you explain how to swap 0.1 SOL to USDC?',
    'можешь объяснить как свапнуть 0.1 SOL на USDC?',
    'no cambies 0.1 SOL por USDC',
    'can you swap 25% of my available SOL to USDC and send it?',
    'я хочу свапнуть 25% его баланса SOL на USDC',
    'quote 0.1 SOL to USDC',
    null,
    'how to swap 0.1 SOL to USDC?',
    'do not swap 0.1 SOL to USDC',
    'swap 2 SOL to USDC',
    'swap 0.1 USDC to SOL',
    'swap 0.1 SOL to USDC and send it',
    'swap 0.1 ETH to USDC',
    'swap 0.1 SOL to USDC on Raydium',
    'swap 0 SOL to USDC',
    'swap 101% SOL to USDC',
    'swap 0.1 SOL to USDC with 10% slippage',
    'Jupiter swap 0.1 SOL to USDC on Coffer',
  ])('keeps %s read-only', (message) => {
    const result = replyParts(turn(message))
    expect(result.builders).toEqual([])
    expect(result.parts.map((part) => part.type)).toEqual(['data-quotes'])
  })

  it.each(['1,000', '1,001', '2,300', '001,000', '1,000,000'])(
    'rejects ambiguous grouping in %s USDC on both response paths',
    (value) => {
      const message = 'Jupiter swap ' + value + ' USDC to SOL'
      const block = {
        ...quote,
        input: 'USDC',
        output: 'SOL',
        amount: value.replace(',', '.'),
        routes: [],
      } as const
      if (value.split(',').length === 2)
        expect(
          replyParts(turn(message, { ...block, routes: [] })).builders
        ).toEqual([])
      expect(
        replyParts(
          turn(message, {
            type: 'builder',
            family: 'jupiter',
            operation: 'swap',
            control: 'open',
          })
        ).builders
      ).toEqual([])
    }
  )

  it('forbids wrong accounts, wrong networks, duplicate venues and invalid precision', () => {
    const input = turn('swap 0.1 SOL to USDC')
    for (const change of [
      { account: 'unknown' },
      { chain: 'avalanche' as const },
    ]) {
      const reply = { ...input.reply, ui: { ...input.reply.ui, ...change } }
      expect(replyParts({ ...input, reply }).builders).toEqual([])
    }
    for (const block of [
      { ...quote, amount: '0.1000000000' },
      { ...quote, routes: [quote.routes[0]!, quote.routes[0]!] },
    ])
      expect(replyParts(turn(input.message, block)).builders).toEqual([])
    expect(() =>
      turn(input.message, { ...quote, slippageBps: 100 as 50 })
    ).toThrow()
  })

  it.each([
    ['swap SOL to USDC', '0.1'],
    ['swap', '0.1'],
    ['swap 25% of my SOL to USDC', '0.25'],
    ['can you swap 25% of my available SOL to USDC?', '0.25'],
    ['я хочу свапнуть 25% моего баланса SOL на USDC', '0.25'],
    ['обменяй весь баланс SOL на USDC', '1'],
    ['свапни половину SOL на USDC', '0.5'],
    ['я хочу свопнуть 12,5% соланы на юсдси', '0.125'],
    ['convert all my SOL into USDC', '1'],
  ])(
    'caps the suggested size locally after reserving gas for %s',
    (message, expected) => {
      const result = display(turn(message, { ...quote, amount: '9999' }))
      expect(
        screen.getByRole('textbox', { name: 'Jupiter amount in SOL' })
      ).toHaveValue(expected)
      expect(resolveBuilderIntent(result.builders[0]!)).toBeNull()
    }
  )

  it('requires manual entry for a share without verified funds', () => {
    display(turn('swap 50% SOL to USDC', quote, null))
    expect(
      screen.getByRole('textbox', { name: 'Coffer amount in SOL' })
    ).toHaveValue('')
    expect(screen.getByRole('button', { name: 'Review Coffer' })).toBeDisabled()
  })

  it('prefills a suggested size when the wallet has no cache, without turning it into an intent', () => {
    const result = display(turn('swap SOL to USDC', quote, null))
    expect(
      screen.getByRole('textbox', { name: 'Coffer amount in SOL' })
    ).toHaveValue('0.1')
    expect(resolveBuilderIntent(result.builders[0]!)).toBeNull()
  })

  it('requires a valid explicit decimal in a blank reverse swap and uses only that value', async () => {
    const result = display(
      turn('swap USDC for SOL', {
        type: 'builder',
        family: 'jupiter',
        operation: 'swap',
        control: 'open',
      })
    )
    const record = result.builders[0]!
    const field = screen.getByRole('textbox', {
      name: 'Jupiter amount in USDC',
    })
    const button = screen.getByRole('button', { name: 'Review transaction' })
    expect(button).toBeDisabled()
    for (const amount of [
      '0',
      '0.0000001',
      '-1',
      '1e9',
      '18446744073709.551616',
    ])
      expect(resolveBuilderIntent(record, amount)).toBeNull()
    await userEvent.type(field, '0.0000001')
    expect(button).toBeDisabled()
    await userEvent.clear(field)
    await userEvent.type(field, '2,75')
    await userEvent.click(button)
    expect(result.openBuilder).toHaveBeenCalledExactlyOnceWith(
      record.cardId,
      '2.75'
    )
    expect(resolveBuilderIntent(record, '2.75')).toMatchObject({
      amount: '2.75',
      tokenIn: 'USDC',
      tokenOut: 'SOL',
      slippageBps: 50,
    })
    expect(result.reviewTransaction).not.toHaveBeenCalled()
  })
})
