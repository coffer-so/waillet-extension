import warningSvg from '@/shared/assets/icons/status/warning.svg?raw'
import { Icon } from '@/shared/ui/Icon'
import { SummaryList } from '@/shared/ui/SummaryList'

import { SignedContentDictionary } from '../../../../../constants'
import type { SignedContent } from '../../../../../lib/signedContent'

import s from './SignedMessage.module.scss'

type Props = {
  content: SignedContent
}

export const SignedMessage = (props: Props) => {
  const { content } = props

  return (
    <section aria-label={SignedContentDictionary.message} className={s.message}>
      <p className={s.label}>{SignedContentDictionary.message}</p>
      {content.type === 'hex' && (
        <p className={s.warning}>
          <Icon className={s.warningIcon} svg={warningSvg} />
          <span>{SignedContentDictionary.notReadable}</span>
        </p>
      )}
      <div className={s.scroll}>
        {content.type === 'fields' ? (
          <SummaryList items={content.rows} />
        ) : (
          <pre className={s.text}>
            {content.type === 'text' ? content.text : content.hex}
          </pre>
        )}
      </div>
    </section>
  )
}
