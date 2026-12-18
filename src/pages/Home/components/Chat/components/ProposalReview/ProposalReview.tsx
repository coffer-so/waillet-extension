import type { ExecuteOutcome } from '@/features/ActionReview'
import { ReviewSheet } from '@/features/ActionReview'
import type { SignRequest } from '@/shared/types/review'

type Props = {
  request: SignRequest
  onReject: () => void
  onComplete: (outcome: ExecuteOutcome) => void
  onDismiss: () => void
  onClose: () => void
}

export const ProposalReview = (props: Props) => {
  const { request, onReject, onComplete, onDismiss, onClose } = props

  const handleClose = () => {
    onDismiss()
    onClose()
  }

  return (
    <ReviewSheet
      onClose={handleClose}
      onComplete={onComplete}
      onReject={onReject}
      request={request}
    />
  )
}
