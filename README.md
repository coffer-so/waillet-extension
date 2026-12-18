# Waillet extension

Waillet is a Chrome wallet for Solana and Avalanche. It shows balances, answers DeFi questions, and lets you review supported transfers and swaps before signing locally.

[Download the Chrome ZIP](https://github.com/coffer-so/waillet-extension/raw/refs/heads/main/releases/waillet-chrome.zip) or build it with Node.js 22 and `npm ci && npm run zip` (output in `.output/`). Unzip it, open `chrome://extensions`, enable **Developer mode**, click **Load unpacked** and select the extracted folder containing `manifest.json`.

Made by the [Coffer team](https://coffer.so) · [@sepezho](https://x.com/sepezho) · [@fiezzyy](https://x.com/fiezzyy)

## Setup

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

## Plan

`docs/plans/2026-12-18-waillet-extension-mvp.md`
