#!/usr/bin/env python3
"""Send new public Apple release notices through WhatsApp Cloud API."""

from __future__ import annotations

import json
import os
import sys
import urllib.error
import urllib.request


def main() -> int:
    token = os.environ.get("WHATSAPP_ACCESS_TOKEN", "").strip()
    sender_id = os.environ.get("WHATSAPP_PHONE_NUMBER_ID", "").strip()
    recipient = os.environ.get("WHATSAPP_RECIPIENT", "").strip()
    template = os.environ.get("WHATSAPP_TEMPLATE_NAME", "").strip()
    language = os.environ.get("WHATSAPP_TEMPLATE_LANGUAGE", "en_US").strip() or "en_US"
    version = os.environ.get("WHATSAPP_GRAPH_VERSION", "v27.0").strip() or "v27.0"
    raw_releases = os.environ.get("NEW_RELEASES", "[]")
    releases = json.loads(raw_releases)
    if not all((token, sender_id, recipient, template)):
        print("WhatsApp alert skipped: add the Cloud API token and sender ID as repository secrets, and recipient/template as repository variables.")
        return 0
    if not releases:
        return 0

    for release in releases:
        label = f"{release.get('platform', 'Apple software')} {release.get('version', '')}".strip()
        if release.get("build"):
            label += f" (build {release['build']})"
        message = {
            "messaging_product": "whatsapp",
            "to": recipient,
            "type": "template",
            "template": {
                "name": template,
                "language": {"code": language},
                "components": [{"type": "body", "parameters": [{"type": "text", "text": label}]}],
            },
        }
        request = urllib.request.Request(
            f"https://graph.facebook.com/{version}/{sender_id}/messages",
            data=json.dumps(message).encode("utf-8"),
            headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json"},
            method="POST",
        )
        try:
            with urllib.request.urlopen(request, timeout=30) as response:
                if response.status >= 300:
                    raise RuntimeError(f"WhatsApp API returned HTTP {response.status}.")
        except urllib.error.HTTPError as error:
            # Do not print the request or the authorization header.
            body = error.read().decode("utf-8", errors="replace")[:1000]
            raise RuntimeError(f"WhatsApp API rejected the update notice (HTTP {error.code}): {body}") from None
        print(f"WhatsApp accepted the firmware notice for {label}.")
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except Exception as error:
        print(f"WhatsApp firmware notice failed: {error}", file=sys.stderr)
        raise SystemExit(1)
