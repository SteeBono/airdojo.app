

function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pathLength(points) {
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    const [ax, ay, az] = points[i - 1];
    const [bx, by, bz] = points[i];
    total += Math.hypot(bx - ax, by - ay, bz - az);
  }
  return total;
}

function shuffle(points, rand) {
  const copy = points.slice();
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/**
 * Compares the path length walking `orderedPoints` (the name-derived checkpoint order) against the
 * average path length of `shuffleSamples` random shuffles of the same points. `corroborates` is true
 * when the claimed order is *meaningfully* shorter than chance (ratio <= `corroborationRatio`) — not
 * merely "a little shorter," since a real, deliberately-authored course route should be dramatically
 * more coherent than a random point ordering if the naming convention really encodes course order
 * (the real-map precedent this threshold is chosen from: a confirmed ~0.585 ratio on `LethIceRings.udk`).
 */
export function validateOrderSpatially(orderedPoints, { seed = 20261130, shuffleSamples = 200, corroborationRatio = 0.85 } = {}) {
  if (orderedPoints.length < 3) {
    return {
      method: 'spatial-path-length',
      applicable: false,
      reason: `only ${orderedPoints.length} ordered point(s) — need at least 3 for a shuffle comparison to be meaningful`,
    };
  }
  const rand = mulberry32(seed);
  const claimedOrderPathLengthUU = pathLength(orderedPoints);
  let shuffledTotal = 0;
  for (let k = 0; k < shuffleSamples; k++) shuffledTotal += pathLength(shuffle(orderedPoints, rand));
  const averageShuffledPathLengthUU = shuffledTotal / shuffleSamples;
  const ratio = claimedOrderPathLengthUU / averageShuffledPathLengthUU;
  return {
    method: 'spatial-path-length',
    applicable: true,
    claimedOrderPathLengthUU,
    averageShuffledPathLengthUU,
    shuffleSampleCount: shuffleSamples,
    ratio,
    corroborates: ratio <= corroborationRatio,
  };
}
