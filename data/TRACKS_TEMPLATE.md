# Learning tracks: fill-in template

Tracks power the interactive skill graph on the report page. A learner clicks a skill
bar, the graph zooms into that skill's **sub-skills**, and clicking a sub-skill opens
its **track**: one project, checked resources and checkpoints. Completing the project
(reviewed against its rubric) becomes **Demonstrated** evidence and raises Readiness.

Rules (AGENTS.md sections 5 and 9):
- Real content only. Every resource link is opened and checked by a named person, with the date.
- BRIDGE does not host courses: resources are links to existing free or clearly priced material.
- The AI may later adjust wording, never projects, links or rubrics.
- Write English and Arabic for every learner-facing line.

## How skills connect

Each job requirement (criterion) in `data/requirement_sets.py` has `skills` tags, for
example `["rest-apis", "sql"]`. A track is filed under one of those tags. Use lowercase
words joined by dashes.

## One track = one skill tag

Copy this block once per skill. Send it back as a filled file or a document; I convert it
to `data/tracks.py`.

```yaml
skill: rest-apis                      # tag used in requirement criteria
title_en: Build REST APIs
title_ar: بناء واجهات REST البرمجية
why_en: One sentence: why employers in Egypt ask for this.
why_ar: جملة واحدة: لماذا يطلب أصحاب العمل في مصر هذه المهارة.
checked_by: Name or role of the person who checked this track
checked_on: 2026-11-20

sub_skills:                           # 3 to 6, in learning order
  - id: rest-basics
    title_en: HTTP and REST basics
    title_ar: أساسيات HTTP وREST
    level: beginner                   # beginner | intermediate | advanced
    project:
      brief_en: What the learner builds, in 2-3 sentences.
      brief_ar: ما الذي يبنيه المتعلم، في جملتين أو ثلاث.
      artifact: repo link | demo link | write-up   # what they submit as evidence
      rubric:                         # 3-5 checks a reviewer can answer yes/no
        - Endpoints follow REST naming for a resource.
        - Returns correct status codes (200, 201, 400, 404).
        - README explains how to run it.
      estimated_hours: 6
    resources:                        # 1-3 links, each checked
      - title: Exact title as shown on the page
        provider: Organisation or site
        url: https://...
        language: en                  # en | ar
        format: video                 # video | article | course | docs | exercise
        free: true
    checkpoints:                      # follow-ups BRIDGE sends
      - after_days: 3
        check_en: Have you got one endpoint running locally?
        check_ar: هل لديك نقطة نهاية واحدة تعمل على جهازك؟
    mentor_checkpoint: false          # true = suggest a mentor review here
```

## What to start with

The 3 to 5 skills that appear most often in the real roles you and Rana are checking
(task 8 on the workboard). Good first candidates for Egyptian tech internships:
`python`, `sql`, `git`, `rest-apis`, `data-analysis`.
