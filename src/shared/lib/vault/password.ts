export const passwordRule =
  'Use 12+ characters with three character types or a 16+ character passphrase.'

export const strongPassword = (value: string): boolean => {
  const text = value.trim().normalize('NFKC')
  const chars = Array.from(text)
  if (chars.length < 12 || new Set(chars).size < 6) return false
  if (/^(.*)\1+$/u.test(text)) return false
  const types = [/\p{Lu}/u, /\p{Ll}/u, /\p{N}/u, /[^\p{L}\p{N}\s]/u]
  return (
    types.filter((type) => type.test(text)).length >= 3 ||
    (chars.length >= 16 && /\p{L}/u.test(text) && /[^\p{L}]/u.test(text))
  )
}
