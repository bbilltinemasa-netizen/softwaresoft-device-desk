#!/usr/bin/env python3
"""Refresh Device Desk with the newest signed IPSW release per platform."""

from __future__ import annotations

import concurrent.futures
import datetime as dt
import html
import json
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

DEVICES_URL = "https://api.ipsw.me/v4/devices"
DEVICE_URL = "https://api.ipsw.me/v4/device/{}?type=ipsw"
FEED_PATH = Path(__file__).resolve().parents[1] / "firmware-feed.json"
APPLE_RELEASES_URL = "https://support.apple.com/en-us/100100"


def fetch_json(url: str) -> dict | list:
    last_error = None
    for attempt in range(3):
        request = urllib.request.Request(url, headers={"User-Agent": "softwaresoft-device-desk/1.0"})
        try:
            with urllib.request.urlopen(request, timeout=35) as response:
                return json.load(response)
        except (urllib.error.URLError, TimeoutError, json.JSONDecodeError) as error:
            last_error = error
            if attempt < 2:
                time.sleep(2**attempt)
    raise RuntimeError(f"Could not fetch IPSW metadata: {last_error}")


def date_value(value: str) -> dt.datetime:
    try:
        result = dt.datetime.fromisoformat(str(value).replace("Z", "+00:00"))
        return result if result.tzinfo else result.replace(tzinfo=dt.timezone.utc)
    except ValueError:
        return dt.datetime.min.replace(tzinfo=dt.timezone.utc)


def version_value(value: str) -> tuple[int, ...]:
    return tuple(int(part) for part in re.findall(r"\d+", str(value))) or (0,)


def latest_apple_versions() -> dict[str, str]:
    request = urllib.request.Request(
        APPLE_RELEASES_URL,
        headers={"User-Agent": "Mozilla/5.0 (compatible; softwaresoft-device-desk/1.0)"},
    )
    with urllib.request.urlopen(request, timeout=45) as response:
        page = response.read().decode("utf-8", errors="replace")
    text = html.unescape(re.sub(r"<[^>]+>", " ", page))
    text = re.sub(r"\s+", " ", text)
    combined = re.search(r"latest version of iOS and iPadOS is\s+([0-9]+(?:\.[0-9]+)+)", text, re.IGNORECASE)
    if combined:
        return {"iOS": combined.group(1), "iPadOS": combined.group(1)}
    versions = {}
    for platform in ("iOS", "iPadOS"):
        match = re.search(rf"latest version of {platform} is\s+([0-9]+(?:\.[0-9]+)+)", text, re.IGNORECASE)
        if match:
            versions[platform] = match.group(1)
    if not versions:
        raise RuntimeError("Apple's security releases page did not contain its current iOS/iPadOS version line.")
    if "iOS" not in versions and "iPadOS" in versions:
        versions["iOS"] = versions["iPadOS"]
    if "iPadOS" not in versions and "iOS" in versions:
        versions["iPadOS"] = versions["iOS"]
    return versions


def latest_for_device(identifier: str) -> dict | None:
    data = fetch_json(DEVICE_URL.format(urllib.parse.quote(identifier, safe=",")))
    if not isinstance(data, dict):
        return None
    signed = [item for item in data.get("firmwares", []) if item.get("signed") and item.get("version") and item.get("buildid")]
    if not signed:
        return None
    latest = max(signed, key=lambda item: (date_value(item.get("releasedate", "")), version_value(item["version"])))
    return {
        "platform": "iPadOS" if identifier.startswith("iPad") else "iOS",
        "version": str(latest["version"]),
        "build": str(latest["buildid"]),
        "postingDate": str(latest.get("releasedate") or ""),
        "device": identifier,
    }


def write_output(changed: bool, new_releases: list[dict]) -> None:
    output = os.environ.get("GITHUB_OUTPUT")
    if not output:
        return
    with open(output, "a", encoding="utf-8") as stream:
        stream.write(f"changed={'true' if changed else 'false'}\n")
        stream.write(f"new_release={'true' if new_releases else 'false'}\n")
        stream.write("new_releases=" + json.dumps(new_releases, separators=(",", ":")) + "\n")


def main() -> int:
    apple_versions = latest_apple_versions()
    devices_data = fetch_json(DEVICES_URL)
    if not isinstance(devices_data, list):
        raise RuntimeError("IPSW.me returned an invalid device catalog.")
    identifiers = sorted({
        str(item.get("identifier", ""))
        for item in devices_data
        if re.fullmatch(r"(?:iPhone|iPad)\d+,\d+", str(item.get("identifier", "")))
    })
    if not identifiers:
        raise RuntimeError("IPSW.me returned no iPhone or iPad product identifiers.")

    results: list[dict] = []
    failures: list[str] = []
    with concurrent.futures.ThreadPoolExecutor(max_workers=8) as pool:
        pending = {pool.submit(latest_for_device, identifier): identifier for identifier in identifiers}
        for future in concurrent.futures.as_completed(pending):
            identifier = pending[future]
            try:
                item = future.result()
                if item:
                    results.append(item)
            except Exception as error:
                failures.append(f"{identifier}: {error}")
    if not results or len(failures) > max(8, len(identifiers) // 4):
        raise RuntimeError(f"IPSW metadata check was incomplete: {len(results)} products succeeded, {len(failures)} failed.")

    releases = []
    for platform in ("iOS", "iPadOS"):
        platform_items = [item for item in results if item["platform"] == platform]
        if not platform_items:
            continue
        apple_version = apple_versions.get(platform)
        if not apple_version:
            continue
        matching = [item for item in platform_items if item["version"] == apple_version]
        representative = max(matching, key=lambda item: date_value(item["postingDate"])) if matching else None
        release = {
            "platform": platform,
            "version": apple_version,
            "build": representative["build"] if representative else "",
            "postingDate": representative["postingDate"] if representative else "",
            "supportedDeviceCount": len(matching),
            "checkedDeviceCount": len(platform_items),
        }
        release["key"] = "|".join((platform, release["version"], release["build"]))
        releases.append(release)
    if not releases:
        raise RuntimeError("No signed iOS or iPadOS firmware was found.")

    previous = None
    if FEED_PATH.exists():
        try:
            previous = json.loads(FEED_PATH.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError):
            previous = None
    old_keys = {item.get("key") for item in (previous or {}).get("releases", [])}
    new_releases = [item for item in releases if previous and item["key"] not in old_keys]
    document = {
        "source": "Apple security releases + IPSW.me signed catalog",
        "sourceUrl": APPLE_RELEASES_URL,
        "metadataUrl": DEVICES_URL,
        "checkedAt": dt.datetime.now(dt.timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z"),
        "deviceCount": len(identifiers),
        "failedDeviceChecks": len(failures),
        "releases": releases,
    }
    serialized = json.dumps(document, ensure_ascii=False, indent=2) + "\n"
    old_content = FEED_PATH.read_text(encoding="utf-8") if FEED_PATH.exists() else ""
    FEED_PATH.write_text(serialized, encoding="utf-8")
    changed = serialized != old_content
    write_output(changed, new_releases)
    print("Current Apple release: " + ", ".join(f"{item['platform']} {item['version']}" + (f" ({item['build']})" if item["build"] else "") for item in releases))
    print(f"Checked {len(identifiers)} product IDs; {len(failures)} lookups failed; new releases: {len(new_releases)}")
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except Exception as error:
        print(f"Firmware feed refresh failed: {error}", file=sys.stderr)
        raise SystemExit(1)
