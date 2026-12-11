// Fit the ring normally on desktop; on a narrow viewport keep the centered
// card readable and let the ring clip its outer edges, rather than shrink all cards.
export function carouselFit(width, height, spanX, spanY, cardWidth, minCardWidth = 0) {
  const readableWidth = Math.min(minCardWidth, width * 0.56);
  return Math.min(1, height / spanY, Math.max(width / spanX, readableWidth / cardWidth));
}

// The window follows the rotation, so offstage cards can still be reached via
// swipe, keyboard, arrows or dots. At most seven cards face the user at rest.
export function carouselCardVisible(world, step, visibleLimit) {
  return !visibleLimit || Math.abs(world) <= Math.min(99, visibleLimit * step / 2);
}
