import explorerSvg from '@/shared/assets/icons/actions/explorer.svg?raw'
import type { ChainId } from '@/shared/types/chain'
import type { Confirmation, ExecuteResult } from '@/shared/types/review'
import { Badge } from '@/shared/ui/Badge'
import { Icon } from '@/shared/ui/Icon'
import { Spinner } from '@/shared/ui/Spinner'

import {
  ExecutionStatusDictionary,
  ReviewCopyDictionary,
} from '../../../constants'
import { explorerUrl } from '../../../lib/explorerUrl'

import s from './ExecutionStatus.module.scss'

type Props = {
  chain: ChainId
  result: ExecuteResult
  confirmation: Confirmation | null
}

const ConfirmationToneDictionary = {
  pending: 'gold',
  confirmed: 'positive',
  failed: 'negative',
  unknown: 'gold',
} as const satisfies Record<
  keyof typeof ExecutionStatusDictionary,
  'gold' | 'positive' | 'negative'
>

export const ExecutionStatus = (props: Props) => {
  const { chain, result, confirmation } = props
  const status = confirmation ?? 'pending'
  const href = explorerUrl(chain, result)

  return (
    <div className={s.status}>
      <div className={s.state}>
        {status === 'pending' && <Spinner />}
        <Badge tone={ConfirmationToneDictionary[status]}>
          {ExecutionStatusDictionary[status]}
        </Badge>
      </div>
      {href && (
        <a className={s.link} href={href} rel="noreferrer" target="_blank">
          <span>{ReviewCopyDictionary.explorer}</span>
          <Icon svg={explorerSvg} />
        </a>
      )}
    </div>
  )
}
