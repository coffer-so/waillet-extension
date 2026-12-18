import type { SignRequest } from '@/shared/types/review'

import type { ReviewStamp } from './types'

export const reviewStamps = new WeakMap<SignRequest, ReviewStamp>()
