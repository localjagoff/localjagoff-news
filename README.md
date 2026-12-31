# Local Jagoff News

[Pittsburgh front page](https://news.localjagoff.com) · [Current index](https://localjagoff.github.io/localjagoff-news/news.json) · [Listening editions](https://localjagoff.github.io/localjagoff-news/briefing.json)

## Components

The Cloudflare project `localjagoff-news` serves only the files in `public/`. The site uses hash links, browser speech, local bookmarks and a network-first service worker. It has no public admin endpoints or database. The store is an external destination.

A GitHub Actions workflow collects and publishes a public, nontransactional JSON index on GitHub Pages. It runs only in this public repository on standard Ubuntu runners. No storefront token, checkout code, or AI service is needed. The public workflow uses a read-only checkout, an isolated Pages publish job, and one-day artifact retention. Keep the repository public for this automation. Do not put secrets, private comments, submissions or screenshots in the repository. Even removed commits can remain public.

The schedule requests a tick every five minutes from minute 03 through 58. Each source has its own minimum interval in `settings.json`. A tick can run late or be skipped. Conditional requests use previous validators where provided. A failed check retains the prior eligible records and sets a retry time, with exponential delays up to six hours and longer provider Retry-After values honored. Do not use this site as a sole emergency notification service.

## Data contract

All responses are public UTF-8 JSON. All production times include an offset or Z. Display them in America/New_York. Check freshness before presenting a result.

| Resource | Fields and use |
| --- | --- |
| [news.json](https://localjagoff.github.io/localjagoff-news/news.json) | Read this first. Check updated, paused, health and story expires. Stories carry id, title, date, category, links and optional summary, correction, commentary, pin or breaking. Day-only publication times are represented by midnight Eastern and day=true. Each link identifies the source, author when supplied, date and URL. |
| [headlines.json](https://localjagoff.github.io/localjagoff-news/headlines.json) | Same index with raw normalized source rows for conditional refresh. Use stories for display. Raw is internal collector state and can change without notice. |
| [briefing.json](https://localjagoff.github.io/localjagoff-news/briefing.json) | updated, edition and editions. Morning, Afternoon and Evening each hold text and source story ids. These are rolling mixes with different topic priorities. Full stories are never narrated. |

The listening editions prioritize stories from the past day. A device adapter should reject a paused index or an old edition, map source IDs to their reporting, and keep editorial commentary separate. The website stops offering audio when the index is more than three hours old. A future Alexa Flash Briefing adapter would map a fresh edition to uid, updateDate, titleText, mainText and redirectionUrl. No Alexa skill is registered here.

## Editor

The files under `desk/` support Windows with Python 3.11, Git for Windows and the owner's Git Credential Manager login. Run `News Desk.cmd` locally. The process binds to a random loopback port, issues a random one-hour session and verifies the owner with GitHub. Requests require the correct origin, host and bearer token. End the session when done. Raw evidence stays under the Windows user's local application data directory. Keep the Windows profile private.

Stage edits and review the public JSON before publishing. A GitHub content SHA protects against overwriting concurrent edits. Changes to settings trigger collection. A local approval still needs a publication step. Reopening or rejecting a published reaction requires publishing the staged removal. Removing a public entry cannot retract copies from Git history, readers' bookmarks or intermediary caches.

RSS additions must have permission, a public HTTPS feed, dated RSS items and direct same-host HTTPS article links. The fetcher rejects redirects, private hosts, oversized feeds, DTDs and entities. Use the canonical URL. Source permission and publication terms require editorial review. Respect syndication limits, credit every publisher and remove feeds on request. Only original summaries should be entered. NWS entries use dedicated parsers. Municipal listings extract dated release titles and links.

## Test and release

Use Python 3.11 or newer with the IANA time zone data installed. On Windows use the Python tzdata package. Run these commands in a clean copy of this repository.

```text
python -m unittest discover -s test
python collect.py
node --check public/app.js
node --check desk/desk.js
```

Review dist/news.json for current items and successful source checks. Copy that file to public/snapshot.json for the emergency fallback. Test with a local static server restricted to public/. Deploy the UI with Wrangler using the dedicated wrangler.jsonc and the name localjagoff-news. Do not deploy the project root. The Cloudflare custom domain is managed independently of the build. Check the custom hostname, headers, 404 page, live content and listener after deployment. A UI push alone does not upload the Cloudflare bundle. Data updates require no UI deploy.

For a data rollback, revert the relevant settings or collector commit and check the resulting workflow. A change to settings alone does not roll back the UI. For a UI rollback, choose a known good deployment of localjagoff-news in Cloudflare. If reverting static assets is unavailable, build and upload the previous revision with a fresh snapshot. Never change the storefront Worker, nameservers or mail records.

## Credits

News links belong to the named publishers. Weather observations and warnings come from the [National Weather Service](https://www.weather.gov/documentation/services-web-api). The [Pittsburgh skyline](https://commons.wikimedia.org/wiki/File:Pittsburgh_Skyline_from_Mount_Washington,_2015-09-30,_01_nr.jpg) is by Cbaile19 under CC0. Local Jagoff owns its branding and merchandise imagery. Inter and Barlow Condensed are self-hosted under their included OFL notices. No blanket license is granted for third-party content or brand assets.
