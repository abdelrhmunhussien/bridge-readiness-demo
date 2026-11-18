# Replit brief: BRIDGE UI redesign (branch `ui/replit`)

Paste the **Agent prompt** section into the Replit agent. Work one task per prompt, in the order listed under "Tasks".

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

### Four palettes to compare

Add all four as themes, so we can switch between them and choose one.

- Put the tokens in `src/app/globals.css` as CSS variables on `html[data-palette="…"][data-mode="dark|light"]`,
  and map them into Tailwind 4 with `@theme inline` (`--color-ink`, `--color-surface`, `--color-raised`,
  `--color-line`, `--color-text`, `--color-muted`, `--color-accent`, `--color-accent-ink`, `--color-good`, `--color-warn`).
- Components use only these tokens. No hard-coded hex values in components.
- Add a small floating **Palette switcher**, bottom-right, with four palettes × dark/light.
  Also read `?palette=nile&mode=light` from the URL, so a link opens a given look.
  Store the choice in `localStorage` (wrapped in try/catch). The switcher shows only when
  `process.env.NEXT_PUBLIC_PALETTE_SWITCHER === "true"` or in `next dev`.
- Default: `nile`, `dark`.

| Token | Nile Teal + Gold dark | light | Trust Blue dark | light | Plum + Apricot dark | light | Evergreen + Mint dark | light |
|---|---|---|---|---|---|---|---|---|
| ink (page bg) | #0b1716 | #f4f7f5 | #0e1116 | #f7f9fc | #160f1c | #fbf8fb | #0c1410 | #f5f9f6 |
| surface | #10211f | #ffffff | #151a21 | #ffffff | #1f1627 | #ffffff | #121d17 | #ffffff |
| raised | #152a27 | #e9f0ed | #1b212a | #edf2f9 | #271c31 | #f4ecf4 | #18261e | #eaf2ec |
| line | #1f3733 | #d5e1dc | #272e39 | #dde4ee | #362a42 | #e9dde9 | #22342a | #d6e4da |
| text | #eef5f2 | #0c1f1c | #f2f5f8 | #0d1a2d | #f7f1f8 | #1e1224 | #eef6f0 | #0d1f15 |
| muted | #93aca6 | #4b645f | #9aa4b3 | #4b5a70 | #b5a5bb | #66536d | #95ac9e | #4a6354 |
| accent | #e3b34c | #0f6b5c | #5b9cff | #1d4ed8 | #ffb37a | #8e3b7a | #7dd3a8 | #17714a |
| accent-ink (text on accent) | #1c1303 | #ffffff | #06142b | #ffffff | #2a1405 | #ffffff | #06180f | #ffffff |
| good | #5fd4a4 | #15803d | #4ade80 | #15803d | #6ee7b7 | #15803d | #7dd3a8 | #15803d |
| warn | #f0a24b | #a15c07 | #fbbf24 | #b45309 | #fcd34d | #b45309 | #f5b94a | #b45309 |

### Home page: 3D and motion

Goal: the home page feels alive and memorable. The report and review screens stay calm and fast.

**Concept: "the bridge builds itself from evidence."** One 3D scene in the hero: a bridge span made of blocks
that rise and lock into place one by one. Each block stands for a piece of evidence, and its look follows the
trust ladder: a wireframe block for claimed, translucent for supported, solid for verified, and glowing accent
for demonstrated. The span completes into a path toward a target. The camera drifts slowly, and the scene tilts
a little with the pointer on desktop and with scroll on phones.

The scene's colours come from the active palette's CSS variables (read with `getComputedStyle`), so all four
palettes and both modes change the scene too.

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

1. Palettes: tokens, `@theme` mapping, the switcher and the URL parameter. Move all existing components onto the tokens.
2. Home page: layout, copy and motion, with the static poster and no 3D yet.
3. 3D bridge scene, palette-aware, within the performance budget.
4. Report screen polish: ring, top gap, ladder, evidence rows and what-if. Motion stays subtle here.
5. Claim review, and the source upload screens.
6. Mobile pass at 360–414 px, plus a keyboard-only pass and a reduced-motion pass.

---

## Review checklist (used before merge)

- [ ] No edits to `contract.ts`, `bridgeClient.ts`, `src/lib/server/*`, `src/app/api/*` or the mock.
- [ ] No score, trust or eligibility logic in components. Signatures pass through untouched.
- [ ] No invented data or numbers about BRIDGE. The fixture banner shows when `fixtures` is true.
- [ ] All four palettes in both modes pass AA for body text and button labels.
- [ ] Three.js is absent from the report and review bundles. The home page has a static fallback.
- [ ] `npm run lint` and `npm run build` pass. Works with the real FastAPI backend, not only the mock.
