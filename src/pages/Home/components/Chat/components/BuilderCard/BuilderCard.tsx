import type { BuilderFamily } from '@/shared/lib/walletUi'
import { Button } from '@/shared/ui/Button'

import type { BuilderCardData, BuilderStatus } from '../../constants'
import { useChatActions } from '../../context'
import { BlockCard } from '../BlockCard'
import type { BlockBadge } from '../BlockCard'
import { BlockNote } from '../BlockNote'

type Props = BuilderCardData

const BuilderCopyDictionary = {
  open: 'Open form',
  unavailable: 'Not available in Waillet yet',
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
  available: null,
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
  const { cardId, family, operation, status } = props
  const { openBuilder } = useChatActions()

  const renderControl = () => {
    if (status === 'available')
      return (
        <Button
          fullWidth
          onClick={() => openBuilder(cardId)}
          size="sm"
          variant="secondary"
        >
          {BuilderCopyDictionary.open}
        </Button>
      )
    if (status === 'unavailable')
      return (
        <Button disabled fullWidth size="sm" variant="secondary">
          {BuilderCopyDictionary.unavailable}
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
        <BlockNote>{BuilderCopyDictionary.hint}</BlockNote>
      )}
    </BlockCard>
  )
}
