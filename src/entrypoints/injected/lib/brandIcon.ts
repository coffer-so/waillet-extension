import type { WalletIcon } from '@wallet-standard/base'

const svg =
  '<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 96 96">' +
  '<rect width="96" height="96" rx="24" fill="#E3B341"/>' +
  '<path d="M64 33.5A22 22 0 1 0 64 62.5" fill="none" stroke="#1A1408" stroke-width="11" stroke-linecap="round"/>' +
  '</svg>'

export const BRAND_ICON: WalletIcon = `data:image/svg+xml;base64,${btoa(svg)}`
