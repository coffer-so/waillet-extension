import copySvg from '@/shared/assets/icons/actions/copy.svg?raw'
import checkSvg from '@/shared/assets/icons/status/check.svg?raw'
import { useClipboard } from '@/shared/hooks/useClipboard'
import { Icon } from '@/shared/ui/Icon'

import { ReviewCopyDictionary } from '../../../../../constants'

import s from './AddressValue.module.scss'

type Props = {
  address: string
  name?: string
}

export const AddressValue = (props: Props) => {
  const { address, name } = props
  const { copy, copied } = useClipboard()

  return (
    <span className={s.value}>
      {name && <span className={s.name}>{name}</span>}
      <span className={s.line}>
        <span className={s.address}>{address}</span>
        <button
          aria-label={ReviewCopyDictionary.copyAddress}
          className={s.copy}
          onClick={() => {
            copy(address).catch(() => undefined)
          }}
          type="button"
        >
          <Icon className={s.icon} svg={copied ? checkSvg : copySvg} />
        </button>
      </span>
    </span>
  )
}
