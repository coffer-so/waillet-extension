import { PublicKey, VersionedTransaction } from '@solana/web3.js'

import { SolanaMints, TokenDictionary } from '@/shared/constants/tokens'
import { TEST_ADDRESSES } from '@/test-utils/fakes'

import {
  ASSOCIATED_TOKEN_PROGRAM_ID,
  SYSTEM_PROGRAM_ID,
  TOKEN_2022_PROGRAM_ID,
  TOKEN_PROGRAM_ID,
} from './constants'
import { fromBase64 } from './encoding'
import {
  buildSolanaTransfer,
  buildTransferInstructions,
  findAssociatedTokenAddress,
  InvalidRecipientError,
  isSolanaAddress,
} from './transfer'

const connection = vi.hoisted(() => ({
  getAccountInfo: vi.fn(),
  getLatestBlockhash: vi.fn(),
}))

vi.mock('./rpc', () => ({ getConnection: () => connection }))

const OWNER = TEST_ADDRESSES.solana
const RECIPIENT = 'GmaDrppBC7P5ARKV8g3djiwP89vz1jLK23V2GBjuAEGB'
const BLOCKHASH = 'EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG'
const USDC = TokenDictionary.solana.USDC
const SOL = TokenDictionary.solana.SOL

describe('findAssociatedTokenAddress', () => {
  it('matches the associated token program derivation', () => {
    const mint = new PublicKey(SolanaMints.USDC)
    expect(
      findAssociatedTokenAddress(
        new PublicKey(OWNER),
        mint,
        TOKEN_PROGRAM_ID
      ).toBase58()
    ).toBe('5N3f1tj9v1vc5TUZ8S7mCAnVmjVKrfnzXWhxLaxyZAgt')
    expect(
      findAssociatedTokenAddress(
        new PublicKey(RECIPIENT),
        mint,
        TOKEN_PROGRAM_ID
      ).toBase58()
    ).toBe('7woc3ajaGMMXczFYjxon4aQoHH3j126fMUR9c58eHRsK')
    expect(
      findAssociatedTokenAddress(
        new PublicKey(OWNER),
        mint,
        TOKEN_2022_PROGRAM_ID
      ).toBase58()
    ).toBe('52DxsD9Yt7q6329gb9yCZwVL5tTXrjKRh2h9Ce4BqSKb')
  })
})

describe('isSolanaAddress', () => {
  it('accepts base58 public keys and rejects anything else', () => {
    expect(isSolanaAddress(RECIPIENT)).toBe(true)
    expect(isSolanaAddress(TEST_ADDRESSES.avalanche)).toBe(false)
    expect(isSolanaAddress('')).toBe(false)
  })
})

describe('buildTransferInstructions', () => {
  it('builds a system transfer for native SOL', () => {
    const [instruction, ...rest] = buildTransferInstructions(
      { owner: OWNER, recipient: RECIPIENT, token: SOL, amount: 1_500_000n },
      null
    )
    expect(rest).toHaveLength(0)
    expect(instruction?.programId.equals(SYSTEM_PROGRAM_ID)).toBe(true)
    const data = Buffer.from(instruction?.data ?? [])
    expect(data.readUInt32LE(0)).toBe(2)
    expect(data.readBigUInt64LE(4)).toBe(1_500_000n)
    expect(instruction?.keys.map((key) => key.pubkey.toBase58())).toEqual([
      OWNER,
      RECIPIENT,
    ])
    expect(instruction?.keys[0]?.isSigner).toBe(true)
  })

  it.each([TOKEN_PROGRAM_ID, TOKEN_2022_PROGRAM_ID])(
    'creates the recipient ATA and transfers checked for %s',
    (program) => {
      const [create, transfer] = buildTransferInstructions(
        { owner: OWNER, recipient: RECIPIENT, token: USDC, amount: 2_500_000n },
        program
      )
      const mint = new PublicKey(USDC.id)
      const source = findAssociatedTokenAddress(
        new PublicKey(OWNER),
        mint,
        program
      )
      const destination = findAssociatedTokenAddress(
        new PublicKey(RECIPIENT),
        mint,
        program
      )

      expect(create?.programId.equals(ASSOCIATED_TOKEN_PROGRAM_ID)).toBe(true)
      expect([...(create?.data ?? [])]).toEqual([1])
      expect(create?.keys.map((key) => key.pubkey.toBase58())).toEqual([
        OWNER,
        destination.toBase58(),
        RECIPIENT,
        USDC.id,
        SYSTEM_PROGRAM_ID.toBase58(),
        program.toBase58(),
      ])

      expect(transfer?.programId.equals(program)).toBe(true)
      const data = Buffer.from(transfer?.data ?? [])
      expect(data).toHaveLength(10)
      expect(data[0]).toBe(12)
      expect(data.readBigUInt64LE(1)).toBe(2_500_000n)
      expect(data[9]).toBe(6)
      expect(transfer?.keys.map((key) => key.pubkey.toBase58())).toEqual([
        source.toBase58(),
        USDC.id,
        destination.toBase58(),
        OWNER,
      ])
      expect(transfer?.keys[3]?.isSigner).toBe(true)
    }
  )

  it('rejects a bad recipient, a zero amount and an unknown token program', () => {
    const input = {
      owner: OWNER,
      recipient: RECIPIENT,
      token: USDC,
      amount: 1n,
    }
    expect(() =>
      buildTransferInstructions({ ...input, recipient: 'nope' }, null)
    ).toThrow(InvalidRecipientError)
    expect(() =>
      buildTransferInstructions({ ...input, amount: 0n }, null)
    ).toThrow()
    expect(() => buildTransferInstructions(input, SYSTEM_PROGRAM_ID)).toThrow()
  })
})

describe('buildSolanaTransfer', () => {
  beforeEach(() => {
    connection.getAccountInfo.mockResolvedValue({ owner: TOKEN_PROGRAM_ID })
    connection.getLatestBlockhash.mockResolvedValue({
      blockhash: BLOCKHASH,
      lastValidBlockHeight: 100,
    })
  })

  it('returns a submit-ready transaction request with a fresh blockhash', async () => {
    const request = await buildSolanaTransfer({
      owner: OWNER,
      recipient: RECIPIENT,
      token: USDC,
      amount: 10n,
    })
    expect(request.kind).toBe('solana.transaction')
    if (request.kind !== 'solana.transaction') return
    expect(request.submit).toBe(true)
    const transaction = VersionedTransaction.deserialize(
      fromBase64(request.transaction)
    )
    expect(transaction.message.recentBlockhash).toBe(BLOCKHASH)
    expect(transaction.message.staticAccountKeys[0]?.toBase58()).toBe(OWNER)
    expect(transaction.message.compiledInstructions).toHaveLength(2)
    expect(connection.getAccountInfo).toHaveBeenCalledOnce()
  })

  it('skips the mint lookup for native SOL', async () => {
    const request = await buildSolanaTransfer({
      owner: OWNER,
      recipient: RECIPIENT,
      token: SOL,
      amount: 10n,
    })
    expect(request.kind).toBe('solana.transaction')
    expect(connection.getAccountInfo).not.toHaveBeenCalled()
  })
})
