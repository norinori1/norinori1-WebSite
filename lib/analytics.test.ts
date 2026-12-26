import assert from "node:assert/strict";
import {
  buildPageViewParams,
  createPageViewTracker,
  ensureGtag,
  initializeAnalytics,
  resolveAnalyticsFlags,
  stripAnalyticsParams,
  type AnalyticsStorage,
  type AnalyticsTarget,
} from "./analytics";

function fakeStorage(initial: Record<string, string> = {}): AnalyticsStorage & { map: Map<string, string> } {
  const map = new Map(Object.entries(initial));
  return {
    map,
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => void map.set(key, value),
    removeItem: (key) => void map.delete(key),
  };
}

function queuedCommands(target: AnalyticsTarget): unknown[][] {
  return (target.dataLayer ?? []).map((entry) => Array.from(entry as ArrayLike<unknown>));
}

// --- flags: query wins, persists, and can be cleared ---
assert.deepEqual(resolveAnalyticsFlags("", { internal: null, debug: null }).flags, {
  internal: false,
  debug: false,
});
assert.deepEqual(resolveAnalyticsFlags("?analytics_internal=1", { internal: null, debug: null }), {
  flags: { internal: true, debug: false },
  persist: { internal: true, debug: null },
});
assert.deepEqual(
  resolveAnalyticsFlags("?analytics_internal=0&analytics_debug=1", { internal: "1", debug: null }),
  { flags: { internal: false, debug: true }, persist: { internal: false, debug: true } },
);
assert.deepEqual(resolveAnalyticsFlags("", { internal: "1", debug: "1" }).flags, {
  internal: true,
  debug: true,
});
assert.deepEqual(resolveAnalyticsFlags("?analytics_internal=yes", { internal: null, debug: null }).flags, {
  internal: false,
  debug: false,
});

// --- control params are stripped, UTM landing params are kept ---
assert.equal(
  stripAnalyticsParams("https://example.com/works/x?utm_source=x&utm_medium=social&analytics_internal=1"),
  "https://example.com/works/x?utm_source=x&utm_medium=social",
);
assert.equal(stripAnalyticsParams("https://example.com/?analytics_debug=1"), "https://example.com/");
assert.equal(stripAnalyticsParams("not a url"), "not a url");

// --- page_view params ---
assert.deepEqual(
  buildPageViewParams({
    pathname: "/works/layertrace",
    href: "https://example.com/works/layertrace?utm_source=x&analytics_internal=1",
    title: "LayerTrace – norinori1",
    flags: { internal: true, debug: true },
  }),
  {
    page_location: "https://example.com/works/layertrace?utm_source=x",
    page_path: "/works/layertrace?utm_source=x",
    page_title: "LayerTrace – norinori1",
    traffic_type: "internal",
    debug_mode: true,
  },
);
assert.deepEqual(
  buildPageViewParams({
    pathname: "/",
    href: "https://example.com/",
    title: "norinori1",
    flags: { internal: false, debug: false },
  }),
  { page_location: "https://example.com/", page_path: "/", page_title: "norinori1" },
);

// --- one page_view per screen ---
const tracker = createPageViewTracker();
assert.equal(tracker.shouldSend("/"), true);
assert.equal(tracker.shouldSend("/"), false); // re-render / StrictMode double effect
assert.equal(tracker.shouldSend("/works"), true);
assert.equal(tracker.shouldSend("/works"), false);
assert.equal(tracker.shouldSend("/"), true); // navigating back is a new screen

// --- queue stub: commands before the library loads are not dropped ---
const queued: AnalyticsTarget = {};
const gtag = ensureGtag(queued);
gtag("event", "section_view", { section_id: "works" });
assert.equal(queuedCommands(queued).length, 1);
assert.deepEqual(queuedCommands(queued)[0].slice(0, 2), ["event", "section_view"]);
// ensureGtag is idempotent and keeps the same queue.
assert.equal(ensureGtag(queued), gtag);
assert.equal(queuedCommands(queued).length, 1);

// --- initialization order and idempotence ---
const target: AnalyticsTarget = {};
const storage = fakeStorage();
const flags = initializeAnalytics(target, {
  gaId: "G-TEST",
  search: "?analytics_internal=1&utm_source=x",
  storage,
});
assert.deepEqual(flags, { internal: true, debug: false });
assert.equal(storage.map.get("norinori1.analytics.internal"), "1");
let commands = queuedCommands(target);
assert.equal(commands.length, 2);
assert.equal(commands[0][0], "js");
assert.ok(commands[0][1] instanceof Date);
assert.deepEqual(commands[1], [
  "config",
  "G-TEST",
  { send_page_view: false, traffic_type: "internal" },
]);
// Repeated calls (every trackEvent) do not re-init or re-config.
initializeAnalytics(target, { gaId: "G-TEST", search: "", storage });
initializeAnalytics(target, { gaId: "G-TEST", search: "", storage });
assert.equal(queuedCommands(target).length, 2);
// Turning internal off clears storage and does not emit another config.
const cleared = initializeAnalytics(target, {
  gaId: "G-TEST",
  search: "?analytics_internal=0",
  storage,
});
assert.deepEqual(cleared, { internal: false, debug: false });
assert.equal(storage.map.has("norinori1.analytics.internal"), false);
assert.equal(queuedCommands(target).length, 2);

// --- layout inline init ran first: flags are applied exactly once ---
const layoutFirst: AnalyticsTarget = { __norinori1AnalyticsInitialized: true };
const layoutStorage = fakeStorage({ "norinori1.analytics.debug": "1" });
initializeAnalytics(layoutFirst, { gaId: "G-TEST", search: "", storage: layoutStorage });
initializeAnalytics(layoutFirst, { gaId: "G-TEST", search: "", storage: layoutStorage });
commands = queuedCommands(layoutFirst);
assert.deepEqual(commands, [["config", "G-TEST", { send_page_view: false, debug_mode: true }]]);

// --- no measurement ID: complete no-op ---
const disabled: AnalyticsTarget = {};
assert.equal(initializeAnalytics(disabled, { gaId: undefined, search: "", storage: fakeStorage() }), null);
assert.equal(disabled.dataLayer, undefined);

// --- broken storage (privacy mode) must not break initialization ---
const brokenStorage: AnalyticsStorage = {
  getItem: () => { throw new Error("denied"); },
  setItem: () => { throw new Error("denied"); },
  removeItem: () => { throw new Error("denied"); },
};
const resilient: AnalyticsTarget = {};
assert.deepEqual(
  initializeAnalytics(resilient, { gaId: "G-TEST", search: "?analytics_internal=1", storage: brokenStorage }),
  { internal: true, debug: false },
);
assert.equal(queuedCommands(resilient).length, 2);

console.log("Analytics: flags, param stripping, page_view dedupe, dataLayer queue and init order passed.");
