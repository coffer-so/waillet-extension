import { normalizeAmount } from './sendText'

export type AaveIntent = {
  kind: 'aave'
  operation: 'supply' | 'withdraw' | 'borrow' | 'repay'
  asset: 'USDC' | 'WAVAX'
  amount: string
}

const verbs: Record<AaveIntent['operation'] | 'swap', readonly string[]> = {
  withdraw: [
    'withdraw',
    'withdrawal',
    'redeem',
    'выведи',
    'вывести',
    'сними',
    'снять',
    'забери',
    'забрать',
    'вывод',
    'retira',
    'retirar',
    'retire',
    'retirer',
    'saque',
    'sacar',
    'abheben',
  ],
  supply: [
    'supply',
    'deposit',
    'внеси',
    'внести',
    'положи',
    'положить',
    'задепозить',
    'задепай',
    'deposita',
    'depositar',
    'dépose',
    'déposer',
    'deposite',
    'einzahlen',
  ],
  borrow: [
    'borrow',
    'займи',
    'занять',
    'возьми',
    'взять',
    'emprunte',
    'emprunter',
    'leihe',
    'leihen',
  ],
  repay: [
    'repay',
    'погаси',
    'погасить',
    'верни',
    'reembolsa',
    'reembolsar',
    'rembourse',
    'rembourser',
    'pague',
    'tilge',
    'tilgen',
  ],
  swap: [
    'swap',
    'exchange',
    'обменяй',
    'свапни',
    'поменяй',
    'обменять',
    'cambia',
    'intercambia',
    'échange',
    'troque',
    'tausche',
  ],
}
const operations = Object.keys(verbs) as (keyof typeof verbs)[]
const all = new Set([
  'all',
  'everything',
  'max',
  'maximum',
  'все',
  'всё',
  'весь',
  'всю',
  'полностью',
  'максимум',
  'todo',
  'todos',
  'tudo',
  'tous',
  'tout',
  'alle',
  'alles',
  'máximo',
  'maximal',
])
const fillers = new Set([
  'a',
  'the',
  'on',
  'in',
  'my',
  'of',
  'from',
  'to',
  'into',
  'for',
  'account',
  'balance',
  'position',
  'via',
  'please',
  'avalanche',
  'v3',
  'мои',
  'мою',
  'мой',
  'мне',
  'моего',
  'с',
  'со',
  'на',
  'из',
  'в',
  'у',
  'меня',
  'аккаунта',
  'счёта',
  'счета',
  'баланс',
  'позицию',
  'пожалуйста',
  'через',
  'сети',
  'mis',
  'mi',
  'de',
  'del',
  'en',
  'los',
  'cuenta',
  'saldo',
  'mes',
  'mon',
  'du',
  'des',
  'sur',
  'compte',
  'solde',
  'os',
  'meus',
  'minha',
  'da',
  'do',
  'na',
  'conta',
  'meine',
  'mein',
  'von',
  'bei',
  'auf',
  'aus',
  'konto',
  'bitte',
])
const underlying = (symbol: string) => {
  if (symbol === 'usdc' || symbol === 'юсдс') return 'USDC'
  if (symbol === 'wavax') return 'WAVAX'
  return null
}
const receipt = (symbol: string) => {
  if (symbol === 'aavausdc' || symbol === 'ausdc') return 'USDC'
  if (symbol === 'aavawavax' || symbol === 'awavax') return 'WAVAX'
  return null
}

// Bind only the user's current instruction. A receipt-token redemption must
// name the matching underlying and can only call Pool.withdraw.
export const parseAaveIntent = (text: string): AaveIntent | null => {
  const clean = text
    .trim()
    .toLowerCase()
    .replace(/[?!.]$/, '')
    .trim()
    .replace(/^(?:please|пожалуйста|por favor|s['’]il te plaît|bitte),?\s+/, '')
    .replace(
      /^(?:can you|could you|would you|let['’]?s|i want to|давай|можешь|я хочу|хочу)\s+/,
      ''
    )
    .replace(/^(?:please|пожалуйста),?\s+/, '')
    .replace(/^(?:pide prestado|pegue emprestado)\s+/, 'borrow ')
    .replace(/^hebe\s+(.+)\s+ab$/, 'abheben $1')
    .replace(/^zahle\s+(.+)\s+ein$/, 'einzahlen $1')
  if (clean.length > 256) return null
  let op: keyof typeof verbs | undefined
  let amount: string | null = null
  let protocol = false
  let asset: AaveIntent['asset'] | null = null
  let aToken: AaveIntent['asset'] | null = null
  for (const token of clean.split(/\s+/)) {
    if (fillers.has(token)) continue
    if (['aave', 'ааве', "d'aave", 'd’aave'].includes(token)) {
      if (protocol) return null
      protocol = true
      continue
    }
    const verb = operations.find((key) => verbs[key].includes(token))
    if (verb) {
      if (op) return null
      op = verb
      continue
    }
    const symbol = underlying(token)
    if (symbol) {
      if (asset) return null
      asset = symbol
      continue
    }
    const supplied = receipt(token)
    if (supplied) {
      if (aToken || asset) return null
      aToken = supplied
      continue
    }
    if (amount) return null
    amount = all.has(token) ? 'all' : normalizeAmount(token)
    if (!amount) return null
  }
  if (!op || !amount) return null
  if (op === 'swap') {
    if (!aToken || aToken !== asset) return null
    op = 'withdraw'
  } else if (aToken) {
    if (op !== 'withdraw' || (asset && asset !== aToken)) return null
    asset = aToken
  } else if (!protocol) return null
  if (!asset || (amount === 'all' && op !== 'withdraw')) return null
  return { kind: 'aave', operation: op, asset, amount }
}
