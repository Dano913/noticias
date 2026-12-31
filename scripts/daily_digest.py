#!/usr/bin/env python3
"""Genera un resumen diario de titulares desde el catálogo RSS/Atom de Noticias.

El texto se escribe en stdout para que Personal OS run_host_job.py lo entregue
a Telegram. No guarda artículos ni credenciales.
"""

from __future__ import annotations

import argparse
import email.utils
import html
import json
import re
import sys
import urllib.request
import xml.etree.ElementTree as ET
from collections import defaultdict
from datetime import datetime, timedelta, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

MADRID = ZoneInfo("Europe/Madrid")
USER_AGENT = "PersonalOS-NewsDigest/1.0 (+RSS reader)"
MAX_FEED_BYTES = 2_000_000


def local_name(tag: str) -> str:
    return tag.rsplit("}", 1)[-1].split(":", 1)[-1].lower()


def child_text(element: ET.Element, names: set[str]) -> str:
    for child in element:
        if local_name(child.tag) in names:
            value = "".join(child.itertext()).strip()
            if value:
                return value
    return ""


def parse_date(value: str) -> datetime | None:
    if not value:
        return None
    try:
        parsed = datetime.fromisoformat(value.strip().replace("Z", "+00:00"))
    except ValueError:
        try:
            parsed = email.utils.parsedate_to_datetime(value.strip())
        except (TypeError, ValueError, OverflowError):
            return None
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=timezone.utc)
    return parsed.astimezone(timezone.utc)


def clean_text(value: str) -> str:
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]*>", " ", value))).strip()


def fetch_feed(feed: dict, timeout: int) -> list[dict]:
    request = urllib.request.Request(
        feed["url"], headers={"User-Agent": USER_AGENT, "Accept": "application/rss+xml, application/atom+xml, application/xml, text/xml"}
    )
    with urllib.request.urlopen(request, timeout=timeout) as response:
        data = response.read(MAX_FEED_BYTES + 1)
    if len(data) > MAX_FEED_BYTES:
        raise ValueError("feed supera el límite de 2 MB")
    root = ET.fromstring(data)
    entries = [node for node in root.iter() if local_name(node.tag) in {"item", "entry"}]
    result = []
    for entry in entries:
        title = clean_text(child_text(entry, {"title"}))
        if not title:
            continue
        link = ""
        for node in entry:
            if local_name(node.tag) == "link":
                link = node.attrib.get("href", "").strip() or (node.text or "").strip()
                if link and node.attrib.get("rel", "alternate") in {"alternate", ""}:
                    break
        published_text = child_text(entry, {"pubdate", "published", "updated", "date", "issued", "created"})
        published = parse_date(published_text)
        if published is None:
            continue
        result.append({
            "title": title[:260],
            "url": link,
            "published": published,
            "source": feed["source"],
            "feed_id": feed["id"],
            "category": feed["category"],
        })
    return result


def canonical_url(value: str) -> str:
    value = value.strip().lower().split("#", 1)[0]
    value = re.sub(r"([?&])(utm_[^=&]+|fbclid|gclid)=[^&]*", r"\1", value)
    value = re.sub(r"[?&]+$", "", value)
    return value.rstrip("/")


def select_items(items: list[dict], limit: int, cutoff: datetime) -> dict[str, list[dict]]:
    by_category: dict[str, list[dict]] = defaultdict(list)
    seen_urls: set[str] = set()
    seen_titles: set[str] = set()
    for item in sorted(items, key=lambda row: row["published"], reverse=True):
        if item["published"] < cutoff:
            continue
        title_key = item["title"].casefold()
        url_key = canonical_url(item["url"])
        if title_key in seen_titles or (url_key and url_key in seen_urls):
            continue
        seen_titles.add(title_key)
        if url_key:
            seen_urls.add(url_key)
        by_category[item["category"]].append(item)

    selected: dict[str, list[dict]] = {}
    for category, candidates in by_category.items():
        chosen: list[dict] = []
        sources: set[str] = set()
        remaining = list(candidates)
        # Pick the freshest candidate from each source first for source diversity.
        while remaining and len(chosen) < limit:
            index = next((i for i, row in enumerate(remaining) if row["source"] not in sources), 0)
            item = remaining.pop(index)
            chosen.append(item)
            sources.add(item["source"])
        selected[category] = chosen
    return selected


def make_digest(config_path: Path, window_hours: int, per_category: int, timeout: int) -> str:
    config = json.loads(config_path.read_text(encoding="utf-8"))
    categories = {entry["id"]: entry["label"] for entry in config["categories"]}
    now = datetime.now(timezone.utc)
    cutoff = now - timedelta(hours=window_hours)
    items: list[dict] = []
    errors: list[str] = []
    for feed in config["feeds"]:
        try:
            items.extend(fetch_feed(feed, timeout))
        except Exception as exc:  # noqa: BLE001 - individual feed failures are non-fatal
            errors.append(f"{feed['source']}: {type(exc).__name__}")
    if not items:
        raise RuntimeError("No se pudo leer ningún titular RSS/Atom.")

    selected = select_items(items, per_category, cutoff)
    local_now = datetime.now(MADRID)
    weekdays = ("lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo")
    lines = [f"🗞️ Buenos días · {weekdays[local_now.weekday()]} {local_now.strftime('%d/%m/%Y')}"]
    for category, label in categories.items():
        lines.extend(["", label.upper()])
        stories = selected.get(category, [])
        if not stories:
            lines.append(f"• Sin titulares publicados en las últimas {window_hours} h.")
            continue
        for item in stories:
            lines.append(f"• {item['title']} — {item['source']}")
            if item["url"]:
                lines.append(item["url"])
    if errors:
        lines.extend(["", f"ℹ️ {len(errors)} feed(s) no disponibles en esta ejecución."])
    message = "\n".join(lines)
    if len(message) > 3700:
        message = message[:3680].rsplit("\n", 1)[0] + "\n…"
    return message


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--config", type=Path, default=Path(__file__).resolve().parents[1] / "config" / "news-sources.json")
    parser.add_argument("--window-hours", type=int, default=48)
    parser.add_argument("--per-category", type=int, default=2)
    parser.add_argument("--timeout", type=int, default=15)
    args = parser.parse_args()
    if not 1 <= args.window_hours <= 168:
        parser.error("--window-hours debe estar entre 1 y 168")
    if not 1 <= args.per_category <= 5:
        parser.error("--per-category debe estar entre 1 y 5")
    try:
        print(make_digest(args.config, args.window_hours, args.per_category, args.timeout))
    except Exception as exc:  # noqa: BLE001 - runner will notify on nonzero exit
        print(f"No se pudo generar el resumen de Noticias: {type(exc).__name__}: {exc}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
