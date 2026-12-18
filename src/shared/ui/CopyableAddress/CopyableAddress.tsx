import cn from 'classnames'

import copySvg from '@/shared/assets/icons/actions/copy.svg?raw'
import checkSvg from '@/shared/assets/icons/status/check.svg?raw'
import { useClipboard } from '@/shared/hooks/useClipboard'
import { Icon } from '@/shared/ui/Icon'
import { shortenAddress } from '@/shared/utils/format'

import s from './CopyableAddress.module.scss'

type Props = {
  address: string
  head?: number
  tail?: number
  className?: string
}

export const CopyableAddress = (props: Props) => {
  const { address, head, tail, className } = props
  const { copy, copied } = useClipboard()

  return (
    <button
      className={cn(s.root, { [s.copied as string]: copied }, className)}
      onClick={() => {
        copy(address).catch(() => undefined)
      }}
      title={address}
      type="button"
    >
      <span>{shortenAddress(address, head, tail)}</span>
      <Icon className={s.icon} svg={copied ? checkSvg : copySvg} />
    </button>
  )
}
