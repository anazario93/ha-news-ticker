# Anaz News Ticker

A Home Assistant custom Lovelace card that rotates headlines from one or more RSS/Atom feeds. Feed retrieval happens on the Home Assistant backend, avoiding browser CORS restrictions.

## Features

- Multiple RSS 2.0 and Atom feeds.
- Optional custom source label using `Label|URL` syntax.
- Automatic story rotation and periodic feed refresh.
- Optional randomized story order across all configured feeds, with each feed represented before a feed contributes a second story when the story limit allows.
- Headline, source, and snippet display.
- Previous/next controls and story progress dots.
- Visual Editor configuration.
- Adjustable headline/snippet font sizes.
- Section dashboard sizing through grid rows and columns.
- Clicking a headline opens the original article in a new tab.

## Installation

### 1. Install the integration with HACS

1. Open **HACS → Integrations**.
2. Open the three-dot menu and select **Custom repositories**.
3. Add `https://github.com/anazario93/ha-news-ticker` with category **Integration**.
4. Install **Anaz News Ticker**.
5. Restart Home Assistant.

### 2. Enable the integration

Add this to your `configuration.yaml`:

```yaml
anaz_news_ticker:
```

Restart Home Assistant after adding the integration. The integration serves the card JavaScript at `/anaz-news-ticker/news-ticker-card.js`.

### 3. Add the Lovelace resource

Go to **Settings → Dashboards → Resources → Add Resource** and enter:

- URL: `/anaz-news-ticker/news-ticker-card.js`
- Resource type: **JavaScript Module**

Refresh the browser after saving.

### 4. Add the card

1. Edit your dashboard and select **Add card**.
2. Search for **Anaz News Ticker**.
3. Open the Visual Editor.
4. Enter one or more RSS/Atom feed URLs, one per line.

To set a custom source label, use:

```text
BBC World|https://feeds.bbci.co.uk/news/world/rss.xml
AP News|https://apnews.com/hub/ap-top-news?output=rss
https://example.com/feed.xml
```

The label is optional. If omitted, the feed's title is used.

## Options

| Option | Description | Default |
|---|---|---:|
| `feeds` | List of feed URLs (or objects with `label` and `url`) | Required |
| `interval` | Seconds each story stays on screen | `30` |
| `refresh_interval` | Seconds between feed refreshes | `300` |
| `limit` | Maximum number of stories to display | `20` |
| `shuffle` | Randomize stories across all feeds before applying the story limit | `false` |
| `headline_size` | Headline font size in pixels | `22` |
| `snippet_size` | Snippet font size in pixels | `13` |
| `show_navigation` | Show previous/next buttons | `true` |
| `show_progress` | Show story count and progress dots | `true` |
| `grid_options.rows` | Height in Sections dashboard grid rows | `2` |
| `grid_options.columns` | Width in Sections dashboard grid columns | `6` |

## Example YAML

```yaml
type: custom:ha-news-ticker-card
feeds:
  - label: BBC World
    url: https://feeds.bbci.co.uk/news/world/rss.xml
  - url: https://www.npr.org/rss/rss.php?id=1004
interval: 25
refresh_interval: 300
limit: 25
shuffle: true
headline_size: 23
snippet_size: 13
show_navigation: true
show_progress: true
grid_options:
  columns: 6
  rows: 2
```

## Notes

- The integration currently supports RSS 2.0 and Atom feeds.
- A maximum of 10 feeds can be requested by one card.
- Feed retrieval is available to authenticated Home Assistant users, including non-admin kiosk accounts. Home Assistant's WebSocket authentication is still required.
- Feed content is provided by third-party publishers; availability and snippet quality vary.
- This is a frontend card plus a small backend integration. Both are installed from this repository.

## Troubleshooting

- Confirm `anaz_news_ticker:` is present in `configuration.yaml` and Home Assistant has been restarted.
- Confirm the resource URL is `/anaz-news-ticker/news-ticker-card.js` and its type is **JavaScript Module**.
- Check **Settings → System → Logs** for feed retrieval or XML parsing errors.
- Some publishers block automated requests or provide non-standard feeds.

## License

MIT
