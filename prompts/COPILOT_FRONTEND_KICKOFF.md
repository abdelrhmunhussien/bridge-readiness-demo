# GitHub Copilot kickoff prompt - frontend/UI

You are working in the BRIDGE repo. Read `PROJECT_BRIEF.md` first for full context.

Your scope for this session is frontend only. Do not touch backend files such as `/backend`, `/models`, `/services`, or `/routes`. Cursor is building those in parallel and we need to avoid merge conflicts.

Assume the backend will expose:

`POST /api/analyze-readiness`

It accepts:

```ts
{ profile, opportunity?: Opportunity, opportunityText?: string }
```

It returns:

```ts
{
  report: ReadinessReport;
  actionPlan: Array<{ day: number; title: string; description: string; completed?: boolean }>;
  scoreBreakdown: {
    documentReadiness: number;
    skillsMatch: number;
    experienceRelevance: number;
    eligibilityMatch: number;
    communicationReadiness: number;
    total: number;
  };
}
```

Build the flow as a single-page stepper, not separate routes, using Next.js, React, TypeScript, Tailwind, and shadcn/ui components.

Build in this order:

1. Landing step
   - One sentence pitch: "BRIDGE helps students understand how ready they are for an opportunity - and what to fix before applying."
   - Add a "Check my readiness" button.

2. Profile form step
   - Fields:
     - name
     - educationLevel
     - major
     - graduationYear
     - location
     - skills as tag input
     - experiences as repeatable text
     - achievements as repeatable text
     - englishLevel select
     - documents checkbox group: cv, transcript, portfolio, recommendationLetter, pitchDeck
   - No auth. Use local component state only.

3. Opportunity input step
   - Add a tab/toggle between:
     - Picking from a short sample opportunity list
     - Pasting raw opportunity text
   - Fetch sample opportunities from placeholder `/api/opportunities` for now.
   - Stub with 2-3 dummy entries until the real endpoint exists.
   - Explicitly support Arabic input with right-to-left rendering when Arabic is detected or typed.

4. Readiness report step
   - Render score as a big 0-100 number.
   - Render fit label badge.
   - Render:
     - strengths list
     - gaps list
     - missing documents list
     - apply/improve/not-a-fit recommendation as a clear color-coded visual state

5. Action plan step
   - Render "Day 1" through "Day N" checklist from the response.

6. Feedback step
   - Ask 3-4 short questions:
     - Was this useful?
     - What was confusing?
     - Would you use this before applying?
     - What opportunity do you want to check next?
   - Submit to a stubbed `/api/feedback` endpoint.

Architecture requirement:

- Stub all backend calls behind `lib/api.ts`.
- Add typed functions:
  - `analyzeReadiness`
  - `getSampleOpportunities`
  - `submitFeedback`
- This should make swapping in the real Cursor-built endpoints a one-file change.

Styling:

- Dark navy/near-black background
- Electric cyan accent color
- White/off-white type
- Avoid default shadcn light theme and generic bright EdTech gradients
- Use the motif: Opportunity -> Evidence -> Readiness -> Gap -> Action -> Outcome

Important:

- Do not alter the `/api/analyze-readiness` request/response contract without updating `PROJECT_BRIEF.md` first.
- After each step component, report what you built and stop for confirmation before continuing.
