import { Button } from '@/shared/ui/Button'
import { SummaryList } from '@/shared/ui/SummaryList'

import type { CardStatus, TransactionCardData } from '../../constants'
import { useChatActions } from '../../context'
import { BlockCard } from '../BlockCard'
import type { BlockBadge } from '../BlockCard'
import { BlockNote } from '../BlockNote'

import s from './TransactionCard.module.scss'
import { useExpired } from './useExpired'

type Props = TransactionCardData

const TransactionCopyDictionary = {
  review: 'Review',
  steps: 'Signed one step at a time',
  expired: 'This transaction expired. Ask again for a fresh one.',
} as const satisfies Record<string, string>

const TransactionStatusDictionary = {
  ready: { label: 'Ready to review', tone: 'gold' },
  preview: { label: 'Preview', tone: 'warning' },
  unverified: { label: 'Not verified', tone: 'negative' },
  signed: { label: 'Signed', tone: 'positive' },
  rejected: { label: 'Rejected', tone: 'negative' },
  failed: { label: 'Failed', tone: 'negative' },
  cancelled: { label: 'Cancelled', tone: 'warning' },
  partial: { label: 'Partially completed', tone: 'warning' },
  expired: { label: 'Expired', tone: 'warning' },
} as const satisfies Record<CardStatus, BlockBadge>

export const TransactionCard = (props: Props) => {
  const { cardId, title, rows, risk, note, steps, expiresAtMs, status } = props
  const { reviewTransaction } = useChatActions()
  const expired = useExpired(expiresAtMs)
  const shownStatus: CardStatus =
    status === 'ready' && expired ? 'expired' : status

  return (
    <BlockCard
      badge={TransactionStatusDictionary[shownStatus]}
      footer={
        shownStatus === 'ready' ? (
          <Button
            fullWidth
            onClick={() => reviewTransaction(cardId)}
            size="sm"
            variant="primary"
          >
            {TransactionCopyDictionary.review}
          </Button>
        ) : null
      }
      status={shownStatus}
      title={title}
    >
      <SummaryList items={rows} />
      {steps.length > 1 && (
        <div className={s.steps}>
          <BlockNote>{TransactionCopyDictionary.steps}</BlockNote>
          <ol className={s.stepList}>
            {steps.map((step, index) => (
              <li key={`${step}-${index}`} className={s.step}>
                {step}
              </li>
            ))}
          </ol>
        </div>
      )}
      {risk && <BlockNote tone="warning">{risk}</BlockNote>}
      {note && <BlockNote>{note}</BlockNote>}
      {shownStatus === 'expired' && (
        <BlockNote>{TransactionCopyDictionary.expired}</BlockNote>
      )}
    </BlockCard>
  )
}
