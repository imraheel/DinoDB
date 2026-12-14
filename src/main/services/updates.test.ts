import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  RELEASES_URL,
  UpdateService,
  checkLatestRelease,
  isReleasePageUrl,
  type FetchLike
} from './updates';

function respond(body: unknown, status = 200): FetchLike {
  return vi.fn(async () => ({ ok: status >= 200 && status < 300, status, json: async () => body }));
}

const release = (tag: string, extra: Record<string, unknown> = {}) => ({
  tag_name: tag,
  html_url: `${RELEASES_URL}/tag/${tag}`,
  published_at: '2027-01-01T00:00:00Z',
  draft: false,
  prerelease: false,
  ...extra
});

describe('checkLatestRelease', () => {
  it('reports a newer release', async () => {
    const result = await checkLatestRelease(respond(release('v1.1.0')), '1.0.0');
    expect(result).toEqual({
      status: 'available',
      update: {
        version: '1.1.0',
        currentVersion: '1.0.0',
        url: `${RELEASES_URL}/tag/v1.1.0`,
        publishedAt: '2027-01-01T00:00:00Z'
      }
    });
  });

  it('reports up to date for the same or an older release', async () => {
    expect(await checkLatestRelease(respond(release('v1.0.0')), '1.0.0')).toEqual({
      status: 'current',
      latestVersion: '1.0.0'
    });
    expect((await checkLatestRelease(respond(release('v0.9.0')), '1.0.0')).status).toBe('current');
  });

  it('treats "no stable release yet" (404) as up to date', async () => {
    expect(await checkLatestRelease(respond({ message: 'Not Found' }, 404), '1.0.0')).toEqual({
      status: 'current',
      latestVersion: '1.0.0'
    });
  });

  it('offers the stable release to pre-release users', async () => {
    const result = await checkLatestRelease(respond(release('v1.0.0')), '1.0.0-beta.1');
    expect(result.status).toBe('available');
  });

  it('never links outside DinoDB releases', async () => {
    const result = await checkLatestRelease(
      respond(release('v1.2.0', { html_url: 'https://evil.example.com/download' })),
      '1.0.0'
    );
    expect(result.status === 'available' && result.update.url).toBe(`${RELEASES_URL}/tag/v1.2.0`);
  });

  it('turns HTTP, parse and network failures into errors', async () => {
    expect(await checkLatestRelease(respond({}, 403), '1.0.0')).toEqual({
      status: 'error',
      error: 'GitHub responded with HTTP 403'
    });
    expect((await checkLatestRelease(respond({ tag_name: 'nightly' }), '1.0.0')).status).toBe(
      'error'
    );
    expect(
      (await checkLatestRelease(respond(release('v2.0.0', { prerelease: true })), '1.0.0')).status
    ).toBe('error');
    const offline: FetchLike = async () => {
      throw new Error('getaddrinfo ENOTFOUND api.github.com');
    };
    expect(await checkLatestRelease(offline, '1.0.0')).toEqual({
      status: 'error',
      error: 'getaddrinfo ENOTFOUND api.github.com'
    });
  });
});

describe('isReleasePageUrl', () => {
  it('accepts only DinoDB release pages', () => {
    expect(isReleasePageUrl(RELEASES_URL)).toBe(true);
    expect(isReleasePageUrl(`${RELEASES_URL}/tag/v1.0.0`)).toBe(true);
    expect(isReleasePageUrl(`${RELEASES_URL}.evil.com/x`)).toBe(false);
    expect(isReleasePageUrl('https://github.com/someone/else/releases')).toBe(false);
  });
});

describe('UpdateService', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('notifies once per new version and remembers it', async () => {
    const onUpdateAvailable = vi.fn();
    const service = new UpdateService({
      currentVersion: '1.0.0',
      fetch: respond(release('v1.0.1')),
      isEnabled: () => true,
      onUpdateAvailable
    });
    await service.check();
    await service.check();
    expect(onUpdateAvailable).toHaveBeenCalledTimes(1);
    expect(service.latest()?.version).toBe('1.0.1');
  });

  it('shares one request between concurrent checks', async () => {
    const fetch = respond(release('v1.0.0'));
    const service = new UpdateService({
      currentVersion: '1.0.0',
      fetch,
      isEnabled: () => true,
      onUpdateAvailable: () => {}
    });
    await Promise.all([service.check(), service.check()]);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('runs automatic checks only when enabled', async () => {
    vi.useFakeTimers();
    const fetch = respond(release('v1.0.0'));
    let enabled = false;
    const service = new UpdateService({
      currentVersion: '1.0.0',
      fetch,
      isEnabled: () => enabled,
      onUpdateAvailable: () => {}
    });
    service.start();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(fetch).not.toHaveBeenCalled();
    enabled = true;
    await vi.advanceTimersByTimeAsync(24 * 60 * 60 * 1000);
    expect(fetch).toHaveBeenCalledTimes(1);
    service.stop();
  });
});
