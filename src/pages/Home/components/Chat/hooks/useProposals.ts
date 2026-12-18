import { useMemo } from 'react'

import { useModal } from '@/providers/ModalProvider'

import { ProposalReview } from '../components/ProposalReview'
import { createProposalQueue } from '../lib/createProposalQueue'

export const useProposals = (notify: (text: string, href?: string) => void) => {
  const { openModal, closeModal } = useModal()

  return useMemo(
    () =>
      createProposalQueue({
        present: (request, handlers) =>
          openModal(ProposalReview, { request, ...handlers }),
        close: closeModal,
        notify,
      }),
    [openModal, closeModal, notify]
  )
}
