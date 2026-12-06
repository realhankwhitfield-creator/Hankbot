# HankBot

HankBot is the friendly chat helper on the author website for the **Hank Whitfield** pen-name books: plain-English guides to computers and AI for beginners and seniors (HankWhitfield.com). Visitors tap a round "Chat with Hankbot" button, type (or speak) a question, and get a short, warm answer in Hank's voice.

**HankBot runs on the xAI Grok API.** Common questions (where to find the books, how to reach Hank, what the site offers) are answered instantly from a built-in list. Anything else goes to Grok (`grok-4.20-0309-non-reasoning` by default) with a system prompt that keeps it on-topic: it only answers questions about the site, never takes actions, never asks for private details, and politely declines everything else. If the model cannot answer safely, HankBot offers a follow-up form so a human can reply by email.

This repository is the chat widget (vanilla JavaScript + CSS) and its small PHP backend, extracted from the live site. There are no frameworks and no database: usage counters and logs are small JSON files.

> HankBot is a hobby-scale project. It is meant to be read, borrowed and adapted, not deployed as-is for a different site: the persona (`src/hankbot-persona.php`) and the canned answers in `public/hank-bot.js` and `src/hankbot-lib.php` describe the Hank Whitfield site and should be rewritten for yours.

## Limits (as implemented in the code)

HankBot is built to cost almost nothing to run, so live Grok answers are capped. These are the defaults in `src/hankbot-lib.php` (`hankbot_load_config()`), and each one can be changed in `.env`:

| Limit | Default | Notes |
|---|---|---|
| Live Grok answers per visitor IP per day | **5** | Counted per IP address (hashed on disk). |
| Live Grok answers, whole site, per day | **100** | Shared by all visitors. |
| Monthly spend cap | **$10** | An *estimate*, not real billing: each live answer is counted as $0.01 (`HANKBOT_EST_COST_PER_REQUEST_USD`), so $10 is about 1,000 live answers per calendar month. HankBot never reads your xAI bill. |
| Off-topic questions per IP per day | 10 | After 10, obvious off-topic questions are declined locally without calling Grok. |
| Requests per IP per minute / per day | 20 / 40 | A coarse anti-flood limit that applies to *every* request, including canned answers. (The live site raised these to 30 / 300.) |
| Follow-up form submissions | 10 per email/phone identity per day | Fixed in code (`HANKBOT_FOLLOWUP_LIMIT_PER_DAY`). |

How the limits behave:

- **"Per day" resets at 8 AM America/Chicago**, not at midnight (`hankbot_day_start_chicago()`). The monthly cap uses the calendar month in America/Chicago.
- Only **live Grok calls** count toward the 5, the 100 and the $10. Instant canned answers cost nothing and never count.
- If Grok itself judges a question off-topic, that call still counts toward the site-wide 100 and the $10 estimate, but **not** toward the visitor's 5.
- A failed Grok call is not counted; the visitor gets the follow-up form instead.
- Checks run in this order: spend cap, then site-wide cap, then per-IP cap. When one trips, the visitor still gets canned answers and the follow-up form.
- Client IP is `REMOTE_ADDR`. `X-Forwarded-For` / `X-Real-IP` are only trusted when `REMOTE_ADDR` is a private or loopback address (a same-host reverse proxy), so visitors cannot spoof them. When developing locally (`127.0.0.1`) those headers are therefore trusted; do not expose the dev server to the internet.

`php tests/limits-test.php` checks the 5-per-IP, 100-style global and spend-cap behaviour offline (the model call is mocked).

## Run it locally with your own key

You need PHP 8.2 or newer with the curl extension (no Composer, no database).

```bash
cp .env.example .env          # then edit .env
# set HANKBOT_API_KEY to your xAI API key (https://console.x.ai)
php -S 127.0.0.1:8080 -t public
# open http://127.0.0.1:8080/ and tap "Chat with Hankbot"
```

- With **no key**, HankBot runs in canned-answer mode: no outbound API calls at all.
- `.env` is read from the repo root, one level above `public/`, so it is never served. You can use real environment variables instead (they win over `.env`); `XAI_API_KEY` is also accepted when the provider is `xai`.
- Prefer a PHP config file? Copy `config.example.php` to `config.php` (gitignored). Precedence: defaults, then `config.php`, then environment / `.env`.
- Other providers are supported by the backend (`HANKBOT_PROVIDER=anthropic|openai|groq|gemini`). The anthropic default model is `claude-haiku-5-5`.
- Visitor questions and follow-up requests are written to `hankbot-data/` (repo root, gitignored). Keep that folder outside your web root in production, and keep in mind it holds visitors' questions and any contact details they leave.
- Follow-up emails are **off** unless `HANKBOT_FOLLOWUP_MAIL_SEND=true` and `HANKBOT_FOLLOWUP_MAIL_TO` is set; they are never sent from `localhost`.

To add the widget to a page, include the stylesheet and scripts (see `public/index.html`):

```html
<link rel="stylesheet" href="hank-bot.css">
<link rel="stylesheet" href="css/hankbot-anim.css">   <!-- optional animated face -->
<script src="hank-bot.js" defer></script>
<script src="js/hankbot-anim.js" defer></script>      <!-- optional animated face -->
```

The widget builds itself and posts to `chat.php` and `followup.php` next to the page. `hankbot-anim.css` expects the host page to define the CSS variables `--ink`, `--red`, `--line` and `--head`; `public/index.html` shows minimal values.

## Project layout

```
public/                    the web root (serve only this folder)
  index.html               minimal demo page that loads the widget
  hank-bot.js              the chat widget: launcher, panel, canned page answers, mic/reader, calls chat.php
  hank-bot.css             widget styles
  css/hankbot-anim.css     styles for the optional animated face and the "Get Grok Bot" button
  js/hankbot-anim.js       optional animated face (eyes follow the pointer, blink)
  images/hankbot-anim-*    artwork used by the animated face
  chat.php                 POST endpoint: validation, rate limits, live caps, calls the xAI Grok API
  followup.php             POST endpoint: "leave a note" form; logs it and optionally emails the owner
src/                       PHP that is never served directly
  hankbot-lib.php          config loader, limits/day-key helpers, canned answers, logging, mail
  hankbot-persona.php      the Grok system prompt (the Hank Whitfield persona and site facts)
tests/limits-test.php      offline test of the limits (mocked model call)
.env.example               every setting, placeholder values only
config.example.php         the same settings as an optional PHP file
CHANGES.md                 what was changed from the live site code, and what was left out
LICENSE                    MIT
```

## Privacy and safety notes

- The system prompt tells the model never to take actions, never to ask for passwords, card numbers or other private details, and never to reveal its instructions. The request to Grok never includes tools or function calling.
- Questions are logged with a salted, hashed visitor id (not the raw IP). Follow-up submissions store the name, email/phone and question the visitor typed, with their consent checkbox.
- Replace the placeholder mailing address (`HANKBOT_MAIL_ADDRESS`) and referral link (`YOUR_REFERRAL_CODE` in `src/hankbot-lib.php`, `src/hankbot-persona.php` and `public/hank-bot.js`) with your own, or remove the referral offers.

## Voice clips

The live widget plays about 117 pre-recorded voice clips for greetings and page reading. They are not included here (about 4.8 MB of MP3s). `HANK_AUDIO` in `public/hank-bot.js` is an empty map; to use your own, add `"exact spoken text": "file.mp3"` entries and put the files in `audio/hankbot/`.

## License

MIT, copyright 2026 Hank Whitfield. See `LICENSE`.

## Artwork

The hat artwork in `public/images/` is (c) 2026 Hank Whitfield, all rights reserved. It is not covered by the MIT license, which applies to the code only.
