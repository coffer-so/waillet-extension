import { explorerUrl, requestChain } from '@/features/ActionReview'
import type { ExecuteOutcome } from '@/features/ActionReview'
import type { Confirmation, SignRequest } from '@/shared/types/review'

import { ChatCopyDictionary } from '../constants'
import type { ProposalStatus } from '../constants'

export type ProposalHandlers = {
  onReject: () => void
  onComplete: (outcome: ExecuteOutcome) => void
  onDismiss: () => void
}

type QueueDeps = {
  present: (request: SignRequest, handlers: ProposalHandlers) => void
  close: () => void
  notify: (text: string, href?: string) => void
}

type StatusListener = (status: ProposalStatus) => void

const ConfirmationCopyDictionary = {
  confirmed: ChatCopyDictionary.confirmed,
  failed: ChatCopyDictionary.failed,
  unknown: ChatCopyDictionary.unknown,
} as const satisfies Record<Confirmation, string>

const ConfirmationStatusDictionary = {
  confirmed: 'signed',
  failed: 'failed',
  unknown: 'signed',
} as const satisfies Record<Confirmation, ProposalStatus>

const noop: StatusListener = () => {}

export const createProposalQueue = (deps: QueueDeps) => {
  const { present, close, notify } = deps
  let queue: SignRequest[] = []
  let open = false
  let generation = 0
  let listener: StatusListener | null = null

  const settle = (status: ProposalStatus) => {
    const current = listener
    listener = null
    current?.(status)
  }

  const discard = () => {
    generation += 1
    queue = []
    settle('cancelled')
    if (!open) return
    open = false
    close()
  }

  const showNext = () => {
    const request = queue.shift()
    if (!request) return
    const current = generation
    const isCurrent = () => current === generation
    open = true
    present(request, {
      onReject: () => {
        if (!isCurrent()) return
        settle('rejected')
        discard()
        notify(ChatCopyDictionary.rejected)
      },
      onComplete: (outcome) => {
        if (!isCurrent()) return
        const href = explorerUrl(requestChain(request), outcome.result)
        notify(
          ConfirmationCopyDictionary[outcome.confirmation],
          href ?? undefined
        )
        if (outcome.confirmation === 'confirmed' && queue.length > 0) {
          showNext()
          return
        }
        queue = []
        settle(ConfirmationStatusDictionary[outcome.confirmation])
      },
      onDismiss: () => {
        if (isCurrent()) open = false
      },
    })
  }

  const begin = () => generation

  const enqueue = (
    requests: SignRequest[],
    startedAt: number,
    onStatus: StatusListener = noop
  ) => {
    if (startedAt !== generation || requests.length === 0) {
      onStatus('cancelled')
      return
    }
    settle('cancelled')
    queue = [...requests]
    listener = onStatus
    showNext()
  }

  return { begin, enqueue, discard }
}
