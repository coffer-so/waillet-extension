# Waillet extension

Waillet is a Chrome wallet for Solana and Avalanche. Manage multiple wallets, check balances and DeFi positions, and review swaps, transfers and lending actions before signing locally.

[Download the Chrome ZIP](https://github.com/coffer-so/waillet-extension/raw/refs/heads/main/releases/waillet-chrome.zip) or build it with Node.js 22 and `npm ci && npm run zip` (output in `.output/`). Unzip it, open `chrome://extensions`, enable **Developer mode**, click **Load unpacked** and select the extracted folder containing `manifest.json`.

Made by the [Coffer team](https://coffer.so) · [@sepezho](https://x.com/sepezho) · [@fiezzyy](https://x.com/fiezzyy)

## Setup

The active chat keeps up to 24 question and answer pairs per wallet and device. An explicit new chat clears that history. To prepare a transfer, try `0.01 сол отправь сюда ADDRESS` or `send 0.01 SOL here ADDRESS` with the full destination. Check the recipient, amount, token and network before signing. A short follow-up such as `делай` can reopen the previous Solana draft in the same live chat. It cannot sign or send funds.

```sh
npm install
cp .env.example .env
```

## Scripts

| Command             | What it does                                      |
| ------------------- | ------------------------------------------------- |
| `npm run dev`       | WXT dev mode with reload                          |
| `npm run build`     | production build into `.output/chrome-mv3`        |
| `npm run zip`       | packaged build                                    |
| `npm run typecheck` | `wxt prepare` and `tsc --noEmit`                  |
| `npm run lint`      | ESLint with the layer boundary rules              |
| `npm test`          | Vitest, `node` and `dom` projects                 |
| `npm run e2e`       | Playwright smoke test against the built extension |

## Load the build

1. `npm run build`
2. Open `chrome://extensions`, enable Developer mode, click **Load unpacked** and pick `.output/chrome-mv3`.
3. Click the Waillet toolbar icon to open the side panel.

## Backend

The agent API base URL comes from `VITE_AGENT_API_URL` (default `https://waillet-be.coffer.so`). Release builds only accept this exact HTTPS origin. Development allows explicit HTTP loopback. Wallet prices come from one fixed public Waillet feed without sending watched mints. The extension does not request token pictures.

## One-message swaps

Try `Swap 0.1 SOL to USDC`, `swap 25% of my SOL to USDC` or `свапни половину SOL на USDC`. The chat checks spendable funds, reserves 0.01 SOL when sizing a share, and compares available prices. Choose a route to build and simulate in the wallet. Verify the final minimum and fees before **Sign**. A separate quote is optional. Indicative prices can differ from a fresh local route.

The Solana builders support Coffer, direct Jupiter SOL/USDC routes through Raydium V4 and Kamino Main Market SOL/USDC. Pool creation uses a separate wrap step and a 50/50 SOL/USDC pool. Check the starting price yourself. If you stop after wrapping, wSOL remains in your wallet.

On Avalanche try `What’s my Aave position?`, `Withdraw all USDC from Aave` or `Swap 25% of my AVAX to USDT`. Deposits and variable debt are tracked separately for USDC and WAVAX. A full redemption of aAvaUSDC returns USDC to the active account. Direct Uniswap V3 routes compare available fee tiers from AVAX or WAVAX to USDC, USDT, WETH.e and BTC.b. Relative AVAX swaps leave 0.02 AVAX for gas. Each approval or transaction needs its own review. Unsupported or unverifiable routes stay blocked.

For an update, extract the ZIP to the same folder and click **Reload** in the extensions manager (`dia://extensions` in Dia). Keep your recovery backup before changing installations. Never paste recovery words into chat.

## Plan

`docs/plans/2026-12-18-waillet-extension-mvp.md`
