import { explorerUrl, requestChain } from '@/features/ActionReview'
import type { ExecuteOutcome } from '@/features/ActionReview'
import type { Confirmation, SignRequest } from '@/shared/types/review'

import { ChatCopyDictionary } from '../constants'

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

const ConfirmationCopyDictionary = {
  confirmed: ChatCopyDictionary.confirmed,
  failed: ChatCopyDictionary.failed,
  unknown: ChatCopyDictionary.unknown,
} as const satisfies Record<Confirmation, string>

export const createProposalQueue = (deps: QueueDeps) => {
  const { present, close, notify } = deps
  let queue: SignRequest[] = []
  let open = false
  let generation = 0

  const discard = () => {
    generation += 1
    queue = []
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
        if (outcome.confirmation === 'confirmed') {
          showNext()
          return
        }
        queue = []
      },
      onDismiss: () => {
        if (isCurrent()) open = false
      },
    })
  }

  const begin = () => generation

  const enqueue = (requests: SignRequest[], startedAt: number) => {
    if (startedAt !== generation || requests.length === 0) return
    queue = [...requests]
    showNext()
  }

  return { begin, enqueue, discard }
}
