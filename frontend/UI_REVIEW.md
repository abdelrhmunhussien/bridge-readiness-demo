# BRIDGE UI review

## Scope

Implemented the six tasks in `REPLIT_BRIEF.md` in order:

1. Four exact palettes, each with dark/light tokens, URL selection, optional local storage, and a development-only collapsible switcher.
2. Home page, static SVG bridge, required sections and motion.
3. Client-only, palette-aware instanced 3D bridge, lazy-loaded when the illustration is substantially visible. Static fallback for reduced motion, missing WebGL, or rendering failure.
4. Report, trust ladder, evidence rows, API-returned scores, top gap and what-if.
5. CV upload and claim review, including optional LinkedIn PDF.
6. Narrow screens, keyboard controls, focus, Arabic content direction, reduced motion and disclaimers.

The existing Next.js / React / Tailwind stack and API contract were retained. Next.js and eslint-config-next were updated together from 16.3.5 to 16.4.6 because installation of the original Next version was blocked for a critical vulnerability.

## Checks performed

- `npm run lint` and `npm run build` passed after every task and after the final performance changes.
- Clicked through all eight palette/mode combinations using the supplied synthetic backend: pasted CV → approve claims → optional LinkedIn PDF → approve → target role → role list → report → what-if → reset.
- Checked home, upload, review, role list and report at 360, 390 and 414 px; no horizontal overflow.
- Compared extraction responses with analysis/scoring requests. Evidence fields and signatures were unchanged except `userApproved`; signed criterion links passed through unchanged.
- Fixture banner remained visible once the roles response returned `fixtures: true`.
- Completed the CV-to-report flow using only the keyboard, including upload-tab arrows, target-radio arrows and the skip link.
- Checked reduced-motion, unavailable WebGL, blocked local storage and URL-selected themes.
- Confirmed normal-motion 3D loads when the poster is in view, reduced-motion does not create a canvas, and entering the CV flow unmounts the scene.
- Inspected phone screenshots of every palette in both modes.
- Token contrast: body text, muted body text on page/raised surfaces, and primary button labels meet 4.5:1 in all eight combinations.
- No edits to `src/lib/contract.ts`, `src/lib/bridgeClient.ts`, `src/lib/server/*`, `src/app/api/*` or `scripts/mock-backend.mjs`.

## Still open before merge

**The mobile performance requirement is not yet met.** In a production-build Lighthouse mobile audit:

| Metric | Latest measured | Brief target |
| --- | --- | --- |
| Performance | 74 | At least 85 |
| Accessibility | 100 | At least 95 |
| LCP | 0.8 s | Under 2.5 s |
| Total blocking time | 1,600 ms | Reduce further |

Earlier runs measured Performance 65, 66 and 76 while optimizing scene initialization. The latest result above is not a claim that performance is complete. Changes reduced unnecessary offscreen WebGL work and split animation features, but hydration/main-thread cost remains. Lighthouse is a local simulated-mobile measurement, not proof of 60 fps on a physical mid-range Android phone.

The real FastAPI backend was **not** tested in this environment. Review and test it before merging, as planned. The mock backend is synthetic and must never be deployed.

Dependency installation still reports 7 moderate and 3 high transitive advisories (lint/build tooling and transitive libraries); no claim of a clean dependency audit is made.

## Running

Use the original command from the brief:

```sh
cd frontend && npm ci && (node scripts/mock-backend.mjs & BACKEND_API_URL=http://127.0.0.1:8200 npx next dev -p 3000 -H 0.0.0.0)
```

The production palette switcher is hidden unless built with `NEXT_PUBLIC_PALETTE_SWITCHER=true`. Palette URL parameters still select the requested look when the switcher is hidden.

Builds may print a workspace tracing-root warning in the surrounding Replit tooling; the build succeeds.
