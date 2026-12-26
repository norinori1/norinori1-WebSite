/**
 * GA4 (gtag.js) helpers.
 *
 * Why a queue stub instead of "wait until window.gtag exists":
 * the gtag.js library is loaded with next/script `afterInteractive`, so on
 * the first render `window.gtag` may not exist yet. The official gtag
 * snippet solves this by creating `window.dataLayer` plus a tiny `gtag()`
 * stub that only pushes its `arguments` onto the queue; once the real
 * library loads it drains the queue in order. We do the same here, and the
 * first caller (page view or any event) also enqueues the `js` + `config`
 * initialization commands *before* its own command, so command order is
 * always js -> config(send_page_view:false) -> page_view/event even when
 * React effects run before the library (and before the inline init script
 * in app/layout.tsx, which checks the same initialized flag and then does
 * nothing). Nothing is dropped just because the library is still loading.
 */

export type GtagCommand =
  | ["js", Date]
  | ["config", string, Record<string, unknown>?]
  | ["event", string, Record<string, unknown>?];

export type Gtag = (...args: GtagCommand) => void;

export interface AnalyticsTarget {
  dataLayer?: unknown[];
  gtag?: Gtag;
  __norinori1AnalyticsInitialized?: boolean;
}

export interface AnalyticsStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface AnalyticsFlags {
  /** Own accesses: sent as traffic_type=internal for the GA4 internal-traffic filter. */
  internal: boolean;
  /** Sent as debug_mode=true so events show up in GA4 DebugView. */
  debug: boolean;
}

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: Gtag;
    __norinori1AnalyticsInitialized?: boolean;
  }
}

export const INTERNAL_STORAGE_KEY = "norinori1.analytics.internal";
export const DEBUG_STORAGE_KEY = "norinori1.analytics.debug";
export const INTERNAL_QUERY_PARAM = "analytics_internal";
export const DEBUG_QUERY_PARAM = "analytics_debug";

const GA_ID = process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID;

/**
 * Resolve internal/debug flags from the query string and persisted storage.
 * `?analytics_internal=1` turns the flag on and persists it, `=0` turns it
 * off and clears storage; without the parameter the stored value wins.
 * Pure: storage side effects are returned as instructions for the caller.
 */
export function resolveAnalyticsFlags(
  search: string,
  stored: { internal: string | null; debug: string | null },
): { flags: AnalyticsFlags; persist: { internal: boolean | null; debug: boolean | null } } {
  const params = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
  const resolve = (param: string, storedValue: string | null) => {
    const raw = params.get(param);
    if (raw === "1" || raw === "true") return { value: true, persist: true as boolean | null };
    if (raw === "0" || raw === "false") return { value: false, persist: false as boolean | null };
    return { value: storedValue === "1", persist: null as boolean | null };
  };
  const internal = resolve(INTERNAL_QUERY_PARAM, stored.internal);
  const debug = resolve(DEBUG_QUERY_PARAM, stored.debug);
  return {
    flags: { internal: internal.value, debug: debug.value },
    persist: { internal: internal.persist, debug: debug.persist },
  };
}

/** Remove our own control parameters so they never pollute page_location. UTM etc. are kept. */
export function stripAnalyticsParams(href: string): string {
  try {
    const url = new URL(href);
    url.searchParams.delete(INTERNAL_QUERY_PARAM);
    url.searchParams.delete(DEBUG_QUERY_PARAM);
    return url.toString();
  } catch {
    return href;
  }
}

export function flagParams(flags: AnalyticsFlags): Record<string, unknown> {
  return {
    ...(flags.internal ? { traffic_type: "internal" } : {}),
    ...(flags.debug ? { debug_mode: true } : {}),
  };
}

export function buildPageViewParams(input: {
  pathname: string;
  href: string;
  title: string;
  flags: AnalyticsFlags;
}): Record<string, unknown> {
  const location = stripAnalyticsParams(input.href);
  let pagePath = input.pathname;
  try {
    const url = new URL(location);
    pagePath = `${url.pathname}${url.search}`;
  } catch {
    // Keep the pathname as given.
  }
  return {
    page_location: location,
    page_path: pagePath,
    page_title: input.title,
    ...flagParams(input.flags),
  };
}

/**
 * One page_view per screen: the same pathname never fires twice in a row
 * (re-renders, StrictMode double effects), navigating away and back does.
 * Query-only changes on the same pathname are not a new screen; the landing
 * query (UTM) is still captured in the first page_view's page_location.
 */
export function createPageViewTracker() {
  let lastPathname: string | null = null;
  return {
    shouldSend(pathname: string): boolean {
      if (lastPathname === pathname) return false;
      lastPathname = pathname;
      return true;
    },
    reset(): void {
      lastPathname = null;
    },
  };
}

export type PageViewTracker = ReturnType<typeof createPageViewTracker>;

/** Create the dataLayer + gtag queue stub if the library has not loaded yet. */
export function ensureGtag(target: AnalyticsTarget): Gtag {
  target.dataLayer = target.dataLayer || [];
  if (typeof target.gtag !== "function") {
    const dataLayer = target.dataLayer;
    target.gtag = function gtag() {
      // Official snippet shape: gtag.js drains `arguments` objects in order.
      // eslint-disable-next-line prefer-rest-params
      dataLayer.push(arguments);
    } as Gtag;
  }
  return target.gtag;
}

function safeStorage(storage: AnalyticsStorage | undefined): AnalyticsStorage | undefined {
  if (!storage) return undefined;
  try {
    const probe = "__norinori1_analytics_probe__";
    storage.setItem(probe, "1");
    storage.removeItem(probe);
    return storage;
  } catch {
    return undefined;
  }
}

const appliedFlagSignatures = new WeakMap<AnalyticsTarget, string>();

function flagSignature(flags: AnalyticsFlags): string {
  return `${flags.internal ? "internal" : ""}|${flags.debug ? "debug" : ""}`;
}

export interface InitializeOptions {
  gaId: string | undefined;
  search: string;
  storage?: AnalyticsStorage;
}

/**
 * Idempotent per page load. Enqueues js + config(send_page_view:false)
 * exactly once, unless app/layout.tsx's inline init already did (same flag).
 * If init already happened but internal/debug was just switched on via the
 * query string, a config update (still send_page_view:false) applies
 * traffic_type/debug_mode to subsequent hits. Returns the resolved flags.
 */
export function initializeAnalytics(
  target: AnalyticsTarget,
  options: InitializeOptions,
): AnalyticsFlags | null {
  if (!options.gaId) return null;
  const storage = safeStorage(options.storage);
  const { flags, persist } = resolveAnalyticsFlags(options.search, {
    internal: storage?.getItem(INTERNAL_STORAGE_KEY) ?? null,
    debug: storage?.getItem(DEBUG_STORAGE_KEY) ?? null,
  });
  const applyPersist = (key: string, value: boolean | null) => {
    if (!storage || value === null) return;
    if (value) storage.setItem(key, "1");
    else storage.removeItem(key);
  };
  applyPersist(INTERNAL_STORAGE_KEY, persist.internal);
  applyPersist(DEBUG_STORAGE_KEY, persist.debug);

  const gtag = ensureGtag(target);
  if (!target.__norinori1AnalyticsInitialized) {
    target.__norinori1AnalyticsInitialized = true;
    gtag("js", new Date());
    gtag("config", options.gaId, { send_page_view: false, ...flagParams(flags) });
    appliedFlagSignatures.set(target, flagSignature(flags));
  } else if (appliedFlagSignatures.get(target) !== flagSignature(flags)) {
    // Init already ran (inline script, or an earlier event) but the flags
    // changed since: apply them once, not on every event.
    appliedFlagSignatures.set(target, flagSignature(flags));
    if (flags.internal || flags.debug) {
      gtag("config", options.gaId, { send_page_view: false, ...flagParams(flags) });
    }
  }
  return flags;
}

function browserTarget(): AnalyticsTarget | null {
  if (typeof window === "undefined") return null;
  return window;
}

function browserStorage(): AnalyticsStorage | undefined {
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
}

function initializeInBrowser(): { target: AnalyticsTarget; flags: AnalyticsFlags } | null {
  const target = browserTarget();
  if (!target || !GA_ID) return null;
  const flags = initializeAnalytics(target, {
    gaId: GA_ID,
    search: window.location.search,
    storage: browserStorage(),
  });
  return flags ? { target, flags } : null;
}

/**
 * Send a GA4 event. Queued via dataLayer when gtag.js has not loaded yet,
 * so early clicks/views are not lost. No-op when no measurement ID is set.
 */
export function trackEvent(eventName: string, params: Record<string, unknown> = {}): void {
  const initialized = initializeInBrowser();
  if (!initialized) return;
  ensureGtag(initialized.target)("event", eventName, {
    ...params,
    ...flagParams(initialized.flags),
  });
}

const pageViewTracker = createPageViewTracker();

/** Send one page_view for the current screen (deduplicated by pathname). */
export function trackPageView(pathname: string): void {
  const initialized = initializeInBrowser();
  if (!initialized) return;
  if (!pageViewTracker.shouldSend(pathname)) return;
  ensureGtag(initialized.target)(
    "event",
    "page_view",
    buildPageViewParams({
      pathname,
      href: window.location.href,
      title: document.title,
      flags: initialized.flags,
    }),
  );
}
