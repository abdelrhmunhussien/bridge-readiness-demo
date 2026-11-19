# Opportunity and job source candidates

Status: **the project owner self-reviewed and approved all 15 starter records on 2026-11-18, including the two additional part-time employers**. Original unverified drafts remain in `data/candidates.json`; promoted copies live in `data/verified_opportunities.json`.

Rules for this list:

- A human must open each primary source, choose one specific program/intake or job posting/hiring cycle, and check eligibility, documents, deadline, work arrangement, and Arabic wording.
- Reachable is not the same as verified. A `200` response only means the page loaded on 2026-11-17.
- Do not copy a listing from LinkedIn, Wuzzuf, iCareer, or another aggregator into the verified dataset. Those sites restrict automated collection; use their official APIs/feeds only if you have written permission.
- Full-time and part-time roles must state the arrangement explicitly on the source page. Do not infer it from a generic "job" label.
- For skill extraction, select an exact posting URL and capture its posting/requisition ID, responsibilities, required skills, preferred skills, education/experience requirements, location, and work arrangement. A careers landing page alone is not enough.
- At least three promoted entries must include Arabic-language source material.

## Education and program sources

| # | Provider | Official source | Type to verify | Arabic source |
| --- | --- | --- | --- | --- |
| 1 | DAAD | <https://www.daad.de/en/studying-in-germany/scholarships/daad-scholarships/> | scholarship / fellowship | Check provider page |
| 2 | Chevening | <https://www.chevening.org/scholarships/> | scholarship | Check provider page |
| 3 | Flat6Labs | <https://flat6labs.com/> | accelerator | <https://www.flat6labs.com/ar/> |
| 4 | AUC Venture Lab | <https://business.aucegypt.edu/research/centers/vlab> | accelerator | Check provider page |
| 5 | MIT Emerging Talent | <https://emergingtalent.mit.edu/> | fellowship / program | Check provider page |
| 6 | The Human Edge (formerly Mowgli Mentoring) | <https://humanedge.org.uk/> | mentoring / fellowship | Check provider page |
| 7 | AMIDEAST Egypt | <https://www.amideast.org/egypt> | scholarship / exchange | Check provider page |
| 8 | Erasmus Mundus | <https://www.eacea.ec.europa.eu/scholarships/erasmus-mundus-catalogue_en> | scholarship | Check provider page |
| 9 | TIEC | <https://www.tiec.gov.eg/> | accelerator / competition | Check provider page |
| 10 | NilePreneurs | <https://np.eg/> | accelerator / incubation | <https://np.eg/ar/> |
| 11 | INJAZ Egypt | <https://injazegypt.org/> | competition / entrepreneurship | Check provider page |
| 12 | EFE Egypt | <https://www.efeegypt.org/> | training / fellowship | <https://www.efeegypt.org/ar/home> |
| 13 | World Bank Internship Program | <https://www.worldbank.org/en/about/careers/programs-and-internships/internship-program> | internship | Check provider page |
| 14 | EducationUSA | <https://educationusa.state.gov/> | scholarship / advising | Check provider page |
| 15 | Commonwealth Scholarships | <https://cscuk.fcdo.gov.uk/> | scholarship / fellowship | Check provider page |

## Full-time and part-time employment sources

| # | Employer | Official careers page | Coverage to verify | Arabic source |
| --- | --- | --- | --- | --- |
| 16 | Vodafone Egypt | <https://www.vodafone.com.eg/en/careers> | full-time / part-time / graduate roles | <https://www.vodafone.com.eg/ar/careers> |
| 17 | Orange Egypt | <https://www.orange.eg/en/careers> | full-time / part-time / graduate roles | <https://www.orange.eg/ar/careers> |
| 18 | Microsoft | <https://careers.microsoft.com/> | full-time / part-time / student roles | Check provider page |
| 19 | Amazon | <https://www.amazon.jobs/> | full-time / part-time / student roles | Check provider page |
| 20 | Google | <https://www.google.com/about/careers/applications/> | full-time / part-time / student roles | Check provider page |
| 21 | PwC Middle East | <https://www.pwc.com/m1/en/careers.html> | full-time / graduate roles | Check provider page |
| 22 | Unilever | <https://careers.unilever.com/> | full-time / part-time / graduate roles | Check provider page |
| 23 | HSBC | <https://www.hsbc.com/careers> | full-time / part-time roles | Check provider page |
| 24 | CIB Egypt | <https://www.cibeg.com/en/careers> | full-time / graduate roles | <https://www.cibeg.com/ar/careers> |
| 25 | QNB Egypt | <https://www.qnb.com.eg/en/careers> | full-time / graduate roles | <https://www.qnb.com.eg/ar/careers> |
| 26 | Jumia Egypt | <https://www.jumia.com.eg/careers/> | full-time / part-time roles | <https://www.jumia.com.eg/ar/careers/> |
| 27 | AUC | <https://www.aucegypt.edu/about/jobs> | full-time / part-time staff and faculty | Check provider page |
| 28 | UNICEF | <https://jobs.unicef.org/> | full-time / consultancy roles | Check provider page |
| 29 | World Bank Group | <https://www.worldbank.org/en/about/careers> | full-time / consultancy roles | Check provider page |
| 30 | IOM | <https://www.iom.int/careers> | full-time / consultancy roles | Check provider page |
| 31 | UN Volunteers | <https://www.unv.org/> | volunteer / part-time assignments | Check provider page |
| 32 | Egyptian Ministry of Manpower | <https://www.manpower.gov.eg/> | public-sector job announcements | Arabic provider page |

## Approved source additions for explicit part-time coverage

The project owner approved these official employer/ATS postings during the 2026-11-18 review. Their promoted records are included in `data/verified_opportunities.json`.

| Employer | Exact official posting | Explicit arrangement | Skills available for verification |
| --- | --- | --- | --- |
| Anyone AI | [Mathematics Expert (Egypt), posting 42b1c3db-7d03-4b38-9b07-9820235e93ba](https://jobs.ashbyhq.com/anyone-ai/42b1c3db-7d03-4b38-9b07-9820235e93ba) | Contract / part-time, remote, 20 hours/week | Mathematical modeling, proof-based reasoning, Python, NumPy/SciPy/pandas, algorithms, numerical methods, technical English |
| Decima International | [Program Planning & Scheduling Lead, requisition 981 / posting 4727913006](https://job-boards.greenhouse.io/decimainternational/jobs/4727913006) | Part-time, on-site Heliopolis, approximately 20 hours/week | Primavera P6, program/portfolio planning, scheduling, scenario analysis, PowerPoint, Excel, stakeholder communication |

## Aggregators that require permission

Do **not** automate these without written permission or an official API/feed:

- LinkedIn
- Wuzzuf
- iCareer
- Bayt
- Forasna

If you obtain permission, the importer must still stage each record as unverified and wait for human promotion.

## Promotion path

1. Approve the source list above, or replace entries with sources you prefer.
2. For each approved source, a human checks the page and records the structured opportunity or job, including atomic required/preferred skills and explicit work arrangement for jobs.
3. Stage the source record with `data.curation.stage_candidate` or directly in `data/candidates.json`.
4. Promote with `data.curation.build_verified_seed`, supplying the reviewer, verification date, source-check time, notes, and deadline timezone.
5. Print the seed with `data.curation.render_seed` and add it to `CURATED_OPPORTUNITIES` deliberately.
6. Restart FastAPI and verify `GET /api/opportunities` returns only promoted seeds.
