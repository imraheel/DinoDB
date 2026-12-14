import { describe, expect, it } from 'vitest';
import { compareVersions } from './version';

const sign = (n: number | null) => (n === null ? null : Math.sign(n));

describe('compareVersions', () => {
  it('orders release versions', () => {
    expect(sign(compareVersions('1.0.0', '1.0.0'))).toBe(0);
    expect(sign(compareVersions('1.0.1', '1.0.0'))).toBe(1);
    expect(sign(compareVersions('1.2.0', '1.10.0'))).toBe(-1);
    expect(sign(compareVersions('v2.0.0', '1.9.9'))).toBe(1);
  });

  it('puts pre-releases before their release', () => {
    expect(sign(compareVersions('1.0.0-beta.1', '1.0.0'))).toBe(-1);
    expect(sign(compareVersions('1.0.0', '0.2.0-beta.1'))).toBe(1);
    expect(sign(compareVersions('1.0.0-beta.2', '1.0.0-beta.10'))).toBe(-1);
    expect(sign(compareVersions('1.0.0-alpha', '1.0.0-beta'))).toBe(-1);
    expect(sign(compareVersions('1.0.0-rc.1', '1.0.0-rc.1.1'))).toBe(-1);
  });

  it('returns null for invalid versions', () => {
    expect(compareVersions('latest', '1.0.0')).toBeNull();
    expect(compareVersions('1.0', '1.0.0')).toBeNull();
  });
});
