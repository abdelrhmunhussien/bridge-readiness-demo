# Replit brief: BRIDGE UI (brand identity applied)

Paste the **Agent prompt** section into the Replit agent. Work one task per prompt, in the order listed under "Tasks".

**Before starting:** pull the latest `buildcamp` and create a new branch from it (for example `ui/replit-brand`). The brand palette, logo, light/dark toggle, home page, 3D scene and interview room already exist; build on them, do not recreate them. Read `WORKBOARD.md` for who owns which files.

## Run in Replit

```sh
cd frontend && npm ci && (node scripts/mock-backend.mjs & BACKEND_API_URL=http://127.0.0.1:8200 npx next dev -p 3000 -H 0.0.0.0)
```

The mock backend is synthetic. Every role it returns is titled "DEMO FIXTURE". Never deploy it.

---

## Agent prompt

You are redesigning the UI of an existing Next.js 16 + React 19 + Tailwind 4 app in `frontend/`.
BRIDGE helps students and graduates in Egypt see how ready they are for tech internships and entry-level roles,
and which evidence backs each claim. The tone is calm, credible and youthful. It is not a game and not a crypto site.

### Hard rules (breaking any of these breaks the product)

1. Keep the stack: Next.js App Router, React 19, Tailwind 4, TypeScript. No new framework, no Express server,
   no database, no auth, no payments.
2. Data comes ONLY from the existing API routes through `src/lib/bridgeClient.ts`:
   `/api/evidence/cv`, `/api/evidence/linkedin-pdf`, `/api/roles`, `/api/analyze`, `/api/score`.
   Do NOT edit `src/lib/contract.ts`, `src/lib/bridgeClient.ts`, `src/lib/server/*`, `src/app/api/*`
   or `scripts/mock-backend.mjs`.
3. Never compute scores, trust levels, eligibility or the top gap in the browser. Display what the API returns.
4. Evidence items and links carry a `signature`. Pass them back exactly as received.
   The ONLY field the UI may change on an evidence item is `userApproved`.
5. No invented data anywhere: no sample roles, mentors, companies, logos, testimonials, user counts,
   success rates or "trusted by" strips. The home page shows no numbers about BRIDGE.
   When the API returns `fixtures: true`, keep the "DEMO FIXTURE" banner visible.
6. Eligibility and Opportunity Confidence are LABELS, never numbers. Fit and Readiness are numbers.
   Always show: "This is a readiness measure, not a hiring prediction."
7. Never write "guaranteed", "certified" or "verified" unless the trust level is `verified`.
8. Trust levels, in order: claimed < supported < verified < demonstrated. Show them as a clear visual ladder
   that does not rely on colour alone (fill strength plus label, and a dashed outline for claimed).
9. Accessibility: WCAG AA contrast, keyboard navigation, visible focus, `dir="auto"` on user content
   so Arabic renders correctly, and every animation respects `prefers-reduced-motion`.
10. Every screen handles loading, empty and error states, and shows the API's error message as it is.
11. After each task run `npm run lint` and `npm run build`, and fix every error before moving on.

### Brand identity (fixed; do not invent new colours)

Source: the BRIDGE brand kit (2026-11-17). Already implemented in `src/app/globals.css`,
`src/app/components/brand/Logo.tsx` and `src/app/components/brand/ThemeToggle.tsx`. Use them; do not replace them.

**Brand colours**

| Name | Hex | Use |
|---|---|---|
| Night navy | `#0F1430` | Dark backgrounds (default brand look); text on light backgrounds |
| Bridge blue | `#4F7DFF` | The logo mark (always), primary buttons and highlights in dark mode |
| Ivory | `#F5F3EE` | Light-mode background; wordmark and text on navy |
| Slate | `#8A90A6` | Secondary text in dark mode |

**UI tokens** (CSS variables on `html[data-mode="dark|light"]`, mapped into Tailwind with `@theme inline`).
Components use only these classes: `bg-ink`, `bg-surface`, `bg-raised`, `border-line`, `text-text`, `text-muted`,
`bg-accent`/`text-accent`, `text-accent-ink`, `text-good`, `text-warn`, and `--color-mark` for the logo.
No hex values in components. Errors use `warn`, like the existing screens.

| Token | Dark | Light |
|---|---|---|
| ink (page) | #0F1430 | #F5F3EE |
| surface (cards) | #141A3A | #FFFFFF |
| raised (chips, hovers) | #181F44 | #ECE9E1 |
| line | #283061 | #DAD6CB |
| text | #F5F3EE | #0F1430 |
| muted | #8A90A6 | #565C74 |
| accent | #4F7DFF | #2F5BD8 (Bridge blue fails AA for small text on Ivory) |
| accent-ink (text on accent) | #0F1430 | #FFFFFF |
| good | #5FD4A4 | #1B6E45 |
| warn | #F2B04E | #92500A |
| mark (logo, both modes) | #4F7DFF | #4F7DFF |

All text tokens are checked at 4.5:1 or more on page and cards. Keep it that way for anything new.

**Light / dark:** the sun/moon `ThemeToggle` sits in every header. First paint: saved choice, then `?mode=`,
then the system setting (inline script in `layout.tsx`). Every new screen must look right in both modes.

**Logo rules** (`Logo` component; the mark path comes from the official SVG export):
- The mark is one Bridge blue stroke with round ends: the short arm is the check (evidence that is checked),
  the long arm is the span (the crossing to the role).
- Never mirror it (also in Arabic layouts), rotate or tilt it, thin the stroke, square the ends,
  add gradients or new colours.
- Clear space on every side equals the height of the letter "b". Minimum: mark 16 px, full logo 96 px wide.
- Lockups: horizontal (default, headers), bilingual `bridge | بريدج` for Arabic-first screens, stacked for square spaces,
  Arabic stacked so the check never reverses.
- Wordmark: lowercase "bridge", Geist semibold, tight tracking. In body copy the product name stays "BRIDGE".

**Voice:** tagline "Find the right opportunity. Prove you're ready." /
«اعثر على الفرصة المناسبة. وأثبت أنك جاهز.» Calm, credible, youthful. Sentence-case headings.

### Home page: 3D and motion

Goal: the home page feels alive and memorable. The report and review screens stay calm and fast.

**Concept: "the bridge builds itself from evidence."** One 3D scene in the hero: a bridge span made of blocks
that rise and lock into place one by one. Each block stands for a piece of evidence, and its look follows the
trust ladder: a wireframe block for claimed, translucent for supported, solid for verified, and glowing accent
for demonstrated. The span completes into a path toward a target. The camera drifts slowly, and the scene tilts
a little with the pointer on desktop and with scroll on phones.

The scene's colours come from the brand tokens (read with `getComputedStyle`), so light and dark mode both
change the scene. Bridge blue stays the accent of the span.

**Stack:**
- 3D: `three`, `@react-three/fiber`, `@react-three/drei`. Load the scene with `next/dynamic` and `ssr: false`.
- Motion: the `motion` package (Framer Motion) for page and section transitions and scroll reveals.
- No other animation libraries.

**Performance budget (required):**
- The hero headline, subline and main button render in the HTML at once, with no wait for 3D.
  A static SVG or CSS poster of the bridge shows until the scene is ready.
- 3D code loads only on the home page, after first paint. Keep it out of the report and review bundles.
- Cap `dpr` at 1.5. Use simple geometry and instancing for the blocks. No large textures or HDR files.
  Keep the scene at 60 fps on a mid-range Android phone.
- Pause rendering (`frameloop="demand"` or an IntersectionObserver) when the hero is off screen or the tab is hidden.
- With `prefers-reduced-motion`, or when WebGL is missing, show the static poster and no scene.
- Lighthouse on mobile: Performance at least 85, Accessibility at least 95, LCP under 2.5 s.

**Home page sections, in order:**
1. Hero: headline, one-line subline, the main button "Check my readiness" (it starts the current CV flow),
   and the 3D bridge.
2. How it works: three steps. Add your CV, choose a real role, see your gap and the evidence behind your
   score. Each step reveals on scroll with a short motion.
3. The trust ladder: an animated explainer of claimed → supported → verified → demonstrated, using the
   same block styles as the 3D scene.
4. What-if teaser: a small looping animation of a score ring rising when a block upgrades. It is labelled
   "Illustration" and uses no real numbers about BRIDGE.
5. Footer: the disclaimer "This is a readiness measure, not a hiring prediction."

Suggested headline: "See how ready you are, and prove it." Suggested subline: "BRIDGE reads your CV, checks
the evidence behind each claim, and shows the one gap to close first for real tech roles in Egypt."

### Tasks, one prompt each

Done already (do not redo): palette tokens, home page, 3D scene (desktop and laptop only; phones get the static poster),
report polish, claim review, upload screens, interview room, brand palette, logo, light/dark toggle.

1. Brand pass: walk every screen in both modes and fix anything that is off-brand (hard-coded colours, plain "BRIDGE"
   text where the logo belongs, low contrast, missing hover/focus states). Screenshot each screen in both modes.
2. Arabic/English toggle: a language switch in the header that sets `lang` and `dir="rtl"` on the page and swaps the
   interface strings. Use the bilingual lockup in Arabic mode. The logo mark must not mirror in RTL.
3. Mobile pass at 360–414 px, plus a keyboard-only pass and a reduced-motion pass, in both modes and both languages.

---

## Review checklist (used before merge)

- [ ] No edits to `contract.ts`, `bridgeClient.ts`, `src/lib/server/*`, `src/app/api/*` or the mock.
- [ ] No score, trust or eligibility logic in components. Signatures pass through untouched.
- [ ] No invented data or numbers about BRIDGE. The fixture banner shows when `fixtures` is true.
- [ ] Both modes pass AA for body text and button labels; no hex values in components.
- [ ] Logo used per the rules: never mirrored, tilted or recoloured; clear space and minimum size respected.
- [ ] Three.js is absent from the report and review bundles. The home page has a static fallback.
- [ ] `npm run lint` and `npm run build` pass. Works with the real FastAPI backend, not only the mock.
