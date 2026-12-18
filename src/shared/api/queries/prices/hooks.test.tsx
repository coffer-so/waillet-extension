import type { ReactNode } from 'react'

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderHook, waitFor } from '@testing-library/react'

import { AvalancheAddresses, SolanaMints } from '@/shared/constants/tokens'
import type { TokenRef } from '@/shared/types/chain'

import { PRICES_REFETCH_MS } from './constants'
import { usePricesQuery } from './hooks'

import { priceKey } from './index'

const solanaTokens: Pick<TokenRef, 'chain' | 'id'>[] = [
  { chain: 'solana', id: 'native' },
  { chain: 'solana', id: SolanaMints.USDC },
]

const avalancheTokens: Pick<TokenRef, 'chain' | 'id'>[] = [
  { chain: 'avalanche', id: 'native' },
  { chain: 'avalanche', id: AvalancheAddresses.USDC },
  { chain: 'avalanche', id: AvalancheAddresses.WAVAX },
  { chain: 'avalanche', id: '0x0000000000000000000000000000000000000001' },
]

const quotes = {
  SOL: { usd: 150, change24h: 2.5 },
  USDC: { usd: 1, change24h: 0.01 },
  AVAX: { usd: 20, change24h: -3 },
}

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  })

const fetchMock = vi.fn<typeof fetch>()

const urlOf = (input: Parameters<typeof fetch>[0]) =>
  typeof input === 'string' ? input : input.toString()

const renderPrices = (tokens: Pick<TokenRef, 'chain' | 'id'>[]) => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  const wrapper = (props: { children: ReactNode }) => {
    const { children } = props
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>
  }
  return { ...renderHook(() => usePricesQuery(tokens), { wrapper }), client }
}

describe('usePricesQuery', () => {
  beforeEach(() => {
    fetchMock.mockReset()
    vi.stubGlobal('fetch', fetchMock)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('never sends the watched token list or credentials', async () => {
    fetchMock.mockResolvedValue(jsonResponse(quotes))
    const { result } = renderPrices(solanaTokens)

    await waitFor(() => expect(result.current.data).not.toBeNull())

    expect(fetchMock).toHaveBeenCalledOnce()
    const url = new URL(urlOf(fetchMock.mock.calls[0]![0]))
    expect(url.href).toBe('https://waillet-be.coffer.so/v1/prices')
    expect(fetchMock.mock.calls[0]![1]).toMatchObject({
      credentials: 'omit',
      redirect: 'error',
      referrerPolicy: 'no-referrer',
    })
    expect(result.current.data).toEqual({
      [priceKey({ chain: 'solana', id: 'native' })]: {
        usd: 150,
        change24h: 2.5,
      },
      [priceKey({ chain: 'solana', id: SolanaMints.USDC })]: {
        usd: 1,
        change24h: 0.01,
      },
    })
  })

  it('uses the same fixed feed on Avalanche', async () => {
    fetchMock.mockResolvedValue(jsonResponse(quotes))
    const { result } = renderPrices(avalancheTokens)
    await waitFor(() => expect(result.current.data).not.toBeNull())
    expect(fetchMock).toHaveBeenCalledOnce()
    expect(urlOf(fetchMock.mock.calls[0]![0])).toBe(
      'https://waillet-be.coffer.so/v1/prices'
    )
    const data = result.current.data ?? {}
    expect(data[priceKey({ chain: 'avalanche', id: 'native' })]).toEqual({
      usd: 20,
      change24h: -3,
    })
    expect(
      data[priceKey({ chain: 'avalanche', id: AvalancheAddresses.WAVAX })]
    ).toEqual({ usd: 20, change24h: -3 })
    expect(
      data[priceKey({ chain: 'avalanche', id: AvalancheAddresses.USDC })]
    ).toEqual({ usd: 1, change24h: 0.01 })
    expect(Object.keys(data)).toHaveLength(3)
  })

  it('leaves a token without a price out of the map', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ SOL: quotes.SOL }))
    const { result } = renderPrices(solanaTokens)

    await waitFor(() => expect(result.current.data).not.toBeNull())
    expect(
      result.current.data?.[priceKey({ chain: 'solana', id: SolanaMints.USDC })]
    ).toBeUndefined()
  })

  it('keeps valid quotes on partial responses', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ SOL: quotes.SOL }))
    const { result } = renderPrices([...solanaTokens, ...avalancheTokens])

    await waitFor(() => expect(result.current.data).not.toBeNull())
    const data = result.current.data ?? {}
    expect(data[priceKey({ chain: 'solana', id: 'native' })]).toEqual({
      usd: 150,
      change24h: 2.5,
    })
    expect(data[priceKey({ chain: 'avalanche', id: 'native' })]).toBeUndefined()
  })

  it('does not request unrecognised tokens', () => {
    const { result } = renderPrices([{ chain: 'solana', id: 'unlisted' }])
    expect(result.current.loading).toBe(false)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('reports an error when a price request fails', async () => {
    fetchMock.mockResolvedValue(jsonResponse({}, 500))
    const { result } = renderPrices(solanaTokens)

    await waitFor(() => expect(result.current.error).not.toBeNull())
    expect(result.current.data).toBeNull()
    expect(result.current.loading).toBe(false)
  })

  it('does not fetch without priceable tokens and refetches every minute', async () => {
    const idle = renderPrices([])
    expect(idle.result.current.loading).toBe(false)
    expect(fetchMock).not.toHaveBeenCalled()

    fetchMock.mockResolvedValue(jsonResponse(quotes))
    const { result, client } = renderPrices(solanaTokens)
    await waitFor(() => expect(result.current.data).not.toBeNull())
    const [query] = client.getQueryCache().getAll()
    expect(query?.options).toMatchObject({ refetchInterval: PRICES_REFETCH_MS })
  })
})
