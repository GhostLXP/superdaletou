#!/usr/bin/env python3
"""Extract hot Pinduoduo goods from browser-saved HTML or fixtures."""

from __future__ import annotations

import argparse
import glob
import html
import json
import re
import sys
from pathlib import Path
from typing import Any


JSON_SCRIPT_RE = re.compile(
    r"<script[^>]+type=[\"']application/json[\"'][^>]*>(.*?)</script>",
    re.IGNORECASE | re.DOTALL,
)
SCRIPT_RE = re.compile(r"<script[^>]*>(.*?)</script>", re.IGNORECASE | re.DOTALL)
BRACKET_STARTS = {"{": "}", "[": "]"}
GOODS_KEYS = ("goods_id", "goodsId", "goodsID", "goods_name", "goodsName", "sales_tip", "salesTip")


def parse_sales_tip(value: Any) -> int | None:
    if value is None:
        return None
    text = str(value).strip().replace(",", "")
    if not text:
        return None

    match = re.search(r"(\d+(?:\.\d+)?)\s*([万亿]?)", text)
    if not match:
        return None

    number = float(match.group(1))
    unit = match.group(2)
    multiplier = 1
    if unit == "万":
        multiplier = 10000
    elif unit == "亿":
        multiplier = 100000000
    return int(number * multiplier)


def cents_to_yuan(value: Any) -> str | None:
    if value is None or value == "":
        return None
    try:
        return f"{int(value) / 100:.2f}"
    except (TypeError, ValueError):
        return None


def price_to_yuan(value: Any) -> str | None:
    if value is None or value == "":
        return None
    if isinstance(value, str):
        text = value.strip().replace("¥", "").replace("￥", "").replace(",", "")
        match = re.search(r"\d+(?:\.\d+)?", text)
        if not match:
            return None
        return f"{float(match.group(0)):.2f}"
    try:
        number = float(value)
    except (TypeError, ValueError):
        return None
    if number >= 1000 and number.is_integer():
        return cents_to_yuan(int(number))
    return f"{number:.2f}"


def pick_first_string(goods: dict[str, Any], keys: tuple[str, ...]) -> str:
    for key in keys:
        value = goods.get(key)
        if isinstance(value, str) and value:
            return value
        if isinstance(value, (int, float)):
            return str(value)
    return ""


def pick_price_yuan(goods: dict[str, Any]) -> str | None:
    for key in (
        "min_group_price",
        "minGroupPrice",
        "group_price",
        "groupPrice",
        "price",
        "price_yuan",
        "priceYuan",
        "normal_price",
        "normalPrice",
    ):
        value = goods.get(key)
        if value is None:
            continue
        if key in {"min_group_price", "minGroupPrice", "group_price", "groupPrice", "normal_price", "normalPrice"}:
            converted = cents_to_yuan(value)
        else:
            converted = price_to_yuan(value)
        if converted:
            return converted
    return None


def pick_image_url(goods: dict[str, Any]) -> str:
    for key in (
        "goods_thumbnail_url",
        "goodsThumbnailUrl",
        "goods_image_url",
        "goodsImageUrl",
        "image_url",
        "imageUrl",
        "thumb_url",
        "thumbUrl",
        "hd_thumb_url",
        "hdThumbUrl",
        "goods_gallery_urls",
        "goodsGalleryUrls",
        "img_url",
        "imgUrl",
        "long_img_url",
        "longImgUrl",
    ):
        value = goods.get(key)
        if isinstance(value, str) and value:
            return value
        if isinstance(value, list) and value:
            first = value[0]
            if isinstance(first, str) and first:
                return first
    return ""


def normalize_goods(goods: dict[str, Any], min_sales: int) -> dict[str, Any] | None:
    sales_text = pick_first_string(goods, ("sales_tip", "salesTip", "sales", "salesText", "soldQuantityText"))
    sales_lower_bound = parse_sales_tip(sales_text)
    if sales_lower_bound is None:
        print(f"skip goods with unparsable sales text: {sales_text!r}", file=sys.stderr)
        return None
    if sales_lower_bound < min_sales:
        return None

    goods_name = pick_first_string(goods, ("goods_name", "goodsName", "name", "title", "shortName"))
    return {
        "goods_id": pick_first_string(goods, ("goods_id", "goodsId", "goodsID", "id")),
        "goods_name": goods_name,
        "price_yuan": pick_price_yuan(goods),
        "sales_text": str(sales_text),
        "sales_lower_bound": sales_lower_bound,
        "image_url": pick_image_url(goods),
    }


def extract_json_at(text: str, start_index: int) -> Any | None:
    opener = text[start_index]
    closer = BRACKET_STARTS.get(opener)
    if not closer:
        return None

    stack = [closer]
    in_string = False
    escape = False
    quote = ""
    for index in range(start_index + 1, len(text)):
        char = text[index]
        if in_string:
            if escape:
                escape = False
            elif char == "\\":
                escape = True
            elif char == quote:
                in_string = False
            continue
        if char in {"'", '"'}:
            if char == "'":
                return None
            in_string = True
            quote = char
            continue
        if char in BRACKET_STARTS:
            stack.append(BRACKET_STARTS[char])
        elif stack and char == stack[-1]:
            stack.pop()
            if not stack:
                candidate = text[start_index : index + 1]
                try:
                    return json.loads(candidate)
                except json.JSONDecodeError:
                    return None
    return None


def walk_json(value: Any) -> list[dict[str, Any]]:
    goods: list[dict[str, Any]] = []
    if isinstance(value, dict):
        keys = set(value)
        if any(key in keys for key in GOODS_KEYS):
            goods.append(value)
        for child in value.values():
            goods.extend(walk_json(child))
    elif isinstance(value, list):
        for child in value:
            goods.extend(walk_json(child))
    return goods


def extract_json_blobs_from_html(source: str) -> list[Any]:
    blobs: list[Any] = []
    for match in JSON_SCRIPT_RE.finditer(source):
        text = html.unescape(match.group(1)).strip()
        if not text:
            continue
        try:
            blobs.append(json.loads(text))
        except json.JSONDecodeError:
            continue

    for script_match in SCRIPT_RE.finditer(source):
        script = html.unescape(script_match.group(1))
        for key in GOODS_KEYS:
            search_index = 0
            while True:
                key_index = script.find(key, search_index)
                if key_index < 0:
                    break
                for direction in (-1, 1):
                    cursor = key_index
                    while 0 <= cursor < len(script):
                        if script[cursor] in BRACKET_STARTS:
                            blob = extract_json_at(script, cursor)
                            if blob is not None:
                                blobs.append(blob)
                                break
                        cursor += direction
                search_index = key_index + len(key)
    return blobs


def extract_goods_from_html(path: Path) -> list[dict[str, Any]]:
    source = path.read_text(encoding="utf-8", errors="ignore")
    goods: list[dict[str, Any]] = []
    for blob in extract_json_blobs_from_html(source):
        goods.extend(walk_json(blob))
    return goods


def extract_goods_from_fixture(path: Path) -> list[dict[str, Any]]:
    with path.open("r", encoding="utf-8") as handle:
        payload = json.load(handle)
    return walk_json(payload)


def safe_keyword_dir_name(keyword: str) -> str:
    name = re.sub(r'[\\/:*?"<>|\s]+', "_", keyword.strip())
    name = name.strip("._")
    if not name:
        raise ValueError("--keyword must contain at least one usable character")
    return name


def default_keyword_output_dir(keyword: str, output_root: str) -> Path:
    return Path(output_root) / safe_keyword_dir_name(keyword)


def resolve_html_paths(args: argparse.Namespace) -> list[Path]:
    html_paths = [Path(path) for path in args.html or []]
    html_globs = args.html_glob or []
    if not html_paths and not html_globs:
        html_globs = [str(default_keyword_output_dir(args.keyword, args.output_root) / "search_page*.html")]
    for pattern in html_globs:
        matches = sorted(glob.glob(pattern))
        if not matches:
            print(f"warning: --html-glob matched no files: {pattern}", file=sys.stderr)
        html_paths.extend(Path(path) for path in matches)

    deduped: list[Path] = []
    seen: set[Path] = set()
    for path in html_paths:
        key = path.expanduser().resolve()
        if key in seen:
            continue
        seen.add(key)
        deduped.append(path)
    return deduped


def collect_goods(args: argparse.Namespace) -> list[dict[str, Any]]:
    if args.source == "browser-html":
        html_paths = resolve_html_paths(args)
        if not html_paths:
            raise ValueError("--html or --html-glob is required when --source browser-html")
        raw_goods = []
        for path in html_paths:
            raw_goods.extend(extract_goods_from_html(path))
    elif args.source == "fixture":
        if not args.fixture:
            raise ValueError("--fixture is required when --source fixture")
        raw_goods = extract_goods_from_fixture(Path(args.fixture))
    else:
        raise ValueError("official API source is not available; use --source browser-html")

    collected: list[dict[str, Any]] = []
    seen: set[tuple[str, str]] = set()
    for goods in raw_goods:
        normalized = normalize_goods(goods, min_sales=args.min_sales)
        if not normalized:
            continue
        identity = (normalized["goods_id"], normalized["goods_name"])
        if identity in seen:
            continue
        seen.add(identity)
        collected.append(normalized)
        if len(collected) >= args.limit:
            break
    return collected


def write_outputs(goods_items: list[dict[str, Any]], out_dir: Path) -> Path:
    out_dir.mkdir(parents=True, exist_ok=True)
    output_json = out_dir / "goods.json"
    output_json.write_text(json.dumps(goods_items, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return output_json


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description="Extract Pinduoduo goods with sales over a threshold.")
    parser.add_argument("--keyword", required=True, help="Pinduoduo search keyword used for output context.")
    parser.add_argument(
        "--source",
        choices=("browser-html", "fixture", "api"),
        default="browser-html",
        help="Data source. Use browser-html for a page saved from a logged-in browser.",
    )
    parser.add_argument(
        "--html",
        nargs="+",
        help="One or more Pinduoduo search result HTML files saved from a browser.",
    )
    parser.add_argument(
        "--html-glob",
        action="append",
        help="Glob pattern for browser-saved HTML files, for example 'pdd_goods_output/女装/search_page_*.html'.",
    )
    parser.add_argument("--fixture", help="Local JSON fixture for validation.")
    parser.add_argument("--limit", type=int, default=20, help="Maximum filtered goods to output.")
    parser.add_argument("--min-sales", type=int, default=10000, help="Minimum parsed sales lower bound.")
    parser.add_argument("--output-root", default="pdd_goods_output", help="Root output directory.")
    parser.add_argument("--out-dir", help="Output directory. Defaults to pdd_goods_output/<keyword>.")
    return parser


def validate_args(args: argparse.Namespace) -> None:
    if args.limit <= 0:
        raise ValueError("--limit must be greater than 0")
    if args.min_sales < 0:
        raise ValueError("--min-sales must be greater than or equal to 0")


def main(argv: list[str] | None = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)
    try:
        validate_args(args)
        goods_items = collect_goods(args)
        out_dir = Path(args.out_dir) if args.out_dir else default_keyword_output_dir(args.keyword, args.output_root)
        output_json = write_outputs(goods_items, out_dir)
    except Exception as exc:
        print(f"error: {exc}", file=sys.stderr)
        return 1

    print(f"wrote {len(goods_items)} goods to {output_json}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
