import { type FormEvent, useState } from 'react'

import { useQueryClient } from '@tanstack/react-query'
import cn from 'classnames'

import { useModal } from '@/providers/ModalProvider'
import type { ChainId, TokenBalance } from '@/shared/types/chain'
import { Button } from '@/shared/ui/Button'
import { Input } from '@/shared/ui/Input'
import { InputField } from '@/shared/ui/InputField'
import { Modal } from '@/shared/ui/Modal'
import { Skeleton } from '@/shared/ui/Skeleton'
import { formatRawAmount } from '@/shared/utils/amount'
import { formatTokenAmount } from '@/shared/utils/format'

import { useBalances } from '../../lib/useBalances'
import { ProposalReview } from '../Chat/components/ProposalReview'

import {
  buildSendRequest,
  isValidRecipient,
  maxSendable,
  parseAmount,
  sendableTokens,
} from './lib/sendForm'
import s from './SendModal.module.scss'

export type SendPrefill = {
  recipient: string
  amount: string
  asset: string
}

type Props = {
  chain: ChainId
  address: string
  prefill?: SendPrefill | null
  onClose: () => void
}

// `asset` is a canonical token id ('native', mint, or contract), never a symbol:
// symbols are spoofable. Solana mints are case-sensitive.
const matchesAsset = (token: TokenBalance, asset: string) =>
  token.chain === 'solana'
    ? token.id === asset
    : token.id.toLowerCase() === asset.toLowerCase()

const SendModalCopyDictionary = {
  title: 'Send',
  tokens: 'Token to send',
  balance: 'Balance',
  recipient: 'Recipient',
  recipientPlaceholder: 'Recipient address',
  invalidRecipient: 'Not a valid address for this network.',
  amount: 'Amount',
  invalidAmount: 'Enter a valid amount.',
  exceedsBalance: 'Amount exceeds the balance.',
  max: 'Max',
  send: 'Send',
  empty: 'No tokens to send on this network.',
  unavailable: 'Balances are unavailable.',
  buildFailed: 'Could not prepare the transfer.',
  prefillUnavailable: 'The token from your message is not available to send.',
  selectionUnavailable:
    'The selected token is no longer available. Choose a token.',
} as const satisfies Record<string, string>

export const SendModal = (props: Props) => {
  const { chain, address, prefill = null, onClose } = props
  const { openModal, closeModal } = useModal()
  const queryClient = useQueryClient()
  const balances = useBalances(chain, address)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [recipient, setRecipient] = useState(prefill?.recipient ?? '')
  const [amount, setAmount] = useState(prefill?.amount ?? '')
  const [building, setBuilding] = useState(false)
  const [buildError, setBuildError] = useState<string | null>(null)

  const tokens =
    balances.data?.status === 'ok'
      ? sendableTokens(chain, balances.data.balances)
      : []
  // A balance refresh must never move a draft amount to another asset.
  const asset = selectedId ?? prefill?.asset
  const token =
    (asset === undefined
      ? tokens[0]
      : tokens.find((item) => matchesAsset(item, asset))) ?? null

  const recipientValue = recipient.trim()
  const recipientError =
    recipientValue !== '' && !isValidRecipient(chain, recipientValue)
      ? SendModalCopyDictionary.invalidRecipient
      : undefined
  const raw =
    token && amount.trim() !== '' ? parseAmount(amount, token.decimals) : null
  const amountError = (() => {
    if (!token || amount.trim() === '') return undefined
    if (raw === null) return SendModalCopyDictionary.invalidAmount
    if (raw > token.raw) return SendModalCopyDictionary.exceedsBalance
    return undefined
  })()
  const ready =
    token !== null &&
    recipientValue !== '' &&
    !recipientError &&
    raw !== null &&
    !amountError

  const selectToken = (id: string) => {
    setSelectedId(id)
    setAmount('')
    setBuildError(null)
  }

  const fillMax = () => {
    if (!token) return
    setSelectedId(token.id)
    setAmount(formatRawAmount(maxSendable(token), token.decimals))
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!ready || building) return
    setBuilding(true)
    setBuildError(null)
    try {
      const request = await buildSendRequest({
        owner: address,
        token,
        recipient: recipientValue,
        amount,
      })
      openModal(ProposalReview, {
        request,
        onReject: closeModal,
        onDismiss: () => undefined,
        onComplete: () => {
          void queryClient.invalidateQueries({ queryKey: ['balances', chain] })
        },
      })
    } catch (error) {
      const detail = error instanceof Error ? ` ${error.message}` : ''
      setBuildError(`${SendModalCopyDictionary.buildFailed}${detail}`)
      setBuilding(false)
    }
  }

  const renderTokens = () => {
    if (balances.loading)
      return (
        <div className={s.tokens}>
          <Skeleton height={36} width={88} />
          <Skeleton height={36} width={88} />
        </div>
      )
    if (balances.data?.status !== 'ok')
      return <p className={s.hint}>{SendModalCopyDictionary.unavailable}</p>
    if (tokens.length === 0)
      return <p className={s.hint}>{SendModalCopyDictionary.empty}</p>
    return (
      <>
        {!token && (
          <p className={s.hint}>
            {selectedId === null
              ? SendModalCopyDictionary.prefillUnavailable
              : SendModalCopyDictionary.selectionUnavailable}
          </p>
        )}
        <div
          aria-label={SendModalCopyDictionary.tokens}
          className={s.tokens}
          role="group"
        >
          {tokens.map((item) => {
            const active = item.id === token?.id
            return (
              <button
                key={item.id}
                aria-pressed={active}
                className={cn(s.token, { [s.tokenActive as string]: active })}
                onClick={() => selectToken(item.id)}
                type="button"
              >
                {item.symbol}
              </button>
            )
          })}
        </div>
      </>
    )
  }

  return (
    <Modal onClose={onClose} title={SendModalCopyDictionary.title}>
      <form
        className={s.form}
        noValidate
        onSubmit={(event) => void handleSubmit(event)}
      >
        <div className={s.hero}>
          <Input
            aria-invalid={Boolean(amountError)}
            aria-label={SendModalCopyDictionary.amount}
            autoComplete="off"
            autoFocus
            className={s.amount}
            disabled={!token}
            inputMode="decimal"
            onChange={(event) => {
              if (token) setSelectedId(token.id)
              setAmount(event.target.value)
            }}
            placeholder="0"
            value={amount}
          />
          {token && (
            <div className={s.meta}>
              <span>
                {SendModalCopyDictionary.balance}{' '}
                {formatTokenAmount(token.raw, token.decimals)} {token.symbol}
              </span>
              <button className={s.max} onClick={fillMax} type="button">
                {SendModalCopyDictionary.max}
              </button>
            </div>
          )}
          {amountError && <p className={s.error}>{amountError}</p>}
          {renderTokens()}
        </div>
        <div className={s.bottom}>
          <InputField
            autoComplete="off"
            className={s.field}
            error={recipientError}
            label={SendModalCopyDictionary.recipient}
            onChange={(event) => setRecipient(event.target.value)}
            placeholder={SendModalCopyDictionary.recipientPlaceholder}
            spellCheck={false}
            value={recipient}
          />
          {buildError && <p className={s.error}>{buildError}</p>}
          <Button disabled={!ready} fullWidth loading={building} type="submit">
            {SendModalCopyDictionary.send}
          </Button>
        </div>
      </form>
    </Modal>
  )
}
