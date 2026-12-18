import { type FormEvent, useState } from 'react'

import { Button } from '@/shared/ui/Button'
import { InputField } from '@/shared/ui/InputField'
import { Modal } from '@/shared/ui/Modal'

import {
  ACCOUNT_NAME_MAX_LENGTH,
  DEFAULT_ACCOUNT_NAME,
  saveAccountName,
} from '../../lib/useAccountName'

import s from './RenameAccountModal.module.scss'

type Props = {
  account: string
  name: string
  onClose: () => void
}

const RenameAccountCopyDictionary = {
  title: 'Rename account',
  label: 'Account name',
  hint: 'Stored only on this device.',
  save: 'Save',
} as const satisfies Record<string, string>

export const RenameAccountModal = (props: Props) => {
  const { name, onClose } = props
  const [value, setValue] = useState(name)
  const [saving, setSaving] = useState(false)

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setSaving(true)
    await saveAccountName(props.account, value).catch(() => undefined)
    onClose()
  }

  return (
    <Modal onClose={onClose} title={RenameAccountCopyDictionary.title}>
      <form
        className={s.form}
        noValidate
        onSubmit={(event) => void handleSubmit(event)}
      >
        <InputField
          autoComplete="off"
          autoFocus
          hint={RenameAccountCopyDictionary.hint}
          label={RenameAccountCopyDictionary.label}
          maxLength={ACCOUNT_NAME_MAX_LENGTH}
          onChange={(event) => setValue(event.target.value)}
          placeholder={DEFAULT_ACCOUNT_NAME}
          value={value}
        />
        <Button fullWidth loading={saving} type="submit">
          {RenameAccountCopyDictionary.save}
        </Button>
      </form>
    </Modal>
  )
}
