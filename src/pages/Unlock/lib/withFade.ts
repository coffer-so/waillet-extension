const SETTLE_MS = 40

const settle = () => new Promise((resolve) => setTimeout(resolve, SETTLE_MS))

export const withFade = async (update: () => Promise<boolean>) => {
  if (
    typeof document.startViewTransition !== 'function' ||
    matchMedia('(prefers-reduced-motion: reduce)').matches
  ) {
    return update()
  }
  let done = false
  const transition = document.startViewTransition(async () => {
    done = await update()
    if (!done) throw new Error('Unlock failed')
    await settle()
  })
  await transition.updateCallbackDone.catch(() => undefined)
  return done
}
