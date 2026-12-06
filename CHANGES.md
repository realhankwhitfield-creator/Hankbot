# Changes from the live HankWhitfield.com code

This repo was extracted from the staged copy of the site (the same code that is live). Differences:

## Fixes (from the 2026-11-25 site review)
- `public/hank-bot.js` (was line 986 in the review's version; now in the spoken-reply code path): the regex that strips Markdown links before speaking a reply used `.replace(/\[[^\]]+\]\(([^)]+)\)/g, "")`, which deleted the link text ("start with ."). It now keeps the label: `.replace(/\[([^\]]+)\]\(([^)]+)\)/g, "$1")`.
- `public/hank-bot.js` `chunkText()`: replaced the regex lookbehind `(?<=[.!?])\s+` (a syntax error on Safari/iOS older than 16.4, which stops the whole script) with an equivalent that needs no lookbehind.
- `public/hank-bot.js`: the 117-clip audio map is empty in this repo, so the page no longer preloads ~4.8 MB of MP3s on every load (another review finding), and no request is made for `silence.mp3`.

## Configuration rewired (no secrets in the repo)
- The live code read a private `chat-config.php` from a hard-coded server path. `chat.php` and `followup.php` now share one loader, `hankbot_load_config()` in `src/hankbot-lib.php`: defaults, then optional gitignored `config.php`, then environment variables / `.env`.
- The data directory (logs, usage counters) defaults to `<repo>/hankbot-data` (gitignored); the old fallback inside the web root was replaced by the system temp dir.
- Follow-up email recipient/sender defaults were personal/site addresses; they are now empty/placeholder and mail is off unless explicitly enabled. A follow-up email is never attempted without a recipient.
- The support phone number appended to the "shared connection" limit messages is read from `HANKBOT_SUPPORT_PHONE` (blank by default; use a placeholder like 555-0100 when testing).
- Unused config keys from the live config (`followup_limit_per_contact`, `followup_limit_window_days`) were dropped: nothing in the code reads them (the follow-up limit is the constant 10 per day).
- PHP files were moved into `src/` (library and persona) so that only `public/` needs to be served.

## Removed or replaced
- Mailing address (a business mail drop) in the persona replaced by `HANKBOT_MAIL_ADDRESS` (placeholder default); the city name was also removed from the on-topic keyword matcher.
- Personal Grok referral code replaced by `YOUR_REFERRAL_CODE` everywhere.
- Server paths, the real follow-up and site-owner email defaults, and the real support phone number.
- Not included: the rest of the website (HTML pages, `style.css`, photos, fonts, books/videos pages, `upload.zip`, `.htaccess`, backup copies), the ~117 voice MP3s and `manifest.json`, log and usage files, the site-offline/basic-auth files, hosting tooling, and any analytics (the site has none).
- `hello@hankwhitfield.com` (the public contact address printed on the site) and the public domain remain in the canned answers and persona. Change them for your own site.

## Known notes
- `src/hankbot-persona.php`, the canned answers in `src/hankbot-lib.php`, and the page answers in `public/hank-bot.js` are written for the Hank Whitfield site (books, prices, pages).
- The code targets PHP 8.2 (the live version). On PHP 8.5 the legacy `$http_response_header` usage in `public/chat.php` raises a deprecation notice only.

## Age wording (2026-12-05, prepared, not yet pushed)
- Removed Hank's birth year and Merle's age from `src/hankbot-persona.php` and the About-page canned answers in `public/hank-bot.js`. Merle's name is kept. Wording now uses "senior" (or drops the age) so it stays accurate over time.
- Replaced descriptions of Hank as a "grandad" or "family man" with Jerry's approved wording (v2): Hank is "a grandfather from farm country in the Midwest who now has more time to spend with his grandkids." Merle stays Hank's dad, a senior. The persona says HankBot must never give an age for Hank or Merle and must never describe Hank as a dad or a family man. The widget intro line and home intro chunk match Jerry's approved copy exactly. The visitor-question keyword `grandparent` (for the Seniors book) is unchanged.
