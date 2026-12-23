import * as d3 from "https://cdn.jsdelivr.net/npm/d3@7.9.0/+esm";
import { geoMollweide, geoRobinson } from "https://cdn.jsdelivr.net/npm/d3-geo-projection@4/+esm";
import { feature } from "https://cdn.jsdelivr.net/npm/topojson-client@3.1.0/+esm";
import { VectorTile } from "https://cdn.jsdelivr.net/npm/@mapbox/vector-tile@2.0.4/+esm";
import Pbf from "https://cdn.jsdelivr.net/npm/pbf@4.0.1/+esm";

const dashboard = document.querySelector(".activity-dashboard");

if (dashboard) {
  const DENSITY_CELL = 0.0005;

  const THEMES = {
    light: {
      basemapStyleUrl: "https://tiles.openfreemap.org/styles/positron",
      overviewDensityColors: ["#2b7de9", "#2563eb", "#9333ea", "#c81e3a", "#690c18"],
      overviewHaloColors: ["#60a5fa", "#3b82f6", "#c084fc", "#f43f5e", "#dc2626"],
      overviewBlurStdDev: 2.6,
      fallback: {
        ocean: "#b4d3ee",
        land: "#f5f8fb",
        coastline: "#839cb8",
      },
      basemap: {
        background: ["interpolate", ["linear"], ["zoom"], 0, "#f5f8fb", 8, "#f3f6fa"],
        water: ["interpolate", ["linear"], ["zoom"], 0, "#b4d3ee", 6, "#bed9f0", 12, "#c6dff4"],
        land: "#f5f8fb",
        landcover: "#e5eff0",
        landcoverOpacity: 0.45,
        building: "#dfe7f0",
        buildingOpacity: 0.45,
        extrusion: "#d7e1ec",
        extrusionOpacity: 0.38,
        waterway: "#bad5ec",
        boundary: ["interpolate", ["linear"], ["zoom"], 0, "#7d96b3", 6, "#8aa2bc", 12, "#97aec6"],
        boundaryOpacity: ["interpolate", ["linear"], ["zoom"], 0, 0.68, 6, 0.52, 12, 0.44],
        roadMajor: "#c2d1e1",
        roadMajorOpacity: 0.72,
        roadMinor: "#d7e2ed",
        roadMinorOpacity: 0.58,
        poiTextOpacity: 0.2,
        poiIconOpacity: 0.18,
        waterText: "#4f7296",
        waterHalo: "#bed9f0",
        waterTextOpacity: 0.52,
        roadText: "#5a6f85",
        roadHalo: "#f5f8fb",
        roadTextOpacity: 0.4,
        roadIconOpacity: 0.24,
        placeText: "#475c73",
        placeHalo: "#f5f8fb",
        placeTextOpacity: ["interpolate", ["linear"], ["zoom"], 0, 0.92, 4, 0.92, 8, 0.58],
        placeIconOpacity: 0.3,
      },
      sky: {
        "sky-color": "#c9daed",
        "horizon-color": "#f4f9ff",
        "fog-color": "#dbeaf9",
        "sky-horizon-blend": 0.48,
        "horizon-fog-blend": 0.55,
        "fog-ground-blend": 0.32,
        "atmosphere-blend": ["interpolate", ["linear"], ["zoom"], 0, 0.9, 5, 0.5, 7, 0],
      },
      routes: {
        bloomColor: [
          "interpolate",
          ["linear"],
          ["get", "densityNorm"],
          0,
          "#60a5fa",
          0.28,
          "#3b82f6",
          0.55,
          "#c084fc",
          0.8,
          "#f43f5e",
          1,
          "#dc2626",
        ],
        bloomWidth: [
          "interpolate",
          ["linear"],
          ["zoom"],
          2,
          5.5,
          8,
          9,
          12,
          ["interpolate", ["linear"], ["get", "densityNorm"], 0, 9, 1, 19],
          16,
          ["interpolate", ["linear"], ["get", "densityNorm"], 0, 12, 1, 25],
        ],
        bloomBlur: ["interpolate", ["linear"], ["zoom"], 2, 4, 10, 7.5, 16, 11],
        bloomOpacity: [
          "interpolate",
          ["linear"],
          ["zoom"],
          0,
          0.08,
          6,
          0.14,
          10,
          ["interpolate", ["linear"], ["get", "densityNorm"], 0, 0.14, 0.5, 0.22, 1, 0.32],
          16,
          ["interpolate", ["linear"], ["get", "densityNorm"], 0, 0.18, 0.5, 0.28, 1, 0.38],
        ],
        haloColor: [
          "interpolate",
          ["linear"],
          ["get", "densityNorm"],
          0,
          "#38bdf8",
          0.28,
          "#60a5fa",
          0.55,
          "#a855f7",
          0.8,
          "#e11d48",
          1,
          "#b91c1c",
        ],
        haloWidth: [
          "interpolate",
          ["linear"],
          ["zoom"],
          2,
          2.4,
          8,
          3.8,
          12,
          ["interpolate", ["linear"], ["get", "densityNorm"], 0, 4.2, 1, 8.8],
          16,
          ["interpolate", ["linear"], ["get", "densityNorm"], 0, 5.8, 1, 12],
        ],
        haloBlur: ["interpolate", ["linear"], ["zoom"], 2, 1.5, 10, 2.8, 16, 4],
        haloOpacity: [
          "interpolate",
          ["linear"],
          ["zoom"],
          0,
          0.14,
          7,
          0.22,
          11,
          ["interpolate", ["linear"], ["get", "densityNorm"], 0, 0.22, 0.5, 0.34, 1, 0.48],
          16,
          ["interpolate", ["linear"], ["get", "densityNorm"], 0, 0.26, 0.5, 0.4, 1, 0.54],
        ],
        coreColor: [
          "interpolate",
          ["linear"],
          ["get", "densityNorm"],
          0,
          "#2b7de9",
          0.26,
          "#2563eb",
          0.52,
          "#9333ea",
          0.76,
          "#c81e3a",
          1,
          "#690c18",
        ],
        coreRunOpacity: [
          "interpolate",
          ["linear"],
          ["zoom"],
          0,
          0.55,
          7,
          0.8,
          11,
          ["interpolate", ["linear"], ["get", "densityNorm"], 0, 0.86, 1, 1],
        ],
        coreRideOpacity: [
          "interpolate",
          ["linear"],
          ["zoom"],
          0,
          0.58,
          7,
          0.84,
          11,
          ["interpolate", ["linear"], ["get", "densityNorm"], 0, 0.9, 1, 1],
        ],
        hotspotColor: "#520914",
        hotspotMinDensity: 0.48,
        hotspotRunOpacity: [
          "interpolate",
          ["linear"],
          ["zoom"],
          7,
          0,
          10,
          ["interpolate", ["linear"], ["get", "densityNorm"], 0.48, 0.12, 0.78, 0.55, 1, 0.9],
          16,
          ["interpolate", ["linear"], ["get", "densityNorm"], 0.48, 0.18, 0.78, 0.68, 1, 0.96],
        ],
        hotspotRideOpacity: [
          "interpolate",
          ["linear"],
          ["zoom"],
          7,
          0,
          10,
          ["interpolate", ["linear"], ["get", "densityNorm"], 0.48, 0.14, 0.78, 0.58, 1, 0.92],
          16,
          ["interpolate", ["linear"], ["get", "densityNorm"], 0.48, 0.2, 0.78, 0.72, 1, 0.98],
        ],
      },
    },
    dark: {
      basemapStyleUrl: "https://tiles.openfreemap.org/styles/fiord",
      overviewDensityColors: ["#2563eb", "#38bdf8", "#facc15", "#fb923c", "#ff4d5a"],
      overviewHaloColors: ["#2563eb", "#38bdf8", "#facc15", "#fb923c", "#ff4d5a"],
      overviewBlurStdDev: 3.2,
      fallback: {
        ocean: ["interpolate", ["linear"], ["zoom"], 0, "#1a3454", 4, "#1a3454", 8, "#142945"],
        land: ["interpolate", ["linear"], ["zoom"], 0, "#385575", 4, "#385575", 8, "#12233d"],
        coastline: ["interpolate", ["linear"], ["zoom"], 0, "#627d9c", 4, "#627d9c", 8, "#2b4a75"],
      },
      basemap: {
        background: ["interpolate", ["linear"], ["zoom"], 0, "#385575", 4, "#385575", 8, "#060b14"],
        water: ["interpolate", ["linear"], ["zoom"], 0, "#1a3454", 4, "#1a3454", 5, "#0d1b30", 8, "#030710"],
        land: ["interpolate", ["linear"], ["zoom"], 0, "#385575", 4, "#385575", 8, "#08101d"],
        landcover: ["interpolate", ["linear"], ["zoom"], 0, "#385575", 4, "#385575", 8, "#091322"],
        landcoverOpacity: 0.42,
        building: "#0d182b",
        buildingOpacity: 0.5,
        extrusion: "#0d192c",
        extrusionOpacity: 0.4,
        waterway: "#040914",
        boundary: ["interpolate", ["linear"], ["zoom"], 0, "#627d9c", 4, "#627d9c", 6, "#1f3454", 12, "#1c2e4a"],
        boundaryOpacity: ["interpolate", ["linear"], ["zoom"], 0, 0.68, 6, 0.54, 12, 0.48],
        roadMajor: "#192840",
        roadMajorOpacity: 0.62,
        roadMinor: "#111d30",
        roadMinorOpacity: 0.45,
        poiTextOpacity: 0.2,
        poiIconOpacity: 0.18,
        waterText: "#3b5375",
        waterHalo: "#030710",
        waterTextOpacity: 0.46,
        roadText: "#4c6282",
        roadHalo: "#060b14",
        roadTextOpacity: 0.34,
        roadIconOpacity: 0.24,
        placeText: ["interpolate", ["linear"], ["zoom"], 0, "#dbe8f6", 4, "#dbe8f6", 8, "#7088ab"],
        placeHalo: ["interpolate", ["linear"], ["zoom"], 0, "#1a3454", 4, "#1a3454", 8, "#060b14"],
        placeTextOpacity: ["interpolate", ["linear"], ["zoom"], 0, 0.95, 4, 0.95, 8, 0.56],
        placeIconOpacity: 0.28,
      },
      sky: {
        "sky-color": "#050c1b",
        "horizon-color": "#265da6",
        "fog-color": "#0b1d3b",
        "sky-horizon-blend": 0.52,
        "horizon-fog-blend": 0.58,
        "fog-ground-blend": 0.38,
        "atmosphere-blend": ["interpolate", ["linear"], ["zoom"], 0, 0.92, 5, 0.55, 7, 0],
      },
      routes: {
        bloomColor: [
          "interpolate",
          ["linear"],
          ["get", "densityNorm"],
          0,
          "#1d4ed8",
          0.28,
          "#0ea5e9",
          0.55,
          "#f59e0b",
          0.82,
          "#ff4d5a",
          1,
          "#ffb38a",
        ],
        bloomWidth: [
          "interpolate",
          ["linear"],
          ["zoom"],
          2,
          6,
          8,
          10,
          12,
          ["interpolate", ["linear"], ["get", "densityNorm"], 0, 10, 1, 22],
          16,
          ["interpolate", ["linear"], ["get", "densityNorm"], 0, 14, 1, 30],
        ],
        bloomBlur: ["interpolate", ["linear"], ["zoom"], 2, 5, 10, 9, 16, 14],
        bloomOpacity: [
          "interpolate",
          ["linear"],
          ["zoom"],
          0,
          0.09,
          6,
          0.14,
          10,
          ["interpolate", ["linear"], ["get", "densityNorm"], 0, 0.14, 0.5, 0.24, 1, 0.36],
          16,
          ["interpolate", ["linear"], ["get", "densityNorm"], 0, 0.18, 0.5, 0.3, 1, 0.44],
        ],
        haloColor: [
          "interpolate",
          ["linear"],
          ["get", "densityNorm"],
          0,
          "#38bdf8",
          0.28,
          "#67e8f9",
          0.55,
          "#fbbf24",
          0.82,
          "#fb7185",
          1,
          "#ffe4c4",
        ],
        haloWidth: [
          "interpolate",
          ["linear"],
          ["zoom"],
          2,
          2.4,
          8,
          4,
          12,
          ["interpolate", ["linear"], ["get", "densityNorm"], 0, 4.2, 1, 9.5],
          16,
          ["interpolate", ["linear"], ["get", "densityNorm"], 0, 6, 1, 13.5],
        ],
        haloBlur: ["interpolate", ["linear"], ["zoom"], 2, 1.8, 10, 3.2, 16, 4.8],
        haloOpacity: [
          "interpolate",
          ["linear"],
          ["zoom"],
          0,
          0.18,
          7,
          0.28,
          11,
          ["interpolate", ["linear"], ["get", "densityNorm"], 0, 0.25, 0.5, 0.44, 1, 0.66],
          16,
          ["interpolate", ["linear"], ["get", "densityNorm"], 0, 0.32, 0.5, 0.52, 1, 0.76],
        ],
        coreColor: [
          "interpolate",
          ["linear"],
          ["get", "densityNorm"],
          0,
          "#60a5fa",
          0.25,
          "#7dd3fc",
          0.5,
          "#fde047",
          0.78,
          "#fb923c",
          0.92,
          "#ff5c6c",
          1,
          "#fff8eb",
        ],
        coreRunOpacity: [
          "interpolate",
          ["linear"],
          ["zoom"],
          0,
          0.4,
          7,
          0.66,
          11,
          ["interpolate", ["linear"], ["get", "densityNorm"], 0, 0.8, 1, 0.98],
        ],
        coreRideOpacity: [
          "interpolate",
          ["linear"],
          ["zoom"],
          0,
          0.44,
          7,
          0.72,
          11,
          ["interpolate", ["linear"], ["get", "densityNorm"], 0, 0.86, 1, 1],
        ],
        hotspotColor: "#fffdf7",
        hotspotMinDensity: 0.42,
        hotspotRunOpacity: [
          "interpolate",
          ["linear"],
          ["zoom"],
          7,
          0,
          10,
          ["interpolate", ["linear"], ["get", "densityNorm"], 0.42, 0.08, 0.72, 0.56, 1, 0.94],
          16,
          ["interpolate", ["linear"], ["get", "densityNorm"], 0.42, 0.14, 0.72, 0.68, 1, 0.98],
        ],
        hotspotRideOpacity: [
          "interpolate",
          ["linear"],
          ["zoom"],
          7,
          0,
          10,
          ["interpolate", ["linear"], ["get", "densityNorm"], 0.42, 0.1, 0.72, 0.6, 1, 0.96],
          16,
          ["interpolate", ["linear"], ["get", "densityNorm"], 0.42, 0.16, 0.72, 0.72, 1, 1],
        ],
      },
    },
  };

  const source = dashboard.dataset.source;
  const status = document.getElementById("activity-status");
  const periods = document.getElementById("activity-periods");
  const mapElement = document.getElementById("activity-map");
  const mapSvg = d3.select("#activity-map svg");
  const beaconLayer = d3.select("#activity-map .activity-beacons");
  const mapMessage = mapElement.querySelector(".activity-map-error");
  const mapFilters = Array.from(document.querySelectorAll(".activity-map-filters input"));
  const projectionButtons = Array.from(
    document.querySelectorAll(".activity-projections button")
  );
  const zoomButtons = Array.from(document.querySelectorAll(".activity-zoom-controls [data-zoom]"));
  const viewButtons = Array.from(document.querySelectorAll(".activity-view-controls button"));
  const reducedMotionQuery =
    typeof window.matchMedia === "function"
      ? window.matchMedia("(prefers-reduced-motion: reduce)")
      : { matches: false };
  const themeToggle = mapElement.querySelector("[data-theme-toggle]");
  const themeStorageKey = "activity-theme";
  // Light is the default for everyone; dark is only ever the visitor's choice.
  let chosenTheme = "light";
  try {
    if (window.localStorage.getItem(themeStorageKey) === "dark") chosenTheme = "dark";
  } catch {
    // Storage can be blocked; the choice then lasts for this visit only.
  }

  function currentThemeName() {
    return chosenTheme;
  }

  function syncThemeControls() {
    dashboard.dataset.activityTheme = chosenTheme;
    themeToggle?.setAttribute("aria-pressed", chosenTheme === "dark" ? "true" : "false");
  }

  function chooseTheme(themeName) {
    chosenTheme = themeName === "dark" ? "dark" : "light";
    try {
      window.localStorage.setItem(themeStorageKey, chosenTheme);
    } catch {
      // Keep the in-page choice when storage is unavailable.
    }
    syncThemeControls();
    handleThemeChange();
  }

  syncThemeControls();

  function themeConfig(themeName = activeTheme) {
    return THEMES[themeName] || THEMES.light;
  }

  function listenMediaQuery(query, handler) {
    if (!query) return;
    if (typeof query.addEventListener === "function") {
      query.addEventListener("change", handler);
    } else if (typeof query.addListener === "function") {
      query.addListener(handler);
    }
  }

  let activityData;
  let countries = null;
  let activityCenter = [-96, 39];
  let selectedPeriod = "all";
  let selectedProjection = "orthographic";
  let currentZoomTransform = d3.zoomIdentity;
  let activeTheme = currentThemeName();
  let appliedDetailTheme = null;
  let targetDetailTheme = null;
  let detailMap;
  let detailMapReady = false;
  let detailMapFailed = false;
  let initialGlobeFramed = false;
  let hasUserMovedGlobe = false;
  let usingFallbackStyle = false;
  let styleSwapId = 0;
  let activeMapSwapId = 0;
  let styleFetchController = null;
  let activeStyleLoadHandler = null;
  let styleFallbackTimer = null;
  let overviewRenderVersion = 0;
  let overviewRenderTimer;
  let overviewContext;
  const basemapStyleCache = new Map();
  const vectorTileCache = new Map();
  const openFreeMapTileJson = fetch("https://tiles.openfreemap.org/planet")
    .then((response) => {
      if (!response.ok) throw new Error(`OpenFreeMap TileJSON returned ${response.status}`);
      return response.json();
    })
    .catch(() => null);

  function motionDuration(ms) {
    return reducedMotionQuery.matches ? 0 : ms;
  }

  function formatDistance(value, sport) {
    return new Intl.NumberFormat("en-US", {
      maximumFractionDigits: sport === "swim" ? 1 : 0,
    }).format(value || 0);
  }

  function activityLabel(count) {
    return `${new Intl.NumberFormat("en-US").format(count)} ${
      count === 1 ? "activity" : "activities"
    }`;
  }

  function parseCalendarDate(value) {
    const [year, month, day] = value.split("-").map(Number);
    return new Date(Date.UTC(year, month - 1, day));
  }

  function calendarDateKey(value) {
    return value.toISOString().slice(0, 10);
  }

  function addCalendarDays(value, days) {
    const result = new Date(value);
    result.setUTCDate(result.getUTCDate() + days);
    return result;
  }

  function calendarDayDifference(start, end) {
    return Math.round((end - start) / 86400000);
  }

  function calendarRange() {
    if (selectedPeriod !== "all") {
      const year = Number(selectedPeriod);
      return {
        start: new Date(Date.UTC(year, 0, 1)),
        end: new Date(Date.UTC(year, 11, 31)),
        label: String(year),
      };
    }

    const dates = Object.values(activityData.daily)
      .flat()
      .map((entry) => entry.date)
      .sort();
    const end = parseCalendarDate(dates[dates.length - 1] || activityData.generated);
    return { start: addCalendarDays(end, -364), end, label: "Last 12 months" };
  }

  function calendarLevel(distance, thresholds) {
    if (!distance) return 0;
    if (distance <= thresholds[0]) return 1;
    if (distance <= thresholds[1]) return 2;
    if (distance <= thresholds[2]) return 3;
    return 4;
  }

  function renderCalendar(sport) {
    const calendar = document.getElementById(`${sport}-calendar`);
    if (!calendar || !activityData.daily?.[sport]) return;

    const range = calendarRange();
    const gridStart = addCalendarDays(range.start, -range.start.getUTCDay());
    const gridEnd = addCalendarDays(range.end, 6 - range.end.getUTCDay());
    const dayCount = calendarDayDifference(gridStart, gridEnd) + 1;
    const weekCount = dayCount / 7;
    const entries = new Map(activityData.daily[sport].map((entry) => [entry.date, entry]));
    const activeDistances = activityData.daily[sport]
      .filter((entry) => {
        const activityDate = parseCalendarDate(entry.date);
        return activityDate >= range.start && activityDate <= range.end && entry.distanceKm > 0;
      })
      .map((entry) => entry.distanceKm)
      .sort((first, second) => first - second);
    const quantile = (fraction) =>
      activeDistances[
        Math.min(activeDistances.length - 1, Math.floor(activeDistances.length * fraction))
      ] || 0;
    const thresholds = [quantile(0.25), quantile(0.5), quantile(0.75)];

    calendar.replaceChildren();
    calendar.style.setProperty("--calendar-weeks", weekCount);

    const header = document.createElement("div");
    header.className = "activity-calendar-header";
    const label = document.createElement("span");
    label.textContent = range.label;
    const activeDays = document.createElement("span");
    activeDays.textContent = `${activeDistances.length} active ${
      activeDistances.length === 1 ? "day" : "days"
    }`;
    header.append(label, activeDays);

    const months = document.createElement("div");
    months.className = "activity-calendar-months";
    let monthCursor = new Date(Date.UTC(gridStart.getUTCFullYear(), gridStart.getUTCMonth(), 1));
    if (monthCursor < gridStart) {
      monthCursor = new Date(Date.UTC(gridStart.getUTCFullYear(), gridStart.getUTCMonth() + 1, 1));
    }
    while (monthCursor <= gridEnd) {
      const month = document.createElement("span");
      month.textContent = monthCursor.toLocaleDateString("en-US", {
        month: "short",
        timeZone: "UTC",
      });
      month.style.gridColumn = `${Math.floor(calendarDayDifference(gridStart, monthCursor) / 7) + 1} / span 4`;
      months.appendChild(month);
      monthCursor = new Date(
        Date.UTC(monthCursor.getUTCFullYear(), monthCursor.getUTCMonth() + 1, 1)
      );
    }

    const grid = document.createElement("div");
    grid.className = "activity-calendar-grid";
    grid.setAttribute("role", "img");
    grid.setAttribute("aria-label", `${sport} activity by day, ${range.label}`);
    for (let index = 0; index < dayCount; index += 1) {
      const current = addCalendarDays(gridStart, index);
      const key = calendarDateKey(current);
      const entry = entries.get(key);
      const cell = document.createElement("span");
      const outsideRange = current < range.start || current > range.end;
      const level = outsideRange ? 0 : calendarLevel(entry?.distanceKm || 0, thresholds);
      cell.className = `activity-calendar-day level-${level}${outsideRange ? " is-outside" : ""}`;
      if (!outsideRange) {
        const dateLabel = current.toLocaleDateString("en-US", {
          month: "long",
          day: "numeric",
          year: "numeric",
          timeZone: "UTC",
        });
        cell.title = entry
          ? `${entry.distanceKm.toLocaleString("en-US")} km · ${activityLabel(entry.activities)} on ${dateLabel}`
          : `No activity on ${dateLabel}`;
      }
      grid.appendChild(cell);
    }

    const legend = document.createElement("div");
    legend.className = "activity-calendar-legend";
    legend.innerHTML =
      '<span>Less</span><i class="level-0"></i><i class="level-1"></i><i class="level-2"></i><i class="level-3"></i><i class="level-4"></i><span>More</span>';
    calendar.append(header, months, grid, legend);
  }

  function renderCalendars() {
    ["run", "swim", "ride"].forEach(renderCalendar);
  }

  function renderPeriods() {
    const options = [
      { value: "all", label: "All time" },
      ...activityData.years.map((year) => ({ value: String(year), label: String(year) })),
    ];

    options.forEach((option) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "activity-period-button";
      button.textContent = option.label;
      button.dataset.period = option.value;
      button.setAttribute("aria-pressed", option.value === selectedPeriod ? "true" : "false");
      button.addEventListener("click", () => selectPeriod(option.value));
      periods.appendChild(button);
    });
  }

  function renderTotals() {
    const totals = activityData.totals[selectedPeriod] || activityData.totals.all;
    ["run", "swim", "ride"].forEach((sport) => {
      document.getElementById(`${sport}-distance`).textContent = formatDistance(
        totals[sport].distanceKm,
        sport
      );
      document.getElementById(`${sport}-count`).textContent = activityLabel(
        totals[sport].activities
      );
    });
    renderCalendars();
  }

  function enabledSports() {
    return mapFilters.filter((input) => input.checked).map((input) => input.value);
  }

  function visibleRoutes() {
    if (!activityData) return [];
    const sports = new Set(enabledSports());
    return activityData.routes.filter(
      (route) =>
        sports.has(route.sport) &&
        (selectedPeriod === "all" || String(route.year) === selectedPeriod)
    );
  }

  function routeFeatureCollection(routes = visibleRoutes()) {
    const fragments = [];
    const counts = new Map();

    routes.forEach((route) => {
      const visited = new Set();
      route.segments.forEach((segment) => {
        for (let index = 1; index < segment.length; index += 1) {
          const start = segment[index - 1];
          const end = segment[index];
          const longitude = (start[0] + end[0]) / 2;
          const latitude = (start[1] + end[1]) / 2;
          const key = `${route.sport}:${Math.round(longitude / DENSITY_CELL)}:${Math.round(
            latitude / DENSITY_CELL
          )}`;
          visited.add(key);
          fragments.push({ sport: route.sport, year: route.year, key, coordinates: [start, end] });
        }
      });
      visited.forEach((key) => counts.set(key, (counts.get(key) || 0) + 1));
    });

    const maximum = { run: 1, ride: 1 };
    counts.forEach((count, key) => {
      const sport = key.startsWith("run:") ? "run" : "ride";
      maximum[sport] = Math.max(maximum[sport], count);
    });

    const features = fragments.map((fragment) => {
      const density = counts.get(fragment.key) || 1;
      const peak = maximum[fragment.sport];
      const densityNorm = peak <= 1 ? 0 : Math.log(density) / Math.log(peak);
      return {
        type: "Feature",
        properties: {
          sport: fragment.sport,
          year: fragment.year,
          density,
          densityNorm,
        },
        geometry: { type: "LineString", coordinates: fragment.coordinates },
      };
    });

    features.sort((first, second) => first.properties.densityNorm - second.properties.densityNorm);

    return {
      type: "FeatureCollection",
      features,
    };
  }

  function routePoint(route) {
    const longest = route.segments.reduce(
      (current, segment) => (segment.length > current.length ? segment : current),
      []
    );
    return longest[Math.floor(longest.length / 2)] || null;
  }

  function computePrimaryArea(routes = visibleRoutes()) {
    if (!routes.length) return null;

    const cellSize = 0.25;
    const buckets = new Map();
    routes.forEach((route) => {
      const point = routePoint(route);
      if (!point) return;
      const gx = Math.floor(point[0] / cellSize);
      const gy = Math.floor(point[1] / cellSize);
      const key = `${gx}:${gy}`;
      if (!buckets.has(key)) buckets.set(key, { gx, gy, routes: [] });
      buckets.get(key).routes.push(route);
    });

    let bestScore = -1;
    let bestCell = null;
    buckets.forEach((bucket) => {
      let score = 0;
      for (let dx = -1; dx <= 1; dx += 1) {
        for (let dy = -1; dy <= 1; dy += 1) {
          const neighbor = buckets.get(`${bucket.gx + dx}:${bucket.gy + dy}`);
          if (neighbor) score += neighbor.routes.length;
        }
      }
      if (score > bestScore) {
        bestScore = score;
        bestCell = bucket;
      }
    });

    if (!bestCell) return null;

    const clusterRoutes = [];
    for (let dx = -1; dx <= 1; dx += 1) {
      for (let dy = -1; dy <= 1; dy += 1) {
        const neighbor = buckets.get(`${bestCell.gx + dx}:${bestCell.gy + dy}`);
        if (neighbor) clusterRoutes.push(...neighbor.routes);
      }
    }

    const longitudes = [];
    const latitudes = [];
    clusterRoutes.forEach((route) => {
      route.segments.forEach((segment) => {
        segment.forEach((coordinate) => {
          if (Number.isFinite(coordinate[0]) && Number.isFinite(coordinate[1])) {
            longitudes.push(coordinate[0]);
            latitudes.push(coordinate[1]);
          }
        });
      });
    });

    if (!longitudes.length) return null;
    longitudes.sort((first, second) => first - second);
    latitudes.sort((first, second) => first - second);

    const lowIndex = Math.floor(longitudes.length * 0.01);
    const highIndex = Math.max(lowIndex, Math.ceil(longitudes.length * 0.99) - 1);
    let minLon = longitudes[lowIndex];
    let maxLon = longitudes[highIndex];
    let minLat = latitudes[lowIndex];
    let maxLat = latitudes[highIndex];

    const minSpan = 0.015;
    if (maxLon - minLon < minSpan) {
      const midLon = (minLon + maxLon) / 2;
      minLon = midLon - minSpan / 2;
      maxLon = midLon + minSpan / 2;
    }
    if (maxLat - minLat < minSpan) {
      const midLat = (minLat + maxLat) / 2;
      minLat = midLat - minSpan / 2;
      maxLat = midLat + minSpan / 2;
    }

    return {
      count: clusterRoutes.length,
      bounds: [
        [minLon, minLat],
        [maxLon, maxLat],
      ],
      center: [(minLon + maxLon) / 2, (minLat + maxLat) / 2],
    };
  }

  function fullGlobeCenter() {
    const visibleArea = computePrimaryArea(visibleRoutes());
    if (visibleArea) return visibleArea.center;
    const allArea = activityData ? computePrimaryArea(activityData.routes) : null;
    if (allArea) return allArea.center;
    return activityCenter;
  }

  function computeFullGlobeZoom(center = fullGlobeCenter()) {
    const rect = mapElement.getBoundingClientRect();
    const width = rect.width || mapElement.clientWidth || 800;
    const height = rect.height || mapElement.clientHeight || 540;
    const marginX = Math.max(44, width * 0.14);
    const marginY = Math.max(58, height * 0.15);
    const availableWidth = Math.max(120, width - marginX * 2);
    const availableHeight = Math.max(120, height - marginY * 2);
    const targetDiameter = Math.min(availableWidth, availableHeight);
    const targetRadius = targetDiameter / 2;
    const transform = detailMap?.transform;
    const hasFreshTransform =
      transform &&
      Number.isFinite(transform.cameraToCenterDistance) &&
      Number.isFinite(transform.height) &&
      Math.abs(transform.height - height) < 4;
    const cameraDistance = hasFreshTransform
      ? transform.cameraToCenterDistance
      : 1.5 * Math.max(height, 200);
    const ratio = targetRadius / cameraDistance;
    const globeRadiusPx = targetRadius * (ratio + Math.sqrt(1 + ratio * ratio));
    const lat = Array.isArray(center) && Number.isFinite(center[1]) ? center[1] : 0;
    const clampedLatRad = (Math.max(-75, Math.min(75, lat)) * Math.PI) / 180;
    const zoom = Math.log2((globeRadiusPx * Math.PI * Math.cos(clampedLatRad)) / 256);
    return Math.max(-1, Math.min(4, zoom));
  }

  function mapFitPadding() {
    const width = mapElement.getBoundingClientRect().width || 600;
    if (width < 600) {
      return { top: 68, right: 24, bottom: 38, left: 24 };
    }
    return { top: 72, right: 64, bottom: 48, left: 64 };
  }

  function updateViewButtons(mode) {
    viewButtons.forEach((button) => {
      button.setAttribute(
        "aria-pressed",
        mode !== null && button.dataset.mapView === mode ? "true" : "false"
      );
    });
  }

  function boundsIntersectsArea(bounds, area) {
    if (!bounds || !area) return false;
    if (bounds.contains(area.center)) return true;
    const [[minLon, minLat], [maxLon, maxLat]] = area.bounds;
    const west = bounds.getWest();
    const east = bounds.getEast();
    const south = bounds.getSouth();
    const north = bounds.getNorth();
    if (maxLat < south || minLat > north) return false;
    if (west <= east) {
      return !(maxLon < west || minLon > east);
    }
    return maxLon >= west || minLon <= east;
  }

  function syncViewButtons() {
    if (selectedProjection === "orthographic") {
      if (!detailMap) {
        updateViewButtons("world");
        return;
      }
      const center = fullGlobeCenter();
      const worldZoom = computeFullGlobeZoom(center);
      const zoom = detailMap.getZoom();
      if (zoom <= worldZoom + 0.75) {
        updateViewButtons("world");
        return;
      }
      const area = computePrimaryArea(visibleRoutes());
      if (area && zoom >= Math.max(worldZoom + 1.5, 3.5) && boundsIntersectsArea(detailMap.getBounds(), area)) {
        updateViewButtons("focus");
        return;
      }
      updateViewButtons(null);
      return;
    }

    if (currentZoomTransform.k <= 1.25) {
      updateViewButtons("world");
      return;
    }

    const area = computePrimaryArea(visibleRoutes());
    if (area && overviewContext) {
      const projected = overviewContext.projection(area.center);
      if (projected) {
        const [screenX, screenY] = currentZoomTransform.apply(projected);
        if (
          screenX >= 0 &&
          screenX <= overviewContext.width &&
          screenY >= 0 &&
          screenY <= overviewContext.height
        ) {
          updateViewButtons("focus");
          return;
        }
      }
    }
    updateViewButtons(null);
  }

  function hasRouteInBounds(routes, bounds) {
    if (!bounds || !routes.length) return false;
    return routes.some((route) =>
      route.segments.some((segment) =>
        segment.some((coordinate) => bounds.contains(coordinate))
      )
    );
  }

  function showWholeWorld(animate = true) {
    if (selectedProjection === "orthographic" && detailMap) {
      hasUserMovedGlobe = false;
      const center = fullGlobeCenter();
      const zoom = computeFullGlobeZoom(center);
      const duration = animate ? motionDuration(700) : 0;
      if (duration === 0) {
        detailMap.jumpTo({ center, zoom, bearing: 0, pitch: 0 });
      } else {
        detailMap.easeTo({ center, zoom, bearing: 0, pitch: 0, duration });
      }
      updateViewButtons("world");
      return;
    }

    if (selectedProjection !== "orthographic") {
      mapSvg
        .transition()
        .duration(animate ? motionDuration(520) : 0)
        .call(overviewZoom.transform, d3.zoomIdentity);
      updateViewButtons("world");
    }
  }

  function focusPrimaryArea(animate = true) {
    const area = computePrimaryArea(visibleRoutes());
    if (!area) {
      showWholeWorld(animate);
      return;
    }

    if (selectedProjection === "orthographic" && detailMap) {
      hasUserMovedGlobe = true;
      detailMap.fitBounds(area.bounds, {
        padding: mapFitPadding(),
        maxZoom: 14.2,
        bearing: 0,
        pitch: 0,
        duration: animate ? motionDuration(720) : 0,
      });
      updateViewButtons("focus");
      return;
    }

    if (overviewContext) {
      const { projection, width, height } = overviewContext;
      const corners = [
        projection([area.bounds[0][0], area.bounds[0][1]]),
        projection([area.bounds[1][0], area.bounds[0][1]]),
        projection([area.bounds[0][0], area.bounds[1][1]]),
        projection([area.bounds[1][0], area.bounds[1][1]]),
      ].filter(Boolean);
      if (corners.length >= 2) {
        const xs = corners.map((point) => point[0]);
        const ys = corners.map((point) => point[1]);
        const minX = Math.min(...xs);
        const maxX = Math.max(...xs);
        const minY = Math.min(...ys);
        const maxY = Math.max(...ys);
        const spanX = Math.max(0.25, maxX - minX);
        const spanY = Math.max(0.25, maxY - minY);
        const rawScale = 0.72 * Math.min(width / spanX, height / spanY);
        const scale = Math.max(8, Math.min(overviewZoom.scaleExtent()[1], rawScale));
        const midX = (minX + maxX) / 2;
        const midY = (minY + maxY) / 2;
        const transform = d3.zoomIdentity
          .translate(width / 2, height / 2)
          .scale(scale)
          .translate(-midX, -midY);
        mapSvg
          .transition()
          .duration(animate ? motionDuration(650) : 0)
          .call(overviewZoom.transform, transform);
        updateViewButtons("focus");
        return;
      }
    }

    showWholeWorld(animate);
  }

  function pointFeatureCollection(sport) {
    return {
      type: "FeatureCollection",
      features: visibleRoutes()
        .filter((route) => route.sport === sport)
        .map(routePoint)
        .filter(Boolean)
        .map((coordinates) => ({
          type: "Feature",
          properties: {},
          geometry: { type: "Point", coordinates },
        })),
    };
  }

  function createFallbackStyle(themeName = activeTheme) {
    const fallback = themeConfig(themeName).fallback;
    const sources = {};
    const layers = [
      {
        id: "activity-fallback-bg",
        type: "background",
        paint: { "background-color": fallback.ocean },
      },
    ];

    if (countries) {
      sources["activity-fallback-countries"] = {
        type: "geojson",
        data: countries,
      };
      layers.push(
        {
          id: "activity-fallback-land",
          type: "fill",
          source: "activity-fallback-countries",
          paint: { "fill-color": fallback.land },
        },
        {
          id: "activity-fallback-coastline",
          type: "line",
          source: "activity-fallback-countries",
          paint: { "line-color": fallback.coastline, "line-width": 0.9 },
        }
      );
    }

    return {
      version: 8,
      sources,
      layers,
    };
  }

  function safeSetPaint(map, layerId, property, value) {
    if (!map || !map.getLayer(layerId)) return;
    try {
      map.setPaintProperty(layerId, property, value);
    } catch {
      // Ignore properties unsupported by a given third-party layer
    }
  }

  function applyBasemapTheme(themeName = activeTheme) {
    if (!detailMap) return;
    const theme = themeConfig(themeName);
    const palette = theme.basemap;
    const style = detailMap.getStyle();
    if (!style || !Array.isArray(style.layers)) return;

    style.layers.forEach((layer) => {
      const id = layer.id || "";
      if (
        id.startsWith("activity-") ||
        id.startsWith("run-activity-") ||
        id.startsWith("ride-activity-")
      ) {
        return;
      }

      const sourceLayer = layer["source-layer"] || "";
      const descriptor = `${id} ${sourceLayer}`.toLowerCase();

      if (layer.type === "background") {
        safeSetPaint(detailMap, id, "background-color", palette.background);
      } else if (layer.type === "fill") {
        if (/water|ocean|lake|river/.test(descriptor)) {
          safeSetPaint(detailMap, id, "fill-color", palette.water);
        } else if (/building/.test(descriptor)) {
          safeSetPaint(detailMap, id, "fill-color", palette.building);
          safeSetPaint(detailMap, id, "fill-opacity", palette.buildingOpacity);
        } else if (
          /park|wood|forest|grass|green|landcover|landuse|cemetery|residential|industrial|commercial/.test(
            descriptor
          )
        ) {
          safeSetPaint(detailMap, id, "fill-color", palette.landcover);
          safeSetPaint(detailMap, id, "fill-opacity", palette.landcoverOpacity);
        } else if (/land|earth|country/.test(descriptor)) {
          safeSetPaint(detailMap, id, "fill-color", palette.land);
        }
      } else if (layer.type === "fill-extrusion") {
        safeSetPaint(detailMap, id, "fill-extrusion-color", palette.extrusion);
        safeSetPaint(detailMap, id, "fill-extrusion-opacity", palette.extrusionOpacity);
      } else if (layer.type === "line") {
        if (/waterway|river|canal/.test(descriptor)) {
          safeSetPaint(detailMap, id, "line-color", palette.waterway);
        } else if (/boundary|admin|border/.test(descriptor)) {
          safeSetPaint(detailMap, id, "line-color", palette.boundary);
          safeSetPaint(detailMap, id, "line-opacity", palette.boundaryOpacity);
        } else if (
          /transportation|road|highway|motorway|trunk|primary|secondary|tertiary|street|path|tunnel|bridge|rail|transit|aeroway/.test(
            descriptor
          )
        ) {
          const isMajor = /motorway|trunk|primary|secondary/.test(descriptor);
          safeSetPaint(
            detailMap,
            id,
            "line-color",
            isMajor ? palette.roadMajor : palette.roadMinor
          );
          safeSetPaint(
            detailMap,
            id,
            "line-opacity",
            isMajor ? palette.roadMajorOpacity : palette.roadMinorOpacity
          );
        }
      } else if (layer.type === "symbol") {
        if (/poi|housenumber|airport/.test(descriptor)) {
          safeSetPaint(detailMap, id, "text-opacity", palette.poiTextOpacity);
          safeSetPaint(detailMap, id, "icon-opacity", palette.poiIconOpacity);
        } else if (/water/.test(descriptor)) {
          safeSetPaint(detailMap, id, "text-color", palette.waterText);
          safeSetPaint(detailMap, id, "text-halo-color", palette.waterHalo);
          safeSetPaint(detailMap, id, "text-opacity", palette.waterTextOpacity);
        } else if (/transportation_name|road|highway|street/.test(descriptor)) {
          safeSetPaint(detailMap, id, "text-color", palette.roadText);
          safeSetPaint(detailMap, id, "text-halo-color", palette.roadHalo);
          safeSetPaint(detailMap, id, "text-opacity", palette.roadTextOpacity);
          safeSetPaint(detailMap, id, "icon-opacity", palette.roadIconOpacity);
        } else {
          safeSetPaint(detailMap, id, "text-color", palette.placeText);
          safeSetPaint(detailMap, id, "text-halo-color", palette.placeHalo);
          safeSetPaint(detailMap, id, "text-halo-width", 1.4);
          safeSetPaint(detailMap, id, "text-opacity", palette.placeTextOpacity);
          safeSetPaint(detailMap, id, "icon-opacity", palette.placeIconOpacity);
        }
      }
    });

    if (typeof detailMap.setSky === "function") {
      try {
        detailMap.setSky(theme.sky);
      } catch {
        // Ignore sky errors on styles or browsers without atmosphere support
      }
    }
  }

  function addPointLayers(sport) {
    const sourceId = `${sport}-activity-points`;
    if (!detailMap.getSource(sourceId)) {
      detailMap.addSource(sourceId, {
        type: "geojson",
        data: pointFeatureCollection(sport),
        cluster: true,
        clusterMaxZoom: 9,
        clusterRadius: 58,
      });
    }
    // Transparent circles keep the clustered sources active at beacon zooms.
    // Screen-space buttons draw the badges without any glyph/image requests.
    for (const [suffix, filter] of [
      ["clusters-glow", ["has", "point_count"]],
      ["point", ["!", ["has", "point_count"]]],
    ]) {
      const id = `${sport}-activity-${suffix}`;
      if (!detailMap.getLayer(id)) {
        detailMap.addLayer({
          id, type: "circle", source: sourceId, maxzoom: 9, filter,
          paint: { "circle-radius": 1, "circle-opacity": 0 },
        });
      }
    }
  }

  function beaconRadius(symbol, globe = false) {
    const count = symbol.count;
    const body = symbol.sport === "ride"
      ? (globe
        ? 13.64 * (count >= 100 ? 1.42 : count >= 50 ? 1.24 : count >= 10 ? 1.06 : count >= 2 ? 0.86 : 0.5)
        : Math.min(22, 8 + Math.sqrt(count) * 2.6) / Math.SQRT2)
      : (globe
        ? (count >= 100 ? 31 : count >= 50 ? 26 : count >= 10 ? 21 : count >= 2 ? 16 : 7)
        : Math.min(15, 5 + Math.sqrt(count) * 1.9));
    // A diamond needs more space around a horizontal number than a circle.
    const label = count >= 2 ? String(count).length * 3.7 + 5 : 0;
    return Math.max(body, symbol.sport === "ride" ? label * 1.4 : label);
  }

  function beaconLabelBox(symbol) {
    // Labels use 11px monospace type; reserve a little space around each number.
    const halfWidth = symbol.count >= 2 ? String(symbol.count).length * 3.5 + 2 : 0;
    return { halfWidth, halfHeight: halfWidth ? 8 : 0 };
  }

  function countCovered(label, body) {
    const box = beaconLabelBox(label);
    if (!box.halfWidth) return false;
    const dx = Math.max(0, Math.abs(label.x - body.x) - box.halfWidth);
    const dy = Math.max(0, Math.abs(label.y - body.y) - box.halfHeight);
    return body.sport === "ride" ? dx + dy < body.radius : Math.hypot(dx, dy) < body.radius;
  }

  function layoutBeacons(symbols) {
    const anchored = [...symbols].sort((a, b) => b.count - a.count || a.key.localeCompare(b.key))
      .map((symbol) => ({ ...symbol, x: symbol.point[0], y: symbol.point[1],
        hitRadius: Math.max(16, symbol.radius) }));
    const collides = (a, b) => countCovered(a, b) || countCovered(b, a) ||
      (a.sport !== b.sport && Math.hypot(a.x - b.x, a.y - b.y) < 0.01);
    const remaining = new Set(anchored);
    const groups = [];
    for (const first of anchored) {
      if (!remaining.delete(first)) continue;
      const group = [first];
      // Only count collisions connect groups; invisible hit targets and controls
      // never change a geographic anchor, even at a viewport edge.
      for (let i = 0; i < group.length; i++) {
        for (const other of remaining) {
          if (collides(group[i], other)) { remaining.delete(other); group.push(other); }
        }
      }
      groups.push(group);
    }
    // A displaced pair can reach a third count that was clear at its anchor.
    // Merge only those groups, then solve again within the same local bounds.
    let merged;
    do {
      for (const group of groups) placeBeaconGroup(group);
      merged = false;
      for (let i = 0; i < groups.length && !merged; i++) {
        for (let j = i + 1; j < groups.length; j++) {
          if (groups[i].some((a) => groups[j].some((b) => beaconLabelsOverlap(a, b)))) {
            groups[i].push(...groups.splice(j, 1)[0]);
            merged = true;
            break;
          }
        }
      }
    } while (merged);
    return groups.flat();
  }

  function beaconLabelsOverlap(a, b) {
    const boxA = beaconLabelBox(a), boxB = beaconLabelBox(b);
    return boxA.halfWidth && boxB.halfWidth &&
      Math.abs(a.x - b.x) < boxA.halfWidth + boxB.halfWidth &&
      Math.abs(a.y - b.y) < boxA.halfHeight + boxB.halfHeight;
  }

  function placeBeaconGroup(group) {
    for (const symbol of group) [symbol.x, symbol.y] = symbol.point;
    if (group.length === 2) {
      const [a, b] = group;
      const dx = b.x - a.x, dy = b.y - a.y;
      const distance = Math.hypot(dx, dy);
      const ux = distance ? dx / distance : 1, uy = distance ? dy / distance : 0;
      if (distance < 0.01) {
        // Touching outlines, with the group's bounds centred on the anchor.
        a.x -= ux * b.radius; a.y -= uy * b.radius;
        b.x += ux * a.radius; b.y += uy * a.radius;
      } else {
        const shift = Math.max(0, (a.radius + b.radius - distance) / 2);
        a.x -= ux * shift; a.y -= uy * shift;
        b.x += ux * shift; b.y += uy * shift;
      }
    } else if (group.length > 2) {
      const local = [];
      // Give smaller badges (with smaller displacement budgets) first choice.
      for (const symbol of [...group].sort((a, b) => a.radius - b.radius || b.count - a.count)) {
        const limit = Math.max(...group.filter((other) => other !== symbol)
          .map((other) => symbol.radius + other.radius));
        const labelsFree = (x, y) => !local.some((other) => beaconLabelsOverlap({ ...symbol, x, y }, other));
        // In dense groups, permit body overlap before moving farther. Every
        // number paints above every body, so only label rectangles must clear.
        let position = labelsFree(symbol.x, symbol.y) ? [symbol.x, symbol.y] : null;
        for (let radius = 2; !position && radius <= limit; radius += 2) {
          const steps = Math.ceil(2 * Math.PI * radius / 2);
          for (let i = 0; !position && i < steps; i++) {
            const angle = i * 2 * Math.PI / steps;
            const x = symbol.point[0] + radius * Math.cos(angle);
            const y = symbol.point[1] + radius * Math.sin(angle);
            if (labelsFree(x, y)) position = [x, y];
          }
        }
        if (position) [symbol.x, symbol.y] = position;
        local.push(symbol);
      }
    }
  }

  function sourcePointFeatures() {
    if (!detailMapReady || !detailMap) return [];
    const points = [];
    for (const sport of enabledSports()) {
      const sourceId = `${sport}-activity-points`;
      if (!detailMap.getSource(sourceId)) continue;
      const seen = new Set();
      for (const feature of detailMap.querySourceFeatures(sourceId)) {
        const coordinates = feature.geometry?.coordinates;
        if (feature.geometry?.type !== "Point" || !coordinates) continue;
        const clusterId = feature.properties?.cluster_id;
        const key = `${sport}:${clusterId !== undefined ? `cluster:${clusterId}` : `point:${coordinates.join(":")}`}`;
        if (seen.has(key)) continue;
        seen.add(key);
        // Source tiles include the far hemisphere; retain MapLibre's horizon test.
        const location = window.maplibregl?.LngLat?.convert(coordinates);
        if (location && detailMap.transform?.isLocationOccluded?.(location)) continue;
        points.push({ sport, feature, coordinates, key });
      }
    }
    return points;
  }

  function renderBeacons() {
    const globe = selectedProjection === "orthographic";
    let symbols = [];
    const rect = mapElement.getBoundingClientRect();
    const width = rect.width;
    const height = rect.height;
    if (globe && detailMapReady && detailMap && detailMap.getZoom() < 9) {
      for (const { sport, feature, coordinates, key } of sourcePointFeatures()) {
        const point = detailMap.project(coordinates);
        symbols.push({ key, sport, coordinates, count: Number(feature.properties?.point_count || 1),
          cluster: feature.properties?.cluster_id !== undefined ? feature : null, point: [point.x, point.y] });
      }
    } else if (!globe && overviewContext && currentZoomTransform.k < 6) {
      symbols = overviewContext.symbols.map((symbol) => ({ ...symbol,
        key: `${symbol.sport}:${symbol.coordinates.join(":")}`,
        point: currentZoomTransform.apply(symbol.point) }));
    }
    symbols = symbols.map((symbol) => ({ ...symbol, radius: beaconRadius(symbol, globe) }))
      .filter((symbol) => Number.isFinite(symbol.point[0]) && Number.isFinite(symbol.point[1]) &&
        symbol.point[0] >= 0 && symbol.point[0] <= width && symbol.point[1] >= 0 && symbol.point[1] <= height);
    const placed = layoutBeacons(symbols);
    beaconLayer.selectAll(".activity-beacon-leader")
      .data(placed.filter((symbol) => Math.hypot(symbol.x - symbol.point[0], symbol.y - symbol.point[1]) > 10),
        (symbol) => symbol.key)
      .join("span")
      .attr("class", (symbol) => `activity-beacon-leader activity-beacon-leader-${symbol.sport}`)
      .attr("aria-hidden", "true")
      .style("left", (symbol) => `${symbol.point[0]}px`)
      .style("top", (symbol) => `${symbol.point[1]}px`)
      .style("width", (symbol) => `${Math.hypot(symbol.x - symbol.point[0], symbol.y - symbol.point[1])}px`)
      .style("transform", (symbol) => `rotate(${Math.atan2(symbol.y - symbol.point[1], symbol.x - symbol.point[0])}rad)`);
    beaconLayer.selectAll("button").data(placed, (symbol) => symbol.key)
      .join("button")
      .attr("type", "button")
      .attr("class", (symbol) => `activity-beacon activity-beacon-${symbol.sport}`)
      .attr("aria-label", (symbol) => `${activityLabel(symbol.count)} ${symbol.sport === "run" ? "running" : "cycling"}; zoom in`)
      .style("left", (symbol) => `${symbol.x}px`)
      .style("top", (symbol) => `${symbol.y}px`)
      .style("--beacon-radius", (symbol) => `${symbol.radius}px`)
      .style("--beacon-hit-radius", (symbol) => `${symbol.hitRadius}px`)
      .on("click", (event, symbol) => {
        event.stopPropagation();
        if (!globe) { zoomToOverviewSymbol(symbol); return; }
        hasUserMovedGlobe = true;
        if (symbol.cluster) zoomToCluster(`${symbol.sport}-activity-points`, symbol.cluster);
        else detailMap.easeTo({ center: symbol.coordinates, zoom: Math.max(detailMap.getZoom(), 13),
          duration: motionDuration(700) });
      })
      .selectAll(".activity-beacon-count").data((symbol) => [symbol]).join("span")
      .attr("class", "activity-beacon-count")
      .text((symbol) => symbol.count >= 2 ? String(symbol.count) : "");
  }

  function zoomToCluster(sourceId, cluster) {
    const clusterSource = detailMap.getSource(sourceId);
    const clusterId = cluster.properties?.cluster_id;
    if (!clusterSource || clusterId === undefined) return;

    const expectedSwap = styleSwapId;
    const expectedPeriod = selectedPeriod;
    const expectedSports = enabledSports().join(":");
    clusterSource.getClusterExpansionZoom(clusterId).then((zoom) => {
      if (!detailMapReady || expectedSwap !== styleSwapId || selectedProjection !== "orthographic" ||
        expectedPeriod !== selectedPeriod || expectedSports !== enabledSports().join(":")) return;
      detailMap.easeTo({
        center: cluster.geometry.coordinates,
        zoom: Math.max(zoom, 10.5),
        duration: motionDuration(700),
      });
    }).catch(() => {}); // A replaced cluster/source can reject expansion.
  }

  function zoomToLargestCluster() {
    if (!detailMapReady || !detailMap) return false;

    const clusters = sourcePointFeatures().filter(({ feature }) => feature.properties?.cluster_id !== undefined);
    const largest = clusters.reduce((current, candidate) =>
      Number(candidate.feature.properties?.point_count || 0) > Number(current?.feature.properties?.point_count || 0)
        ? candidate : current, null);
    if (!largest) return false;

    const sourceId = `${largest.sport}-activity-points`;
    hasUserMovedGlobe = true;
    zoomToCluster(sourceId, largest.feature);
    return true;
  }

  function updateDetailMap() {
    if (!detailMapReady || !detailMap) return;
    const routesSource = detailMap.getSource("activity-routes");
    const runPointsSource = detailMap.getSource("run-activity-points");
    const ridePointsSource = detailMap.getSource("ride-activity-points");
    if (routesSource) routesSource.setData(routeFeatureCollection());
    if (runPointsSource) runPointsSource.setData(pointFeatureCollection("run"));
    if (ridePointsSource) ridePointsSource.setData(pointFeatureCollection("ride"));
  }

  function attachDetailMapLayers(themeName = activeTheme) {
    if (!detailMap || detailMap.getSource("activity-routes")) return;

    const theme = themeConfig(themeName);
    const routePaint = theme.routes;
    const style = detailMap.getStyle();
    const layers = Array.isArray(style?.layers) ? style.layers : [];

    const placeLabelLayer =
      layers.find(
        (layer) =>
          layer.type === "symbol" &&
          (layer["source-layer"] === "place" ||
            /place|city|town|country|settlement/i.test(layer.id || ""))
      ) || layers.find((layer) => layer.type === "symbol");
    const beforeLabel =
      placeLabelLayer && detailMap.getLayer(placeLabelLayer.id) ? placeLabelLayer.id : undefined;

    detailMap.addSource("activity-routes", {
      type: "geojson",
      data: routeFeatureCollection(),
    });

    detailMap.addLayer(
      {
        id: "activity-route-bloom",
        type: "line",
        source: "activity-routes",
        layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": routePaint.bloomColor,
          "line-width": routePaint.bloomWidth,
          "line-blur": routePaint.bloomBlur,
          "line-opacity": routePaint.bloomOpacity,
        },
      },
      beforeLabel
    );

    detailMap.addLayer(
      {
        id: "activity-route-halo",
        type: "line",
        source: "activity-routes",
        layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": routePaint.haloColor,
          "line-width": routePaint.haloWidth,
          "line-blur": routePaint.haloBlur,
          "line-opacity": routePaint.haloOpacity,
        },
      },
      beforeLabel
    );

    detailMap.addLayer(
      {
        id: "activity-route-core",
        type: "line",
        source: "activity-routes",
        filter: ["==", ["get", "sport"], "run"],
        layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": routePaint.coreColor,
          "line-width": [
            "interpolate",
            ["linear"],
            ["zoom"],
            0,
            0.9,
            8,
            1.2,
            12,
            ["interpolate", ["linear"], ["get", "densityNorm"], 0, 1.2, 1, 2.35],
            16,
            ["interpolate", ["linear"], ["get", "densityNorm"], 0, 1.8, 1, 3.45],
          ],
          "line-opacity": routePaint.coreRunOpacity,
        },
      },
      beforeLabel
    );

    detailMap.addLayer(
      {
        id: "activity-route-ride-core",
        type: "line",
        source: "activity-routes",
        filter: ["==", ["get", "sport"], "ride"],
        layout: { "line-cap": "butt", "line-join": "round" },
        paint: {
          "line-color": routePaint.coreColor,
          "line-dasharray": [3.2, 1.9],
          "line-width": [
            "interpolate",
            ["linear"],
            ["zoom"],
            0,
            0.95,
            8,
            1.35,
            12,
            ["interpolate", ["linear"], ["get", "densityNorm"], 0, 1.4, 1, 2.55],
            16,
            ["interpolate", ["linear"], ["get", "densityNorm"], 0, 1.95, 1, 3.65],
          ],
          "line-opacity": routePaint.coreRideOpacity,
        },
      },
      beforeLabel
    );

    detailMap.addLayer(
      {
        id: "activity-route-run-hotspot",
        type: "line",
        source: "activity-routes",
        filter: [
          "all",
          ["==", ["get", "sport"], "run"],
          [">=", ["get", "densityNorm"], routePaint.hotspotMinDensity],
        ],
        layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": routePaint.hotspotColor,
          "line-width": [
            "interpolate",
            ["linear"],
            ["zoom"],
            8,
            0.6,
            12,
            [
              "interpolate",
              ["linear"],
              ["get", "densityNorm"],
              routePaint.hotspotMinDensity,
              0.6,
              1,
              1.25,
            ],
            16,
            [
              "interpolate",
              ["linear"],
              ["get", "densityNorm"],
              routePaint.hotspotMinDensity,
              0.85,
              1,
              1.8,
            ],
          ],
          "line-opacity": routePaint.hotspotRunOpacity,
        },
      },
      beforeLabel
    );

    detailMap.addLayer(
      {
        id: "activity-route-ride-hotspot",
        type: "line",
        source: "activity-routes",
        filter: [
          "all",
          ["==", ["get", "sport"], "ride"],
          [">=", ["get", "densityNorm"], routePaint.hotspotMinDensity],
        ],
        layout: { "line-cap": "butt", "line-join": "round" },
        paint: {
          "line-color": routePaint.hotspotColor,
          "line-dasharray": [3.2, 1.9],
          "line-width": [
            "interpolate",
            ["linear"],
            ["zoom"],
            8,
            0.65,
            12,
            [
              "interpolate",
              ["linear"],
              ["get", "densityNorm"],
              routePaint.hotspotMinDensity,
              0.65,
              1,
              1.3,
            ],
            16,
            [
              "interpolate",
              ["linear"],
              ["get", "densityNorm"],
              routePaint.hotspotMinDensity,
              0.9,
              1,
              1.85,
            ],
          ],
          "line-opacity": routePaint.hotspotRideOpacity,
        },
      },
      beforeLabel
    );

    addPointLayers("run");
    addPointLayers("ride");
  }

  function cloneStyleJson(styleJson) {
    const cloned =
      typeof structuredClone === "function"
        ? structuredClone(styleJson)
        : JSON.parse(JSON.stringify(styleJson));
    delete cloned.center;
    delete cloned.zoom;
    delete cloned.bearing;
    delete cloned.pitch;
    return cloned;
  }

  async function fetchBasemapStyle(themeName, swapId) {
    if (styleFetchController) {
      styleFetchController.abort();
      styleFetchController = null;
    }

    if (basemapStyleCache.has(themeName)) {
      return { style: cloneStyleJson(basemapStyleCache.get(themeName)), isFallback: false };
    }
    const controller = typeof AbortController === "function" ? new AbortController() : null;
    styleFetchController = controller;
    const timeoutId = controller ? window.setTimeout(() => controller.abort(), 6500) : null;

    try {
      const response = await fetch(
        themeConfig(themeName).basemapStyleUrl,
        controller ? { signal: controller.signal } : undefined
      );
      if (!response.ok) throw new Error(`Basemap style returned ${response.status}`);
      const styleJson = await response.json();
      if (styleJson && Array.isArray(styleJson.layers)) {
        basemapStyleCache.set(themeName, styleJson);
        return { style: cloneStyleJson(styleJson), isFallback: false };
      }
    } catch {
      if (swapId !== styleSwapId) {
        return { style: null, isFallback: false, stale: true };
      }
    } finally {
      if (timeoutId !== null) window.clearTimeout(timeoutId);
      if (styleFetchController === controller) styleFetchController = null;
    }

    if (swapId !== styleSwapId) {
      return { style: null, isFallback: false, stale: true };
    }
    return { style: createFallbackStyle(themeName), isFallback: true };
  }

  function restoreDetailStyle(themeName) {
    if (!detailMap) return;
    try {
      if (typeof detailMap.setProjection === "function") {
        detailMap.setProjection({ type: "globe" });
      }
    } catch {
      // Continue in default projection if globe projection is unavailable
    }

    applyBasemapTheme(themeName);
    attachDetailMapLayers(themeName);
    appliedDetailTheme = themeName;
    detailMapReady = true;
    updateDetailMap();

    if (!initialGlobeFramed) {
      initialGlobeFramed = true;
      if (selectedProjection === "orthographic" && !hasUserMovedGlobe) {
        detailMap.resize();
        const center = fullGlobeCenter();
        detailMap.jumpTo({
          center,
          zoom: computeFullGlobeZoom(center),
          bearing: 0,
          pitch: 0,
        });
        updateViewButtons("world");
        return;
      }
    }

    syncViewButtons();
  }

  function applyStyleToDetailMap(themeName, styleJson, isFallback, swapId) {
    if (!detailMap || swapId !== styleSwapId) return;

    window.clearTimeout(styleFallbackTimer);
    if (activeStyleLoadHandler) {
      detailMap.off("style.load", activeStyleLoadHandler);
      activeStyleLoadHandler = null;
    }

    detailMapReady = false;
    usingFallbackStyle = isFallback;
    activeMapSwapId = swapId;
    targetDetailTheme = themeName;
    renderBeacons();
    const canvas = detailMap.getCanvas();
    if (canvas) canvas.style.cursor = "";

    let restored = false;
    const onStyleLoad = () => {
      if (restored || swapId !== styleSwapId || !detailMap) return;
      restored = true;
      if (activeStyleLoadHandler === onStyleLoad) {
        detailMap.off("style.load", onStyleLoad);
        activeStyleLoadHandler = null;
      }
      window.clearTimeout(styleFallbackTimer);
      try {
        restoreDetailStyle(themeName);
      } catch {
        if (isFallback) showDetailMapFailure();
        else switchToFallbackStyle(themeName, swapId);
      }
    };

    activeStyleLoadHandler = onStyleLoad;
    detailMap.on("style.load", onStyleLoad);
    try {
      detailMap.setStyle(styleJson, { diff: false });
    } catch {
      if (isFallback) showDetailMapFailure();
      else switchToFallbackStyle(themeName, swapId);
      return;
    }

    if (!restored && swapId === styleSwapId) {
      styleFallbackTimer = window.setTimeout(() => {
        if (swapId !== styleSwapId || detailMapReady) return;
        if (isFallback) showDetailMapFailure();
        else switchToFallbackStyle(themeName, swapId);
      }, 8000);
    }
  }

  function switchToFallbackStyle(themeName = activeTheme, expectedSwapId = styleSwapId) {
    if (!detailMap || expectedSwapId !== styleSwapId || usingFallbackStyle) return;
    const fallbackSwapId = ++styleSwapId;
    applyStyleToDetailMap(themeName, createFallbackStyle(themeName), true, fallbackSwapId);
  }

  async function swapDetailMapTheme(themeName) {
    if (!detailMap) return;
    const swapId = ++styleSwapId;
    targetDetailTheme = themeName;
    window.clearTimeout(styleFallbackTimer);

    const fetched = await fetchBasemapStyle(themeName, swapId);
    if (fetched.stale || swapId !== styleSwapId || !detailMap || !fetched.style) return;

    applyStyleToDetailMap(themeName, fetched.style, fetched.isFallback, swapId);
  }

  function handleThemeChange() {
    const nextTheme = currentThemeName();
    if (nextTheme === activeTheme) return;
    activeTheme = nextTheme;

    if (selectedProjection !== "orthographic" && activityData) {
      renderOverviewMap();
    }
    if (detailMap) {
      swapDetailMapTheme(nextTheme);
    }
  }

  function showDetailMapFailure() {
    detailMapFailed = true;
    detailMapReady = false;
    window.clearTimeout(styleFallbackTimer);
    styleFetchController?.abort();
    styleSwapId += 1;
    const failedMap = detailMap;
    detailMap = null;
    failedMap?.remove();
    mapMessage.textContent = "Interactive globe unavailable. Choose Mollweide or Robinson to view routes.";
    renderMap();
  }

  async function initializeDetailMap() {
    if (!window.maplibregl) throw new Error("MapLibre did not load");

    const initialCenter = fullGlobeCenter();
    const initialZoom = computeFullGlobeZoom(initialCenter);
    let requestedTheme = activeTheme;
    let swapId = ++styleSwapId;
    targetDetailTheme = requestedTheme;
    let fetched = await fetchBasemapStyle(requestedTheme, swapId);

    while (activeTheme !== requestedTheme || fetched.stale || !fetched.style) {
      requestedTheme = activeTheme;
      swapId = ++styleSwapId;
      targetDetailTheme = requestedTheme;
      fetched = await fetchBasemapStyle(requestedTheme, swapId);
    }

    detailMap = new window.maplibregl.Map({
      container: "activity-globe-map",
      style: fetched.style,
      center: initialCenter,
      zoom: initialZoom,
      minZoom: -1,
      maxZoom: 20,
      pitch: 0,
      bearing: 0,
      attributionControl: true,
      renderWorldCopies: false,
      dragRotate: true,
      touchZoomRotate: true,
      keyboard: true,
    });

    usingFallbackStyle = fetched.isFallback;
    activeMapSwapId = swapId;

    let restored = false;
    const onInitialStyleLoad = () => {
      if (restored || swapId !== styleSwapId || !detailMap) return;
      restored = true;
      if (activeStyleLoadHandler === onInitialStyleLoad) {
        detailMap.off("style.load", onInitialStyleLoad);
        activeStyleLoadHandler = null;
      }
      window.clearTimeout(styleFallbackTimer);
      try {
        restoreDetailStyle(requestedTheme);
      } catch {
        if (usingFallbackStyle) showDetailMapFailure();
        else switchToFallbackStyle(requestedTheme, swapId);
      }
    };

    activeStyleLoadHandler = onInitialStyleLoad;
    detailMap.on("style.load", onInitialStyleLoad);
    if (detailMap.isStyleLoaded() && !restored) {
      onInitialStyleLoad();
    }

    detailMap.on("render", renderBeacons);
    detailMap.on("idle", renderBeacons);
    detailMap.on("sourcedata", renderBeacons);
    detailMap.on("webglcontextlost", (event) => {
      event.originalEvent?.preventDefault();
      showDetailMapFailure();
    });
    detailMap.on("error", () => {
      if (!usingFallbackStyle && activeMapSwapId === styleSwapId) {
        // Defer to avoid replacing a style inside its own error event stack.
        const expected = styleSwapId;
        queueMicrotask(() => switchToFallbackStyle(activeTheme, expected));
      }
    });

    detailMap.on("movestart", (event) => {
      if (event?.originalEvent) {
        hasUserMovedGlobe = true;
      }
    });

    detailMap.on("moveend", syncViewButtons);

    if (detailMap && !restored) {
      styleFallbackTimer = window.setTimeout(() => {
        if (swapId !== styleSwapId || detailMapReady) return;
        if (usingFallbackStyle) showDetailMapFailure();
        else switchToFallbackStyle(requestedTheme, swapId);
      }, 8000);
    }

    if (activeTheme !== requestedTheme) {
      swapDetailMapTheme(activeTheme);
    }
  }

  function makeOverviewProjection(width, height) {
    const extent = [
      [24, 24],
      [width - 24, height - 24],
    ];
    return selectedProjection === "mollweide"
      ? geoMollweide().fitExtent(extent, { type: "Sphere" })
      : geoRobinson().fitExtent(extent, { type: "Sphere" });
  }

  function overviewSymbols(routes) {
    const groups = new Map();
    routes.forEach((route) => {
      const point = routePoint(route);
      if (!point) return;
      const key = `${route.sport}:${Math.round(point[0] * 2) / 2}:${Math.round(point[1] * 2) / 2}`;
      const current = groups.get(key) || {
        sport: route.sport,
        coordinates: [Math.round(point[0] * 2) / 2, Math.round(point[1] * 2) / 2],
        count: 0,
      };
      current.count += 1;
      groups.set(key, current);
    });
    return Array.from(groups.values());
  }

  function longitudeToTile(longitude, zoom) {
    return Math.floor(((longitude + 180) / 360) * 2 ** zoom);
  }

  function latitudeToTile(latitude, zoom) {
    const limited = Math.max(-85.0511, Math.min(85.0511, latitude));
    const radians = (limited * Math.PI) / 180;
    return Math.floor(((1 - Math.asinh(Math.tan(radians)) / Math.PI) / 2) * 2 ** zoom);
  }

  function overviewTileCoordinates(projection, width, height) {
    let zoom = Math.max(
      2,
      Math.min(14, Math.floor(Math.log2(Math.max(1, currentZoomTransform.k))) + 2)
    );

    if (currentZoomTransform.k <= 1.05) {
      const size = 2 ** zoom;
      return Array.from({ length: size * size }, (_, index) => ({
        z: zoom,
        x: index % size,
        y: Math.floor(index / size),
      }));
    }

    const centerPoint = currentZoomTransform.invert([width / 2, height / 2]);
    const center = projection.invert(centerPoint) || [0, 0];
    const samples = [];
    for (let row = 0; row <= 6; row += 1) {
      for (let column = 0; column <= 8; column += 1) {
        const point = currentZoomTransform.invert([(width * column) / 8, (height * row) / 6]);
        const coordinate = projection.invert(point);
        if (!coordinate || !Number.isFinite(coordinate[0]) || !Number.isFinite(coordinate[1])) {
          continue;
        }
        let longitude = coordinate[0];
        while (longitude - center[0] > 180) longitude -= 360;
        while (longitude - center[0] < -180) longitude += 360;
        samples.push([longitude, Math.max(-85.0511, Math.min(85.0511, coordinate[1]))]);
      }
    }

    if (!samples.length) return [];
    const longitudes = samples.map((coordinate) => coordinate[0]);
    const latitudes = samples.map((coordinate) => coordinate[1]);
    const bounds = {
      west: Math.min(...longitudes),
      east: Math.max(...longitudes),
      north: Math.max(...latitudes),
      south: Math.min(...latitudes),
    };

    const coordinatesAtZoom = (tileZoom) => {
      const size = 2 ** tileZoom;
      const west = longitudeToTile(bounds.west, tileZoom);
      const east = longitudeToTile(bounds.east, tileZoom);
      const north = Math.max(0, latitudeToTile(bounds.north, tileZoom));
      const south = Math.min(size - 1, latitudeToTile(bounds.south, tileZoom));
      const result = [];
      const seen = new Set();
      for (let x = west; x <= east; x += 1) {
        for (let y = north; y <= south; y += 1) {
          const wrappedX = ((x % size) + size) % size;
          const key = `${wrappedX}:${y}`;
          if (seen.has(key)) continue;
          seen.add(key);
          result.push({ z: tileZoom, x: wrappedX, y });
        }
      }
      return result;
    };

    let coordinates = coordinatesAtZoom(zoom);
    while (coordinates.length > 72 && zoom > 2) {
      zoom -= 1;
      coordinates = coordinatesAtZoom(zoom);
    }
    return coordinates;
  }

  function decodeVectorTile(buffer, coordinate) {
    const tile = new VectorTile(new Pbf(new Uint8Array(buffer)));
    const groups = {
      landcover: [],
      water: [],
      building: [],
      boundary: [],
      roadMajor: [],
      roadMinor: [],
      rail: [],
      place: [],
    };
    const addLayer = (layerName, destination, filter = () => true, limit = 5000) => {
      const layer = tile.layers[layerName];
      if (!layer) return;
      const count = Math.min(layer.length, limit);
      for (let index = 0; index < count; index += 1) {
        const vectorFeature = layer.feature(index);
        if (!filter(vectorFeature.properties)) continue;
        destination.push(vectorFeature.toGeoJSON(coordinate.x, coordinate.y, coordinate.z));
      }
    };

    addLayer("landcover", groups.landcover, () => true, 1800);
    addLayer("landuse", groups.landcover, () => true, 1800);
    addLayer("water", groups.water, () => true, 2500);
    addLayer("building", groups.building, () => coordinate.z >= 13, 3500);
    addLayer(
      "boundary",
      groups.boundary,
      (properties) => Number(properties.admin_level || 99) <= 8,
      1800
    );
    addLayer("transportation", groups.roadMajor, (properties) =>
      ["motorway", "trunk", "primary", "secondary", "tertiary"].includes(properties.class)
    );
    addLayer("transportation", groups.roadMinor, (properties) =>
      ["minor", "service", "path", "track"].includes(properties.class)
    );
    addLayer("transportation", groups.rail, (properties) => properties.class === "rail");
    addLayer(
      "place",
      groups.place,
      (properties) =>
        Boolean(properties.name) && Number(properties.rank || 99) <= (coordinate.z < 7 ? 5 : 14),
      400
    );
    return groups;
  }

  function loadVectorTile(coordinate) {
    const key = `${coordinate.z}/${coordinate.x}/${coordinate.y}`;
    if (vectorTileCache.has(key)) return vectorTileCache.get(key);

    const request = openFreeMapTileJson
      .then((tileJson) => {
        const template = tileJson?.tiles?.[0];
        if (!template) throw new Error("OpenFreeMap TileJSON has no vector tile template");
        const url = template
          .replace("{z}", coordinate.z)
          .replace("{x}", coordinate.x)
          .replace("{y}", coordinate.y);
        return fetch(url);
      })
      .then((response) => {
        if (!response.ok) throw new Error(`OpenFreeMap tile returned ${response.status}`);
        return response.arrayBuffer();
      })
      .then((buffer) => decodeVectorTile(buffer, coordinate))
      .catch(() => null);
    vectorTileCache.set(key, request);
    return request;
  }

  function appendProjectedCollection(group, className, features, path) {
    if (!features.length) return;
    group
      .append("path")
      .datum({ type: "FeatureCollection", features })
      .attr("class", className)
      .attr("d", path);
  }

  async function renderProjectedBasemap({
    group,
    labelGroup,
    projection,
    path,
    width,
    height,
    version,
  }) {
    const coordinates = overviewTileCoordinates(projection, width, height);
    const tiles = (await Promise.all(coordinates.map(loadVectorTile))).filter(Boolean);
    if (version !== overviewRenderVersion || selectedProjection === "orthographic") return;

    const combined = {
      landcover: tiles.flatMap((tile) => tile.landcover),
      water: tiles.flatMap((tile) => tile.water),
      building: tiles.flatMap((tile) => tile.building),
      boundary: tiles.flatMap((tile) => tile.boundary),
      roadMajor: tiles.flatMap((tile) => tile.roadMajor),
      roadMinor: tiles.flatMap((tile) => tile.roadMinor),
      rail: tiles.flatMap((tile) => tile.rail),
      place: tiles.flatMap((tile) => tile.place),
    };

    appendProjectedCollection(group, "activity-vector-landcover", combined.landcover, path);
    appendProjectedCollection(group, "activity-vector-water", combined.water, path);
    appendProjectedCollection(group, "activity-vector-buildings", combined.building, path);
    appendProjectedCollection(group, "activity-vector-boundaries", combined.boundary, path);
    appendProjectedCollection(
      group,
      "activity-vector-road activity-vector-road-minor",
      combined.roadMinor,
      path
    );
    appendProjectedCollection(group, "activity-vector-rail", combined.rail, path);
    appendProjectedCollection(
      group,
      "activity-vector-road activity-vector-road-major",
      combined.roadMajor,
      path
    );

    if (currentZoomTransform.k >= 2) {
      const visibleNames = new Set();
      labelGroup
        .attr("class", "activity-vector-labels")
        .selectAll("text")
        .data(
          combined.place.filter((place) => {
            const name = place.properties?.name;
            if (!name || visibleNames.has(name)) return false;
            visibleNames.add(name);
            return projection(place.geometry.coordinates);
          })
        )
        .join("text")
        .attr("x", (place) => projection(place.geometry.coordinates)[0])
        .attr("y", (place) => projection(place.geometry.coordinates)[1])
        .attr("font-size", Math.max(1.8, 9 / currentZoomTransform.k))
        .text((place) => place.properties.name);
    }
  }

  function zoomToOverviewSymbol(symbol) {
    if (!overviewContext || !symbol) return false;
    const point = overviewContext.projection(symbol.coordinates);
    if (!point) return false;
    const scale = Math.max(8, Math.min(overviewZoom.scaleExtent()[1], currentZoomTransform.k * 4));
    const transform = d3.zoomIdentity
      .translate(overviewContext.width / 2, overviewContext.height / 2)
      .scale(scale)
      .translate(-point[0], -point[1]);
    mapSvg.transition().duration(motionDuration(650)).call(overviewZoom.transform, transform);
    return true;
  }

  function zoomToLargestOverviewSymbol() {
    if (!overviewContext || currentZoomTransform.k >= 2.5) return false;
    const largest = overviewContext.symbols.reduce(
      (current, symbol) => (symbol.count > (current?.count || 0) ? symbol : current),
      null
    );
    return zoomToOverviewSymbol(largest);
  }

  function renderOverviewMap() {
    if (!activityData || selectedProjection === "orthographic") return;

    const version = ++overviewRenderVersion;
    const theme = themeConfig(activeTheme);
    const rect = mapElement.getBoundingClientRect();
    const width = Math.max(300, Math.floor(rect.width));
    const height = Math.max(340, Math.floor(rect.height || (width < 600 ? width * 1.04 : 540)));
    const projection = makeOverviewProjection(width, height);
    const path = d3.geoPath(projection);
    const densityColor = d3
      .scaleLinear()
      .domain([0, 0.25, 0.5, 0.75, 1])
      .range(theme.overviewDensityColors)
      .clamp(true);
    const haloColor = d3
      .scaleLinear()
      .domain([0, 0.25, 0.5, 0.75, 1])
      .range(theme.overviewHaloColors)
      .clamp(true);
    const sphere = { type: "Sphere" };
    const routes = visibleRoutes();
    const routeFeatures = routeFeatureCollection(routes).features;
    const overviewRouteFeatures = Array.from(
      d3.group(
        routeFeatures,
        (route) => `${route.properties.sport}:${Math.round(route.properties.densityNorm * 4)}`
      ),
      ([key, features]) => {
        const [sport, bucket] = key.split(":");
        return {
          type: "Feature",
          properties: { sport, densityNorm: Number(bucket) / 4 },
          geometry: {
            type: "MultiLineString",
            coordinates: features.map((routeFeature) => routeFeature.geometry.coordinates),
          },
        };
      }
    ).sort((first, second) => first.properties.densityNorm - second.properties.densityNorm);

    const symbols = overviewSymbols(routes)
      .map((symbol) => ({ ...symbol, point: projection(symbol.coordinates) }))
      .filter((symbol) => symbol.point);
    overviewContext = { projection, width, height, symbols };

    mapSvg.attr("viewBox", `0 0 ${width} ${height}`).attr("width", width).attr("height", height);
    mapSvg.selectAll("*").remove();

    const defs = mapSvg.append("defs");
    const oceanGradient = defs
      .append("radialGradient")
      .attr("id", "activity-ocean-gradient")
      .attr("cx", "42%")
      .attr("cy", "34%")
      .attr("r", "74%");
    oceanGradient.append("stop").attr("offset", "0%").attr("class", "ocean-stop-light");
    oceanGradient.append("stop").attr("offset", "100%").attr("class", "ocean-stop-deep");
    defs
      .append("filter")
      .attr("id", "activity-heat-blur")
      .attr("x", "-60%")
      .attr("y", "-60%")
      .attr("width", "220%")
      .attr("height", "220%")
      .append("feGaussianBlur")
      .attr("stdDeviation", theme.overviewBlurStdDev);
    defs
      .append("clipPath")
      .attr("id", "activity-map-clip")
      .append("path")
      .attr("d", path(sphere));

    const mapRoot = mapSvg
      .append("g")
      .attr("class", "activity-map-root")
      .attr("transform", currentZoomTransform);
    mapRoot.append("path").datum(sphere).attr("class", "activity-map-ocean").attr("d", path);
    mapRoot
      .append("path")
      .datum(d3.geoGraticule10())
      .attr("class", "activity-map-graticule")
      .attr("d", path);

    if (countries) {
      mapRoot
        .append("g")
        .attr("class", "activity-map-countries")
        .selectAll("path")
        .data(countries.features)
        .join("path")
        .attr("d", path);
    }

    const basemapLayer = mapRoot
      .append("g")
      .attr("class", "activity-vector-basemap")
      .attr("clip-path", "url(#activity-map-clip)");

    const routeLayer = mapRoot.append("g").attr("clip-path", "url(#activity-map-clip)");
    routeLayer
      .append("g")
      .selectAll("path")
      .data(overviewRouteFeatures)
      .join("path")
      .attr(
        "class",
        (route) => `activity-route activity-route-${route.properties.sport} activity-route-halo`
      )
      .attr("stroke", (route) => haloColor(route.properties.densityNorm))
      .attr("d", path);
    routeLayer
      .append("g")
      .selectAll("path")
      .data(overviewRouteFeatures)
      .join("path")
      .attr(
        "class",
        (route) => `activity-route activity-route-${route.properties.sport} activity-route-core`
      )
      .attr("stroke", (route) => densityColor(route.properties.densityNorm))
      .attr("d", path);
    routeLayer
      .append("g")
      .selectAll("path")
      .data(overviewRouteFeatures.filter((route) => route.properties.densityNorm >= 0.5))
      .join("path")
      .attr(
        "class",
        (route) => `activity-route activity-route-${route.properties.sport} activity-route-hotspot`
      )
      .attr("d", path);

    const labelLayer = mapRoot
      .append("g")
      .attr("class", "activity-vector-labels")
      .attr("clip-path", "url(#activity-map-clip)");
    renderProjectedBasemap({
      group: basemapLayer,
      labelGroup: labelLayer,
      projection,
      path,
      width,
      height,
      version,
    });

    renderBeacons();

    mapRoot.append("path").datum(sphere).attr("class", "activity-map-outline").attr("d", path);
    syncViewButtons();
  }

  function renderMap({ refitIfEmpty = false } = {}) {
    const showGlobe = selectedProjection === "orthographic";
    mapElement.classList.toggle("is-globe", showGlobe);
    mapElement.classList.toggle("is-overview", !showGlobe);
    document
      .getElementById("activity-globe-map")
      .setAttribute("aria-hidden", showGlobe ? "false" : "true");
    mapSvg.attr("aria-hidden", showGlobe ? "true" : "false");

    updateDetailMap();
    mapMessage.hidden = !(showGlobe && detailMapFailed);
    [...zoomButtons, ...viewButtons].forEach((button) => { button.disabled = showGlobe && detailMapFailed; });
    renderBeacons();
    if (showGlobe) {
      overviewRenderVersion += 1;
      if (detailMap) {
        detailMap.resize();
        if (refitIfEmpty && detailMapReady) {
          if (!hasUserMovedGlobe) {
            const center = fullGlobeCenter();
            detailMap.easeTo({
              center,
              zoom: computeFullGlobeZoom(center),
              bearing: 0,
              pitch: 0,
              duration: motionDuration(550),
            });
            updateViewButtons("world");
            return;
          }
          if (detailMap.getZoom() >= 4) {
            const routes = visibleRoutes();
            if (routes.length && !hasRouteInBounds(routes, detailMap.getBounds())) {
              focusPrimaryArea(true);
              return;
            }
          }
        }
        window.setTimeout(() => {
          if (detailMap) detailMap.resize();
        }, 0);
      }
      syncViewButtons();
    } else {
      renderOverviewMap();
    }
  }

  function selectPeriod(period) {
    selectedPeriod = period;
    periods.querySelectorAll("button").forEach((button) => {
      button.setAttribute("aria-pressed", button.dataset.period === period ? "true" : "false");
    });
    renderTotals();
    renderMap({ refitIfEmpty: true });
  }

  function selectProjection(name) {
    mapSvg.interrupt();
    window.clearTimeout(overviewRenderTimer);
    const wasOrthographic = selectedProjection === "orthographic";
    selectedProjection = name;
    currentZoomTransform = d3.zoomIdentity;
    projectionButtons.forEach((button) => {
      button.setAttribute("aria-pressed", button.dataset.projection === name ? "true" : "false");
    });
    if (name !== "orthographic") {
      mapSvg.call(overviewZoom.transform, d3.zoomIdentity);
      updateViewButtons("world");
      renderMap();
      return;
    }

    renderMap();
    if (detailMap) {
      detailMap.resize();
      if (appliedDetailTheme !== activeTheme && targetDetailTheme !== activeTheme) {
        swapDetailMapTheme(activeTheme);
      }
      showWholeWorld(wasOrthographic);
      if (typeof detailMap.triggerRepaint === "function") {
        detailMap.triggerRepaint();
      }
    } else {
      hasUserMovedGlobe = false;
      updateViewButtons("world");
    }
  }

  const overviewZoom = d3
    .zoom()
    .scaleExtent([1, 4096])
    .on("zoom", (event) => {
      currentZoomTransform = event.transform;
      mapSvg.select(".activity-map-root").attr("transform", currentZoomTransform);
      renderBeacons();
    })
    .on("end", () => {
      if (selectedProjection === "orthographic") return;
      syncViewButtons();
      window.clearTimeout(overviewRenderTimer);
      overviewRenderTimer = window.setTimeout(renderOverviewMap, 90);
    });

  mapSvg.call(overviewZoom);
  themeToggle?.addEventListener("click", () =>
    chooseTheme(chosenTheme === "dark" ? "light" : "dark")
  );
  listenMediaQuery(reducedMotionQuery, () => {
    if (!reducedMotionQuery.matches) return;
    detailMap?.stop();
    mapSvg.interrupt();
    syncViewButtons();
  });
  mapFilters.forEach((filter) =>
    filter.addEventListener("change", () => renderMap({ refitIfEmpty: true }))
  );
  projectionButtons.forEach((button) => {
    button.addEventListener("click", () => selectProjection(button.dataset.projection));
  });
  viewButtons.forEach((button) => {
    button.addEventListener("click", () => {
      if (button.dataset.mapView === "world") showWholeWorld(true);
      if (button.dataset.mapView === "focus") focusPrimaryArea(true);
    });
  });
  zoomButtons.forEach((button) => {
    button.addEventListener("click", () => {
      const action = button.dataset.zoom;
      if (selectedProjection === "orthographic" && detailMap) {
        if (action === "in") {
          hasUserMovedGlobe = true;
          if (!zoomToLargestCluster()) {
            detailMap.zoomIn({ duration: motionDuration(240) });
          }
        }
        if (action === "out") {
          hasUserMovedGlobe = true;
          detailMap.zoomOut({ duration: motionDuration(240) });
        }
        if (action === "reset") showWholeWorld(true);
        return;
      }

      const transition = mapSvg.transition().duration(motionDuration(220));
      if (action === "in" && !zoomToLargestOverviewSymbol()) {
        transition.call(overviewZoom.scaleBy, 1.8);
      }
      if (action === "out") transition.call(overviewZoom.scaleBy, 1 / 1.8);
      if (action === "reset") showWholeWorld(true);
    });
  });

  Promise.all([
    fetch(source).then((response) => {
      if (!response.ok) throw new Error(`Activity data returned ${response.status}`);
      return response.json();
    }),
    import("https://esm.sh/@d3-maps/atlas@1.0.0/world/countries/countries-110m")
      .then((module) => module.default || module)
      .catch(() => null),
  ])
    .then(([data, world]) => {
      activityData = data;
      countries = world ? feature(world, world.objects.features) : null;
      const coordinates = activityData.routes.flatMap((route) =>
        route.segments.flatMap((segment) => {
          if (segment.length < 3) return segment;
          return [
            segment[0],
            segment[Math.floor(segment.length / 2)],
            segment[segment.length - 1],
          ];
        })
      );
      if (coordinates.length) {
        activityCenter = d3.geoCentroid({ type: "MultiPoint", coordinates });
      }

      renderPeriods();
      renderTotals();
      renderMap();
      initializeDetailMap().catch(showDetailMapFailure);

      const resizeMap = () => {
        if (selectedProjection === "orthographic" && detailMap) {
          detailMap.resize();
          if (!hasUserMovedGlobe) {
            const center = fullGlobeCenter();
            detailMap.jumpTo({
              center,
              zoom: computeFullGlobeZoom(center),
              bearing: 0,
              pitch: 0,
            });
            updateViewButtons("world");
          }
        } else if (selectedProjection !== "orthographic") {
          renderOverviewMap();
        }
        renderBeacons();
      };
      if (typeof ResizeObserver === "function") new ResizeObserver(resizeMap).observe(mapElement);
      else window.addEventListener("resize", resizeMap);

      status.textContent = "Activity summary loaded.";
      status.classList.add("is-ready");
    })
    .catch(() => {
      status.textContent = "The activity summary could not be loaded.";
      status.classList.add("is-error");
      mapMessage.textContent = "Map data is unavailable.";
      mapMessage.hidden = false;
      [...zoomButtons, ...viewButtons, ...projectionButtons].forEach((button) => { button.disabled = true; });
    });
}
