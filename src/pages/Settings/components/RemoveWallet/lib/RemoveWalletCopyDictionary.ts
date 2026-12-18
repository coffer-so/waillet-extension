export const RemoveWalletCopyDictionary = {
  title: 'Remove this wallet',
  description:
    'Removes only this wallet from the device. Your other wallets stay and the next one opens locked.',
  action: 'Remove this wallet',
  confirmTitle: 'Remove this wallet?',
  confirmBody:
    'Waillet forgets this wallet and its name on this device. Only its recovery phrase can restore it.',
  confirm: 'Remove',
  cancel: 'Cancel',
  failed: 'Could not remove the wallet. Try again.',
} as const satisfies Record<string, string>
