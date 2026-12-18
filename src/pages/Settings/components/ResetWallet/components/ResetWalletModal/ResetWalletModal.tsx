import { useState } from 'react'

import { Button } from '@/shared/ui/Button'
import { Modal } from '@/shared/ui/Modal'

import { ResetWalletCopyDictionary } from '../../lib/ResetWalletCopyDictionary'

import s from './ResetWalletModal.module.scss'

type Props = {
  onConfirm: () => Promise<void>
  onClose: () => void
}

export const ResetWalletModal = (props: Props) => {
  const { onConfirm, onClose } = props
  const [pending, setPending] = useState(false)
  const [failed, setFailed] = useState(false)

  const confirm = async () => {
    setPending(true)
    setFailed(false)
    try {
      await onConfirm()
      onClose()
    } catch {
      setFailed(true)
    } finally {
      setPending(false)
    }
  }

  return (
    <Modal
      footer={
        <>
          <Button
            disabled={pending}
            fullWidth
            onClick={onClose}
            variant="secondary"
          >
            {ResetWalletCopyDictionary.cancel}
          </Button>
          <Button
            fullWidth
            loading={pending}
            onClick={() => void confirm()}
            variant="negative"
          >
            {ResetWalletCopyDictionary.confirm}
          </Button>
        </>
      }
      onClose={onClose}
      title={ResetWalletCopyDictionary.confirmTitle}
    >
      <p className={s.body}>{ResetWalletCopyDictionary.confirmBody}</p>
      {failed && (
        <p className={s.error} role="alert">
          {ResetWalletCopyDictionary.failed}
        </p>
      )}
    </Modal>
  )
}
