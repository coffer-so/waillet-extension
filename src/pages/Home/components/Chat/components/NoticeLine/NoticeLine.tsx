import explorerSvg from '@/shared/assets/icons/actions/explorer.svg?raw'
import { Icon } from '@/shared/ui/Icon'

import { ChatCopyDictionary } from '../../constants'
import type { NoticeData } from '../../constants'

import s from './NoticeLine.module.scss'

type Props = {
  data: NoticeData
}

export const NoticeLine = (props: Props) => {
  const { data } = props

  return (
    <div className={s.notice}>
      <p className={s.text}>{data.text}</p>
      {data.href && (
        <a className={s.link} href={data.href} rel="noreferrer" target="_blank">
          <span>{ChatCopyDictionary.explorer}</span>
          <Icon svg={explorerSvg} />
        </a>
      )}
    </div>
  )
}
