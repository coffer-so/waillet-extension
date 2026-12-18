import { Badge } from '@/shared/ui/Badge'
import { SummaryList } from '@/shared/ui/SummaryList'
import { shortenAddress } from '@/shared/utils/format'

import type {
  ProposalData,
  ProposalKind,
  ProposalStatus,
} from '../../constants'

import s from './ProposalCard.module.scss'

type Props = {
  data: ProposalData
}

const ProposalCopyDictionary = {
  amount: 'Amount',
  to: 'To',
  receive: 'Receive',
} as const satisfies Record<string, string>

const ProposalTitleDictionary = {
  transfer: 'Transfer',
  swap: 'Swap',
  supply: 'Supply to Aave',
  withdraw: 'Withdraw from Aave',
} as const satisfies Record<ProposalKind, string>

const ProposalStatusDictionary = {
  pending: { label: 'Awaiting signature', tone: 'gold' },
  signed: { label: 'Signed', tone: 'positive' },
  rejected: { label: 'Rejected', tone: 'negative' },
  failed: { label: 'Failed', tone: 'negative' },
  cancelled: { label: 'Cancelled', tone: 'warning' },
} as const satisfies Record<
  ProposalStatus,
  { label: string; tone: 'gold' | 'positive' | 'negative' | 'warning' }
>

export const ProposalCard = (props: Props) => {
  const { data } = props
  const status = ProposalStatusDictionary[data.status]
  const items = [
    {
      label: ProposalCopyDictionary.amount,
      value: `${data.amount} ${data.token}`,
    },
    ...(data.recipient
      ? [
          {
            label: ProposalCopyDictionary.to,
            value: shortenAddress(data.recipient),
          },
        ]
      : []),
    ...(data.receive
      ? [{ label: ProposalCopyDictionary.receive, value: data.receive }]
      : []),
  ]

  return (
    <article
      aria-label={ProposalTitleDictionary[data.kind]}
      className={s.card}
      data-status={data.status}
    >
      <header className={s.heading}>
        <h3 className={s.title}>{ProposalTitleDictionary[data.kind]}</h3>
        <Badge tone={status.tone}>{status.label}</Badge>
      </header>
      <SummaryList items={items} />
    </article>
  )
}
