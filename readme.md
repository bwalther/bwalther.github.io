# Travels

Source for https://bwalther.github.io/: a Jekyll site that GitHub Pages builds automatically on every push to `master`. There is no build step to run yourself.

- **Home** (`index.html`): a card for every trip, newest first.
- **Trip pages** (`/trips/<name>/`): one per file in `_trips/`.
- **Map** (`/map/`): an interactive world map of every country visited, collected from all trips plus `_data/visited.yml`.

## Add a trip

1. Put the trip's images in `assets/img/`.
2. Create `_trips/<name>.md`. The file name becomes the URL, e.g. `_trips/japan-2023.md` → `/trips/japan-2023/`.
3. Fill in the front matter. Every field except `title` and `start` is optional:

```yaml
---
title: Japan 2023                 # shown on the card and the page
nav_title: Japan                  # short name used in lists (optional)
start: 2023-05-01                 # YYYY-MM-DD; trips are sorted by this
end: 2023-05-20
end_note: ""                      # e.g. "due to Corona"
location: Switzerland
instagram: steadyleaps
thumb: /assets/img/thumb-japan.jpg   # card image on the home page
summary: Two weeks of trains, temples and ramen.
countries: [JPN]                  # ISO alpha-3 codes, see _data/countries.yml
stats: [1 country, 20 days]
stat_images:                      # small images, enlarged on click
  - img: /assets/img/japan-overview.png
    alt: Overview
sections:                         # each one is a block and a link in the trip menu
  - id: tokyo                     # anchor, no spaces
    title: Tokyo
    nav: Tokyo                    # menu label (optional, defaults to title)
    dates: May 2023
    text: Some **markdown** text.  # optional
    pics:                         # photo album thumbnails
      - link: https://photos.app.goo.gl/...
        img: /assets/img/thumb-tokyo.jpg
        text: Tokyo
    flights_img: /assets/img/japan-flights.png
    notes:                        # bullet list next to the flights image
      - Shinjuku, Shibuya
    routes:                       # route images linking to Google Maps
      - link: https://www.google.com/maps/dir/...
        img: /assets/img/tokyo-route.png
        text: Tokyo to Kyoto
---
Anything written here, below the front matter, appears above the sections.
```

`_trips/rtw-2019.md` is a complete real example.

## Countries outside trips

To mark a country as visited without writing a trip page, add it to `_data/visited.yml`:

```yaml
- code: CHE
  note: Home
```

## Preview locally (optional)

```bash
bundle install
```

```bash
bundle exec jekyll serve
```

Then open http://localhost:4000.

## Layout

| Path | What |
| --- | --- |
| `_layouts/default.html`, `_layouts/trip.html` | Page shell and the trip page template |
| `_includes/` | Navigation, photo grid, routes grid, world map |
| `assets/css/app.css` | Compiled Foundation theme (from the original 2019 site) |
| `assets/css/site.css` | Styles for the trip cards and the map |
| `assets/js/map.js` | Draws the maps (uses d3-geo and topojson in `assets/vendor/`) |
| `assets/data/world-110m.json` | Country shapes (Natural Earth 1:110m via world-atlas), keyed by ISO alpha-3 |
