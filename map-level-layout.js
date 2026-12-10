// Coordinates describe the road centre, never individual level positions.
// Sample a smooth centreline by arc length so bends cannot create large gaps.
(function (root) {
  function distribute(anchors, count) {
    if (anchors.length < 2 || !Number.isInteger(count) || count < 2) {
      throw new Error('A road needs at least two anchors and two levels');
    }
    const samples = [anchors[0].slice()];
    for (let segment = 0; segment < anchors.length - 1; segment++) {
      const a = anchors[Math.max(0, segment - 1)];
      const b = anchors[segment];
      const c = anchors[segment + 1];
      const d = anchors[Math.min(anchors.length - 1, segment + 2)];
      for (let step = 1; step <= 160; step++) {
        const t = step / 160;
        samples.push([0, 1].map(axis => .5 * (
          2 * b[axis] + (-a[axis] + c[axis]) * t +
          (2 * a[axis] - 5 * b[axis] + 4 * c[axis] - d[axis]) * t * t +
          (-a[axis] + 3 * b[axis] - 3 * c[axis] + d[axis]) * t * t * t
        )));
      }
    }
    const distances = [0];
    samples.slice(1).forEach((point, index) => distances.push(
      distances[index] + Math.hypot(point[0] - samples[index][0], point[1] - samples[index][1])
    ));
    const length = distances.at(-1);
    if (!length) throw new Error('The road must have a positive length');
    const spacing = length / (count - 1);
    let cursor = 1;
    const points = Array.from({length: count}, (_, index) => {
      const target = index * spacing;
      while (cursor < samples.length - 1 && distances[cursor] < target) cursor++;
      const before = distances[cursor - 1];
      const ratio = (target - before) / (distances[cursor] - before || 1);
      return samples[cursor - 1].map((value, axis) =>
        value + (samples[cursor][axis] - value) * ratio);
    });
    return {points, spacing, length, samples, distances};
  }
  root.WinterMapLayout = {distribute};
})(globalThis);
