# Minglos images

## Event covers and photos

Each event type folder can contain:

- `cover.webp` - the illustrated cover used on event cards, event pages, and the event picker. Keep it as artwork, not as a real meetup photo.
- Other image files - real photos from actual meetups. These appear in photo galleries.

Cover illustrations are exported at 1024 × 640 and compressed as WebP for mobile loading. Real photos stay in their existing format and are never replaced by generated art.

## Game covers

`games/<game-id>.webp` contains the illustrated portrait cover used in the games hub and on the homepage feature. Covers are 800 × 1000 and compressed as WebP.

## Other image folders

- `hosts/` - real host profile photos, by city.
- `cities/` - city photos.
- `gallery/` - real past-meetup photos.
- `team/` - real team photos.

The image manifest is rebuilt automatically before development and production builds. Event `cover.webp` files are ordered before gallery photos.
