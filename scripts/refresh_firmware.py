#!/usr/bin/env python3
"""Refresh the public iOS/iPadOS release feed used by Device Desk."""

from __future__ import annotations

import datetime as dt
import json
import os
import re
import sys
import urllib.request
from pathlib import Path

FEED_URL = "https://gdmf.apple.com/v2/pmv"
FEED_PATH = Path(__file__).resolve().parents[1] / "firmware-feed.json"


def parsed_date(value: str) -> dt.datetime:
    value = str(value or "")
    try:
        parsed = dt.datetime.fromisoformat(value.replace("Z", "+00:00"))
        return parsed if parsed.tzinfo else parsed.replace(tzinfo=dt.timezone.utc)
    except ValueError:
        return dt.datetime.min.replace(tzinfo=dt.timezone.utc)


def latest_for(platform: str, assets: list[dict]) -> dict | None:
    usable = [item for item in assets if item.get("ProductVersion") and item.get("PostingDate")]
    if not usable:
        return None
    latest = max(usable, key=lambda item: (parsed_date(item["PostingDate"]), tuple(int(n) for n in re.findall(r"\d+", str(item["ProductVersion"]))) or (0,)))
    build = latest.get("Build") or latest.get("BuildVersion") or latest.get("ProductVersionBuild") or ""
    release = {
        "platform": platform,
        "version": str(latest["ProductVersion"]),
        "build": str(build),
        "postingDate": str(latest["PostingDate"]),
        "expirationDate": str(latest.get("ExpirationDate") or ""),
        "supportedDeviceCount": len(latest.get("SupportedDevices") or []),
    }
    release["key"] = "|".join((platform, release["version"], release["build"], release["postingDate"]))
    return release


def write_output(changed: bool, new_releases: list[dict]) -> None:
    output = os.environ.get("GITHUB_OUTPUT")
    if not output:
        return
    with open(output, "a", encoding="utf-8") as stream:
        stream.write(f"changed={'true' if changed else 'false'}\n")
        stream.write(f"new_release={'true' if new_releases else 'false'}\n")
        stream.write("new_releases=" + json.dumps(new_releases, separators=(",", ":")) + "\n")


def main() -> int:
    request = urllib.request.Request(FEED_URL, headers={"User-Agent": "softwaresoft-device-desk/1.0"})
    with urllib.request.urlopen(request, timeout=45) as response:
        payload = json.load(response)

    public_sets = payload.get("PublicAssetSets") or {}
    releases = [item for platform in ("iOS", "iPadOS") if (item := latest_for(platform, public_sets.get(platform) or []))]
    if not releases:
        raise RuntimeError("Apple's public software feed contained no iOS or iPadOS releases.")

    previous = None
    if FEED_PATH.exists():
        try:
            previous = json.loads(FEED_PATH.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError):
            previous = None
    old_keys = {item.get("key") for item in (previous or {}).get("releases", [])}
    # The first run is a baseline, not a release alert.
    new_releases = [item for item in releases if previous and item["key"] not in old_keys]
    document = {
        "source": "Apple Software Lookup Service",
        "sourceUrl": FEED_URL,
        "checkedAt": dt.datetime.now(dt.timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z"),
        "releases": releases,
    }
    serialized = json.dumps(document, ensure_ascii=False, indent=2) + "\n"
    old_content = FEED_PATH.read_text(encoding="utf-8") if FEED_PATH.exists() else ""
    FEED_PATH.write_text(serialized, encoding="utf-8")
    changed = serialized != old_content
    write_output(changed, new_releases)
    print(f"Apple feed checked; current releases: " + ", ".join(f"{item['platform']} {item['version']}" for item in releases))
    print(f"Feed changed: {changed}; newly published releases: {len(new_releases)}")
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except Exception as error:  # fail the action so it retries on the next schedule
        print(f"Firmware feed refresh failed: {error}", file=sys.stderr)
        raise SystemExit(1)
