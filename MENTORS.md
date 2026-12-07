# Mentor directory and matching

Contract: PROJECT_BRIEF.md "Storage and sharing contract" → "Mentor list and matching".

- `GET /api/mentors` lists every consenting mentor as a `MentorCard`: name, role
  lines, topics, self-reported expertise (trust level `claimed`), LinkedIn link
  when supplied, booking link when supplied, `acceptingRequests`,
  `verificationStatus`/`verificationNote`, `featured` and `canReceiveShares`.
  It never returns `account_id`, `based_in_egypt` or a photo URL.
- `POST /api/mentors/match` takes the candidate's gaps (`criterionIds`) and
  `skills` (plus optional `roleId`, `language`, `style`, `limit` ≤ 3) and returns
  up to three mentors with reasons and the terms that matched. Code only
  (`services/mentor_matching.py`), no AI, no free text, no score.

The browser reaches both through the Next.js catch-all proxy
(`frontend/src/lib/server/allowlist.ts`). `/mentors` lists everyone and searches by
comma-separated skills; the landing page shows the featured mentors.

## Who is listed

`data/mentors_directory.json`, loaded by `data/mentors.py`, holds the **36
BitRoot Companion mentors whose listing consent the BRIDGE admin confirmed on
2026-11-19**. Every profile is self-reported: `verification_status` is
`unverified` and the UI shows "Unverified profile". Languages, styles, booking
links and based-in-Egypt were not confirmed, so they are empty/None. Do not add
sample people, invented expertise or placeholder quotes. Tests use clearly
labelled synthetic fixtures.

## Photos

Photos are **not** shown. The BitRoot export pointed at another company's
storage, so its image URLs were dropped and are never loaded or returned. Every
mentor gets an initials avatar built from their name. To show a photo later, get
the image file from the mentor themselves (with their approval), store it
same-origin (for example `frontend/public/mentors/<id>.webp`), and add a field
for it to the contract first. Never hotlink a third-party image.

## Featured mentors (landing page)

`FEATURED_MENTOR_IDS` in `data/mentors.py` is a short, hand-kept list (at most 6)
of listed mentors who accept requests, chosen so their topics differ. The landing
shows them in name order; it is not a ranking. Ids that are no longer listed are
ignored. Current list: Bassem Raafat (fundraising), Khaled Fakharany (software
architecture, agentic AI), Mona EL Gazzar (go-to-market), Karim Tawfik (software
and data architecture), Mona Seliem (culture and hiring), Ahmed Erman (finance,
legal, tax).

## Add or change a mentor

Edit `data/mentors_directory.json` (or promote reviewed candidates with the script
below). Each row is validated as a `Mentor` when the module loads and needs at
least one role line and one expertise item. `topics` is the matching surface:
`keywords` are literal tags, `criterion_ids` link a topic to role criteria, and
`question_examples` are never parsed for ranking. Unknown values stay empty/None;
never guess. `account_id` stays unset until the mentor's account is linked (see
"Linking a mentor's account" below); until then `canReceiveShares` is
false and the share and review buttons say "This mentor isn't set up yet."

## Linking a mentor's account

A listed mentor can receive shared analyses and review requests only once their
own BRIDGE account is linked to their slug.

1. The mentor signs up at `/sign-up` themselves (they start as a learner).
2. They send you the email they signed up with.
3. With `SUPABASE_URL` (https) and `SUPABASE_SERVICE_ROLE_KEY` in your
   environment (for example `set -a; . ./.env; set +a`), run:

   ```sh
   .venv/bin/python scripts/link_mentor.py link --mentor <slug> --email <email> --dry-run   # preview
   .venv/bin/python scripts/link_mentor.py link --mentor <slug> --email <email>
   ```

   It finds that account (exactly one match, or it refuses), sets
   `app_metadata.bridge_role = "mentor"` (other app_metadata keys are kept) and
   writes the account id as `account_id` for that slug. It refuses an unknown slug,
   an account already linked to another mentor, and a `company` account.
4. Commit the updated `data/mentors_directory.json` and redeploy.
5. Ask the mentor to sign out and in again so the new role reaches their token.

`unlink --mentor <slug> --yes` clears `account_id` and sets the role back to
`learner` (without `--yes` it only prints the plan). `status` shows linked and
unlinked counts and flags drift: a linked account that no longer exists or no
longer has the mentor role.

**Privacy:** mentor emails are never stored in the repo. The email is used only
for the lookup, is shown masked (`a***@domain`), and is never written to a file
or log. The script never creates accounts, never sends emails and never prints
keys, tokens or user records.

## Import from BitRoot Companion (review only)

```sh
# Save the coach_cards export as a JSON array at data/private/bitroot_coach_cards.json
.venv/bin/python scripts/import_bitroot_mentors.py --input data/private/bitroot_coach_cards.json
# Review the gitignored files data/private/mentor_candidates.json and mentor_candidates_review.csv
```

The import copies name, headline, bio, skills and the supplied LinkedIn URL. It
does **not** copy images (it records only whether the card had one), does not
open LinkedIn pages, and marks nobody as verified. Every candidate is written
with `consentToList=false` and a `needsReview` list (consent, languages, styles,
booking link, availability, location, role mapping).

## Promote reviewed candidates (the consent gate)

```sh
.venv/bin/python scripts/promote_mentor_candidates.py --confirm-consent --accepting-requests
```

It refuses to run without `--confirm-consent`, writes
`data/mentors_directory.json`, skips candidates with no matchable topics, keeps
`verification_status="unverified"` and leaves unconfirmed fields empty. Use
`--ids id1,id2` for a subset. Without `--accepting-requests` the profiles are
display-only and excluded from matching.

To check matching over the review file before promoting anyone:

```sh
.venv/bin/python scripts/preview_mentor_matches.py --skills fundraising --skills "product strategy"
```

It prints `REVIEW-ONLY PREVIEW` and changes nothing.

## Matching rules

- Only consenting mentors who accept requests are matched.
- `criterionIds` match exactly and rank first; then the number of matched skills.
- With several skills, every requested skill gets a mentor before any skill gets a
  second (for example, fundraising and software architecture both appear).
- Skills match topic ids, labels, keywords and expertise tags by whole words, so
  `Java` never matches `JavaScript`. Generic fragments ("go", "business",
  "market", …) never match alone; "go to market" does.
- `language` and `style` count only when the mentor's value is known. An unknown
  value never excludes a mentor; a known, different language does.
- Ties break by name, then id. No numeric score is returned.
- No match → `{ "matches": [] }`; the UI shows an honest empty state.

```sh
curl -s http://127.0.0.1:8009/api/mentors
curl -s -X POST http://127.0.0.1:8009/api/mentors/match \
  -H 'Content-Type: application/json' -d '{"skills": ["fundraising"]}'
```

## Test

```sh
.venv/bin/python -m unittest discover -s tests -p 'test_mentor*.py' -v
.venv/bin/python -m unittest discover -s tests -p 'test_link_mentor.py' -v   # mocked Supabase Auth only
```

## Photos

On 2026-11-20 the founder confirmed that the listed mentors agreed to their photo being shown on BRIDGE. 22 of the 36 had a photo on their BitRoot Companion coach card; those files were downloaded once (with the founder's approval) and are stored in `frontend/public/mentors/<mentor id>.webp|jpg`, served from BRIDGE's own domain. No third-party image URL is loaded or returned: `photo_url` in imported rows is always dropped, and the API returns only `photoPath` when the local file exists. The other 14 mentors show initials until they send a photo; to add one, save it as `frontend/public/mentors/<mentor id>.webp` (or `.jpg`) and redeploy. To remove a photo at a mentor's request, delete the file and redeploy.
