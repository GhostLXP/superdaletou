#!/usr/bin/env python3
"""Open Pinduoduo in Playwright and save the authenticated search page HTML."""

from __future__ import annotations

import argparse
import os
import re
import shutil
import subprocess
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path


BASE_SEARCH_URL = "https://mobile.yangkeduo.com/search_result.html"
DEFAULT_BROWSER_ENDPOINT = "http://127.0.0.1:9222"
USER_DATA_DIR = Path("/private/tmp/pdd-playwright-profile")
PID_FILE = Path("/private/tmp/pdd-playwright-browser.pid")


def build_search_url(keyword: str) -> str:
    return f"{BASE_SEARCH_URL}?{urllib.parse.urlencode({'search_key': keyword})}"


def import_playwright():
    try:
        from playwright.sync_api import TimeoutError as PlaywrightTimeoutError
        from playwright.sync_api import sync_playwright
    except ImportError as exc:
        raise RuntimeError(
            "Playwright is not installed. Install it with `python3 -m pip install playwright` "
            "and then run `python3 -m playwright install chromium`."
        ) from exc
    return sync_playwright, PlaywrightTimeoutError


def wait_for_manual_auth() -> None:
    print("A browser window is open.", file=sys.stderr)
    print("Complete login/CAPTCHA manually in that browser.", file=sys.stderr)
    print("After the page search box or goods list is visible, return here and press Enter.", file=sys.stderr)
    input()


def scroll_page(page, rounds: int, delay_ms: int) -> None:
    for _ in range(rounds):
        page.mouse.wheel(0, 1800)
        page.wait_for_timeout(delay_ms)


def ensure_keyword_search(page, keyword: str, timeout_ms: int) -> None:
    search_input = page.locator("input[type='search'], input").first
    try:
        search_input.wait_for(state="visible", timeout=5000)
        search_input.fill(keyword)
        search_input.press("Enter")
        page.wait_for_timeout(1000)
        return
    except Exception as exc:
        print(f"keyword input search failed; retrying by URL: {exc}", file=sys.stderr)

    page.goto(build_search_url(keyword), wait_until="domcontentloaded", timeout=timeout_ms)


def safe_keyword_dir_name(keyword: str) -> str:
    name = re.sub(r'[\\/:*?"<>|\s]+', "_", keyword.strip())
    name = name.strip("._")
    if not name:
        raise ValueError("--keyword must contain at least one usable character")
    return name


def default_keyword_output_dir(keyword: str, output_root: str) -> Path:
    return Path(output_root) / safe_keyword_dir_name(keyword)


def page_output_path(base_path: Path, page_number: int, total_pages: int) -> Path:
    if total_pages == 1:
        return base_path
    return base_path.with_name(f"{base_path.stem}_{page_number:03d}{base_path.suffix}")


def prepare_output_dir(args: argparse.Namespace) -> Path:
    output_dir = default_keyword_output_dir(args.keyword, args.output_root)
    if output_dir.exists():
        if not output_dir.is_dir():
            raise ValueError(f"keyword output path exists and is not a directory: {output_dir}")
        shutil.rmtree(output_dir)
    output_dir.mkdir(parents=True, exist_ok=True)
    return output_dir


def connect_or_launch_browser(playwright, args: argparse.Namespace):
    endpoint = args.browser_endpoint
    try:
        urllib.request.urlopen(f"{endpoint}/json/version", timeout=1).close()
        browser = playwright.chromium.connect_over_cdp(endpoint)
        return browser, False
    except Exception:
        pass

    user_data_dir = Path(args.user_data_dir)
    user_data_dir.mkdir(parents=True, exist_ok=True)
    endpoint_url = urllib.parse.urlparse(endpoint)
    port = endpoint_url.port or 9222
    executable_path = args.browser_executable or playwright.chromium.executable_path
    process = subprocess.Popen(
        [
            executable_path,
            f"--remote-debugging-port={port}",
            f"--user-data-dir={user_data_dir}",
            "--no-first-run",
            "--no-default-browser-check",
        ],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
        start_new_session=True,
    )
    Path(args.pid_file).write_text(str(process.pid), encoding="utf-8")
    for _ in range(30):
        try:
            urllib.request.urlopen(f"{endpoint}/json/version", timeout=1).close()
            browser = playwright.chromium.connect_over_cdp(endpoint)
            return browser, True
        except Exception:
            time.sleep(0.5)
    raise RuntimeError(f"browser did not become available at {endpoint}")


def close_reusable_browser(args: argparse.Namespace) -> None:
    sync_playwright, _ = import_playwright()
    endpoint = args.browser_endpoint
    closed = False
    try:
        urllib.request.urlopen(f"{endpoint}/json/version", timeout=1).close()
    except Exception:
        print(f"no reusable browser responding at {endpoint}")
    else:
        with sync_playwright() as playwright:
            browser = playwright.chromium.connect_over_cdp(endpoint)
            browser.close()
        closed = True

    pid_path = Path(args.pid_file)
    if pid_path.exists():
        try:
            pid = int(pid_path.read_text(encoding="utf-8").strip())
            os.kill(pid, 15)
            closed = True
            print(f"closed reusable browser process pid={pid}")
        except Exception as exc:
            print(f"warning: failed to close recorded browser pid from {pid_path}: {exc}", file=sys.stderr)
        finally:
            try:
                pid_path.unlink()
            except OSError:
                pass

    if closed:
        print(f"closed reusable browser at {endpoint}")
    else:
        print(f"no reusable browser process recorded at {pid_path}")


def get_page(browser_or_context):
    contexts = getattr(browser_or_context, "contexts", None)
    if contexts is None:
        pages = browser_or_context.pages
    else:
        context = browser_or_context.contexts[0] if browser_or_context.contexts else browser_or_context.new_context()
        pages = context.pages
    if pages:
        return pages[0]
    if contexts is None:
        return browser_or_context.new_page()
    return context.new_page()


def capture_html(args: argparse.Namespace) -> Path:
    sync_playwright, PlaywrightTimeoutError = import_playwright()
    output_dir = prepare_output_dir(args)
    html_name = Path(args.out_html).name if args.out_html else args.html_name
    out_path = output_dir / html_name
    saved_paths: list[Path] = []

    with sync_playwright() as playwright:
        browser, launched = connect_or_launch_browser(playwright, args)
        page = get_page(browser)
        page.goto(build_search_url(args.keyword), wait_until="domcontentloaded", timeout=args.timeout_ms)

        if not args.no_pause and launched:
            wait_for_manual_auth()

        ensure_keyword_search(page, args.keyword, args.timeout_ms)

        try:
            page.wait_for_load_state("networkidle", timeout=args.timeout_ms)
        except PlaywrightTimeoutError:
            print("networkidle wait timed out; continuing with current page content", file=sys.stderr)

        for page_number in range(1, args.pages + 1):
            scroll_page(page, rounds=args.scroll_rounds, delay_ms=args.scroll_delay_ms)
            current_out_path = page_output_path(out_path, page_number, args.pages)
            current_out_path.write_text(page.content(), encoding="utf-8")
            saved_paths.append(current_out_path)
            print(f"saved page {page_number}/{args.pages} HTML to {current_out_path}", file=sys.stderr)

        if args.close_browser:
            browser.close()
        else:
            print(f"browser kept open for reuse at {args.browser_endpoint}", file=sys.stderr)
    return saved_paths[-1]


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description="Capture Pinduoduo search result HTML with a visible browser.")
    parser.add_argument("--keyword", help="Pinduoduo search keyword.")
    parser.add_argument("--output-root", default="pdd_goods_output", help="Root output directory.")
    parser.add_argument("--html-name", default="search_page.html", help="HTML filename inside the keyword directory.")
    parser.add_argument(
        "--out-html",
        help="Deprecated compatibility option. Only the filename is used inside pdd_goods_output/<keyword>/.",
    )
    parser.add_argument("--pages", type=int, default=1, help="Number of scroll-loaded HTML snapshots to save.")
    parser.add_argument("--scroll-rounds", type=int, default=8, help="Number of scroll rounds after manual auth.")
    parser.add_argument("--scroll-delay-ms", type=int, default=1200, help="Delay after each scroll.")
    parser.add_argument("--timeout-ms", type=int, default=30000, help="Navigation/load timeout.")
    parser.add_argument("--no-pause", action="store_true", help="Do not pause for manual login/CAPTCHA.")
    parser.add_argument(
        "--browser-endpoint",
        default=DEFAULT_BROWSER_ENDPOINT,
        help="CDP endpoint used to reuse the visible browser between runs.",
    )
    parser.add_argument(
        "--user-data-dir",
        default=str(USER_DATA_DIR),
        help="Persistent Chromium profile directory used by the reusable browser.",
    )
    parser.add_argument("--pid-file", default=str(PID_FILE), help="PID file for the reusable browser process.")
    parser.add_argument("--browser-executable", help="Chromium/Chrome executable path for the reusable browser.")
    parser.add_argument("--close-only", action="store_true", help="Close the reusable browser and exit.")
    parser.add_argument("--close-browser", action="store_true", help="Close the reusable browser after saving.")
    parser.add_argument("--keep-open", action="store_true", help="Deprecated; browser is kept open by default.")
    return parser


def validate_args(args: argparse.Namespace) -> None:
    if args.close_only:
        return
    if not args.keyword:
        raise ValueError("--keyword is required unless --close-only is used")
    if args.scroll_rounds < 0:
        raise ValueError("--scroll-rounds must be greater than or equal to 0")
    if args.pages <= 0:
        raise ValueError("--pages must be greater than 0")
    if args.scroll_delay_ms < 0:
        raise ValueError("--scroll-delay-ms must be greater than or equal to 0")
    if args.timeout_ms <= 0:
        raise ValueError("--timeout-ms must be greater than 0")
    html_name = Path(args.out_html).name if args.out_html else args.html_name
    html_name_path = Path(html_name)
    if html_name_path.name != html_name:
        raise ValueError("--html-name must be a filename, not a path")
    if not html_name_path.suffix:
        raise ValueError("--html-name must include a file extension such as .html")


def main(argv: list[str] | None = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)
    try:
        validate_args(args)
        if args.close_only:
            close_reusable_browser(args)
            return 0
        out_path = capture_html(args)
    except Exception as exc:
        print(f"error: {exc}", file=sys.stderr)
        return 1

    if args.pages == 1:
        print(f"saved HTML to {out_path}")
    else:
        print(f"saved {args.pages} HTML pages under {default_keyword_output_dir(args.keyword, args.output_root)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
