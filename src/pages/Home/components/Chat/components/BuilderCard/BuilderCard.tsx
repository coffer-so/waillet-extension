import { useState } from 'react'

import type { BuilderFamily } from '@/shared/lib/walletUi'
import { Button } from '@/shared/ui/Button'
import { Input } from '@/shared/ui/Input'

import type { BuilderCardData, BuilderStatus } from '../../constants'
import { useChatActions } from '../../context'
import { validSwapAmount } from '../../lib/blockParts'
import { externalBuilder } from '../../lib/externalBuilder'
import { BlockCard } from '../BlockCard'
import type { BlockBadge } from '../BlockCard'
import { BlockNote } from '../BlockNote'

type Props = BuilderCardData

const BuilderCopyDictionary = {
  open: 'Open form',
  hint: 'Fill in and check the details in the wallet form before signing.',
} as const satisfies Record<string, string>

const BuilderFamilyDictionary = {
  coffer: 'Coffer',
  kamino: 'Kamino',
  avalanche: 'Avalanche',
  jupiter: 'Jupiter',
  send: 'Send',
} as const satisfies Record<BuilderFamily, string>

const BuilderStatusDictionary = {
  partial: { label: 'Partially completed', tone: 'warning' },
  available: null,
  building: { label: 'Preparing…', tone: 'warning' },
  unavailable: { label: 'Unavailable', tone: 'warning' },
  signed: { label: 'Signed', tone: 'positive' },
  rejected: { label: 'Rejected', tone: 'negative' },
  failed: { label: 'Failed', tone: 'negative' },
  cancelled: { label: 'Cancelled', tone: 'warning' },
} as const satisfies Record<BuilderStatus, BlockBadge | null>

const builderTitle = (family: BuilderFamily, operation: string) =>
  family === 'send'
    ? 'Send form'
    : `${BuilderFamilyDictionary[family]} ${operation}`

export const BuilderCard = (props: Props) => {
  const { cardId, family, operation, status, swapDraft, swapAction } = props
  const { openBuilder } = useChatActions()
  const [amount, setAmount] = useState(swapDraft?.suggested ?? '')
  const invalid = swapDraft ? !validSwapAmount(amount, swapDraft.input) : false

  const external = props.summary ? null : externalBuilder(family, operation)
  if (status === 'unavailable') return null
  if (
    family !== 'send' &&
    props.chain !== (family === 'avalanche' ? 'avalanche' : 'solana')
  )
    return null
  if (!external && family !== 'send' && !props.summary) return null

  const renderControl = () => {
    if (status === 'available' && external)
      return (
        <Button
          as="a"
          fullWidth
          href={external.href}
          referrerPolicy="no-referrer"
          rel="noopener noreferrer"
          size="sm"
          target="_blank"
          variant="secondary"
        >
          {external.label}
        </Button>
      )
    if (status === 'available')
      return (
        <Button
          disabled={invalid}
          fullWidth
          onClick={() =>
            swapDraft ? openBuilder(cardId, amount) : openBuilder(cardId)
          }
          size="sm"
          variant="secondary"
        >
          {swapAction
            ? `${swapAction} ${BuilderFamilyDictionary[family]}`
            : props.summary
              ? 'Review transaction'
              : BuilderCopyDictionary.open}
        </Button>
      )
    return null
  }

  return (
    <BlockCard
      badge={BuilderStatusDictionary[status]}
      footer={renderControl()}
      status={status}
      title={builderTitle(family, operation)}
    >
      {status === 'available' && (
        <BlockNote>
          {props.summary ?? external?.hint ?? BuilderCopyDictionary.hint}
        </BlockNote>
      )}
      {status === 'available' && swapDraft && (
        <Input
          aria-invalid={amount !== '' && invalid}
          aria-label={`${BuilderFamilyDictionary[family]} amount in ${swapDraft.input}`}
          autoComplete="off"
          inputMode="decimal"
          onChange={(event) => setAmount(event.target.value)}
          placeholder={`Amount in ${swapDraft.input}`}
          value={amount}
        />
      )}
    </BlockCard>
  )
}
