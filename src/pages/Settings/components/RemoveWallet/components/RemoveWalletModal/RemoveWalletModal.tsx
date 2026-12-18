import { useState } from 'react'

import { Button } from '@/shared/ui/Button'
import { Modal } from '@/shared/ui/Modal'

import { RemoveWalletCopyDictionary } from '../../lib/RemoveWalletCopyDictionary'

import s from './RemoveWalletModal.module.scss'

type Props = {
  onConfirm: () => Promise<void>
  onClose: () => void
}

export const RemoveWalletModal = (props: Props) => {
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
            {RemoveWalletCopyDictionary.cancel}
          </Button>
          <Button
            fullWidth
            loading={pending}
            onClick={() => void confirm()}
            variant="negative"
          >
            {RemoveWalletCopyDictionary.confirm}
          </Button>
        </>
      }
      onClose={onClose}
      title={RemoveWalletCopyDictionary.confirmTitle}
    >
      <p className={s.body}>{RemoveWalletCopyDictionary.confirmBody}</p>
      {failed && (
        <p className={s.error} role="alert">
          {RemoveWalletCopyDictionary.failed}
        </p>
      )}
    </Modal>
  )
}
