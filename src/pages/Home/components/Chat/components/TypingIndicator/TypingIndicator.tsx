import { ChatCopyDictionary } from '../../constants'

import s from './TypingIndicator.module.scss'

export const TypingIndicator = () => (
  <div
    aria-label={ChatCopyDictionary.typing}
    className={s.typing}
    role="status"
  >
    <span className={s.dot} />
    <span className={s.dot} />
    <span className={s.dot} />
  </div>
)
