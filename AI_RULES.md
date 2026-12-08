# AI Rules - milemarket Smart Business

## Tech Stack (5-10 bullet points)

- **React 19 + TypeScript** – UI framework; all source code in `src/` with `.tsx` files; TypeScript strict mode enabled (`noEmit`, `isolatedModules`).
- **Vite 8** – Build tool and development server; HMR disabled in AI Studio; configure plugins in `vite.config.ts`.
- **Tailwind CSS 4** – Utility-first styling; all components must use Tailwind classes for layout, spacing, colors, and responsive design.
- **Supabase** – Primary backend: auth (via `@supabase/supabase-js`), PostgREST API, Row Level Security (RLS), and storage; client initialized in `src/lib/supabaseClient.ts` with cross-context localStorage support.
- **Express + Node** – Server layer (`server.ts`) providing REST API endpoints under `/api/*`; used for auth, DB sync, reports, and SMS gateways.
- **Framer Motion** – Animation library (`motion` package); use for UI transitions and interactive elements.
- **lucide-react** – Icon library; all icons imported from `lucide-react`.
- **recharts** – Charting library; use for dashboard and data visualization charts.
- **jspdf + jspdf-autotable** – PDF generation; use for reports, invoices, and exports.
- **qrcode / qrcode.react / jsbarcode / @zxing / html5-qrcode** – Barcode/QR code generation and scanning; use respective packages for each task.
- **@google/genai** – Google Generative AI SDK; use for AI assistant features.
- **vite-plugin-pwa** – Progressive Web App configuration; manage in `vite.config.ts` manifest and service worker registration.
- **vitest + @testing-library/react** – Testing framework; all tests in `src/tests/` and `__tests__` directories; use `vitest run` to execute.

## Library Usage Rules

| Library / Package | Use For | Avoid / Restrictions |
|------------------|---------|----------------------|
| `react` / `react-dom` | UI components, state, effects | No direct DOM manipulation; keep components pure and declarative |
| `TypeScript` | All `.tsx` files; type safety | No `any` unless absolutely necessary; prefer typed interfaces from `src/types/erp.ts` |
| `Tailwind CSS` | All styling, layout, responsive design | Do not use CSS files directly for component layout; use `@apply` only in rare cases within `src/index.css` |
| `supabase-js` (`@supabase/supabase-js`) | Auth, database queries, storage, RLS | Always use the singleton `getSupabaseClient()` from `src/lib/supabaseClient.ts`; never instantiate `createClient` directly outside that module |
| `supabase-ssr` (`@supabase/ssr`) | Server-side rendering / edge functions | Use only if adding server-side routes; currently the app uses client-side Supabase primarily |
| `react-router` | **NOT used** – routing is handled via `currentPage` state in `ErpContext` and switched in `src/App.tsx`; do not add React Router routes | Do not import `BrowserRouter`, `Route`, `Link` etc. – the app uses a custom page model |
| `firebase` | Secondary auth/database (Firestore) | Initialized in `src/firebase.ts`; use only for the specific Firestore setup shown; prefer Supabase for new data needs |
| `express` (`server.ts`) | Backend API routes under `/api/*` | All new API endpoints must be added to `src/server.ts`; keep request handling in the `apiClient` (`src/services/apiClient.ts`) |
| `framer-motion` (`motion`) | UI animations, drag, hover, tap | Use `motion` variants for transitions; avoid animating layout‑changing properties unnecessarily |
| `lucide-react` | All icons | Import from `lucide-react`; do not use custom SVG components unless required |
| `recharts` | Bar, line, pie, area charts | Use within `<div className="...">` containers with Tailwind sizing; data must be arrays of objects matching chart prop types |
| `jspdf / jspdf-autotable` | PDF reports, invoices, receipts | Use `PdfExportModal` component when available; do not call `jsPDF` directly outside designated export utilities |
| `qrcode / qrcode.react` | QR code generation as image/JSX | Use `qrcode.react` for React rendering; use `jsbarcode` for barcode generation; use `@zxing/browser` for scanning |
| `@google/genai` | AI assistant, chatbot features | Import and use from `@google/genai`; keep API keys in environment variables (`VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` pattern) |
| `nodemailer` | Email sending via `/api/*` routes | Use only from Express routes in `server.ts`; do not use in client components |
| `bcryptjs` | Password hashing | Use only on the server (`server.ts`); never in client code |
| `canvas-confetti` | Celebrations, success notifications | Use sparingly; import and call `default` export for one‑time effects |
| `html-to-image` | Capturing canvas or DOM as image | Use when needed for receipt exports or sharing; import from the package |
| `@dyad-sh/react-vite-component-tagger` | Dyad-specific component tagging | Keep configuration in `vite.config.ts`; do not remove or rename the plugin |
| `vitest` / `@testing-library/react` | Unit and integration tests | Write tests in `src/tests/` or `__tests__`; run with `npm test`; mock external APIs via `vi.mock` |
| `@types/node`, `@types/react`, `@types/react-dom` | TypeScript type references | Keep versions aligned with `package.json`; do not manually upgrade without reviewing breaking changes |

## General Development Rules

1. **Keep routes in `src/App.tsx`** – The app uses a custom page-switching model via `ErpContext` and `currentPage` state; do not convert to file‑based routing or add React Router.
2. **Pages live in `src/components/pages/`** – New pages must be added as React components there and referenced in the `pagePermissionMap` and `switch` statement in `App.tsx`.
3. **All styling via Tailwind** – No custom CSS files for component layout; extend `src/index.css` with `@tailwind base; @tailwind components; @tailwind utilities;` only.
4. **Supabase client singleton** – Import `getSupabaseClient()` from `src/lib/supabaseClient.ts`; never create a new client instance with `createClient()` directly.
5. **Environment variables** – Use `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (defined in `vite.config.ts`); never hard‑code credentials.
6. **Type safety** – All new interfaces and types must be added to `src/types/erp.ts` or a new file under `src/types/`; import from there rather than defining locally.
7. **Server API** – New backend endpoints go into `src/server.ts` and are called via `apiClient` (`src/services/apiClient.ts`); do not use `fetch` directly unless the `apiClient` method is insufficient.
8. **Testing** – Add tests under `src/tests/`; use `vitest run`; mock external services; maintain >80% coverage for new code.
9. **PWA** – Configure in `vite.config.ts`; do not manually register service workers – `vite-plugin-pwa` handles it.
10. **Accessibility** – All interactive elements must have meaningful labels; use semantic HTML; test with screen readers when adding new modals/forms.