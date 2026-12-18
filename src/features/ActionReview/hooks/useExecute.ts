import { useCallback, useRef, useState } from 'react'

import { getChainAdapter } from '@/shared/chains'
import { assertUnlocked } from '@/shared/lib/session/assertUnlocked'
import { withKeys } from '@/shared/lib/session/withKeys'
import type {
  Confirmation,
  ExecuteResult,
  SignRequest,
} from '@/shared/types/review'

import { requestChain } from '../lib/requestChain'

export type ExecutePhase = 'idle' | 'signing' | 'pending' | 'done'

export type ExecuteOutcome = {
  result: ExecuteResult
  confirmation: Confirmation
}

export type ExecuteHandlers = {
  beforeSign?: () => Promise<void>
  onExecuted?: (result: ExecuteResult) => void
  onComplete?: (outcome: ExecuteOutcome) => void
}

type ExecuteState = {
  phase: ExecutePhase
  result: ExecuteResult | null
  confirmation: Confirmation | null
  error: unknown
}

const idle: ExecuteState = {
  phase: 'idle',
  result: null,
  confirmation: null,
  error: null,
}

export const useExecute = () => {
  const [state, setState] = useState<ExecuteState>(idle)
  const busy = useRef(false)

  const sign = useCallback(
    async (request: SignRequest, handlers: ExecuteHandlers = {}) => {
      if (busy.current) return null
      busy.current = true
      setState({ ...idle, phase: 'signing' })
      const adapter = getChainAdapter(requestChain(request))
      let result: ExecuteResult
      try {
        await handlers.beforeSign?.()
        result = await withKeys(async (keys) => {
          await assertUnlocked()
          // A proposal can expire or be discarded while keys are loading.
          if (request.source.type === 'agent') await handlers.beforeSign?.()
          return adapter.execute(request, keys)
        })
      } catch (error) {
        busy.current = false
        setState({ ...idle, error })
        return error
      }
      setState({ ...idle, phase: 'pending', result })
      handlers.onExecuted?.(result)
      const confirmation = await adapter
        .confirm(result)
        .catch((): Confirmation => 'unknown')
      setState({ ...idle, phase: 'done', result, confirmation })
      handlers.onComplete?.({ result, confirmation })
      return null
    },
    []
  )

  return {
    data:
      state.result === null
        ? null
        : { result: state.result, confirmation: state.confirmation },
    phase: state.phase,
    loading: state.phase === 'signing' || state.phase === 'pending',
    error: state.error,
    sign,
  }
}
