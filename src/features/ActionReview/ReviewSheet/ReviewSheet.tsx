import { type ReactNode, useState } from 'react'

import { useSession } from '@/providers/SessionProvider'
import { localReview } from '@/shared/chains/localReview'
import { LockedError, StaleReviewError } from '@/shared/lib/errors'
import type { SignRequest } from '@/shared/types/review'
import { Button } from '@/shared/ui/Button'
import { Modal } from '@/shared/ui/Modal'

import { ReviewCopyDictionary, ReviewTitleDictionary } from '../constants'
import { useExecute } from '../hooks/useExecute'
import type { ExecuteHandlers } from '../hooks/useExecute'
import { useReview } from '../hooks/useReview'
import { requestChain } from '../lib/requestChain'
import { UnlockPrompt } from '../UnlockPrompt'

import { ExecutionStatus, ReviewDetails } from './components'
import s from './ReviewSheet.module.scss'

type Props = ExecuteHandlers & {
  request: SignRequest
  variant?: 'modal' | 'page'
  onReject: () => void
  onClose?: () => void
}

const signErrorCopy = (error: unknown) => {
  if (!error || error instanceof LockedError) return null
  if (error instanceof StaleReviewError) return null
  const detail = error instanceof Error ? ` ${error.message}` : ''
  return `${ReviewCopyDictionary.signFailed}${detail}`
}

export const ReviewSheet = (props: Props) => {
  const {
    request,
    variant = 'modal',
    onReject,
    onClose,
    beforeSign,
    onExecuted,
    onComplete,
  } = props
  const { addresses } = useSession()
  const execution = useExecute()
  const review = useReview(request, execution.phase !== 'idle')
  const [locked, setLocked] = useState(false)
  const [refreshed, setRefreshed] = useState(false)
  const [understoodAt, setUnderstoodAt] = useState<number | null>(null)

  const { data } = review
  const rows = localReview(request)
  const title = ReviewTitleDictionary[request.kind]
  const understood = data !== null && understoodAt === data.reviewedAt
  const allowed =
    data !== null &&
    data.status !== 'wouldFail' &&
    (rows
      ? data.status === 'ok' && data.fee !== null && data.warnings.length === 0
      : data.status === 'ok' || understood)
  const canSign =
    allowed && review.fresh && !locked && execution.phase === 'idle'
  const settled = execution.data !== null
  const signError = signErrorCopy(execution.error)

  const handleSign = async () => {
    if (!canSign) return
    setRefreshed(false)
    const error = await execution.sign(request, {
      beforeSign,
      onExecuted,
      onComplete,
    })
    if (error === null) return
    if (error instanceof LockedError) {
      setLocked(true)
      return
    }
    setRefreshed(error instanceof StaleReviewError)
    void review.refresh()
  }

  const handleFrameClose = () => {
    if (execution.phase === 'idle') onReject()
    else if (settled) onClose?.()
  }

  const body = (
    <div className={s.body}>
      {!settled && rows && (
        <dl className={s.summary}>
          {rows.map(({ label, value }, index) => (
            <div key={label + index}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      )}
      {settled && execution.data ? (
        <ExecutionStatus
          chain={requestChain(request)}
          confirmation={execution.data.confirmation}
          result={execution.data.result}
        />
      ) : (
        <ReviewDetails
          failed={review.error !== null}
          loading={review.loading}
          onRetry={() => void review.refresh()}
          onUnderstoodChange={(checked) =>
            setUnderstoodAt(checked && data ? data.reviewedAt : null)
          }
          owner={addresses?.[requestChain(request)] ?? null}
          review={data}
          understood={understood}
        />
      )}
      {refreshed && !settled && (
        <p className={s.notice}>{ReviewCopyDictionary.refreshed}</p>
      )}
      {signError && <p className={s.error}>{signError}</p>}
      {locked && (
        <>
          <p className={s.notice}>{ReviewCopyDictionary.locked}</p>
          <UnlockPrompt onUnlocked={() => setLocked(false)} />
        </>
      )}
    </div>
  )

  const actions: ReactNode = settled ? (
    onClose && (
      <Button fullWidth onClick={onClose} variant="secondary">
        {ReviewCopyDictionary.done}
      </Button>
    )
  ) : (
    <>
      <Button
        disabled={execution.phase !== 'idle'}
        fullWidth
        onClick={onReject}
        variant="secondary"
      >
        {ReviewCopyDictionary.reject}
      </Button>
      <Button
        disabled={!canSign}
        fullWidth
        loading={execution.phase === 'signing'}
        onClick={() => void handleSign()}
        variant="primary"
      >
        {ReviewCopyDictionary.sign}
      </Button>
    </>
  )

  if (variant === 'modal') {
    return (
      <Modal footer={actions} onClose={handleFrameClose} title={title}>
        {body}
      </Modal>
    )
  }

  return (
    <section className={s.page}>
      <h1 className={s.title}>{title}</h1>
      {body}
      {actions && <footer className={s.dock}>{actions}</footer>}
    </section>
  )
}
