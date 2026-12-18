import { type ReactNode, useCallback, useState } from 'react'

import { useParams } from 'react-router'

import { UnlockPrompt } from '@/features/ActionReview'
import { useSession } from '@/providers/SessionProvider'
import { RpcError } from '@/shared/lib/messaging/protocol'
import { EmptyState } from '@/shared/ui/EmptyState'
import { Spinner } from '@/shared/ui/Spinner'

import s from './Approval.module.scss'
import { AutoAnswer, ConnectApproval, SignApproval } from './components'
import { ApprovalCopyDictionary, CONNECT_METHODS } from './constants'
import type { ApprovalOutcome } from './constants'
import { usePendingRequest } from './hooks/usePendingRequest'
import { answerApproval } from './lib/answerApproval'

type AnswerState = 'idle' | 'sending' | 'done' | 'expired'

const unauthorized: ApprovalOutcome = { error: RpcError.unauthorized }

export const Approval = () => {
  const { requestId } = useParams()
  const { status, addresses } = useSession()
  const pending = usePendingRequest(requestId, status === 'unlocked')
  const [answerState, setAnswerState] = useState<AnswerState>('idle')

  const answer = useCallback(
    (outcome: ApprovalOutcome) => {
      if (!requestId) return
      answerApproval(requestId, outcome).catch(() => undefined)
    },
    [requestId]
  )

  const finish = useCallback(
    (outcome: ApprovalOutcome) => {
      if (!requestId) return
      setAnswerState('sending')
      answerApproval(requestId, outcome)
        .catch(() => null)
        .then((reply) => setAnswerState(reply?.ok ? 'done' : 'expired'))
    },
    [requestId]
  )

  const renderContent = (): ReactNode => {
    if (status === 'loading') return <Spinner />
    if (status === 'noWallet') {
      return (
        <AutoAnswer
          description={ApprovalCopyDictionary.noWalletText}
          onAnswer={answer}
          outcome={unauthorized}
          title={ApprovalCopyDictionary.noWallet}
        />
      )
    }
    if (status === 'locked') return <UnlockPrompt />
    if (answerState === 'sending') return <Spinner />
    if (answerState === 'done') {
      return (
        <EmptyState
          description={ApprovalCopyDictionary.answeredText}
          title={ApprovalCopyDictionary.answered}
        />
      )
    }
    if (pending.loading)
      return <Spinner label={ApprovalCopyDictionary.loading} />
    const request = pending.data
    if (!request || answerState === 'expired') {
      return (
        <EmptyState
          description={ApprovalCopyDictionary.expiredText}
          title={ApprovalCopyDictionary.expired}
        />
      )
    }
    const address = addresses?.[request.chain]
    if (!address || address !== request.address) {
      return (
        <AutoAnswer
          description={ApprovalCopyDictionary.declinedText}
          onAnswer={finish}
          outcome={unauthorized}
          title={ApprovalCopyDictionary.declined}
        />
      )
    }
    if (CONNECT_METHODS.includes(request.method)) {
      return (
        <ConnectApproval
          address={address}
          onAnswer={finish}
          request={request}
        />
      )
    }
    return (
      <SignApproval
        address={address}
        onAnswer={answer}
        onFinish={finish}
        request={request}
      />
    )
  }

  return <main className={s.page}>{renderContent()}</main>
}
