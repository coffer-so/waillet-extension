import cn from 'classnames'

import explorerSvg from '@/shared/assets/icons/actions/explorer.svg?raw'
import { Icon } from '@/shared/ui/Icon'

import { ChatCopyDictionary } from '../../constants'
import type { ChatEntry } from '../../constants'

import s from './ChatMessages.module.scss'

type Props = {
  entries: ChatEntry[]
}

export const ChatMessages = (props: Props) => {
  const { entries } = props

  if (entries.length === 0) {
    return <p className={s.empty}>{ChatCopyDictionary.empty}</p>
  }

  return (
    <ol aria-live="polite" className={s.list}>
      {entries.map((entry) => (
        <li key={entry.id} className={cn(s.entry, s[entry.role])}>
          <p className={s.text}>{entry.text}</p>
          {entry.href && (
            <a
              className={s.link}
              href={entry.href}
              rel="noreferrer"
              target="_blank"
            >
              <span>{ChatCopyDictionary.explorer}</span>
              <Icon svg={explorerSvg} />
            </a>
          )}
        </li>
      ))}
    </ol>
  )
}
