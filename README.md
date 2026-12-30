# Restaurants for ikki

A plugin for [ikki](https://github.com/rurutheGeek/ikki) that adds restaurants, cafes and
bars as a kind of their own: rate them, write reviews, keep the ones you want to go to, and
note what you ordered and what it cost on every visit.

It needs ikki 0.3.0. An administrator adds it under **Settings → Plugins → Browse**. Then
everybody turns it on for themselves under **Settings → Plugins**.

The search finds places in [OpenStreetMap](https://www.openstreetmap.org) by name and
place, such as `一蘭 渋谷`, and fills in the address, the opening hours, the phone number and
the website. No key is needed; the administrator allows it once. Places that OpenStreetMap
does not have are added by hand, also when the search is not allowed.

What was ordered is shown to others with your public review of the place.

## Connections

Searching asks [Photon](https://photon.komoot.io) and opening a place asks the
[Overpass API](https://overpass-api.de). Both are free services for everyone, for a moderate
number of requests. The data is © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright).

## Development

`node --test` runs the tests, and `OSM_LIVE=1 node --test` also asks the real services.

GPL-3.0. The icon is from [Tabler Icons](https://tabler.io/icons) (MIT).
