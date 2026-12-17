/**
 * Public proposal share-link base ("Or Copy Public Link").
 *
 * Usually the address is `VITE_PUBLIC_PROPOSAL_BASE_URL`, or the current origin when that is unset.
 * A demo video recorded on a localhost dev server must still show a publishable-looking link, so
 * when demo-recording mode is on AND the page is served from a loopback address, the production
 * origin is displayed instead of `http://localhost:5173/...`.
 *
 * Demo-recording mode is enabled only by the recorder (`scripts/record-demo.ts`), which seeds
 * `DEMO_RECORDING_STORAGE_KEY` in localStorage before the app boots. Ordinary local development
 * never sets it, so the real localhost link is unchanged.
 */
export const DEMO_RECORDING_STORAGE_KEY = 'takeoff_engine_demo_recording';
/** Published site shown in recorded demos in place of the local dev origin. */
export const DEMO_PUBLIC_ORIGIN = 'https://takeoffengine.com';

const LOOPBACK_HOSTNAMES = new Set(['localhost', '127.0.0.1', '0.0.0.0', '::1', '[::1]']);

function withoutTrailingSlash(url: string): string {
  return url.replace(/(?<!\/)\/+$/, '');
}

export interface PublicShareBaseEnvironment {
  /** `window.location.origin` of the page generating the link. */
  origin: string;
  /** `window.location.hostname` of that page. */
  hostname: string;
  /** True while a demo video is being recorded (see `isDemoRecording`). */
  demoRecording: boolean;
  /** `VITE_PUBLIC_PROPOSAL_BASE_URL`, when configured. */
  configuredBaseUrl?: string;
}

/** True when the host is local dev (localhost / loopback) rather than a deployed site. */
export function isLoopbackHostname(hostname: string): boolean {
  return LOOPBACK_HOSTNAMES.has(hostname);
}

/**
 * Pure precedence rule for the share-link base: configured URL → demo-recording override on a
 * loopback origin → the live origin. Exported for tests.
 */
export function resolvePublicShareBase({
  origin,
  hostname,
  demoRecording,
  configuredBaseUrl,
}: PublicShareBaseEnvironment): string {
  const configured = configuredBaseUrl?.trim();
  if (configured) return withoutTrailingSlash(configured);
  if (demoRecording && isLoopbackHostname(hostname)) return DEMO_PUBLIC_ORIGIN;
  return withoutTrailingSlash(origin);
}

/** True when the recorder has flagged this browser session as a demo recording. */
export function isDemoRecording(): boolean {
  try {
    return window.localStorage.getItem(DEMO_RECORDING_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

/** Base URL for `or copy public link`, without a trailing slash. */
export function publicShareBaseUrl(): string {
  return resolvePublicShareBase({
    origin: window.location.origin,
    hostname: window.location.hostname,
    demoRecording: isDemoRecording(),
    configuredBaseUrl: import.meta.env.VITE_PUBLIC_PROPOSAL_BASE_URL,
  });
}
