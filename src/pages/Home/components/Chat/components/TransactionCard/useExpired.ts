import { useEffect, useState } from 'react'

export const useExpired = (expiresAtMs: number) => {
  const [expiredAt, setExpiredAt] = useState<number | null>(null)

  useEffect(() => {
    const remaining = Math.max(0, expiresAtMs - Date.now())
    const timer = setTimeout(() => setExpiredAt(expiresAtMs), remaining)
    return () => clearTimeout(timer)
  }, [expiresAtMs])

  return expiredAt === expiresAtMs
}
