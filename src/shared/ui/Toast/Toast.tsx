import { Toaster as SonnerToaster } from 'sonner'

import successSvg from '@/shared/assets/icons/status/success-circle.svg?raw'
import warningSvg from '@/shared/assets/icons/status/warning.svg?raw'
import { Icon } from '@/shared/ui/Icon'
import { Spinner } from '@/shared/ui/Spinner'

import s from './Toast.module.scss'

export const Toaster = () => (
  <SonnerToaster
    gap={8}
    icons={{
      success: <Icon className={s.successIcon} svg={successSvg} />,
      error: <Icon className={s.errorIcon} svg={warningSvg} />,
      warning: <Icon className={s.warningIcon} svg={warningSvg} />,
      loading: <Spinner className={s.loadingIcon} />,
    }}
    offset={16}
    position="bottom-center"
    toastOptions={{
      unstyled: true,
      classNames: {
        toast: s.toast,
        icon: s.icon,
        content: s.content,
        title: s.title,
        description: s.description,
        actionButton: s.action,
        cancelButton: s.cancel,
      },
    }}
  />
)
