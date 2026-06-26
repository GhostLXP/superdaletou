---
name: pinduoduo-hot-goods
description: Use this skill when the user asks to extract Pinduoduo goods by keyword from browser-saved pages or local fixtures, especially product name, sale price, sales volume over 10000, and remote image URLs. Use browser-provided page data; do not bypass login, CAPTCHA, access controls, or Pinduoduo anti-abuse mechanisms.
---

# Pinduoduo Hot Goods

## Overview

Use this skill to open Pinduoduo in a visible Playwright browser, let the user manually complete login/CAPTCHA, save one or more loaded search-result HTML snapshots, extract goods records, filter goods whose parsed sales lower bound is at least 10000 by default, and save structured JSON.

This skill does not bypass login, CAPTCHA, rate limits, or platform access controls. Ask the user to provide an HTML file exported from their own browser session if no source page is available.

## Quick Start

1. Capture the page with a visible browser. Complete login/CAPTCHA manually when the browser opens:

```bash
python3 skills/pinduoduo-hot-goods/scripts/capture_pdd_page.py \
  --keyword 女装 \
  --pages 3
```

This clears and recreates `pdd_goods_output/女装/`, then saves `search_page_001.html`, `search_page_002.html`, and `search_page_003.html` in that keyword directory.

2. Extract goods from the saved HTML snapshots:

```bash
python3 skills/pinduoduo-hot-goods/scripts/fetch_pdd_goods.py \
  --keyword 女装 \
  --source browser-html \
  --limit 20
```

The script writes:

- `pdd_goods_output/女装/goods.json`

Each JSON item includes:

- `goods_id`
- `goods_name`
- `price_yuan`
- `sales_text`
- `sales_lower_bound`
- `image_url`

## Inputs

- `--keyword`: Required. Search keyword for result context.
- `--output-root`: Root output directory. Default: `pdd_goods_output`.
- `--source`: Data source. Default: `browser-html`.
  - `browser-html`: Parse a browser-saved HTML file.
  - `fixture`: Parse local test JSON.
  - `api`: Reserved but intentionally unavailable unless a valid supported API is added later.
- `--html`: One or more HTML files when `--source browser-html`.
- `--html-glob`: Optional glob pattern for multiple HTML files when `--source browser-html`. Default: `pdd_goods_output/<keyword>/search_page*.html`.
- `--fixture`: Required when `--source fixture`.
- `--limit`: Maximum filtered goods to return. Default: `20`.
- `--min-sales`: Minimum parsed sales lower bound. Default: `10000`.
- `--out-dir`: Output directory. Default: `pdd_goods_output/<keyword>`.

## Browser Capture

`scripts/capture_pdd_page.py` requires Playwright and a local Chromium browser:

```bash
python3 -m pip install playwright
python3 -m playwright install chromium
```

The capture script intentionally opens a visible reusable Chromium browser process and waits for the user to press Enter after manually completing login/CAPTCHA on the first run. Do not put phone numbers, passwords, SMS codes, or CAPTCHA-solving logic into the script.
After the user confirms the page is ready, the script submits the configured keyword before scrolling and saving HTML snapshots. Later runs connect to the same browser through the local CDP endpoint and search the new keyword without closing the browser by default.

Useful options:

- `--output-root`: Root output directory. Default: `pdd_goods_output`.
- `--html-name`: HTML filename inside the keyword directory. Default: `search_page.html`.
- `--pages`: Number of scroll-loaded HTML snapshots to save. Default: `1`.
- `--scroll-rounds`: How many times to scroll after login. Default: `8`.
- `--browser-endpoint`: Local CDP endpoint for browser reuse. Default: `http://127.0.0.1:9222`.
- `--user-data-dir`: Persistent Chromium profile directory. Default: `/private/tmp/pdd-playwright-profile`.
- `--pid-file`: PID file for the reusable browser process. Default: `/private/tmp/pdd-playwright-browser.pid`.
- `--browser-executable`: Optional Chromium/Chrome executable path.
- `--close-browser`: Close the reusable browser after saving. By default the browser stays open for later keyword runs.
- `--close-only`: Close the reusable browser process started by this skill immediately without capturing a page.

Close the reusable browser manually:

```bash
python3 skills/pinduoduo-hot-goods/scripts/capture_pdd_page.py --close-only
```

## Behavior Notes

- The parser looks for embedded JSON in `<script type="application/json">` blocks and ordinary script blocks, then extracts objects that look like Pinduoduo goods records.
- Capture output is grouped by keyword. Each capture run clears and recreates `pdd_goods_output/<keyword>/` before saving HTML snapshots.
- Sale price is normalized from cent fields such as `min_group_price`, or yuan-like text such as `¥12.99`.
- Sales are parsed from common text fields such as `sales_tip`; examples:
  - `10万+` -> `100000`
  - `1万+` -> `10000`
  - `9999件` -> `9999`
- Goods with missing or unparsable sales text are skipped and reported on stderr.
- The script does not download images. It only keeps each product's remote `image_url` in JSON.
- Pinduoduo page structures can change; if extraction returns zero results, inspect the saved HTML for embedded goods JSON and update the field aliases in the script.

## Validation

Validate script behavior without a real page:

```bash
python3 skills/pinduoduo-hot-goods/scripts/fetch_pdd_goods.py \
  --keyword 女装 \
  --source fixture \
  --fixture tests/fixtures/pdd_goods_search_response.json \
  --out-dir /tmp/pdd-goods-test
```

Validate the skill metadata when `PyYAML` is available:

```bash
python3 /Users/mac/.codex/skills/.system/skill-creator/scripts/quick_validate.py /Users/mac/Documents/ai/daletou/pdd/skills/pinduoduo-hot-goods
```
