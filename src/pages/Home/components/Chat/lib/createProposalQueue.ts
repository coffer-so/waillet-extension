import { explorerUrl, requestChain } from '@/features/ActionReview'
import type { ExecuteOutcome } from '@/features/ActionReview'
import type { Confirmation, SignRequest } from '@/shared/types/review'

import { ChatCopyDictionary } from '../constants'
import type { CardStatus } from '../constants'

export class ProposalExpiredError extends Error {
  override name = 'ProposalExpiredError'
  constructor() {
    super(ChatCopyDictionary.expired)
  }
}

export type ProposalHandlers = {
  beforeSign: () => Promise<void>
  onReject: () => void
  onComplete: (outcome: ExecuteOutcome) => void
  onDismiss: () => void
}

type QueueDeps = {
  present: (request: SignRequest, handlers: ProposalHandlers) => void
  close: () => void
  notify: (text: string, href?: string) => void
}

type StatusListener = (status: CardStatus) => void

type EnqueueOptions = {
  onStatus?: StatusListener
  expiresAtMs?: number
  now?: () => number
}

const ConfirmationCopyDictionary = {
  confirmed: ChatCopyDictionary.confirmed,
  failed: ChatCopyDictionary.failed,
  unknown: ChatCopyDictionary.unknown,
} as const satisfies Record<Confirmation, string>

const ConfirmationStatusDictionary = {
  confirmed: 'signed',
  failed: 'failed',
  unknown: 'signed',
} as const satisfies Record<Confirmation, CardStatus>

const noop: StatusListener = () => {}

export const createProposalQueue = (deps: QueueDeps) => {
  const { present, close, notify } = deps
  let queue: SignRequest[] = []
  let open = false
  let generation = 0
  let run = 0
  let listener: StatusListener | null = null
  let confirmedSteps = 0
  let expiresAt = Number.POSITIVE_INFINITY
  let clock: () => number = Date.now

  const isExpired = () => clock() >= expiresAt

  const settle = (status: CardStatus) => {
    const current = listener
    listener = null
    if (current && confirmedSteps > 0 && status !== 'signed') {
      current('partial')
      notify(
        'Earlier steps were confirmed. Check balances and approvals before trying again.'
      )
    } else current?.(status)
    confirmedSteps = 0
  }

  const stop = () => {
    run += 1
    queue = []
    if (!open) return
    open = false
    close()
  }

  const discard = () => {
    generation += 1
    settle('cancelled')
    stop()
  }

  const expire = () => {
    settle('expired')
    stop()
    notify(ChatCopyDictionary.expired)
  }

  const showNext = () => {
    const request = queue.shift()
    if (!request) return
    if (isExpired()) {
      expire()
      return
    }
    const current = ++run
    const isCurrent = () => current === run
    open = true
    present(request, {
      beforeSign: async () => {
        if (!isCurrent()) throw new ProposalExpiredError()
        if (!isExpired()) return
        expire()
        throw new ProposalExpiredError()
      },
      onReject: () => {
        if (!isCurrent()) return
        settle('rejected')
        stop()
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
          confirmedSteps += 1
          showNext()
          return
        }
        const incomplete =
          queue.length > 0 && outcome.confirmation === 'unknown'
        queue = []
        settle(
          incomplete
            ? 'partial'
            : ConfirmationStatusDictionary[outcome.confirmation]
        )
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
    options: EnqueueOptions = {}
  ) => {
    const { onStatus = noop, expiresAtMs, now = Date.now } = options
    if (startedAt !== generation || requests.length === 0 || open) {
      onStatus('cancelled')
      return
    }
    if (now() >= (expiresAtMs ?? Number.POSITIVE_INFINITY)) {
      onStatus('expired')
      notify(ChatCopyDictionary.expired)
      return
    }
    settle('cancelled')
    stop()
    queue = [...requests]
    listener = onStatus
    expiresAt = expiresAtMs ?? Number.POSITIVE_INFINITY
    clock = now
    showNext()
  }

  return { begin, enqueue, discard, busy: () => open }
}
