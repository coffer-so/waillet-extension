import explorerSvg from '@/shared/assets/icons/actions/explorer.svg?raw'
import { Icon } from '@/shared/ui/Icon'

import { ChatCopyDictionary } from '../../constants'
import type { NoticeData } from '../../constants'

import s from './NoticeLine.module.scss'

type Props = NoticeData

export const NoticeLine = (props: Props) => {
  const { text, href } = props

  return (
    <div className={s.notice}>
      <p className={s.text}>{text}</p>
      {href && (
        <a className={s.link} href={href} rel="noreferrer" target="_blank">
          <span>{ChatCopyDictionary.explorer}</span>
          <Icon svg={explorerSvg} />
        </a>
      )}
    </div>
  )
}
