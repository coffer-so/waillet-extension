import type { ReactNode } from 'react'

import arrowLeftSvg from '@/shared/assets/icons/arrows/arrow-left.svg?raw'
import { Icon } from '@/shared/ui/Icon'
import { IconActionButton } from '@/shared/ui/IconActionButton'

import { OnboardingCopyDictionary } from '../../lib/OnboardingCopyDictionary'

import s from './OnboardingStep.module.scss'

type Props = {
  title: string
  subtitle?: string
  onBack?: () => void
  children?: ReactNode
  footer?: ReactNode
}

export const OnboardingStep = (props: Props) => {
  const { title, subtitle, onBack, children, footer } = props

  return (
    <section className={s.step}>
      {onBack && (
        <IconActionButton
          className={s.back}
          icon={<Icon svg={arrowLeftSvg} />}
          label={OnboardingCopyDictionary.back}
          onClick={onBack}
        />
      )}
      <header className={s.header}>
        <h1 className={s.title}>{title}</h1>
        {subtitle && <p className={s.subtitle}>{subtitle}</p>}
      </header>
      <div className={s.body}>{children}</div>
      {footer && <footer className={s.footer}>{footer}</footer>}
    </section>
  )
}
