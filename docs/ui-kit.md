# Wallet UI kit

The kit lives in `src/shared/ui`. Each component is written fresh. Its metrics come from the Coffer frontend at `bdd3eda4` (branch `dev`), using the frontend's phone layout (≤549 px) as the only layout. Plan §2.1 decisions are cited by heading. Frontend paths are relative to `frontend/src`.

The dev-only page `sidepanel.html#/kit` (`src/pages/Kit`) renders every component in both themes.

## Foundations

- **Tokens** (`src/shared/assets/styles/main.scss`). The scale tokens, the `@font-face` rules and the base reset are copied from the frontend. Light (White Gold) is the default and is declared on `:root, [data-theme='light']`. Dark (Dark Gold) is declared on `[data-theme='dark']`. Both blocks define the same token set: the frontend's `[data-theme='light']` and bare `:root` blocks. §2.1 _Themes_. Three tokens were added to the theme-independent block so that modules carry no hex: `--positive-tone-hover`, `--negative-tone-hover` and `--tone-ink` (the white ink on green, red and identity fills).
- **SCSS** (`_variables.scss`, `_mixins.scss`). These are copied with their comments removed. The mixins are trimmed to the §2.2 list. Modules write `@use 'mixins' as *;` and `@use 'variables' as *;`.
- **Fonts**. `Gambetta-Variable.woff2` and `GeneralSans-Variable.woff2` are bundled because the CSP allows no remote fonts. §2.1 _Typography_.
- **Icons** (`src/shared/assets/icons`). These are a subset of `shared/assets/icons`. Import them as `?raw` and render them through `Icon`, because the test config does not load svgr.
- **Theme** (`src/shared/hooks/useTheme.ts`). `useTheme(): { theme, setTheme }`. `browser.storage.local[StorageKeys.theme]` is the source of truth and is mirrored to `localStorage['waillet-theme']`. Without a stored value, the theme follows `prefers-color-scheme`. `public/theme-init.js` applies the mirror before the first paint, because extension pages forbid inline scripts. Reference: `shared/hooks/useTheme.ts`, `index.html` bootstrap.
- **Clipboard** (`src/shared/hooks/useClipboard.ts`). `useClipboard(): { copy(text): Promise<void>; copied: boolean }`. `copied` resets after 1.5 s.
- **Format** (`src/shared/utils/format.ts`):
  - `formatTokenAmount(raw, decimals, maximumFractionDigits = 4)` uses integer rounding (half up), `,` thousands separators and trimmed zeros, and shows `<0.0001` for dust.
  - `shortenAddress(address, head = 4, tail = 4)` returns `6Mu7…y1Q8`.
  - `formatSignedDelta(raw, decimals, symbol)` returns `-20 USDC` or `+0.5 SOL`.

## Icon

`Icon { svg: string; className? }`

Renders a raw SVG string inside an `aria-hidden` span. The span is 16 px by default, and the owner's class resizes it. Icons draw in `currentColor`.

- Decision: shared plumbing for every icon (no §2.1 entry).
- Reference: `shared/assets/icons`.

## Button

`Button { variant?: 'primary' | 'secondary' | 'positive' | 'negative'; size?: 'sm' | 'md' | 'lg'; loading?; fullWidth?; as?: 'button' | 'a' }`, plus the native button or anchor props.

- Pill shape, weight 500.
- `loading` disables the button, sets `aria-busy="true"` and shows `Spinner`. On an `a`, it sets `aria-disabled`.
- Phone metrics:
  - `sm` is 36 px with radius 10 and 13 px text;
  - `md` is 38 px;
  - `lg` is 46 px;
  - horizontal padding is 24 px.

  These differ from §2.1's desktop 42/50 px and 40 px padding.

- Hover lifts by 1 px. Disabled is 40 % opacity.
- Decision: §2.1 _Buttons_.
- Reference: `shared/ui/Button`.

## IconActionButton

`IconActionButton { icon: ReactNode; label: string; active? }`, plus the native button props.

The round 40 px control from the `header-control` mixin: card fill, hairline and a gold icon. `label` becomes the `aria-label` and the `title`.

- Decision: §2.1 _Controls_ (icon buttons) and _Header_.
- Reference: `shared/ui/IconActionButton`, mixin `header-control`.

## Input

`Input`: the native input props plus `ref` as a plain prop.

This is the only text-field primitive. It is 40 px on field fill, with radius 10 and a hairline that turns gold on focus. With `inputMode="decimal"`, a comma becomes a dot in the event before `onChange` runs. `aria-invalid` paints the error border.

- Decision: §2.1 _Controls_ (inputs) and Global Constraints (every text field renders `Input`).
- Reference: `shared/ui/Input`.

## InputField

`InputField { label: string; hint?: string; error?: string }`, plus the `Input` props.

A caption label above an `Input` and a hint or error line below it. The error replaces the hint and sets `aria-invalid`. The note is linked through `aria-describedby`.

- Decision: §2.1 _Hierarchy_ (metadata in caption).
- Reference: `shared/ui/InputField`.

## Tabs

`Tabs<T extends string> { items: { value: T; label: string }[]; value: T; onChange(value: T) }`

A full-width segmented control:

- a `--control-fill` track with 3 px padding and radius 12;
- a sliding gold indicator with radius 11, positioned by `--tabs-active-index` on the track;
- tabs of 34 px at 13 px/600.

It renders `role="tablist"` with `role="tab"` items.

- Decision: §2.1 _Controls_ (segmented tabs).
- Reference: `shared/ui/Tabs` (phone values).

## FilterTabs

`FilterTabs<T extends string>`, with the same API as `Tabs`.

Text tabs at 14 px/500 for list toolbars. They are secondary when idle. The active tab takes the text colour and a 3 px underline.

- Decision: §2.1 _Lists_ (list toolbar filter tabs).
- Reference: `shared/ui/Tabs` `.tabs-underline` and the Explore toolbar.

## Panel

`Panel { title?: ReactNode; action?: ReactNode; children }`

A content card from `surface-card`: panel fill, hairline, `--radius-lg` and no shadow. The optional heading row has the title on the left and an action on the right.

- Decision: §2.1 _Surfaces_.
- Reference: `shared/ui/Panel`, mixin `surface-card`.

## ListRow

`ListRow { avatar; title; subtitle?; badge?; primaryValue?; secondaryValue?; onClick?; action?: { label; icon; onClick() } }`

A flat row on the page background:

- a 40 px rounded-square avatar;
- the title with an optional badge, and a muted caption subtitle;
- right-aligned values, with the primary in `--accent-link` and the secondary in the text colour.

`onClick` makes the main area a button. The trailing `action` is a separate round 32 px gold-icon button, so it never triggers the row click.

- Decision: §2.1 _Lists_.
- Reference: the Explore pool row.

## SummaryList

`SummaryList { items: { label: string; value: ReactNode; tone?: 'default' | 'positive' | 'negative' | 'warning' }[] }`

A `ul` of label/value rows separated by hairlines. Labels are secondary captions. Values are right-aligned at 600. A tone colours the value with success, error or warning.

- Decision: §2.1 _Hierarchy_. Used by the review sheet.
- Reference: `shared/ui/SummaryList`.

## Badge

`Badge { tone?: 'gold' | 'positive' | 'negative' | 'warning'; children }`

A soft tinted pill at 11 px/500. `gold` is the soft-gold `RWA` style with `--accent-link` text.

- Decision: §2.1 _Lists_ (soft-gold pill badge).
- Reference: `shared/ui/Badge`, RWA badge.

## TokenIcon

`TokenIcon { symbol: string; imageUrl?: string | null; size?: number }`

A round icon, 40 px by default. Without an image, or once the image fails, it shows the first letter on an identity colour hashed from the symbol. That colour is data, not a theme token. The fallback keeps `role="img"` with the symbol as its label.

- Decision: §2.1 _Hierarchy_ (identity colours are data).
- Reference: `shared/ui/TokenIcon`.

## CopyableAddress

`CopyableAddress { address: string; head?: number; tail?: number }`

A button that shows `shortenAddress(address)` in General Sans with a copy icon. A click copies the full value. While `copied` is set, the icon turns into a gold check. The full address is in the `title`.

- Decision: §2.1 _Typography_ (addresses in General Sans, no monospace).
- Reference: `shared/ui/CopyableAddress`.

## Skeleton

`Skeleton { width?; height?; circle? }`

An opaque `--skeleton-base` bar with a moving `--skeleton-sheen`. It is `aria-hidden`.

- Reference: `shared/ui/Skeleton`.

## Spinner

`Spinner { label?; className? }`

A 16 px spinning ring in `currentColor`, with `role="status"` and the label `Loading`. It slows down under reduced motion.

- Reference: `shared/ui/Spinner`, `icons/status/spinner.svg`.

## Switch

`Switch { checked: boolean; onChange(checked: boolean); label: string; disabled? }`

A `role="switch"` button, 44×24, with a strong-hairline track that turns gold when on and a `--tone-ink` knob.

- Reference: `shared/ui/Switch`.

## EmptyState

`EmptyState { title: string; description?; icon?; action? }`

A centred title at 18 px, a secondary description and an optional action. It has no card chrome.

- Reference: `shared/ui/EmptyState` (plain variant).

## Modal

`Modal { title: ReactNode; onClose(): void; children?; footer? }`

In the side panel, every modal is a bottom sheet. It is portalled to `body` with `role="dialog"`, `aria-modal` and `data-placement="bottom"`:

- a `--bg-overlay` backdrop with a 14 px blur;
- a full-width sheet on the page ground, with `--radius-2xl` top corners, `--shadow-modal` and a grabber;
- a subhead title with a round close button;
- a scrolling body;
- an optional `footer`, where the actions sit side by side (Sign / Reject).

Escape and a click on the overlay call `onClose`. The sheet reads `closing` from `ModalPresenceContext` and plays the 220 ms exit with `data-state="closing"`.

- Decision: §2.1 _Modals_.
- Reference: `shared/ui/Modal` (phone sheet).

## ModalProvider (`src/providers/ModalProvider`)

`ModalProvider { children }` and `useModal(): { openModal<P>(Component, props: P): void; closeModal(): void }`

Only one modal is open at a time:

- The opened component receives `onClose` (which is `closeModal`) in its props.
- `closeModal` marks the modal as closing and unmounts it after 220 ms.
- Opening a new modal replaces the current one at once, even during an exit.

There is no URL sync, registry or stacking.

- Decision: §2.1 _Modals_.
- Reference: `providers/ModalProvider`, without the registry or the wallet-connect stack.

## Dropdown

`Dropdown { trigger: ReactNode; items: { label: string; onSelect(): void; tone?: 'default' | 'negative' }[]; label?: string; align?: 'start' | 'end' }`

`trigger` is the content of the trigger button, so do not pass another button. The menu:

- is a `role="menu"` on `dropdown-surface`;
- is placed absolutely under the trigger, aligned to its end by default;
- holds 36 px `menuitem`s, and a `negative` item is red.

It closes on selection, on an outside pointer-down and on Escape.

- Decision: §2.1 _Surfaces_ (menus are opaque `dropdown-surface`).
- Reference: `shared/ui/Dropdown`.

## Toast

`Toaster` (mount it once per page) and `toast` (re-exported from sonner).

The toasts are unstyled sonner toasts, re-skinned with tokens:

- an elevated card with a hairline and a radius of 16;
- the shadow is coloured through `--shadow-rgb`;
- a 13 px/600 title and a secondary caption description;
- token-coloured icons for success, error and warning, and `Spinner` while loading.

They sit at the bottom centre.

- Reference: `shared/ui/Toast`.
