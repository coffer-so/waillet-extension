import { AvalancheAddresses } from '@/shared/constants/tokens'
import type { SignRequest, WarningCode } from '@/shared/types/review'

export const ReviewTitleDictionary = {
  'solana.transaction': 'Review transaction',
  'solana.message': 'Sign message',
  'solana.signIn': 'Sign in request',
  'evm.transaction': 'Review transaction',
  'evm.typedData': 'Sign typed data',
  'evm.personalSign': 'Sign message',
} as const satisfies Record<SignRequest['kind'], string>

export const WarningDictionary = {
  unlimitedApproval: 'This approval lets the spender move all of this token.',
  permitSignature:
    'This signature lets the spender move your tokens without another transaction.',
  unknownProgram: 'This transaction calls a program Waillet does not know.',
  unknownContract: 'This transaction calls a contract Waillet does not know.',
  wouldFail: 'This request is expected to fail.',
  insufficientGas: 'Not enough balance to pay the network fee.',
  staleReview: 'The review is out of date. Check it again before signing.',
  transferHook: 'A token here runs its own transfer logic.',
} as const satisfies Record<WarningCode, string>

export const ReasonDictionary = {
  lookupTableUnavailable: 'An address lookup table could not be loaded.',
  simulationAccountsMissing: 'The simulation did not return every account.',
  mintUnavailable: 'Token details could not be loaded.',
  signInAddressMismatch: 'The sign-in request names another account.',
  signInDomainMissing: 'The sign-in request has no domain.',
  signInDomainMismatch: 'The sign-in domain does not match the site.',
  signInChainNotAllowed: 'The sign-in request is for another network.',
  messageIsTransaction: 'This message is a transaction in disguise.',
  unsupportedRequest: 'This request type is not supported.',
  unknownAsset: 'The asset of this action is not known.',
  supplyForAnotherAccount: 'The deposit goes to another account.',
  withdrawToAnotherAccount: 'The withdrawal goes to another account.',
  withdrawAll: 'This withdraws the whole position.',
  debtOfAnotherAccount: 'This borrows or repays for another account.',
  swapToAnotherAccount: 'The swap output goes to another account.',
  planRentTooLow:
    'The recipient account is empty and the amount is below its minimum balance.',
  planMintInvalid: 'The token mint does not match the transfer.',
  planUnsupportedExtension:
    'The token uses an extension Waillet does not support.',
  planAccountMissing: 'A token account in this transfer does not exist.',
  planAccountInvalid: 'A token account in this transfer is not as expected.',
  planAccountFrozen: 'A token account in this transfer is frozen.',
  planBalanceTooLow: 'The balance is too low for this transaction.',
  planWithdrawalChanged: 'The Aave position changed. Request a new withdrawal.',
  planWithdrawalRisk: 'The projected Aave health factor is below 1.2.',
  planWithdrawalUnavailable:
    'Could not verify the Aave withdrawal on Avalanche.',
  planSwapBalanceChanged:
    'Could not verify the share of your balance. Refresh this swap.',
  planRecipientInvalid: 'The recipient account cannot receive this token.',
  planRecipientContract: 'The recipient is a contract, not a wallet.',
  planTokenMissing: 'The token contract was not found.',
  planDecimalsMismatch: 'The token decimals do not match the transaction.',
  planAllowanceMissing: 'The swap router is not approved to spend this token.',
  planQuoteUnavailable: 'Could not verify the swap price on Avalanche.',
  planQuoteMismatch: 'The quoted price differs from the current pool price.',
  planQuoteExpired: 'This swap has expired. Refresh the swap to continue.',
  unknownFunction: 'The contract function is not known.',
  unknownContract: 'The contract is not known.',
  ownershipChange: 'This hands control of your account to someone else.',
  multipleRecipients: 'Funds go to more than one recipient.',
  feePayerNotWallet: 'Another account pays the fee for this transaction.',
  blockhashExpired:
    'This transaction has expired. Ask the site to create it again.',
} as const satisfies Record<string, string>

export const ReviewCopyDictionary = {
  sign: 'Sign',
  reject: 'Reject',
  done: 'Done',
  retry: 'Retry',
  checking: 'Checking request',
  reviewFailed: 'Could not check this request.',
  wouldFail: 'This request cannot be signed.',
  undetermined: 'Waillet could not fully check this request.',
  understand: 'I understand',
  youSend: 'You send',
  youReceive: 'You receive',
  approve: 'Approve',
  spender: 'Spender',
  unlimited: 'Unlimited',
  networkFee: 'Network fee',
  network: 'Network',
  requestedBy: 'Requested by',
  interactsWith: 'Interacts with',
  to: 'To',
  copyAddress: 'Copy address',
  agent: 'Waillet agent',
  refreshed: 'The review was refreshed. Check it and sign again.',
  signFailed: 'Signing failed.',
  locked: 'The wallet locked. Unlock it to sign.',
  explorer: 'View in explorer',
} as const satisfies Record<string, string>

export const KnownContractDictionary = {
  [AvalancheAddresses.aavePool]: 'Aave V3 Pool',
  [AvalancheAddresses.USDC]: 'USDC',
  [AvalancheAddresses.WAVAX]: 'WAVAX',
  [AvalancheAddresses.swapRouter]: 'Uniswap V3 Router',
} as const satisfies Record<string, string>

export const SignedContentDictionary = {
  message: 'Message',
  notReadable: 'This message is not readable text',
  domain: 'Domain',
  chainId: 'Chain ID',
  verifyingContract: 'Verifying contract',
  primaryType: 'Primary type',
} as const satisfies Record<string, string>

export const ExecutionStatusDictionary = {
  pending: 'Pending',
  confirmed: 'Confirmed',
  failed: 'Failed',
  unknown: 'Signed',
} as const satisfies Record<string, string>

export const UnlockCopyDictionary = {
  title: 'Wallet is locked',
  password: 'Password',
  unlock: 'Unlock',
  wrongPassword: 'Wrong password',
  required: 'Enter your password',
} as const satisfies Record<string, string>
