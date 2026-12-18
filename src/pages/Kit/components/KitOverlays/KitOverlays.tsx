import { useModal } from '@/providers/ModalProvider'
import chevronDownSvg from '@/shared/assets/icons/arrows/chevron-down.svg?raw'
import { Button } from '@/shared/ui/Button'
import { Dropdown } from '@/shared/ui/Dropdown'
import { Icon } from '@/shared/ui/Icon'
import { Modal } from '@/shared/ui/Modal'
import { SummaryList } from '@/shared/ui/SummaryList'
import { toast } from '@/shared/ui/Toast'

import s from './KitOverlays.module.scss'

type SampleSheetProps = {
  title: string
  onClose: () => void
}

const SampleSheet = (props: SampleSheetProps) => {
  const { title, onClose } = props

  return (
    <Modal
      footer={
        <>
          <Button onClick={onClose} size="lg" variant="secondary">
            Reject
          </Button>
          <Button onClick={onClose} size="lg">
            Sign
          </Button>
        </>
      }
      onClose={onClose}
      title={title}
    >
      <SummaryList
        items={[
          { label: 'You send', value: '-20 USDC', tone: 'negative' },
          { label: 'Network', value: 'Solana' },
          { label: 'Counterparty', value: 'CWallet agent' },
        ]}
      />
    </Modal>
  )
}

export const KitOverlays = () => {
  const { openModal } = useModal()

  return (
    <div className={s.group}>
      <span className={s.label}>Overlays</span>
      <div className={s.wrap}>
        <Button
          onClick={() => openModal(SampleSheet, { title: 'Review transfer' })}
          size="sm"
          variant="secondary"
        >
          Open sheet
        </Button>
        <Button
          onClick={() =>
            toast.success('Transaction sent', {
              description: 'Waiting for confirmation',
            })
          }
          size="sm"
          variant="secondary"
        >
          Toast
        </Button>
        <Button
          onClick={() => toast.error('RPC unavailable')}
          size="sm"
          variant="secondary"
        >
          Error toast
        </Button>
        <Dropdown
          items={[
            { label: 'Settings', onSelect: () => undefined },
            { label: 'Lock', onSelect: () => undefined },
            {
              label: 'Reset wallet',
              onSelect: () => undefined,
              tone: 'negative',
            },
          ]}
          label="Menu"
          trigger={
            <span className={s.trigger}>
              Menu
              <Icon className={s.chevron} svg={chevronDownSvg} />
            </span>
          }
        />
      </div>
    </div>
  )
}
