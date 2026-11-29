import * as path from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it, vi } from 'vitest';

vi.mock('electron', () => ({ ipcMain: { handle: vi.fn() } }));

const { assertTrustedSender, isTrustedRendererUrl } = await import('./guard');

const indexFile = path.resolve(
  '/Applications/Dino DB.app/Contents/Resources/app.asar/out/renderer/index.html'
);
const indexUrl = pathToFileURL(indexFile).href;

describe('isTrustedRendererUrl', () => {
  it('accepts the packaged renderer file, with or without a hash or query', () => {
    expect(isTrustedRendererUrl(indexUrl, { indexFile })).toBe(true);
    expect(isTrustedRendererUrl(`${indexUrl}#/tab`, { indexFile })).toBe(true);
    expect(isTrustedRendererUrl(`${indexUrl}?x=1`, { indexFile })).toBe(true);
  });

  it('rejects other files, remote pages and data URLs in production', () => {
    const other = pathToFileURL(path.resolve('/tmp/evil/index.html')).href;
    expect(isTrustedRendererUrl(other, { indexFile })).toBe(false);
    expect(isTrustedRendererUrl('https://example.com/', { indexFile })).toBe(false);
    expect(isTrustedRendererUrl('data:text/html,hi', { indexFile })).toBe(false);
    expect(isTrustedRendererUrl('not a url', { indexFile })).toBe(false);
  });

  it('accepts only the dev server origin in development', () => {
    const trusted = { devUrl: 'http://localhost:5173/', indexFile };
    expect(isTrustedRendererUrl('http://localhost:5173/', trusted)).toBe(true);
    expect(isTrustedRendererUrl('http://localhost:5173/src/main.tsx', trusted)).toBe(true);
    expect(isTrustedRendererUrl('http://localhost:5174/', trusted)).toBe(false);
    expect(isTrustedRendererUrl('http://evil.localhost:5173/', trusted)).toBe(false);
    expect(isTrustedRendererUrl(indexUrl, trusted)).toBe(false);
  });
});

describe('assertTrustedSender', () => {
  it('throws for untrusted or missing frames', () => {
    const trusted = { indexFile };
    const event = (url: string | undefined) =>
      ({ senderFrame: url === undefined ? null : { url } }) as never;
    expect(() => assertTrustedSender(event(indexUrl), trusted)).not.toThrow();
    expect(() => assertTrustedSender(event('https://example.com/'), trusted)).toThrow(
      /untrusted sender/
    );
    expect(() => assertTrustedSender(event(undefined), trusted)).toThrow(/untrusted sender/);
  });
});
