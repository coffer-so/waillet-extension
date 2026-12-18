import { BRAND_ICON } from './brandIcon'

export const announceEip6963 = (provider: unknown) => {
  const info = Object.freeze({
    uuid: crypto.randomUUID(),
    name: 'Waillet',
    icon: BRAND_ICON,
    rdns: 'so.coffer.waillet',
  })
  const detail = Object.freeze({ info, provider })
  const announce = () => {
    window.dispatchEvent(
      new CustomEvent('eip6963:announceProvider', { detail })
    )
  }
  window.addEventListener('eip6963:requestProvider', announce)
  announce()
}
