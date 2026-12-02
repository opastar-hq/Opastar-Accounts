# Opastar Account (`accounts.opastar.com`)

The central identity and account management portal for **Opastar** (`opastar.com`). Every Opastar product—including **kespend** (`kespend.opastar.com`) and upcoming Opastar apps—uses this portal for registration, sign-in, verification, recovery, and account security management.

## Design System & Brand Alignment

- **Tokens (`src/design/tokens.css`)**: Tailwind CSS v4 with `@custom-variant dark (&:where(.dark, .dark *));` and exact Light & **Midnight Ocean** (`#031726`) Dark tokens matching `opastar.com`.
- **Theme Persistence**: Segmented `Light / Dark / Auto` switcher persisted under `localStorage` key `opastar-theme`, paired with a pre-paint inline script in `index.html` for zero theme flash.
- **Logo Handling (`src/design/components/Logo.tsx`)**: Renders the Opastar `S+O` PNG untouched via `<img>` (`object-contain`) and applies the `#opastar-logo-dark` `<feColorMatrix>` SVG filter in dark mode to convert only the black `S` to `#F7FBFC` while preserving transparent alpha and the teal `O` ring.
- **Content Isolation (`src/content/content.en.ts`)**: All visible UI strings live in a single typed dictionary.

## Routes

### Public Auth Screens
- `/signin` — Two-step email + password sign-in, passkey option, remember device, rate-limit countdown
- `/register` — Account creation with live 10-character password strength meter & rule checklist
- `/verify-email` — 6-digit `OtpInput`, link verification preview, 30s resend countdown
- `/forgot-password` — Privacy-preserving password recovery request
- `/reset-password` — New password form + expired/invalid link recovery (`?expired=1`)
- `/mfa` — Two-step authenticator OTP & single-use backup code challenge
- `/passkey` — WebAuthn passkey prompt with waiting & failure fallback states
- `/signed-out` — Clean sign-out confirmation
- `/authorize` — Third-party OAuth consent screen (with first-party `kespend` bypass note)
- `/locked`, `/session-expired`, `/error`, `*` — Dedicated lockout countdown, timeout, error, and 404 pages

### Signed-In Account Area
- `/account` — Overview, Security Checkup card, quick shortcuts, connected Opastar products
- `/account/profile` — Avatar upload/preview, display name, email change (re-auth + OTP), phone verification
- `/account/security` — Password change, Authenticator 2-step QR/manual setup & backup codes, Passkeys CRUD, security activity log
- `/account/devices` — Active browser/device cards and remote sign-out controls
- `/account/products` — `kespend` and ecosystem product status & disconnect controls
- `/account/privacy` — JSON personal data archive export & 3-step account deletion with 30-day grace period
- `/account/preferences` — Theme switcher & notification preferences

## Development

```bash
npm install
npm run dev
```

In development (`import.meta.env.DEV`), a collapsible **Preview** bar at the bottom-left allows jumping directly to any public auth state, error screen, or signed-in route, and toggling simulated network/rate-limit/lockout conditions.

## Future Backend Integration

Mock services in `src/services/` (`authService.ts`, `profileService.ts`, `securityService.ts`, `devicesService.ts`) mirror clean async boundaries ready to swap for Firebase Auth and Firestore without modifying UI components.
