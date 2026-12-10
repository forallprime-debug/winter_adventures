import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';

const context = vm.createContext({window: {}, document: {documentElement: {style: {setProperty() {}}}}});
vm.runInContext(await readFile(new URL('../map-level-layout.js', import.meta.url), 'utf8'), context);
vm.runInContext(await readFile(new URL('../locations-preview.js', import.meta.url), 'utf8'), context);
const layouts = context.window.WinterMapPreview.roadLayouts;

// Independently project each generated centre onto the sampled road and measure
// the intervening road length. This catches uneven manually adjusted positions.
function project(point, samples) {
  let along = 0;
  let best = {distance: Infinity, along: 0};
  for (let index = 1; index < samples.length; index++) {
    const [ax, ay] = samples[index - 1];
    const dx = samples[index][0] - ax, dy = samples[index][1] - ay;
    const length = Math.hypot(dx, dy);
    const t = Math.max(0, Math.min(1, ((point[0] - ax) * dx + (point[1] - ay) * dy) / (length * length || 1)));
    const distance = Math.hypot(point[0] - ax - t * dx, point[1] - ay - t * dy);
    if (distance < best.distance) best = {distance, along: along + t * length};
    along += length;
  }
  return best;
}

for (const [name, count] of [['village', 12], ['ice', 16]]) {
  test(`${name}: levels follow the centreline at equal road distances without overlaps`, () => {
    const {points, samples} = layouts[name];
    assert.equal(points.length, count);
    const projected = points.map(point => project(point, samples));
    projected.forEach(p => assert.ok(p.distance < .01, 'Centre moved off the road'));
    const gaps = projected.slice(1).map((p, i) => p.along - projected[i].along);
    assert.ok(Math.max(...gaps) / Math.min(...gaps) < 1.01, 'Unequal distances along the road');
    points.slice(1).forEach((p, i) => assert.ok(
      Math.hypot(p[0] - points[i][0], p[1] - points[i][1]) >= 65,
      'Adjacent 62px platforms need at least 3px clearance'));
    assert.deepEqual(Array.from(points[0]), Array.from(samples[0]));
    points.at(-1).forEach((v, axis) => assert.ok(Math.abs(v - samples.at(-1)[axis]) < 1e-8));
  });
}

test('Spacing remains uniform around a long bend after a map change', () => {
  const layout = context.WinterMapLayout.distribute([[0, 300], [0, 200], [200, 150], [200, 0]], 8);
  const positions = layout.points.map(p => project(p, layout.samples).along);
  const gaps = positions.slice(1).map((p, i) => p - positions[i]);
  assert.ok(Math.max(...gaps) / Math.min(...gaps) < 1.01);
});
