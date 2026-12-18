import { act, renderHook, waitFor } from '@testing-library/react'
import { fakeBrowser } from 'wxt/testing/fake-browser'

import { StorageKeys } from '@/shared/lib/messaging/storageKeys'

import {
  useAccountName,
  saveAccountName,
  DEFAULT_ACCOUNT_NAME,
} from './useAccountName'

it('migrates a legacy name once and isolates rename and reset by wallet', async () => {
  const key = StorageKeys.accountName
  await fakeBrowser.storage.local.set({ [key]: 'Trading' })
  const { result, rerender } = renderHook(
    (account: string) => useAccountName(account),
    { initialProps: 'wallet-A' }
  )
  await waitFor(() => expect(result.current).toBe('Trading'))
  rerender('wallet-B')
  expect(result.current).toBe(DEFAULT_ACCOUNT_NAME)
  await act(async () => {
    await saveAccountName('wallet-B', 'Second')
  })
  await waitFor(() => expect(result.current).toBe('Second'))
  await act(async () => {
    await saveAccountName('wallet-A', '')
  })
  expect((await fakeBrowser.storage.local.get(key))[key]).toEqual({
    'wallet-B': 'Second',
  })
  rerender('wallet-A')
  expect(result.current).toBe(DEFAULT_ACCOUNT_NAME)
})
