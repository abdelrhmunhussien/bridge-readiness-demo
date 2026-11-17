# Private data: formats and rules

Real personal data lives only in `data/private/`, which is gitignored. This file (committed) documents what may go there and the rules from AGENTS.md section 8. Never commit, log or paste the contents of `data/private/` into tools you do not control.

## What may be stored in `data/private/`

| File | Contents | Consent |
| --- | --- | --- |
| `outcomes.json` | Anonymised past-applicant and past-hire records: `{ roleId, companyId, year, result: "hired" \| "rejected" \| "withdrawn", profileSnapshot, interviewTopics[], planDurationWeeks?, consent: true }` | Written consent per record |
| `alumni.json` | Alumni records linked to a confirmed hire: `{ alumniId, roleId, companyId, hireConfirmation: "company" \| "workplace" \| "offer_letter", consentToMentor, consentToShareOutcome }` | Written consent |
| `mentor_contacts.json` | Contact details for founding mentors (the public profile fields live in `data/mentors.py`) | Mentor's consent to be listed |

## Rules

- No names, emails, phone numbers, national IDs or photos in outcome or alumni records.
- No content about religion, politics or health (sensitive data under Egypt's Law 151/2020).
- No confidential employer interview content: record topics and patterns, not actual questions or tests.
- The API returns aggregates only, and only when at least 5 records exist for that role or company.
- Raw uploads (CVs, exports, screenshots, recordings) are processed in memory or under `uploads/` (gitignored) and deleted after the user approves the extracted evidence, unless the user chooses to keep them.
