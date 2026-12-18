export const ResetWalletCopyDictionary = {
  title: 'Reset wallet',
  description:
    'Removes every wallet, connected sites and chat from this device.',
  action: 'Reset wallet',
  confirmTitle: 'Reset wallet?',
  confirmBody:
    'Waillet forgets every wallet on this device. Only your recovery phrases can restore them.',
  confirm: 'Reset',
  cancel: 'Cancel',
  failed: 'Could not reset the wallet. Try again.',
} as const satisfies Record<string, string>
