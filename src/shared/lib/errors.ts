export class LockedError extends Error {
  override name = 'LockedError'
  constructor(message = 'Wallet is locked') {
    super(message)
  }
}

export class StaleReviewError extends Error {
  override name = 'StaleReviewError'
  constructor(message = 'Review is out of date') {
    super(message)
  }
}

export class ChainNotAllowedError extends Error {
  override name = 'ChainNotAllowedError'
  constructor(message = 'Chain not supported') {
    super(message)
  }
}

export class UserRejectedError extends Error {
  override name = 'UserRejectedError'
  constructor(message = 'User rejected the request') {
    super(message)
  }
}
