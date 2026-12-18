export const ResetWalletCopyDictionary = {
  title: 'Reset wallet',
  description:
    'Removes the encrypted recovery phrase, connected sites and chat from this device.',
  action: 'Reset wallet',
  confirmTitle: 'Reset wallet?',
  confirmBody:
    'CWallet forgets this wallet on this device. Only your recovery phrase can restore it.',
  confirm: 'Reset',
  cancel: 'Cancel',
  failed: 'Could not reset the wallet. Try again.',
} as const satisfies Record<string, string>
