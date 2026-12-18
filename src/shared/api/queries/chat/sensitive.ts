import { wordlist } from '@scure/bip39/wordlists/english.js'

const english = new Set(wordlist)

// Keep in step with the server's user-input thresholds. A wallet recovery
// fragment is sensitive even without the full phrase or a valid checksum.
const includesKeyMaterial = (text: string) => {
  let run = 0
  let total = 0
  for (const [part] of text.matchAll(/[a-zA-Z0-9]+/g)) {
    if (part.length >= 64) return true
    // Numbered backup lists must not break consecutive dictionary words.
    if (/^[0-9]+$/.test(part)) continue
    if (english.has(part.toLowerCase())) {
      run += 1
      total += 1
      if (run >= 6 || total >= 12) return true
    } else {
      run = 0
    }
  }
  return text.split(',').length >= 32 || text.includes('PRIVATE KEY')
}

const isHidden = (character: string) => {
  const code = character.codePointAt(0)!
  return (
    (code < 32 && ![9, 10, 13].includes(code)) ||
    (code >= 127 && code <= 159) ||
    code === 0x034f ||
    /\p{Cf}/u.test(character)
  )
}

// Compare a copy only. Never lower-case or rewrite the outbound addresses.
export const containsSensitiveMaterial = (text: string) => {
  if ([...text].some(isHidden) || includesKeyMaterial(text)) return true
  const normalized = text.normalize('NFKD').toLowerCase().replace(/\p{M}/gu, '')
  if (includesKeyMaterial(normalized)) return true
  const tight = normalized.replace(/[\s*`]/gu, '')
  return (
    /(?:api_?key|private_?key|privkey|secret_?key|seed_?phrase|recovery_?phrase|mnemonic|passphrase|password|приватныиключ|сид[-_]?фраза|мнемоника)[:=]|token=|authorization:bearer|-----begin/.test(
      tight
    ) ||
    /(?:sk-or-v1-|sk-proj-|github_pat_|ghp_|xoxb-|crsr_|venice_inference_key_)/.test(
      tight
    ) ||
    /(?:^|[^a-z0-9])(?:sk-[a-z0-9_-]{13,}|eyj[a-z0-9_-]+\.[a-z0-9_-]+\.[a-z0-9_-]+|bearer\s+\S{12,})/.test(
      normalized
    ) ||
    /(?:^|[^a-z0-9+/])[a-z0-9+/]{43}=|[a-z0-9+/_-]{86}==/.test(normalized)
  )
}
