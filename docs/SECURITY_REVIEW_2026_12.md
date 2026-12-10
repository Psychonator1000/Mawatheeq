# Security review, 10 December 2026

A general review of the live database, the three server functions, the published site and the repository.

## Fixed during the review

- **A backup table was open to the public API roles.** `mawatheeq_private.bak_20261208_wathaq_status` (107 rows) had
  every right granted to the anonymous and signed-in API roles, including emptying it. The private area is not served
  by the API, so it could not be reached from outside, but the grant was revoked. No table in `public` or
  `mawatheeq_private` now grants anything to those roles.
- **Row security was off on 50 backup and work tables** in `mawatheeq_private` (the dated `bak_*`, `backup_*`, `r4_*`
  and `wafi_*` tables and `_court_map`). It is now on for all of them. No table in either area is without it.
- **The site could be shown inside another site's frame** (a way to trick clicks). The page's own content policy is a
  meta tag, which cannot set this. `public/_headers` now sends `X-Frame-Options: SAMEORIGIN`,
  `frame-ancestors 'self'` and a one-year HTTPS-only rule. The office server already sent `SAMEORIGIN`.
- **The live mail function was an old copy** (deployed 17 November). It still trusted the deleted
  `mawatheeq.pages.dev` address, which anyone could now take, and not `app.mawatheeq.net`. The other two functions had
  been redeployed on 3 December; this one was missed. It is now redeployed from the repository (version 5) and checked:
  the office address is answered, the old one refused.
- **The mail function's server check** looked a name up and then connected by name again, so a name that changed its
  answer in between could reach an address the check had refused. It now connects to the very address it checked
  (the certificate is still checked against the server's name), and refuses a name with no IPv4 address.
- **Old backup tables**: the 54 dated backups taken up to 8 December were dropped (owner's yes, 10 December). The 35
  from 9 and 10 December, and `_court_map` (used by the app), were kept. The backup names given elsewhere in the docs
  for those earlier dates no longer exist.
- **Six dependency advisories in the published bundle's graph** (one high: memory exhaustion in a validation library).
  All came through three form packages that no code imports; they were removed. `pnpm audit --prod` reports none.

## Checked and sound

- The private area is not served by the API (it answers "Invalid schema"). Public tables refuse anonymous reads.
  All six storage buckets are private with no storage policies; files move only through short signed links that the
  file function issues after the database checks the session and the case.
- Every request function runs with an empty search path. The public wrappers run with the caller's rights and only
  forward to the private functions.
- Sessions are 64-character random tokens stored as SHA-256 hashes, last 24 hours, are limited to 20 per person, and
  are all ended when a password is changed or reset. Disabled accounts are refused on every request.
- Sign-in: passwords are bcrypt-hashed, at least 12 characters, with limits per username (20 tries in 5 minutes), for
  the whole office (600 in 5 minutes) and an account lock (10 minutes after 8 failures). Unknown usernames take the same
  time as wrong passwords.
- Passkeys check the challenge, the site, user verification, the counter and the signature before a session opens.
- The attendance bridge, the file bridge and the assistant station use 64-character keys stored as hashes, and can be
  revoked.
- Print pages escape every value taken from records. Links opened from records are phone, message and local file links
  only.
- No secrets in the repository or its history; only made-up test passwords.

## Open, for the owner to decide

- **Device and office restriction is still off** (waiting for the offices' addresses).
- **The office-wide sign-in ceiling** (600 tries in 5 minutes) lets someone flooding the sign-in page hold everyone out
  for up to five minutes. A per-address limit needs the address, which the database does not see today.
- **The backups from 9 and 10 December** can be dropped once that week's imports are settled.
- **Build and lint tools** still carry advisories (one critical in a process launcher used by the linter). They run
  only on developers' machines and in the build, with the repository's own files, never on the site. Upgrade when
  fixed versions pass the seven-day release age.
