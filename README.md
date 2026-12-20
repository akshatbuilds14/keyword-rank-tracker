# Keyword Rank Tracker

**Version:** 1.4.7  
**Platform:** Chrome / Chromium-based browsers (Manifest V3)

A lightweight browser extension that checks a domain against Google search results for a list of keywords and exports the results as CSV.

## Features

- Accepts multiple keywords (one per line, comma, or semicolon separated).
- Checks Google search result pages up to the first 100 requested positions.
- Matches the target hostname and its subdomains.
- Excludes common Google internal links and several known auxiliary result modules.
- Saves progress locally so an interrupted scan can be resumed.
- Exports a three-column CSV: `S. No.`, `Keyword`, `Rank`.
- Uses `NF` when a domain is not found in the scanned results.

## Install locally

1. Download or clone this repository.
2. Extract the project folder if downloaded as a ZIP.
3. Open `chrome://extensions` in Chrome.
4. Enable **Developer mode**.
5. Select **Load unpacked**.
6. Choose the folder containing `manifest.json`.
7. Open the extension, enter the target domain and keywords, then select **Check rankings**.

## Search URL template

The default template is:

`https://www.google.com/search?q={keyword}&start={start}`

The extension requires an HTTPS Google `/search` URL, with `{keyword}` in the `q` parameter and `{start}` in the `start` parameter. The start offsets used are 0, 10, 20, ... 90.

## Permissions

- `tabs`: open and manage the background search tab.
- `scripting`: run the result extractor on the Google results page.
- `storage`: save the current scan and resume checkpoint locally.
- `downloads`: export CSV files.
- Host access: `google.com` and `www.google.com` only.

The extension does not require an account or send scan data to a developer-controlled server. Search terms are sent to Google as normal search queries. Scan state is stored in Chrome's local extension storage.

## Important limitations

- Google can change its page structure at any time. Extraction may miss results or include an unexpected result module.
- Google may show consent pages, CAPTCHAs, personalized results, location-dependent results, or other layouts.
- Google does not guarantee exactly ten organic listings on every page. The reported position counts the organic listings actually extracted on earlier pages (featured snippets, Top Stories and video carousels are excluded), and never exceeds 100. Verify important results manually.
- If Google shows a blocked, consent or empty page instead of results, the scan pauses without recording a rank for that keyword; fix it in the opened tab and Resume, or use **Skip keyword** (recorded as `Skipped` in the CSV, not `NF`).
- `NF` means the domain was not detected in the scanned pages; it does not prove the domain has no ranking.
- This tool is intended for small, manual checks. Respect Google's terms and avoid excessive automated queries.

## CSV format

The exported CSV contains exactly these columns:

`S. No.`, `Keyword`, `Rank`

A rank is a number from 1 to 100. `NF` means not found in the scanned pages.

## Development notes

Before publishing changes, test the extension in `chrome://extensions` with Developer mode enabled. Check the extension's **Errors** panel and test a short scan, pause/resume, CAPTCHA interruption, and CSV export.
