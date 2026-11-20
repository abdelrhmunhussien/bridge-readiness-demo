# Market skills map for the progression coach (draft)

**Status:** draft, generated 2026-11-20. Served by `GET /api/skills/map`,
`POST /api/skills/profile` and `POST /api/progression/market-plan`
(PROJECT_BRIEF.md "Market skills contract"). This is a planning and coaching
artefact. It is **not** a `MarketSignal`, it does **not** change scoring, and it
must not reweight a requirement set until a human reviews it and approves a new
version.

The structured map is in [`data/market_skills.json`](data/market_skills.json).
It has 14 sources, 9 categories, 29 positions, and 133 skills. The 12 checked
postings are the only primary evidence; the rest is a current market scan and is
labelled as directional where appropriate.

## What was measured

| Layer | What it is | How it is used here |
| --- | --- | --- |
| Checked postings | 12 official postings checked on 2026-11-18, in `data/opportunities.py` with criteria in `data/requirement_sets.py` | Exact mention counts. These are **Amazon-heavy** and mostly operations/commercial, so they are not a representative sample of the whole market. |
| Current Egypt market scan | WUZZUF 2026 analyses of Python, backend/frontend, data analyst, AI, and digital-marketing roles; ITIDA 2026 training and capability signals | Directional Egypt demand. Used to fill role families the checked sample does not cover. |
| Global/MENA corroboration | RezScore January 2026 posting data, Robert Half 2026, ISC2 2025 skill-gap data, Talentera MENA 2026 | Directional only. Never treated as Egypt-specific proof. |

No LinkedIn profile was scraped. No requirement set was created, edited, or
approved from this file. No synthetic or guessed posting was added.

## Cross-role top signals

These are the skills that repeat across role families or are named as core in
current Egypt-specific sources. "Checked mentions" means the number of the 12
checked postings that mention the skill; it is not a market-wide percentage.

| Skill | Checked mentions | Other current evidence | Why it matters |
| --- | ---: | --- | --- |
| English | 8 / 12 | WUZZUF language-premium analysis | The highest-frequency requirement in the checked set, often mandatory. |
| Excel | 7 / 12 | WUZZUF data-analyst analysis | The most repeated concrete tool; Pivot Tables, VLOOKUP, macros, and VBA appear in specific roles. |
| Communication | 4 / 12 | WUZZUF AI, data-analyst, and digital-marketing analyses | Written and verbal communication is a repeated requirement across technical and commercial work. |
| Analytical skills | 4 / 12 | Checked postings | Appears in brand, area-manager, WHS, and key-account roles. |
| SQL | 3 / 12 | WUZZUF Python and data-analyst analyses | Required in pricing, supply-chain, and catalog roles; assumed in data work. |
| Written communication | 3 / 12 | WUZZUF AI and data-analyst analyses | Reports, documentation, and stakeholder updates. |
| Data analysis | 2 / 12 | WUZZUF data-analyst and AI analyses | Needed beyond analyst titles. |
| Problem solving | 2 / 12 | WUZZUF AI and data-analyst analyses | Named in commercial roles and in core human-skill guidance. |
| Project management | 2 / 12 | Checked postings (vendor operations, program planning) | Delivery, planning, and prioritisation. |
| Stakeholder management | 2 / 12 | WUZZUF AI analysis | Account management, customer support, and cross-team work. |
| Python | 1 / 12 | WUZZUF Python, data-analyst; RezScore | The main language across backend, data engineering, ML, and automation. |
| AI literacy | 0 / 12 | WUZZUF AI; ITIDA | Treated as a baseline in current Egypt/Saudi hiring guidance, not only an engineering skill. |

## Categories and positions

### 1. Software Engineering

**Positions:** Backend Developer, Frontend Developer, Full-stack Developer,
Mobile Developer.

**High-demand skills:** Python, SQL, REST APIs, PostgreSQL, Docker, cloud basics,
system design, testing, Git/code review; JavaScript, React, HTML/CSS, state
management, accessibility, frontend performance; Node.js and Java for Egyptian
backend and enterprise work.

**Coach note:** pick one language and one framework, then prove it with a
deployed service, tests, and a code-review story. The entry-level market is
crowded; a certificate alone is weak evidence.

### 2. Data and AI

**Positions:** Data Analyst, Data Engineer, ML/AI Engineer, BI Analyst.

**High-demand skills:** Excel, SQL, Python, Power BI, Tableau, statistics, data
visualisation, data storytelling; ETL, Airflow, dbt, Spark, data warehousing,
Snowflake/BigQuery/Redshift; pandas, scikit-learn, PyTorch/TensorFlow, feature
engineering, model deployment and monitoring; AI literacy, prompt engineering,
LLM/GenAI, AI research and verification.

**Coach note:** Excel and SQL are the entry ramp. For ML, the differentiator is
the full lifecycle, not a notebook-only model. AI literacy is now relevant to
non-AI roles too.

### 3. Cloud, DevOps and Cybersecurity

**Positions:** Cloud Engineer, DevOps/SRE, Security Analyst/Engineer.

**High-demand skills:** cloud platforms, AWS/GCP, Docker, CI/CD, DevOps,
scripting; cybersecurity, cloud security, application security, AI/ML security,
risk assessment, security engineering, GRC, zero trust.

**Coach note:** cloud basics and Docker are becoming baseline for engineers.
Cybersecurity is a major demand centre; AI/ML security and cloud security are
the strongest reported gaps in the global data used here.

### 4. Product and Project

**Positions:** Product Manager, Project/Program Manager, Business Analyst.

**High-demand skills:** project management, program requirements, prioritisation,
time management, stakeholder management, cross-functional collaboration,
executive communication, scheduling, scenario analysis, Primavera P6,
PowerPoint, Excel; data literacy, critical thinking, AI product management.

**Coach note:** the transferable core is delivery plus clear communication. A
plan, a decision log, or a stakeholder update is stronger proof than a tool list.

### 5. Commercial and E-commerce

**Positions:** Key Account Manager, Brand Specialist, Sales/Account Manager.

**High-demand skills:** Excel, business English, negotiation, account
management, analytical skills, communication, CRM and sales-management tools,
market dynamics, e-commerce/retail context, electronics category knowledge.

**Coach note:** this is the strongest family in the checked sample because of
Amazon and Jumia postings. It is real evidence, but it should not be presented
as the whole market.

### 6. Operations and Supply Chain

**Positions:** Supply Chain Analyst, Vendor Operations Associate, Area Manager
Intern, WHS Intern.

**High-demand skills:** SQL, ETL, data warehousing, Excel, data analysis, BI
reporting, process improvement, project management, prioritisation,
cross-functional collaboration, English, analytics, organisational and
interpersonal skills.

**Coach note:** this is a practical entry path for candidates with Excel and
data skills. The checked postings are Amazon-heavy, so treat the counts as a
sample signal, not a market index.

### 7. Automation and Embedded

**Positions:** Automation Engineer, Controls Engineer, Maintenance/Reliability
Engineer.

**High-demand skills:** PLC-controlled automation, IEC 61131-3, SCADA, OEE,
controls fault diagnosis, root cause analysis, mechanical and electrical drawing
interpretation, conveyor and sortation systems, continuous process/production,
industrial automation, embedded systems.

**Coach note:** a smaller lane, but concrete and high-value. Proof looks like a
troubleshooting log, a controls project, or a documented safety/root-cause
analysis, not a generic engineering certificate.

### 8. Digital Marketing and Content

**Positions:** Performance Marketing Specialist, SEO Specialist, Social Media
Specialist, Content Writer, Digital Designer.

**High-demand skills:** performance marketing, paid advertising, SEO, social
media, content strategy, copywriting, Google Analytics, data interpretation,
video content, digital design, AI content tools, communication.

**Coach note:** show campaign metrics, not just tools. AI content tools are
becoming normal, so the differentiator is editing, judgement, and measurable
outcomes.

### 9. Core Human Skills

**Positions:** all target roles.

**High-demand skills:** English, communication, analytical skills, problem
solving, critical thinking, data literacy, AI literacy, ethical AI use,
adaptability, attention to detail, time management, cross-functional
collaboration, interpersonal skills, written communication, business English.

**Coach note:** teach these first. They are the highest-frequency signals and
they transfer across every lane.

## What this means for the progression coach

A useful first-pass coach flow is:

1. **Core layer (everyone):** English and communication, Excel, SQL, data
   literacy, AI literacy and ethical AI use.
2. **Lane choice:** software, data/AI, cloud/security, product/project,
   commercial, operations, automation, or digital marketing.
3. **Lane depth:** three to five role-specific high skills from the chosen
   category, not the full 133-skill list.
4. **Proof:** a deployed project, dashboard, campaign report, troubleshooting
   log, or reviewed plan. The market sources repeatedly say that verifiable
   work beats a certificate list.

A simple lane-to-proof mapping:

| Lane | First proof to ask for |
| --- | --- |
| Software | Deployed service or app with tests and a short README |
| Data/AI | Dashboard or analysis from a public dataset, plus a written recommendation |
| Cloud/security | Cloud-deployed project or a documented security review |
| Product/project | Project plan, decision log, or stakeholder update |
| Commercial | Account plan or negotiation case with a measurable outcome |
| Operations | Process-improvement analysis using Excel/SQL |
| Automation | Controls/troubleshooting project or root-cause report |
| Digital marketing | Campaign report with spend, reach, and conversion metrics |

## What is not safe to claim yet

- The 12 checked postings are Amazon-heavy. They prove demand for those roles;
  they do not prove the whole Egyptian market.
- The market scan is editorial and directional. It has not been recorded as
  `MarketSignal` records with `skills`/`criterionIds` and human review.
- The global sources describe advertised demand, not hires, and do not prove
  causation.
- No scoring, weight, or eligibility change is allowed from this draft. A
  proposal must be reviewed and approved as a new requirement-set version first.
- Arabic labels are not machine-translated in the data file. Add reviewed
  Arabic labels when the coach UI is built.

## To make it production-grade

1. Collect 30–50 checked postings across the eight role families, with official
   source URLs and a reviewer.
2. Map each skill to role `criterion_ids`; do not parse free-text observations.
3. Record real recruiter/engineer/mentor signals with structured `skills` or
   `criterionIds`; require at least two corroborating mentions.
4. Build a proposal, review the diff, and approve a new append-only requirement
   set version.
5. Persist signals, proposals, and approved versions in a database.
6. Add reviewed Arabic labels and a small coach rule set that selects a lane and
   three to five next skills based on the candidate's evidence.

## Sources

All sources were checked on 2026-11-20. The primary source is the checked-posting
fixture; the rest are secondary or directional.

1. BRIDGE checked postings — 12 official postings, checked 2026-11-18,
   `data/opportunities.py` and `data/requirement_sets.py`.
2. WUZZUF, “Python Developer Jobs in Egypt 2026” (2026-05-20),
   <https://wuzzuf.net/careers/python-developer-jobs-in-egypt>
3. WUZZUF, “Backend Developer vs Frontend Developer in Egypt” (2026-05-20),
   <https://wuzzuf.net/careers/backend-developer-vs-frontend-developer-in-egypt>
4. WUZZUF, “Data Analyst Jobs in Egypt 2026” (2026-07-16),
   <https://wuzzuf.net/careers/data-analyst-jobs-in-egypt>
5. WUZZUF, “AI Skills Employers Are Looking for in Egypt and Saudi Arabia in
   2026” (2026-07-08),
   <https://wuzzuf.net/careers/ai-skills-employers-are-looking-for>
6. WUZZUF, “Digital Marketing Jobs in Egypt 2026” (2026-07-30),
   <https://wuzzuf.net/careers/digital-marketing-jobs-in-egypt>
7. WUZZUF, “How Language Decides Your Customer Service Salary in Egypt”
   (2025 data),
   <https://wuzzuf.net/careers/how-language-decides-customer-service-salary>
8. ITIDA, “Egypt Steps Up Investment in Technology Talent as ITIDA and NTI Train
   10,485 Students” (2026-10-17),
   <https://itida.gov.eg/English/PressReleases/Pages/summer-training-2026-graduates-honored.aspx>
9. ITIDA, Software Engineering Competence Center services (accessed
   2026-11-20),
   <https://itida.gov.eg/English/Programs/SECC-Offerings/Pages/default.aspx>
10. ITIDA, Train to Hire for Electronics (semiconductors and embedded systems)
    (accessed 2026-11-20),
    <https://itida.gov.eg/English/Programs/Train-to-Hire-for-Electronics/pages/default.aspx>
11. RezScore, “Software engineering job market 2026: what the data says”
    (2026-07-23), <https://blog.rezscore.com/software-engineering-job-market-2026>
12. Robert Half, “2026 Technology job market: In-demand roles and hiring trends”
    (2026),
    <https://www.roberthalf.com/us/en/insights/research/data-reveals-which-technology-roles-are-in-highest-demand>
13. StationX, “Cybersecurity Skills Gap Statistics 2026”, citing ISC2 2025
    (accessed 2026-11-20),
    <https://app.stationx.net/articles/cybersecurity-skills-gap-statistics>
14. Talentera, “Recruitment Technology Trends 2026: A MENA Guide” (2026),
    <https://www.talentera.com/en/blog/recruitment-technology-trends-2026-mena>

## How the API uses this file

- **Counts are live.** The API never reads `checkedPostingMentions`. It counts, on
  every request, the checked roles in the catalogue whose latest requirement set
  maps a criterion to the skill. Approved market-signal versions are part of the
  catalogue, so an approved version that adds, say, a Docker criterion raises
  Docker's count immediately. The counts in the tables above are the 2026-11-20
  snapshot.
- **Matching (`skills-match-v1`)** is whole-word matching of the skill's label,
  aliases and `SKILL_TAGS` phrases (services/missing_from_cv.py), never AI. Generic
  one-word aliases ("planning", "automation", "organization", "metrics", ...) are
  ignored so that "strategic planning" does not count as project management.
- **Core skills** are listed in `coreSkillIds`: English, communication, Excel, SQL,
  data literacy, AI literacy and ethical AI use.
- **Never scoring.** `affectsScoring` stays `false`. The map and plan never change
  Readiness, Fit, Eligibility, a requirement set or a badge.

Changes made when porting the draft into the app (2026-11-20):

- Added `publishedOn` to each source (its `date` when that is an exact ISO date,
  else `null`).
- Added `coreSkillIds`, `labelAr: null` on every category and skill (no reviewed
  Arabic labels yet), and `stale`, `addedOn`, `lastChangedOn` on every skill
  (`addedOn: null` means the skill is in the first version of the map).
- Added the alias "PLC-controlled automation" to `industrial-automation`, so the
  live count reproduces the draft's reviewed count of 1 (the automation-engineer
  posting) without matching the generic word "automation".
- With the live matcher, six skills gain one checked posting over the draft
  snapshot (AI literacy, technical documentation, data visualisation, Power BI,
  Tableau, report writing) and key account management gains one; each comes from a
  criterion label that names the skill.

## Keeping it current

There is **no automation**: no scheduled job, no workflow, no automatic pull
request. The founder decides on scheduling separately.

- `checkedPostings` updates by itself from the catalogue and approved market-signal
  versions.
- To refresh the snapshot in this file, run (deterministic, no network):

  ```sh
  python scripts/refresh_market_skills.py            # report only, writes nothing
  python scripts/refresh_market_skills.py --write    # also writes data/market_skills.json
  python scripts/refresh_market_skills.py --today 2026-12-01   # fixed date for a repeatable run
  ```

  It recomputes each skill's count, sets `generatedOn` to today, sets
  `lastChangedOn` on skills whose count rose, sets `addedOn` on skills that were
  added without one, flags `stale: true` on skills that no checked posting asks for
  and whose market sources are all more than 90 days old, and prints a short change
  report. With `--write` it writes only `data/market_skills.json`.
- **Stale.** A source's age is measured from its `publishedOn` (exact publication
  date) when it has one, otherwise from `checkedOn`. The API computes `stale` live
  (map skills, and `sourceStale` on plan steps); the file holds a snapshot. Many
  WUZZUF articles (May to July 2026) are already stale by this rule: that is the
  honest reading, and fresher sources added by a person clear it.
- **New sources are added by a person**: title, URL, publisher and the date they
  checked it, in `sources`, and the skill's `sourceIds`. Or they arrive as
  `MarketSignal` records from real recruiter, engineer, mentor or alumni
  conversations (MARKET_ANALYSIS.md). Never automated collection or scraping, and
  never a LinkedIn profile.
- A new skill gets `addedOn` set to the day it is added; it then shows as "New in
  the market" in the plan for 60 days.

The `checkedPostingMentions` snapshot in the data file was synced to the live counts
when porting, without setting `lastChangedOn` (a matcher difference, not a market
change), so the first refresh run starts clean.

## Keeping the map current (two daily mechanisms)

1. **Daily refresh Action** (`.github/workflows/market-skills-daily.yml`, 06:00 Cairo). Runs `scripts/refresh_market_skills.py --write` and the tests, then opens a pull request only when `data/market_skills.json` changed. It recomputes checked-posting counts from the role catalogue and flags market sources older than 90 days. It never merges and never changes scoring. GitHub runs scheduled workflows only from the repository's default branch, so the schedule starts once this file is on that branch; `workflow_dispatch` can run it by hand.
2. **Daily research routine** (a scheduled Claude cloud agent, 07:00 Cairo). Reads public Egypt/MENA hiring reports (no scraping, no job boards, no logins) and, when something new has a citable source, opens a pull request adding `data/market_signal_drafts/<date>.json`. Drafts are leads for a human: confirm a lead with a recruiter, engineer, mentor or alumnus before recording a real MarketSignal with `scripts/market_admin.py`. Merging a drafts PR changes nothing in scoring.
