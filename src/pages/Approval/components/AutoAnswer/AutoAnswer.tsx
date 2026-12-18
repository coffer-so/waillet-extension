import { useEffect, useRef } from 'react'

import { EmptyState } from '@/shared/ui/EmptyState'

import type { ApprovalOutcome } from '../../constants'

type Props = {
  outcome: ApprovalOutcome
  title: string
  description: string
  onAnswer: (outcome: ApprovalOutcome) => void
}

export const AutoAnswer = (props: Props) => {
  const { outcome, title, description, onAnswer } = props
  const sent = useRef(false)

  useEffect(() => {
    if (sent.current) return
    sent.current = true
    onAnswer(outcome)
  }, [outcome, onAnswer])

  return <EmptyState description={description} title={title} />
}
