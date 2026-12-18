import { useState } from 'react'

import { ReviewSheet } from '@/features/ActionReview'
import { RpcError } from '@/shared/lib/messaging/protocol'
import type { PendingDappRequest } from '@/shared/lib/messaging/protocol'
import type { ExecuteResult } from '@/shared/types/review'

import { ApprovalCopyDictionary } from '../../constants'
import type { ApprovalOutcome } from '../../constants'
import { toDappResult } from '../../lib/toDappResult'
import { toSignRequests } from '../../lib/toSignRequests'
import { AutoAnswer } from '../AutoAnswer'

import s from './SignApproval.module.scss'

type Props = {
  request: PendingDappRequest
  address: string
  onAnswer: (outcome: ApprovalOutcome) => void
  onFinish: (outcome: ApprovalOutcome) => void
}

const settle = (
  request: PendingDappRequest,
  requests: Parameters<typeof toDappResult>[1],
  results: ExecuteResult[],
  address: string
): ApprovalOutcome => {
  try {
    return {
      result: toDappResult(request.method, requests, results, address),
    }
  } catch {
    return { error: RpcError.userRejected }
  }
}

export const SignApproval = (props: Props) => {
  const { request, address, onAnswer, onFinish } = props
  const [mapping] = useState(() => toSignRequests(request, address))
  const [results, setResults] = useState<ExecuteResult[]>([])

  if ('error' in mapping) {
    return (
      <AutoAnswer
        description={ApprovalCopyDictionary.declinedText}
        onAnswer={onAnswer}
        outcome={mapping}
        title={ApprovalCopyDictionary.declined}
      />
    )
  }

  const { requests } = mapping
  const index = results.length
  const current = requests[index]
  if (!current) return null

  const handleExecuted = (result: ExecuteResult) => {
    const next = [...results, result]
    if (next.length < requests.length) {
      setResults(next)
      return
    }
    onFinish(settle(request, requests, next, address))
  }

  return (
    <div className={s.sign}>
      {requests.length > 1 && (
        <p className={s.counter}>{`${index + 1} / ${requests.length}`}</p>
      )}
      <ReviewSheet
        key={index}
        onExecuted={handleExecuted}
        onReject={() => onFinish({ error: RpcError.userRejected })}
        request={current}
        variant="page"
      />
    </div>
  )
}
