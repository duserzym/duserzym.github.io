// Offline tests execute production functions in a VM with narrow DOM/MapLibre fakes.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { execFileSync } = require('node:child_process');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'assets/js/activities.js'), 'utf8');
const baseline = execFileSync('git', ['show', 'HEAD:assets/js/activities.js'], { cwd: root, encoding: 'utf8' });
const plain = (value) => JSON.parse(JSON.stringify(value));
const flush = async () => { for (let i = 0; i < 12; i++) await Promise.resolve(); };

function harness(text = source, fetcher) {
  const selections = new Map();
  function selection(key) {
    if (selections.has(key)) return selections.get(key);
    const state = { records: [], attrs: {}, styles: {}, handlers: {} };
    let proxy;
    proxy = new Proxy(state, { get(target, name) {
      if (name in target) return target[name];
      return (...args) => {
        if (name === 'selectAll' && args[0] !== 'button') return selection(`${key} ${args[0]}`);
        if (name === 'data') target.records = args[0];
        if (name === 'attr') target.attrs[args[0]] = args[1];
        if (name === 'style') target.styles[args[0]] = args[1];
        if (name === 'on') target.handlers[args[0]] = args[1];
        return proxy;
      };
    }});
    selections.set(key, proxy);
    return proxy;
  }
  function element(dataset = {}) {
    return { dataset, checked: true, hidden: false, textContent: '', children: [], attrs: {},
      style: { setProperty() {} }, classList: { add() {}, toggle() {} },
      setAttribute(name, value) { this.attrs[name] = value; },
      append(...values) { this.children.push(...values); },
      appendChild(value) { this.children.push(value); }, replaceChildren() { this.children = []; },
      addEventListener() {}, querySelectorAll() { return []; },
      getBoundingClientRect() { return { width: 375, height: 380, left: 0, top: 0 }; } };
  }
  const elements = new Map();
  const get = (id) => { if (!elements.has(id)) elements.set(id, element()); return elements.get(id); };
  get('activity-map').querySelector = () => get('message');
  const filters = ['run', 'ride'].map((sport) => ({ ...element(), value: sport }));
  const projections = ['orthographic', 'mollweide', 'robinson'].map((projection) => element({ projection }));
  const views = ['focus', 'world'].map((mapView) => element({ mapView }));
  const zooms = ['in', 'out', 'reset'].map((zoom) => element({ zoom }));
  const media = new Map();
  const timers = new Map(); let timer = 0;
  const identity = { k: 1, x: 0, y: 0, apply: (p) => p, invert: (p) => p };
  const context = vm.createContext({ console, Intl, Date, structuredClone, AbortController, queueMicrotask,
    Uint8Array, setTimeout, clearTimeout,
    d3: { select: selection, zoomIdentity: identity },
    document: { querySelector: () => element({ source: 'fixture.json' }),
      querySelectorAll: (selector) => selector.includes('filters') ? filters : selector.includes('projections')
        ? projections : selector.includes('view-controls') ? views : zooms,
      getElementById: get, createElement: () => element() },
    fetch: fetcher || (() => Promise.resolve({ ok: true, json: async () => ({ tiles: [] }) })),
    window: { matchMedia: (query) => {
      if (!media.has(query)) media.set(query, { matches: false, addEventListener() {} });
      return media.get(query);
    }, setTimeout: (fn) => { timers.set(++timer, fn); return timer; },
      clearTimeout: (id) => timers.delete(id), addEventListener() {} },
  });
  const prefix = text.replace(/^import .*\n/gm, '').split('  const overviewZoom = d3')[0];
  vm.runInContext(prefix + '\n globalThis.evaluate = (code) => eval(code);\n}', context);
  return { context, run: context.evaluate, selections, elements, get, filters, projections, views, zooms, media, timers, identity };
}

class MapFake {
  constructor(options = {}) {
    this.style = options.style || { version: 8, sources: {}, layers: [] };
    this.events = new Map(); this.sources = new Map(); this.layers = new Map();
    this.center = options.center || [0, 0]; this.zoom = options.zoom || 0;
    this.canvas = { style: {} }; this.features = []; this.styles = [];
  }
  on(name, callback) { if (!this.events.has(name)) this.events.set(name, new Set()); this.events.get(name).add(callback); }
  off(name, callback) { this.events.get(name)?.delete(callback); }
  emit(name, event = {}) { for (const fn of [...this.events.get(name) || []]) fn(event); }
  count(name) { return this.events.get(name)?.size || 0; }
  setStyle(style) { this.style = style; this.styles.push(style); this.sources.clear(); this.layers.clear(); }
  isStyleLoaded() { return false; }
  getStyle() { return this.style; }
  setProjection() {} setSky() {} setPaintProperty() {}
  addSource(id, definition) {
    assert.ok(!this.sources.has(id), `duplicate source ${id}`);
    this.sources.set(id, { data: definition.data, setData(data) { this.data = data; } });
  }
  addLayer(layer) { assert.ok(!this.layers.has(layer.id), `duplicate layer ${layer.id}`); this.layers.set(layer.id, layer); }
  getSource(id) { return this.sources.get(id); } getLayer(id) { return this.layers.get(id); }
  getCanvas() { return this.canvas; } getZoom() { return this.zoom; }
  getBounds() { return { contains: () => true }; }
  resize() { this.resized = true; }
  jumpTo(options) { this.center = options.center; this.zoom = options.zoom; }
  easeTo(options) { this.eased = options; }
  remove() { this.removed = true; this.events.clear(); }
  queryRenderedFeatures() { return []; } // Reproduce real globe/CDN regression at every zoom.
  querySourceFeatures(id) {
    return this.features.filter(feature => feature.source === id ||
      feature.layer?.id.startsWith(id.startsWith('run-') ? 'run-' : 'ride-'));
  }
  project(coordinates) { return { x: coordinates[0], y: coordinates[1] }; }
}
const route = (sport, year, lon = 10) => ({ sport, year, segments: [[[lon, 20], [lon + .001, 20], [lon + .002, 20]]] });
const data = { generated: '2026-12-23', years: [2025, 2026],
  routes: [route('run', 2025), route('run', 2026), route('ride', 2026), { sport: 'run', year: 2026, segments: [] }],
  daily: { run: [{ date: '2026-01-01', distanceKm: 8, activities: 1 }, { date: '2026-12-22', distanceKm: 10, activities: 2 }],
    ride: [{ date: '2025-12-23', distanceKm: 20, activities: 1 }], swim: [] },
  totals: { all: { run: { distanceKm: 1234, activities: 20 }, ride: { distanceKm: 567, activities: 8 }, swim: { distanceKm: 12.3, activities: 5 } },
    2026: { run: { distanceKm: 34, activities: 2 }, ride: { distanceKm: 67, activities: 1 }, swim: { distanceKm: 2.3, activities: 1 } } } };
function prepare(h, map = new MapFake()) {
  h.context.fixture = structuredClone(data); h.context.map = map;
  h.run('activityData = fixture; detailMap = map; detailMapReady = true; initialGlobeFramed = true;');
  return map;
}

test('totals, calendar contents, filters, route coordinates/density and representative points retain HEAD meaning', () => {
  const current = harness(), head = harness(baseline);
  for (const h of [current, head]) {
    prepare(h);
    h.run('renderTotals()');
  }
  for (const id of ['run-distance', 'ride-distance', 'swim-distance', 'run-count', 'ride-count', 'swim-count'])
    assert.equal(current.get(id).textContent, head.get(id).textContent);
  for (const sport of ['run', 'ride', 'swim'])
    assert.deepEqual(plain(current.get(`${sport}-calendar`).children), plain(head.get(`${sport}-calendar`).children));
  for (const period of ['all', '2026', '2025']) for (const checked of [true, false]) {
    for (const h of [current, head]) { h.context.period = period; h.run('selectedPeriod = period'); h.filters[1].checked = checked; }
    for (const expr of ['visibleRoutes()', 'calendarRange()', 'pointFeatureCollection("run")', 'pointFeatureCollection("ride")', 'overviewSymbols(visibleRoutes())'])
      assert.deepEqual(plain(current.run(expr)), plain(head.run(expr)), expr);
    const normalize = (h) => plain(h.run('routeFeatureCollection().features')).sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
    assert.deepEqual(normalize(current), normalize(head));
  }
});

test('UTC calendar arithmetic crosses leap days and year boundaries without timezone drift', () => {
  const h = harness(); prepare(h);
  assert.equal(h.run('calendarDateKey(addCalendarDays(parseCalendarDate("2024-02-28"), 1))'), '2024-02-29');
  assert.equal(h.run('calendarDayDifference(parseCalendarDate("2024-01-01"), parseCalendarDate("2025-01-01"))'), 366);
  assert.equal(h.run('calendarDateKey(addCalendarDays(parseCalendarDate("2026-12-31"), 1))'), '2027-01-01');
});

test('isolated beacons stay on true points, including edges and beneath controls', () => {
  const h = harness();
  for (const width of [320, 375, 800, 1280]) {
    h.context.symbols = [
      { key: 'a', sport: 'run', count: 114, radius: 31, point: [3, 3], coordinates: [-93, 45] },
      { key: 'b', sport: 'ride', count: 23, radius: 18, point: [width - 5, 375], coordinates: [-70, 42] },
      { key: 'c', sport: 'run', count: 21, radius: 21, point: [width / 2, 190], coordinates: [10, 20] },
    ];
    h.context.width = width;
    const output = plain(h.run('layoutBeacons(symbols, width, 380, [{left:0,right:width,top:0,bottom:380}])'));
    for (const symbol of output) assert.deepEqual([symbol.x, symbol.y], symbol.point);
    assert.deepEqual(output, plain(h.run('layoutBeacons(symbols)')));
  }
});

test('shared mixed-sport pairs touch in centred groups with bounded displacement in every projection', () => {
  const h = harness();
  for (const projection of ['orthographic', 'mollweide', 'robinson']) for (const width of [375, 800, 1280]) {
    const symbols = ['run', 'ride'].map((sport, i) => ({ key: sport, sport, count: [114, 23][i],
      coordinates: [-93, 45], point: [width / 2, 190] }));
    const before = structuredClone(symbols);
    h.context.symbols = symbols; h.context.globe = projection === 'orthographic';
    const output = plain(h.run('layoutBeacons(symbols.map(s => ({ ...s, radius: beaconRadius(s, globe) })))'));
    const [a, b] = output;
    assert.ok(Math.abs(Math.hypot(a.x - b.x, a.y - b.y) - a.radius - b.radius) < 1e-8);
    assert.ok(Math.abs((a.x - a.radius + b.x + b.radius) / 2 - width / 2) < 1e-8);
    for (const symbol of output) {
      assert.deepEqual(symbol.coordinates, [-93, 45]);
      assert.ok(Math.hypot(symbol.x - symbol.point[0], symbol.y - symbol.point[1]) <= a.radius + b.radius);
      assert.equal(symbol.y, 190);
    }
    assert.deepEqual(symbols, before);
    assert.deepEqual(output, plain(h.run('layoutBeacons(symbols.map(s => ({ ...s, radius: beaconRadius(s, globe) })))')));
  }
});

test('body overlap alone does not move beacons when counts are clear; dense groups keep labels readable locally', () => {
  const h = harness();
  h.context.symbols = [
    { key: 'a', sport: 'run', count: 10, radius: 21, point: [150, 150] },
    { key: 'b', sport: 'run', count: 10, radius: 21, point: [190, 150] },
  ];
  for (const symbol of plain(h.run('layoutBeacons(symbols)'))) assert.deepEqual([symbol.x, symbol.y], symbol.point);
  for (const globe of [true, false]) {
    h.context.globe = globe;
    h.context.symbols = Array.from({ length: 16 }, (_, i) => ({ key: String(i), sport: i % 2 ? 'ride' : 'run',
      count: [114, 23, 21, 18, 12][i % 5], coordinates: [-93, 45], point: [180 + i % 3, 190] }));
    const output = plain(h.run('layoutBeacons(symbols.map(s => ({ ...s, radius: beaconRadius(s, globe) })))'));
    h.context.output = output;
    const labels = plain(h.run('output.map(beaconLabelBox)'));
    for (const [i, a] of output.entries()) {
      const limit = Math.max(...output.filter(b => b !== a).map(b => a.radius + b.radius));
      assert.ok(Math.hypot(a.x - a.point[0], a.y - a.point[1]) <= limit + 1e-8);
      assert.deepEqual(a.coordinates, [-93, 45]);
      for (let j = i + 1; j < output.length; j++) {
        const b = output[j];
        assert.ok(Math.abs(a.x - b.x) >= labels[i].halfWidth + labels[j].halfWidth ||
          Math.abs(a.y - b.y) >= labels[i].halfHeight + labels[j].halfHeight, `covered counts ${a.key}/${b.key}`);
      }
    }
  }
});

test('a touching pair cannot newly hide a neighbouring count', () => {
  const h = harness();
  h.context.symbols = [
    { key: 'a', sport: 'run', count: 114, radius: 31, point: [180, 190] },
    { key: 'b', sport: 'ride', count: 23, radius: 18, point: [180, 190] },
    { key: 'c', sport: 'run', count: 21, radius: 21, point: [225, 190] },
  ];
  const output = plain(h.run('layoutBeacons(symbols)'));
  h.context.output = output;
  assert.equal(h.run('output.some((a, i) => output.slice(i + 1).some(b => beaconLabelsOverlap(a, b)))'), false);
  for (const a of output) assert.ok(Math.hypot(a.x - a.point[0], a.y - a.point[1]) <= a.radius + 31);
});

test('beacons follow overview zoom/resize, disappear from keyboard when hidden, and click original coordinates', () => {
  const h = harness(); const map = prepare(h);
  h.context.overview = { symbols: [
    { sport: 'run', coordinates: [-93, 45], count: 100, point: [100, 100] },
    { sport: 'ride', coordinates: [-93.1, 45], count: 60, point: [100, 100] },
  ] };
  h.run('selectedProjection = "mollweide"; overviewContext = overview; renderBeacons()');
  const layer = h.selections.get('#activity-map .activity-beacons');
  assert.equal(layer.records.length, 2); assert.equal(layer.attrs.type, 'button');
  assert.notDeepEqual([layer.records[0].x, layer.records[0].y], [layer.records[1].x, layer.records[1].y]);
  h.context.transform = { k: 2, apply: ([x, y]) => [x + 30, y + 20] };
  h.run('currentZoomTransform = transform; renderBeacons()');
  assert.deepEqual(plain(layer.records[0].point), [130, 120]);
  h.run('currentZoomTransform = {k: 6}; renderBeacons()'); assert.equal(layer.records.length, 0);
  h.run('selectedProjection = "orthographic"');
  h.run('addPointLayers("run"); addPointLayers("ride")');
  map.features = ['run', 'ride'].map((sport) => ({ layer: { id: `${sport}-activity-point` },
    geometry: { type: "Point", coordinates: [180, 190] }, properties: {} }));
  h.run('renderBeacons()');
  layer.handlers.click({ stopPropagation() {} }, layer.records[1]);
  assert.deepEqual(plain(map.eased.center), [180, 190]);
  h.get('activity-map').getBoundingClientRect = () => ({ width: 320, height: 380, left: 0, top: 0 });
  h.run('renderBeacons()'); assert.equal(layer.records.length, 2);
});

test('hidden globe receives changed period/sport source data', () => {
  const h = harness(); const map = prepare(h);
  h.run('attachDetailMapLayers()');
  // Keep this test about renderMap's source update, not the D3 path generator.
  h.run('renderOverviewMap = () => {}; selectedProjection = "robinson"; selectedPeriod = "2025"; renderMap()');
  assert.equal(map.getSource('run-activity-points').data.features.length, 1);
  assert.equal(map.getSource('ride-activity-points').data.features.length, 0);
  h.filters[0].checked = false; h.run('renderMap()');
  assert.equal(map.getSource('activity-routes').data.features.length, 0);
});

test('style loads restore one copy of sources/layers, retain camera and ignore stale callbacks', () => {
  const h = harness(); const map = prepare(h);
  const style = { version: 8, sources: {}, layers: [] };
  h.context.style = style;
  h.run('styleSwapId = 1; applyStyleToDetailMap("dark", style, false, 1)');
  const stale = [...map.events.get('style.load')][0];
  h.run('styleSwapId = 2; applyStyleToDetailMap("light", style, false, 2)');
  assert.equal(map.count('style.load'), 1);
  stale(); assert.equal(map.sources.size, 0);
  map.emit('style.load');
  assert.equal(map.sources.size, 3); assert.equal(map.count('style.load'), 0);
  const layerCount = map.layers.size;
  const center = map.center; const zoom = map.zoom;
  for (let i = 0; i < 20; i++) {
    h.run(`styleSwapId += 1; applyStyleToDetailMap("${i % 2 ? 'dark' : 'light'}", style, false, styleSwapId)`);
    assert.equal(map.count('style.load'), 1); map.emit('style.load');
    assert.equal(map.sources.size, 3); assert.equal(map.layers.size, layerCount);
  }
  assert.deepEqual(map.center, center); assert.equal(map.zoom, zoom);
  assert.equal(h.run('detailMapReady'), true);
});

test('overlapping fetched themes cannot apply out of order; cache hit aborts older fetch', async () => {
  const pending = [];
  const h = harness(undefined, (url, options) => {
    if (url.endsWith('/planet')) return Promise.resolve({ ok: false });
    return new Promise((resolve) => pending.push({ url, options, resolve }));
  });
  const map = prepare(h);
  const dark = h.run('swapDetailMapTheme("dark")');
  const light = h.run('swapDetailMapTheme("light")');
  assert.equal(pending[0].options.signal.aborted, true);
  const style = (name) => ({ version: 8, name, center: [99, 22], zoom: 15, bearing: 90, pitch: 50, sources: {}, layers: [] });
  pending[1].resolve({ ok: true, json: async () => style('light') }); await light;
  pending[0].resolve({ ok: true, json: async () => style('dark') }); await dark;
  assert.equal(map.styles.length, 1); assert.equal(map.style.name, 'light');
  for (const field of ['center', 'zoom', 'bearing', 'pitch']) assert.equal(map.style[field], undefined);
  // Fill/cache old responses, then ensure an in-flight request is aborted by cached light.
  const another = h.run('swapDetailMapTheme("other")');
  const cached = h.run('swapDetailMapTheme("light")'); await cached;
  assert.equal(pending[2].options.signal.aborted, true);
  pending[2].resolve({ ok: false }); await another;
  assert.equal(map.style.name, 'light');
});

test('theme change during initial fetch loads latest theme, and overview swap preserves projection/transform', async () => {
  const pending = [];
  const h = harness(undefined, (url) => url.endsWith('/planet') ? Promise.resolve({ ok: false }) :
    new Promise((resolve) => pending.push(resolve)));
  const maps = [];
  h.context.window.maplibregl = { Map: class extends MapFake { constructor(options) { super(options); maps.push(this); } } };
  h.context.fixture = data; h.run('activityData = fixture');
  const loading = h.run('initializeDetailMap()');
  h.run('chooseTheme("dark")');
  pending[0]({ ok: false }); await flush();
  assert.equal(pending.length, 2);
  pending[1]({ ok: false }); await loading;
  const map = maps[0]; map.emit('style.load');
  assert.equal(h.run('appliedDetailTheme'), 'dark');
  assert.equal(map.count('render'), 1); assert.equal(map.count('error'), 1);
  h.run('selectedProjection = "mollweide"; currentZoomTransform = {k: 4, x: 7, y: 9}; renderOverviewMap = () => {};');
  h.run('chooseTheme("light")'); pending[2]({ ok: false }); await flush(); map.emit('style.load');
  assert.equal(h.run('selectedProjection'), 'mollweide');
  assert.deepEqual(plain(h.run('currentZoomTransform')), { k: 4, x: 7, y: 9 });
  assert.equal(map.count('render'), 1); assert.equal(map.count('error'), 1);
});

test('offline and synchronous basemap failure still restore routes and glyph-free count controls', () => {
  const h = harness(); const map = prepare(h);
  h.run('styleSwapId = 1; applyStyleToDetailMap("dark", createFallbackStyle("dark"), true, 1)');
  map.emit('style.load'); assert.equal(map.sources.size, 3);
  assert.ok(map.getSource('activity-routes').data.features.length);
  assert.equal(map.style.glyphs, undefined);
  map.setStyle = function(style) { if (!style.layers.some(l => l.id === 'activity-fallback-bg')) throw new Error('bad style');
    MapFake.prototype.setStyle.call(this, style); };
  h.run('styleSwapId += 1; applyStyleToDetailMap("light", {version:8,layers:[]}, false, styleSwapId)');
  map.emit('style.load'); assert.ok(map.getSource('activity-routes'));
});

test('WebGL failure retains controls and IDs and provides an actionable message', () => {
  const h = harness(); const map = prepare(h);
  h.run('showDetailMapFailure()');
  assert.equal(map.removed, true); assert.equal(h.run('detailMap'), null);
  assert.match(h.get('message').textContent, /Mollweide or Robinson/);
  assert.equal(h.get('message').hidden, false);
  assert.equal(h.get('activity-map').textContent, '');
  assert.ok(h.zooms.every(button => button.disabled));
  assert.ok(h.projections.every(button => !button.disabled));
  h.run('renderOverviewMap = () => {}; selectedProjection = "robinson"; renderMap()');
  assert.equal(h.get('message').hidden, true); assert.ok(h.zooms.every(button => !button.disabled));
});

test('stale/rejected cluster expansions do not move the map or leak unhandled rejections', async () => {
  const h = harness(); const map = prepare(h);
  let resolve;
  map.sources.set('run-activity-points', { getClusterExpansionZoom: () => new Promise(r => resolve = r) });
  h.context.cluster = { properties: { cluster_id: 5 }, geometry: { type: "Point", coordinates: [-93, 45] } };
  h.run('zoomToCluster("run-activity-points", cluster); styleSwapId += 1'); resolve(10); await flush();
  assert.equal(map.eased, undefined);
  map.sources.get('run-activity-points').getClusterExpansionZoom = () => Promise.reject(new Error('old source'));
  h.run('zoomToCluster("run-activity-points", cluster)'); await flush();
  assert.equal(map.eased, undefined);
});

test('reduced motion applies to all JS camera/overview durations and theme token structures match', () => {
  const h = harness();
  assert.equal(h.run('motionDuration(700)'), 700);
  h.media.get('(prefers-reduced-motion: reduce)').matches = true;
  assert.equal(h.run('motionDuration(700)'), 0);
  const shape = (object) => Object.fromEntries(Object.entries(object).map(([key, value]) =>
    [key, value && typeof value === 'object' && !Array.isArray(value) ? shape(value) : true]));
  assert.deepEqual(shape(plain(h.run('THEMES.light'))), shape(plain(h.run('THEMES.dark'))));
});

test('globe hides back-side and duplicate beacons, but keeps each visible count intact', () => {
  const h = harness(); const map = prepare(h);
  h.context.window.maplibregl = { LngLat: { convert: ([lng, lat]) => ({ lng, lat }) } };
  map.transform = { isLocationOccluded: ({ lng }) => lng < 0 };
  h.run('addPointLayers("run"); addPointLayers("ride")');
  const item = (coordinates, sport, id, count) => ({ layer: { id: `${sport}-activity-clusters-glow` },
    geometry: { type: "Point", coordinates }, properties: { cluster_id: id, point_count: count } });
  const visible = item([180, 190], 'run', 1, 100);
  map.features = [visible, visible, item([-180, 190], 'ride', 2, 80), item([180, 190], 'ride', 3, 60)];
  h.run('renderBeacons()');
  const output = h.selections.get('#activity-map .activity-beacons').records;
  assert.equal(output.length, 2);
  assert.deepEqual(plain(output.map(symbol => symbol.count)), [100, 60]);
});

test('basemap errors after load restore fallback routes; stalled fallback reports a clear failure', async () => {
  const h = harness(); h.context.fixture = data; h.run('activityData = fixture');
  const maps = [];
  h.context.window.maplibregl = { Map: class extends MapFake { constructor(options) { super(options); maps.push(this); } } };
  await h.run('initializeDetailMap()'); const map = maps[0]; map.emit('style.load');
  assert.equal(h.run('detailMapReady'), true);
  map.emit('error'); await flush();
  assert.equal(h.run('usingFallbackStyle'), true);
  map.emit('style.load'); assert.ok(map.getSource('activity-routes').data.features.length);
  assert.equal(map.count('render'), 1); assert.equal(map.count('error'), 1);
  h.run('styleSwapId += 1; applyStyleToDetailMap("dark", createFallbackStyle("dark"), true, styleSwapId)');
  assert.equal(map.count('style.load'), 1);
  [...h.timers.values()].at(-1)();
  assert.equal(h.run('detailMapFailed'), true); assert.match(h.get('message').textContent, /unavailable/);
});

test('a theme flip before initial style.load replaces its single listener and restores the latest state', async () => {
  const pending = [];
  const h = harness(undefined, (url) => url.endsWith('/planet') ? Promise.resolve({ ok: false }) :
    new Promise(resolve => pending.push(resolve)));
  const maps = [];
  h.context.fixture = data; h.run('activityData = fixture');
  h.context.window.maplibregl = { Map: class extends MapFake { constructor(options) { super(options); maps.push(this); } } };
  const initial = h.run('initializeDetailMap()'); pending[0]({ ok: false }); await initial;
  const map = maps[0]; const stale = [...map.events.get('style.load')][0];
  h.run('chooseTheme("dark"); selectedPeriod = "2025"');
  stale(); assert.equal(map.sources.size, 0);
  pending[1]({ ok: false }); await flush();
  assert.equal(map.count('style.load'), 1);
  map.emit('style.load');
  assert.equal(h.run('appliedDetailTheme'), 'dark');
  assert.equal(map.getSource('run-activity-points').data.features.length, 1);
  assert.equal(map.getSource('ride-activity-points').data.features.length, 0);
  assert.equal(map.count('style.load'), 0); assert.equal(map.count('render'), 1);
});

const point = (sport, coordinates, properties = {}) => ({ source: `${sport}-activity-points`,
  geometry: { type: 'Point', coordinates }, properties });

test('source queries draw wide/mobile globes despite empty rendered queries, deduping tiles per sport', () => {
  for (const width of [375, 800, 1280]) for (const zoom of [1.206, 1.8]) {
    const h = harness(); const map = prepare(h); map.zoom = zoom;
    h.get('activity-map').getBoundingClientRect = () => ({ width, height: 380, left: 0, top: 0 });
    h.context.window.maplibregl = { LngLat: { convert: ([lng, lat]) => ({ lng, lat }) } };
    map.transform = { isLocationOccluded: ({ lng }) => lng < 0 };
    h.run('addPointLayers("run"); addPointLayers("ride")');
    const run = point('run', [180, 190], { cluster_id: 7, point_count: 114 });
    const ride = point('ride', [180, 190], { cluster_id: 7, point_count: 23 });
    const single = point('run', [80, 90]);
    map.features = [run, structuredClone(run), ride, structuredClone(ride), single, structuredClone(single),
      point('run', [-90, 100], { cluster_id: 9, point_count: 200 }), point('ride', [90, 500])];
    let renderedCalls = 0;
    map.queryRenderedFeatures = () => { renderedCalls++; return []; };
    const queried = [];
    const query = map.querySourceFeatures.bind(map);
    map.querySourceFeatures = id => { queried.push(id); return query(id); };
    h.run('renderBeacons()');
    const output = h.selections.get('#activity-map .activity-beacons').records;
    assert.deepEqual(plain(output.map(s => s.count)), [114, 23, 1]);
    assert.deepEqual(queried, ['run-activity-points', 'ride-activity-points']);
    assert.equal(renderedCalls, 0);
    assert.equal(new Set(output.map(s => s.key)).size, 3);
    h.filters[1].checked = false; h.run('renderBeacons()');
    assert.ok(h.selections.get('#activity-map .activity-beacons').records.every(s => s.sport === 'run'));
  }
  assert.doesNotMatch(source, /queryRenderedFeatures/);
});

test('largest cluster uses deduped visible source clusters, preserving source identity and filters', async () => {
  const h = harness(); const map = prepare(h);
  h.context.window.maplibregl = { LngLat: { convert: ([lng, lat]) => ({ lng, lat }) } };
  map.transform = { isLocationOccluded: ({ lng }) => lng < 0 };
  const expanded = [];
  for (const sport of ['run', 'ride']) map.sources.set(`${sport}-activity-points`, {
    getClusterExpansionZoom: id => { expanded.push([sport, id]); return Promise.resolve(7); },
  });
  const ride = point('ride', [80, 40], { cluster_id: 7, point_count: 114 });
  map.features = [point('run', [70, 30], { cluster_id: 7, point_count: 20 }), ride, structuredClone(ride),
    point('run', [-30, 40], { cluster_id: 8, point_count: 999 }), point('ride', [90, 50])];
  assert.equal(h.run('zoomToLargestCluster()'), true); await flush();
  assert.deepEqual(expanded, [['ride', 7]]);
  assert.deepEqual(plain(map.eased.center), [80, 40]);
  h.filters[1].checked = false;
  assert.equal(h.run('zoomToLargestCluster()'), true); await flush();
  assert.deepEqual(expanded.at(-1), ['run', 7]);
  map.features = [point('run', [70, 30])];
  assert.equal(h.run('zoomToLargestCluster()'), false);
});

test('render, idle and source data each refresh the final beacon state after asynchronous loading', async () => {
  const h = harness(); h.context.fixture = data; h.run('activityData = fixture');
  const maps = [];
  h.context.window.maplibregl = { Map: class extends MapFake { constructor(options) { super(options); maps.push(this); } } };
  await h.run('initializeDetailMap()'); const map = maps[0]; map.emit('style.load');
  const layer = h.selections.get('#activity-map .activity-beacons');
  for (const event of ['render', 'idle', 'sourcedata']) {
    assert.equal(map.count(event), 1);
    map.features = []; map.emit(event); assert.equal(layer.records.length, 0);
    map.features = [point('run', [180, 190], { cluster_id: 1, point_count: 114 })];
    map.emit(event, { sourceId: 'run-activity-points', isSourceLoaded: true });
    assert.equal(layer.records.length, 1);
    assert.deepEqual(plain(layer.records[0].point), [180, 190]);
  }
  h.context.style = { version: 8, sources: {}, layers: [] };
  h.run('styleSwapId += 1; applyStyleToDetailMap("dark", style, false, styleSwapId)');
  map.emit('style.load');
  for (const event of ['render', 'idle', 'sourcedata']) assert.equal(map.count(event), 1);
});

test('leaders over 10px terminate at the true published cluster point in globe and both overviews', () => {
  for (const projection of ['orthographic', 'mollweide', 'robinson']) {
    const h = harness(); const map = prepare(h);
    h.context.projection = projection;
    map.project = () => ({ x: 180, y: 190 });
    h.run('addPointLayers("run"); addPointLayers("ride")');
    map.features = ['run', 'ride'].map((sport, i) => point(sport, [-93, 45], { cluster_id: i, point_count: [114, 23][i] }));
    h.context.overview = { symbols: ['run', 'ride'].map((sport, i) => ({ sport, coordinates: [-93, 45],
      count: [114, 23][i], point: [180, 190] })) };
    h.run('selectedProjection = projection; overviewContext = overview; renderBeacons()');
    const leaders = h.selections.get('#activity-map .activity-beacons .activity-beacon-leader');
    assert.equal(leaders.records.length, 2);
    assert.equal(leaders.attrs['aria-hidden'], 'true');
    for (const symbol of leaders.records) {
      assert.deepEqual(plain(symbol.coordinates), [-93, 45]);
      assert.deepEqual(plain(symbol.point), [180, 190]);
      assert.equal(leaders.styles.left(symbol), '180px');
      assert.equal(leaders.styles.top(symbol), '190px');
      assert.ok(parseFloat(leaders.styles.width(symbol)) > 10);
      const angle = Number(leaders.styles.transform(symbol).match(/rotate\((.*)rad\)/)[1]);
      const length = parseFloat(leaders.styles.width(symbol));
      assert.ok(Math.abs(180 + Math.cos(angle) * length - symbol.x) < 1e-8);
      assert.ok(Math.abs(190 + Math.sin(angle) * length - symbol.y) < 1e-8);
    }
    if (projection === 'orthographic') map.features = [];
    else h.run('overviewContext.symbols = []');
    h.run('renderBeacons()'); assert.equal(leaders.records.length, 0);
  }
  const h = harness(); prepare(h);
  h.context.overview = { symbols: ['run', 'ride'].map(sport => ({ sport, coordinates: [-93, 45], count: 1, point: [180, 190] })) };
  h.run('selectedProjection = "robinson"; overviewContext = overview; renderBeacons()');
  assert.equal(h.selections.get('#activity-map .activity-beacons .activity-beacon-leader').records.length, 0);
});

function rgb(hex) { return hex.match(/[a-f\d]{2}/gi).map(value => parseInt(value, 16)); }
function colorAt(value, zoom) {
  if (typeof value === 'string') return rgb(value);
  for (let i = 3; i < value.length - 2; i += 2) {
    if (zoom <= value[i + 2]) {
      const fraction = Math.max(0, (zoom - value[i]) / (value[i + 2] - value[i]));
      return rgb(value[i + 1]).map((v, c) => v + (rgb(value[i + 3])[c] - v) * fraction);
    }
  }
  return rgb(value.at(-1));
}
function luminance(color) {
  return color.map(v => v / 255).map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4)
    .reduce((sum, v, i) => sum + v * [.2126, .7152, .0722][i], 0);
}
function contrast(a, b) { const x = luminance(a), y = luminance(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); }

test('dark globe separates canvas/ocean/land with measured contrast and preserves street colours', () => {
  const h = harness();
  const theme = plain(h.run('THEMES.dark'));
  const css = fs.readFileSync(path.join(root, '_sass/_personal.scss'), 'utf8');
  const canvas = css.split('.activity-dashboard[data-activity-theme="dark"] {', 2)[1]
    .match(/--activity-map-bg:([^;]+)/)[1].match(/#[a-f\d]{6}/gi).map(rgb);
  h.run('countries = {type:"FeatureCollection",features:[]}');
  const fallback = plain(h.run('createFallbackStyle("dark")'));
  for (const zoom of [0, 1.206, 1.8, 3, 4]) {
    for (const [land, ocean] of [
      [theme.basemap.background, theme.basemap.water], [theme.basemap.land, theme.basemap.water],
      [theme.basemap.landcover, theme.basemap.water],
      [fallback.layers.find(l => l.id === 'activity-fallback-land').paint['fill-color'],
        fallback.layers[0].paint['background-color']],
    ]) {
      const l = colorAt(land, zoom), o = colorAt(ocean, zoom);
      assert.ok(luminance(l) > luminance(o));
      assert.ok(contrast(l, o) >= 1.5, `land/ocean at ${zoom}: ${contrast(l, o)}`);
      for (const c of canvas) {
        assert.ok(luminance(o) > luminance(c));
        assert.ok(contrast(o, c) >= 1.25, `ocean/canvas at ${zoom}: ${contrast(o, c)}`);
      }
    }
  }
  const street = { background: '#060b14', water: '#030710', land: '#08101d', landcover: '#091322' };
  for (const [key, expected] of Object.entries(street)) for (const zoom of [8, 12, 16])
    assert.deepEqual(colorAt(theme.basemap[key], zoom), rgb(expected), `${key} at ${zoom}`);
  for (const zoom of [8, 12, 16]) {
    // Boundary's unchanged 6/12 stops interpolate in sRGB.
    const old = ['interpolate', ['linear'], ['zoom'], 0, '#2b4a75', 6, '#1f3454', 12, '#1c2e4a'];
    assert.deepEqual(colorAt(theme.basemap.boundary, zoom), colorAt(old, zoom));
  }
  assert.deepEqual(colorAt(theme.fallback.ocean, 8), rgb('#142945'));
  assert.deepEqual(colorAt(theme.fallback.land, 8), rgb('#12233d'));
  assert.deepEqual(colorAt(theme.fallback.coastline, 8), rgb('#2b4a75'));
  assert.ok(fallback.layers.some(l => l.type === 'line'));
});

test('light is the default whatever the system prefers, and an explicit choice is remembered', () => {
  const h = harness();
  assert.equal(h.run('activeTheme'), 'light');
  assert.equal(h.media.has('(prefers-color-scheme: dark)'), false);
  const saved = new Map();
  h.context.window.localStorage = { setItem: (key, value) => saved.set(key, value) };
  h.run('chooseTheme("dark")');
  assert.equal(h.run('activeTheme'), 'dark');
  assert.equal(h.run('dashboard.dataset.activityTheme'), 'dark');
  assert.equal(saved.get('activity-theme'), 'dark');
  h.run('chooseTheme("light")');
  assert.equal(h.run('activeTheme'), 'light');
  assert.equal(saved.get('activity-theme'), 'light');
});
