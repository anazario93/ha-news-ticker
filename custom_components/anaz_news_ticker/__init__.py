"""HA News Ticker integration."""
from __future__ import annotations

import logging
import random
import html
import re
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from urllib.parse import urlparse

import voluptuous as vol
from homeassistant.components import websocket_api
from homeassistant.components.http import StaticPathConfig
from homeassistant.helpers.aiohttp_client import async_get_clientsession
from homeassistant.core import HomeAssistant

_LOGGER = logging.getLogger(__name__)
DOMAIN = "anaz_news_ticker"
MAX_FEEDS = 10
MAX_ITEMS_PER_FEED = 50
MAX_SNIPPET = 500


def _clean(value: str | None, limit: int = MAX_SNIPPET) -> str:
    if not value:
        return ""
    value = html.unescape(value)
    value = re.sub(r"<[^>]*>", " ", value)
    value = html.unescape(value)
    value = re.sub(r"\s+", " ", value).strip()
    return value[:limit]


def _tag_text(parent: ET.Element, names: tuple[str, ...]) -> str:
    for name in names:
        node = parent.find(name)
        if node is not None and node.text:
            return _clean(node.text)
    return ""


def _parse_feed(xml_text: str, feed_label: str, feed_url: str) -> list[dict]:
    root = ET.fromstring(xml_text)
    items = root.findall(".//item")
    if not items:
        ns = "{http://www.w3.org/2005/Atom}"
        items = root.findall(f".//{ns}entry")
    host = urlparse(feed_url).hostname or feed_url
    feed_title = _tag_text(root, ("./channel/title", "{http://www.w3.org/2005/Atom}title")) or host
    source = feed_label or feed_title
    results = []
    for item in items[:MAX_ITEMS_PER_FEED]:
        atom = item.tag.endswith("entry")
        title = _tag_text(item, ("{http://www.w3.org/2005/Atom}title",) if atom else ("title",))
        description = _tag_text(item, (
            "description", "summary", "{http://www.w3.org/2005/Atom}summary",
            "{http://www.w3.org/2005/Atom}content",
        ))
        link = ""
        if atom:
            link_node = item.find("{http://www.w3.org/2005/Atom}link")
            if link_node is not None:
                link = link_node.attrib.get("href", "")
        else:
            link = _tag_text(item, ("link",))
        if link and urlparse(link).scheme not in ("http", "https"):
            link = ""
        if title:
            results.append({
                "source": source, "title": title, "snippet": description,
                "link": link, "published": _tag_text(item, (
                    "pubDate", "published", "updated",
                    "{http://www.w3.org/2005/Atom}published",
                    "{http://www.w3.org/2005/Atom}updated",
                )),
            })
    return results


@websocket_api.websocket_command({
    vol.Required("type"): "anaz_news_ticker/fetch",
    vol.Required("feeds"): [dict],
    vol.Optional("limit", default=30): vol.All(int, vol.Range(min=1, max=100)),
    vol.Optional("shuffle", default=False): bool,
})
@websocket_api.async_response
async def websocket_fetch(hass: HomeAssistant, connection, msg: dict) -> None:
    """Fetch and parse configured RSS/Atom feeds."""
    # Home Assistant only dispatches this WebSocket command to authenticated
    # connections. Non-admin users (including kiosk accounts using long-lived
    # access tokens) are allowed to retrieve the configured feeds.
    feeds = msg["feeds"][:MAX_FEEDS]
    session = async_get_clientsession(hass)
    stories: list[dict] = []
    feed_story_groups: list[list[dict]] = []
    errors: list[str] = []
    for feed in feeds:
        url = str(feed.get("url", "")).strip()
        label = _clean(str(feed.get("label", "")).strip(), 80)
        parsed = urlparse(url)
        if parsed.scheme not in ("http", "https") or not parsed.netloc:
            errors.append(f"Invalid feed URL: {url[:100]}")
            continue
        try:
            async with session.get(url, timeout=15, headers={"User-Agent": "HA-News-Ticker/1.0"}) as response:
                response.raise_for_status()
                body = await response.text()
            feed_stories = _parse_feed(body, label, url)
            stories.extend(feed_stories)
            if feed_stories:
                feed_story_groups.append(feed_stories)
        except (Exception) as err:  # Network and feed parsing errors are reported per feed.
            _LOGGER.warning("Unable to load news feed %s: %s", url, err)
            errors.append(f"{label or parsed.hostname}: {str(err)[:140]}")
    if msg["shuffle"]:
        # Shuffle across all feeds while guaranteeing each successful feed gets
        # a chance to contribute before any feed supplies a second story.
        for group in feed_story_groups:
            random.shuffle(group)
        shuffled_stories: list[dict] = []
        while len(shuffled_stories) < msg["limit"] and feed_story_groups:
            random.shuffle(feed_story_groups)
            remaining_groups = []
            for group in feed_story_groups:
                if group and len(shuffled_stories) < msg["limit"]:
                    shuffled_stories.append(group.pop())
                if group:
                    remaining_groups.append(group)
            feed_story_groups = remaining_groups
        stories = shuffled_stories
    else:
        stories = stories[:msg["limit"]]
    connection.send_result(msg["id"], {"stories": stories, "errors": errors, "updated": datetime.now(timezone.utc).isoformat()})


async def async_setup(hass: HomeAssistant, config: dict) -> bool:
    """Set up the integration and serve the frontend card."""
    websocket_api.async_register_command(hass, websocket_fetch)
    card_path = hass.config.path("custom_components", DOMAIN, "www", "news-ticker-card.js")
    await hass.http.async_register_static_paths([
        StaticPathConfig("/anaz-news-ticker/news-ticker-card.js", card_path, cache_headers=True)
    ])
    return True
