import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  DEMO_PUBLIC_ORIGIN,
  DEMO_RECORDING_STORAGE_KEY,
  isDemoRecording,
  isLoopbackHostname,
  resolvePublicShareBase,
} from '@/core/lib/shared/publicShareLink';

const LOCAL = { origin: 'http://localhost:5173', hostname: 'localhost' };

describe('publicShareLink', () => {
  afterEach(() => {
    window.localStorage.clear();
  });

  it('shows the live origin on localhost during normal development', () => {
    expect(resolvePublicShareBase({ ...LOCAL, demoRecording: false })).toBe('http://localhost:5173');
  });

  it('shows the production site instead of localhost while a demo video is being recorded', () => {
    expect(resolvePublicShareBase({ ...LOCAL, demoRecording: true })).toBe(DEMO_PUBLIC_ORIGIN);
  });

  it('treats the loopback hosts as local dev', () => {
    for (const hostname of ['localhost', '127.0.0.1', '0.0.0.0', '::1', '[::1]']) {
      expect(isLoopbackHostname(hostname)).toBe(true);
      expect(
        resolvePublicShareBase({ origin: `http://${hostname}:5173`, hostname, demoRecording: true }),
      ).toBe(DEMO_PUBLIC_ORIGIN);
    }
    expect(isLoopbackHostname('takeoffengine.com')).toBe(false);
  });

  it('keeps a deployed origin when the demo flag is set outside local dev', () => {
    expect(
      resolvePublicShareBase({
        origin: 'https://takeoffengine.com',
        hostname: 'takeoffengine.com',
        demoRecording: true,
      }),
    ).toBe('https://takeoffengine.com');
  });

  it('prefers the configured base URL in every mode and trims its trailing slash', () => {
    expect(
      resolvePublicShareBase({
        ...LOCAL,
        demoRecording: true,
        configuredBaseUrl: 'https://proposals.example.com/',
      }),
    ).toBe('https://proposals.example.com');
    expect(
      resolvePublicShareBase({
        ...LOCAL,
        demoRecording: false,
        configuredBaseUrl: 'https://proposals.example.com',
      }),
    ).toBe('https://proposals.example.com');
  });

  it('reads the demo-recording flag from localStorage', () => {
    expect(isDemoRecording()).toBe(false);
    window.localStorage.setItem(DEMO_RECORDING_STORAGE_KEY, '1');
    expect(isDemoRecording()).toBe(true);
    window.localStorage.setItem(DEMO_RECORDING_STORAGE_KEY, '0');
    expect(isDemoRecording()).toBe(false);
  });

  it('is the same flag the demo recorder seeds before the app boots', () => {
    const recorder = fs.readFileSync(
      path.resolve(process.cwd(), 'scripts/record-demo.ts'),
      'utf8',
    );
    expect(recorder).toContain(`localStorage.setItem('${DEMO_RECORDING_STORAGE_KEY}', '1')`);
  });
});
