import cn from 'classnames'

import warningSvg from '@/shared/assets/icons/status/warning.svg?raw'
import type { Review } from '@/shared/types/review'
import { Button } from '@/shared/ui/Button'
import { Icon } from '@/shared/ui/Icon'
import { Spinner } from '@/shared/ui/Spinner'
import { SummaryList } from '@/shared/ui/SummaryList'
import { Switch } from '@/shared/ui/Switch'

import { ReviewCopyDictionary, WarningDictionary } from '../../../constants'
import { reasonCopy } from '../../../lib/reasonCopy'
import { reviewRows } from '../../../lib/reviewRows'
import { signedContent } from '../../../lib/signedContent'

import { AddressValue, SignedMessage } from './components'
import s from './ReviewDetails.module.scss'

type Props = {
  review: Review | null
  owner: string | null
  loading: boolean
  failed: boolean
  understood: boolean
  onRetry: () => void
  onUnderstoodChange: (understood: boolean) => void
}

export const ReviewDetails = (props: Props) => {
  const {
    review,
    owner,
    loading,
    failed,
    understood,
    onRetry,
    onUnderstoodChange,
  } = props

  if (!review) {
    return failed && !loading ? (
      <div className={s.state}>
        <p>{ReviewCopyDictionary.reviewFailed}</p>
        <Button onClick={onRetry} size="sm" variant="secondary">
          {ReviewCopyDictionary.retry}
        </Button>
      </div>
    ) : (
      <div className={s.state}>
        <Spinner label={ReviewCopyDictionary.checking} />
      </div>
    )
  }

  const { hero, rows } = reviewRows(review)
  const reason = reasonCopy(review.undeterminedReason)
  const content = signedContent(review.request, owner)

  return (
    <div className={s.details}>
      {hero && <p className={cn(s.hero, s[hero.tone])}>{hero.value}</p>}
      {content && <SignedMessage content={content} />}
      <SummaryList
        items={rows.map((row) => ({
          label: row.label,
          tone: row.tone,
          value: row.address ? (
            <AddressValue address={row.value} name={row.name} />
          ) : (
            row.value
          ),
        }))}
      />
      {review.warnings.length > 0 && (
        <ul className={s.warnings}>
          {review.warnings.map((code) => (
            <li key={code} className={s.warning}>
              <Icon className={s.warningIcon} svg={warningSvg} />
              <span>{WarningDictionary[code]}</span>
            </li>
          ))}
        </ul>
      )}
      {review.status === 'wouldFail' && (
        <div className={cn(s.callout, s.negative)}>
          <p className={s.calloutTitle}>{ReviewCopyDictionary.wouldFail}</p>
          {reason && <p>{reason}</p>}
        </div>
      )}
      {review.status === 'undetermined' && (
        <div className={cn(s.callout, s.warning)}>
          <p className={s.calloutTitle}>{ReviewCopyDictionary.undetermined}</p>
          {reason && <p>{reason}</p>}
          <div className={s.understand}>
            <span>{ReviewCopyDictionary.understand}</span>
            <Switch
              checked={understood}
              label={ReviewCopyDictionary.understand}
              onChange={onUnderstoodChange}
            />
          </div>
        </div>
      )}
      {failed && !loading && (
        <div className={s.state}>
          <p>{ReviewCopyDictionary.reviewFailed}</p>
          <Button onClick={onRetry} size="sm" variant="secondary">
            {ReviewCopyDictionary.retry}
          </Button>
        </div>
      )}
    </div>
  )
}
