import { AvalancheAddresses, SolanaMints } from '@/shared/constants/tokens'

import { WORMHOLE_AVAX_MINT } from './constants'

import { iconMintFor, loadTokenIcon } from './index'

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  })

const fetchMock = vi.fn<typeof fetch>()

describe('token icons', () => {
  beforeEach(() => {
    fetchMock.mockReset()
    vi.stubGlobal('fetch', fetchMock)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('maps tokens to the Jupiter mint that carries their logo', () => {
    expect(iconMintFor({ chain: 'solana', id: 'native' })).toBe(
      SolanaMints.wSOL
    )
    expect(iconMintFor({ chain: 'solana', id: SolanaMints.USDC })).toBe(
      SolanaMints.USDC
    )
    expect(iconMintFor({ chain: 'avalanche', id: 'native' })).toBe(
      WORMHOLE_AVAX_MINT
    )
    expect(
      iconMintFor({
        chain: 'avalanche',
        id: AvalancheAddresses.WAVAX.toLowerCase(),
      })
    ).toBe(WORMHOLE_AVAX_MINT)
    expect(
      iconMintFor({ chain: 'avalanche', id: AvalancheAddresses.USDC })
    ).toBe(SolanaMints.USDC)
    expect(
      iconMintFor({
        chain: 'avalanche',
        id: '0x0000000000000000000000000000000000000001',
      })
    ).toBeNull()
  })

  it('batches concurrent lookups into one search request', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse([
        { id: SolanaMints.wSOL, icon: 'https://icons.test/sol.webp' },
        { id: SolanaMints.USDC, icon: null },
      ])
    )

    const [sol, usdc, unknown] = await Promise.all([
      loadTokenIcon(SolanaMints.wSOL),
      loadTokenIcon(SolanaMints.USDC),
      loadTokenIcon('Unknown1111111111111111111111111111111111'),
    ])

    expect(fetchMock).toHaveBeenCalledTimes(1)
    const url = new URL(String(fetchMock.mock.calls[0]?.[0]))
    expect(url.searchParams.get('query')?.split(',')).toEqual([
      SolanaMints.wSOL,
      SolanaMints.USDC,
      'Unknown1111111111111111111111111111111111',
    ])
    expect(sol).toBe('https://icons.test/sol.webp')
    expect(usdc).toBeNull()
    expect(unknown).toBeNull()
  })

  it('rejects every waiting lookup when the search fails', async () => {
    fetchMock.mockResolvedValue(jsonResponse({}, 500))

    await expect(loadTokenIcon(SolanaMints.wSOL)).rejects.toThrow()
  })
})
