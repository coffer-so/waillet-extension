import { ChainDictionary } from '@/shared/config/chains'
import { RpcError } from '@/shared/lib/messaging/protocol'
import type { PendingDappRequest } from '@/shared/lib/messaging/protocol'
import { Button } from '@/shared/ui/Button'
import { CopyableAddress } from '@/shared/ui/CopyableAddress'
import { Panel } from '@/shared/ui/Panel'
import { SummaryList } from '@/shared/ui/SummaryList'

import { ApprovalCopyDictionary } from '../../constants'
import type { ApprovalOutcome } from '../../constants'

import s from './ConnectApproval.module.scss'

type Props = {
  request: PendingDappRequest
  address: string
  onAnswer: (outcome: ApprovalOutcome) => void
}

export const ConnectApproval = (props: Props) => {
  const { request, address, onAnswer } = props

  return (
    <section className={s.connect}>
      <h1 className={s.title}>{ApprovalCopyDictionary.connectTitle}</h1>
      <Panel>
        <SummaryList
          items={[
            { label: ApprovalCopyDictionary.site, value: request.origin },
            {
              label: ApprovalCopyDictionary.network,
              value: ChainDictionary[request.chain].label,
            },
            {
              label: ApprovalCopyDictionary.account,
              value: <CopyableAddress address={address} />,
            },
          ]}
        />
      </Panel>
      <p className={s.text}>{ApprovalCopyDictionary.connectText}</p>
      <footer className={s.dock}>
        <Button
          fullWidth
          onClick={() => onAnswer({ error: RpcError.userRejected })}
          variant="secondary"
        >
          {ApprovalCopyDictionary.reject}
        </Button>
        <Button
          fullWidth
          onClick={() => onAnswer({ result: { accounts: [address] } })}
          variant="primary"
        >
          {ApprovalCopyDictionary.approve}
        </Button>
      </footer>
    </section>
  )
}
