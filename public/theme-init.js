;(() => {
  const readStored = () => {
    try {
      return globalThis.localStorage.getItem('waillet-theme')
    } catch {
      return null
    }
  }
  const prefersDark = () =>
    typeof globalThis.matchMedia === 'function' &&
    globalThis.matchMedia('(prefers-color-scheme: dark)').matches
  const stored = readStored()
  const theme =
    stored === 'light' || stored === 'dark'
      ? stored
      : prefersDark()
        ? 'dark'
        : 'light'
  globalThis.document.documentElement.dataset.theme = theme
})()
