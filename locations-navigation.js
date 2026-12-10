const mapViewport = document.querySelector('.map-viewport');
// Safari extends root-scrolled artwork beneath its translucent browser chrome.
// A nested overflow scroller instead leaves the document's solid background there.
const inTelegram = Boolean(window.Telegram?.WebApp?.initData) || /(?:^|[&#])tgWebAppData=/.test(location.hash);
const rootScroll = !inTelegram;
document.documentElement.classList.toggle('browser-map', rootScroll);
const viewport = rootScroll ? new Proxy(mapViewport, {
  get(target, key) {
    if (key === 'element') return target;
    if (key === 'scrollTop') return window.scrollY;
    if (key === 'scrollHeight') return document.documentElement.scrollHeight;
    if (key === 'clientHeight') return window.innerHeight;
    if (key === 'scrollTo') return options => window.scrollTo(options);
    if (key === 'getBoundingClientRect') return () => ({top:0, left:target.getBoundingClientRect().left, height:window.innerHeight, width:target.clientWidth});
    if (key === 'addEventListener') return (type, callback, options) =>
      (type === 'scroll' ? window : target).addEventListener(type, callback, options);
    const value = Reflect.get(target, key, target);
    return typeof value === 'function' ? value.bind(target) : value;
  },
  set(target, key, value) {
    if (key === 'scrollTop') { window.scrollTo({top:value, behavior:'instant'}); return true; }
    return Reflect.set(target, key, value, target);
  },
}) : mapViewport;
window.WinterMapPreview.viewport = viewport;
const map = document.querySelector('.level-map');
const space = document.querySelector('.map-space');
const overlay = document.querySelector('.location-transition');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const preview = window.WinterMapPreview;
const locations = preview.locations;
let active = 'village';
let currentLevel = 1;
let geometry;
let frame = 0;
let settledLocation = 'village';
let autoFlight = null;
let returnMotion = null;
let returnTimer = 0;
let touchHeld = false;
let cloudsResting = false;
let cloudOffset = 0;
let visibleProgress = 0;
const EARLY_CLOUDS = .22;
const PULL_FORWARD = .25;
const PULL_BACK = .75;
const clamp = value => Math.max(0, Math.min(1, value));
const smooth = (a, b, value) => {
  const t = clamp((value - a) / (b - a));
  return t * t * (3 - 2 * t);
};
preview.offsetY = () => locations[active].offset;

// Figma 346:2500: three rigid cloud layers. Children stay fixed inside each layer.
const layerSpecs = [
  {name:'layer-02', box:[-442.787,-118.694,1262.710,403.963],
    start:[-61.227,-126,447.950,133.142], end:[-42.397,695,426.695,136.508],
    clouds:[['cloud-05',-442.787,-56.430,647.395,323.698],['cloud-12',-81.676,-118.694,599.969,307.176],['cloud-12',266.946,2.153,552.977,283.116,true]]},
  {name:'layer-03', box:[-444.510,75.020,1247.457,590.519],
    start:[-77,-119.690,500,236.688], end:[-56,721,440.195,208.378],
    clouds:[['cloud-12',-139.531,75.020,701.874,359.350],['bank-round',-62.416,208.818,865.363,412.440],['cloud-12',-444.510,224.557,744.655,381.253],['cloud-12',14.556,373.639,570.132,291.900,true]]},
  {name:'layer-01', box:[-819.200,358.815,1967.201,492.691],
    start:[-151.133,-160,631.065,158.052], end:[-102.201,819,533.201,133.542],
    clouds:[['bank-round',156.793,358.815,991.208,476.902],['bank-wide',-819.200,398.150,1272.209,453.356]]},
];
const cover = document.createElement('div');
cover.className = 'cloud-cover';
const cloudImages = [];
const layers = layerSpecs.map(spec => {
  const layer = document.createElement('div');
  layer.className = 'cloud-plane';
  layer.dataset.layer = spec.name;
  for (const [asset,x,y,w,h,flip] of spec.clouds) {
    const image = new Image();
    image.src = 'assets/clouds/storyboard-v2/' + asset + '.webp';
    image.alt = '';
    image.draggable = false;
    image.style.cssText = `left:${x-spec.box[0]}px;top:${y-spec.box[1]}px;width:${w}px;height:${h}px;`;
    if (flip) image.style.transform = 'scaleX(-1)';
    layer.append(image);
    cloudImages.push(image);
  }
  const before = [...spec.start], after = [...spec.end];
  before[1] -= 300;
  after[1] = 1100;
  spec.poses = [before, spec.start, spec.box, spec.end, after];
  return layer;
});
overlay.replaceChildren(cover, ...layers);
const cloudsReady = Promise.all(cloudImages.map(image => image.decode())).catch(error => {
  console.error('Не удалось загрузить облака', error);
});
function poseValue(poses, axis, position) {
  const i = Math.min(poses.length - 2, Math.floor(position));
  const t = position - i;
  const slope = n => {
    if (n === 0) return poses[1][axis] - poses[0][axis];
    if (n === poses.length - 1) return poses[n][axis] - poses[n - 1][axis];
    const left = poses[n][axis] - poses[n - 1][axis];
    const right = poses[n + 1][axis] - poses[n][axis];
    return left * right <= 0 ? 0 : 2 * left * right / (left + right);
  };
  const a = poses[i][axis], b = poses[i + 1][axis];
  return (2*t*t*t - 3*t*t + 1)*a + (t*t*t - 2*t*t + t)*slope(i)
    + (-2*t*t*t + 3*t*t)*b + (t*t*t - t*t)*slope(i + 1);
}
function renderClouds(progress) {
  const widthScale = geometry.width / 360;
  layerSpecs.forEach((spec, i) => {
    // Rest just outside the viewport, rather than hundreds of pixels above it.
    // This makes the first scroll movement visible while the map is still travelling.
    spec.poses[0][1] = -(spec.start[3] * widthScale + 8) / geometry.height * 800;
    spec.poses[4][1] = (geometry.height + 8) / geometry.height * 800;
    const [x,y,w,h] = [0,1,2,3].map(axis => poseValue(spec.poses, axis, clamp(progress)*4));
    layers[i].style.transform = `translate3d(${x*widthScale}px, ${y/800*geometry.height}px, 0) scale(${w/spec.box[2]*widthScale}, ${h/spec.box[3]*widthScale})`;
    layers[i].style.opacity = reducedMotion.matches ? '0' : '1';
  });
}

function targetForLevel(level) {
  const name = level > 12 ? 'ice' : 'village';
  const location = locations[name];
  const pointBottom = (preview.points[level - 1][1] + 276 - location.offset) * geometry.scale;
  const playTop = document.querySelector('#play-current').getBoundingClientRect().top
    - viewport.getBoundingClientRect().top;
  const range = name === 'ice' ? geometry.iceRange : geometry.villageRange;
  const localScroll = Math.max(0, Math.min(range, pointBottom - playTop + 32 * geometry.scale));
  return (name === 'village' ? geometry.villageStart : 0) + localScroll;
}

function cloudEntryDistance() {
  return Math.min(140, geometry.height * .18);
}
function isAtCloudEdge(y) {
  const entry = cloudEntryDistance();
  return settledLocation === 'village' ? y <= geometry.villageStart + entry
    : y >= geometry.iceRange - entry;
}
function previewProgress(y) {
  const entry = cloudEntryDistance();
  const raw = clamp((geometry.villageStart - y) / geometry.flight);
  if (settledLocation === 'village') {
    if (y >= geometry.villageStart) return EARLY_CLOUDS * clamp(1 - (y - geometry.villageStart) / entry);
    if (raw <= PULL_FORWARD) return EARLY_CLOUDS + raw / PULL_FORWARD * (PULL_FORWARD - EARLY_CLOUDS);
  } else {
    if (y <= geometry.iceRange) return 1 - EARLY_CLOUDS * clamp(1 - (geometry.iceRange - y) / entry);
    if (raw >= PULL_BACK) return 1 - EARLY_CLOUDS - (1 - raw) / (1 - PULL_BACK) * (1 - PULL_BACK - EARLY_CLOUDS);
  }
  return raw;
}
function cloudOffsetWeight(y) {
  const raw = clamp((geometry.villageStart - y) / geometry.flight);
  const pull = settledLocation === 'village' ? raw : 1 - raw;
  return 1 - smooth(0, PULL_FORWARD, pull);
}
let browserSurfaceKey = '';
const snowfall = document.querySelector('.map-snow');
const browserActions = document.querySelector('#map-actions');
function renderBrowserSurface(name, y) {
  const origin = name === 'village' ? geometry.villageStart : 0;
  const key = `${name}:${geometry.width}:${geometry.height}:${origin}`;
  if (key !== browserSurfaceKey) {
    const art = preview.assets[name === 'village' ? 'map-bottom' : 'map-details'];
    // Paint the real scene on the document canvas as well as on its interactive
    // layer. Safari's obscured toolbar areas must not fall back to a flat color.
    document.body.style.setProperty('--browser-map-art', `url("${art}")`);
    document.body.style.setProperty('--browser-map-width', geometry.width + 'px');
    document.body.style.setProperty('--browser-map-origin', origin + 'px');
    document.body.style.setProperty('--map-actions-height', browserActions.getBoundingClientRect().height + 'px');
    browserSurfaceKey = key;
  }
  // A full-screen fixed snow layer also qualifies for Safari's chrome tinting.
  // Keep the same particles, but anchor their layer in the document instead.
  document.body.style.setProperty('--map-screen-y', y + 'px');
  snowfall.style.top = y + 'px';
}
function renderScroll() {
  frame = 0;
  if (!geometry) return;
  const maxScroll = geometry.villageStart + geometry.villageRange;
  // Clamp both the gesture and the painted map: WebView rubber-banding and
  // transformed descendants must never expose space below the first location.
  if (!autoFlight && !returnMotion && viewport.scrollTop > maxScroll) viewport.scrollTop = maxScroll;
  const y = autoFlight?.scrollTop ?? Math.max(0, Math.min(maxScroll, viewport.scrollTop));
  const restingProgress = settledLocation === 'village' ? 0 : 1;
  // Never let a cancelled gesture's offset reveal clouds elsewhere on the map.
  const atEdge = isAtCloudEdge(y);
  if (!autoFlight && !returnMotion && !atEdge) cloudOffset = 0;
  const progress = autoFlight?.progress ?? returnMotion?.progress ??
    ((cloudsResting || !atEdge) ? restingProgress : clamp(previewProgress(y) + cloudOffset * cloudOffsetWeight(y)));
  visibleProgress = progress;
  if (!autoFlight && !returnMotion && ((settledLocation === 'village' && progress >= PULL_FORWARD) ||
      (settledLocation === 'ice' && progress <= PULL_BACK))) {
    startAutoFlight(settledLocation === 'village' ? 'ice' : 'village');
    return;
  }
  const inFlight = Boolean(returnMotion) || (progress > 0 && progress < 1);
  const name = progress < .5 ? 'village' : 'ice';
  active = name;
  document.body.dataset.location = name;
  const localScroll = returnMotion?.mapScroll ?? (name === 'village'
    ? Math.max(0, Math.min(geometry.villageRange, y - geometry.villageStart))
    : Math.max(0, Math.min(y, geometry.iceRange)));
  // The sticky stage handles native scroll on the compositor. Compensating y
  // here would fight it between scroll events and produce visible shaking.
  document.documentElement.classList.toggle('clouds-moving', inFlight);
  map.style.top = (rootScroll && !inFlight ? (name === 'village' ? geometry.villageStart : 0) : -localScroll) + 'px';
  overlay.hidden = !inFlight;
  overlay.dataset.phase = returnMotion ? 'returning' : !inFlight ? 'idle' : progress < .48 ? 'closing' : progress > .52 ? 'opening' : 'covered';
  overlay.dataset.progress = progress.toFixed(4);
  const coverOpacity = smooth(.40, .48, progress) * (1 - smooth(.52, .60, progress));
  cover.style.opacity = coverOpacity;
  renderClouds(progress);
  if (reducedMotion.matches) {
    cover.style.opacity = smooth(.1, .45, progress) * (1 - smooth(.7, .95, progress));
  }
  // Keep the map fully opaque and stable; swap it only under opaque clouds.
  map.style.opacity = '1';
  if (rootScroll) renderBrowserSurface(name, y);

}
async function startAutoFlight(destination) {
  if (autoFlight || !geometry) return;
  clearTimeout(returnTimer);
  const from = destination === 'ice' ? PULL_FORWARD : PULL_BACK;
  const to = destination === 'ice' ? 1 : 0;
  autoFlight = {destination, progress:from, scrollTop:viewport.scrollTop};
  if (frame) { cancelAnimationFrame(frame); frame = 0; }
  endDrag();
  overlay.dataset.automatic = 'true';
  const setProgress = progress => {
    autoFlight.progress = progress;
    // Drive the three visual layers directly, without fighting native wheel scroll.
    renderScroll();
  };
  // Take over at the pull threshold even if a wheel event overshot it.
  setProgress(from);
  await cloudsReady;
  const start = performance.now();
  const duration = reducedMotion.matches ? 180 : 1500;
  function tick(now) {
    const t = clamp((now - start) / duration);
    const eased = smooth(0, 1, t);
    setProgress(from + (to - from) * eased);
    if (t < 1) {
      requestAnimationFrame(tick);
      return;
    }
    settledLocation = destination;
    cloudsResting = true;
    cloudOffset = 0;
    // Commit once, using the same pinned map position as the last animated frame.
    viewport.scrollTop = destination === 'ice' ? geometry.iceRange : geometry.villageStart;
    autoFlight = null;
    delete overlay.dataset.automatic;
    renderScroll();
  }
  requestAnimationFrame(tick);
}
// A short pull springs both the cloud planes and the map back into this location.
function queueCloudReturn() {
  clearTimeout(returnTimer);
  if (!autoFlight && !returnMotion && !drag && !touchHeld) {
    returnTimer = setTimeout(startCloudReturn, 200);
  }
}
function startCloudReturn() {
  clearTimeout(returnTimer);
  if (!geometry || autoFlight || returnMotion || drag || touchHeld) return;
  // Process the final input frame first, including a possible threshold crossing.
  renderScroll();
  if (autoFlight) return;
  const from = clamp(visibleProgress);
  const to = settledLocation === 'village' ? 0 : 1;
  if (Math.abs(from - to) < .001 || (to === 0 ? from >= PULL_FORWARD : from <= PULL_BACK)) return;
  const mapFrom = to === 0 ? Math.max(0, viewport.scrollTop - geometry.villageStart)
    : Math.min(viewport.scrollTop, geometry.iceRange);
  const rollback = Math.min(56, geometry.height * .07);
  const mapTo = to === 0 ? Math.min(geometry.villageRange, mapFrom + rollback)
    : Math.max(0, mapFrom - rollback);
  const motion = {progress:from, mapScroll:mapFrom, frame:0};
  returnMotion = motion;
  const start = performance.now();
  const duration = reducedMotion.matches ? 160 : 650;
  function tick(now) {
    if (returnMotion !== motion) return;
    const t = clamp((now - start) / duration);
    // Damped spring: gentle release, small overshoot, then settle at the edge.
    const remaining = reducedMotion.matches ? 1 - smooth(0, 1, t)
      : Math.exp(-7*t) * (Math.cos(10*t) + .7*Math.sin(10*t));
    motion.progress = t === 1 ? to : to + (from - to) * remaining;
    const mapRange = to === 0 ? geometry.villageRange : geometry.iceRange;
    motion.mapScroll = Math.max(0, Math.min(mapRange,
      t === 1 ? mapTo : mapTo + (mapFrom - mapTo) * remaining));
    renderScroll();
    if (t < 1) {
      motion.frame = requestAnimationFrame(tick);
      return;
    }
    // Commit the exact last animated camera position, without a landing jump.
    viewport.scrollTop = to === 0 ? geometry.villageStart + mapTo : mapTo;
    cloudsResting = true;
    cloudOffset = 0;
    returnMotion = null;
    renderScroll();
  }
  motion.frame = requestAnimationFrame(tick);
}
function cancelCloudReturn() {
  clearTimeout(returnTimer);
  if (!geometry || autoFlight) return;
  if (returnMotion) {
    cancelAnimationFrame(returnMotion.frame);
    // Preserve the visible map position when another gesture interrupts the rebound.
    viewport.scrollTop = settledLocation === 'village'
      ? geometry.villageStart + returnMotion.mapScroll : returnMotion.mapScroll;
    cloudOffset = (clamp(returnMotion.progress) - previewProgress(viewport.scrollTop)) / Math.max(.001, cloudOffsetWeight(viewport.scrollTop));
    returnMotion = null;
  } else if (cloudsResting) {
    cloudOffset = ((settledLocation === 'village' ? 0 : 1) - previewProgress(viewport.scrollTop)) / Math.max(.001, cloudOffsetWeight(viewport.scrollTop));
  }
  cloudsResting = false;
  renderScroll();
}
window.addEventListener('resize', () => {
  if (geometry) preview.layout({scale:geometry.scale, firstLayout:false});
});
viewport.addEventListener('wheel', cancelCloudReturn, {passive:true});
viewport.addEventListener('pointerdown', event => {
  if (autoFlight) return;
  cancelCloudReturn();
  if (event.pointerType !== 'mouse') touchHeld = true;
});
function releaseTouch(event) {
  if (event.pointerType === 'mouse') return;
  touchHeld = false;
  queueCloudReturn();
}
window.addEventListener('pointerup', releaseTouch);
window.addEventListener('pointercancel', releaseTouch);
// During the committed flight, extra input cannot skip or reverse its middle.
for (const type of ['wheel', 'touchmove']) {
  viewport.addEventListener(type, event => {
    if (autoFlight) event.preventDefault();
  }, {passive:false});
}
viewport.addEventListener('keydown', event => {
  if (autoFlight && ['ArrowUp','ArrowDown','PageUp','PageDown','Home','End',' '].includes(event.key)) event.preventDefault();
});
function requestRender() {
  if (!autoFlight && !returnMotion && !frame) frame = requestAnimationFrame(renderScroll);
}
viewport.addEventListener('scroll', () => {
  requestRender();
  queueCloudReturn();
}, {passive: true});

preview.layout = ({scale, firstLayout}) => {
  const old = geometry;
  const oldY = viewport.scrollTop;
  const height = viewport.clientHeight;
  const iceRange = Math.max(0, locations.ice.height * scale - height);
  const villageRange = Math.max(0, locations.village.height * scale - height);
  if (old && old.scale === scale && old.height === height && old.width === viewport.clientWidth) return;
  const flight = height * 1.8;
  geometry = {scale, width:viewport.clientWidth, height, iceRange, villageRange, flight, villageStart: iceRange + flight};
  document.querySelector('.map-stage').style.height = height + 'px';
  document.documentElement.style.setProperty('--map-stage-height', height + 'px');
  space.style.height = (iceRange + flight + villageRange + height) + 'px';
  space.style.setProperty('--map-height', space.style.height);
  if (rootScroll) renderBrowserSurface(currentLevel > 12 ? 'ice' : 'village', viewport.scrollTop);
  if (firstLayout || !old) {
    settledLocation = currentLevel > 12 ? 'ice' : 'village';
    viewport.scrollTop = targetForLevel(currentLevel);
  }
  else if (oldY <= old.iceRange) viewport.scrollTop = old.iceRange ? oldY / old.iceRange * iceRange : 0;
  else if (oldY < old.villageStart) viewport.scrollTop = iceRange + (oldY - old.iceRange) / old.flight * flight;
  else viewport.scrollTop = geometry.villageStart + (oldY - old.villageStart) / old.scale * scale;
  renderScroll();
};
preview.revealCurrent = behavior => {
  if (geometry) viewport.scrollTo({top: targetForLevel(currentLevel), behavior});
};
preview.onCurrent = level => { currentLevel = level; };
// Mouse dragging mirrors a finger gesture; touch keeps native scrolling/inertia.
let drag = null;
let suppressClickUntil = 0;
viewport.addEventListener('pointerdown', event => {
  if (autoFlight || event.pointerType !== 'mouse' || event.button !== 0) return;
  drag = {id:event.pointerId, x:event.clientX, y:event.clientY, top:viewport.scrollTop, moved:false};
});
viewport.addEventListener('pointermove', event => {
  if (autoFlight || !drag || event.pointerId !== drag.id) return;
  const distance = Math.hypot(event.clientX - drag.x, event.clientY - drag.y);
  if (!drag.moved && distance < 7) return;
  if (!drag.moved) {
    drag.moved = true;
    viewport.setPointerCapture(event.pointerId);
    viewport.classList.add('is-dragging');
  }
  event.preventDefault();
  viewport.scrollTop = drag.top + drag.y - event.clientY;
});
function endDrag() {
  if (!drag) return;
  const released = drag;
  drag = null;
  if (released.moved) suppressClickUntil = performance.now() + 250;
  if (viewport.hasPointerCapture(released.id)) viewport.releasePointerCapture(released.id);
  viewport.classList.remove('is-dragging');
  queueCloudReturn();
}
viewport.addEventListener('pointerup', endDrag);
viewport.addEventListener('pointercancel', endDrag);
viewport.addEventListener('lostpointercapture', endDrag);
window.addEventListener('blur', endDrag);
viewport.addEventListener('click', event => {
  if (autoFlight || performance.now() < suppressClickUntil) {
    event.preventDefault();
    event.stopImmediatePropagation();
  }
}, true);
viewport.addEventListener('dragstart', event => event.preventDefault());
await import('./levels.js?v=locations-scroll-flight-1');
