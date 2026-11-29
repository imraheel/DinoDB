import { describe, expect, it } from 'vitest';
import { ToolPathApprovals } from './tool-path-approvals';

describe('ToolPathApprovals', () => {
  it('allows automatic detection and approved paths only', () => {
    const approvals = new ToolPathApprovals();
    expect(approvals.isApproved('')).toBe(true);
    expect(approvals.isApproved('/usr/local/bin/mongosh')).toBe(false);
    approvals.approve('/usr/local/bin/mongosh');
    expect(approvals.isApproved('/usr/local/bin/mongosh')).toBe(true);
    expect(approvals.isApproved('  /usr/local/bin/mongosh  ')).toBe(true);
  });

  it('approves every saved settings path at once', () => {
    const approvals = new ToolPathApprovals();
    approvals.approveAll({
      mongodumpPath: '/a/mongodump',
      mongorestorePath: '',
      mongoshPath: '/b/mongosh'
    });
    expect(approvals.isApproved('/a/mongodump')).toBe(true);
    expect(approvals.isApproved('/b/mongosh')).toBe(true);
  });

  it('rejects unapproved paths in a settings patch and ignores absent keys', () => {
    const approvals = new ToolPathApprovals();
    approvals.approve('/ok/mongosh');
    expect(() => approvals.assertApproved({ theme: 'dark' } as never)).not.toThrow();
    expect(() => approvals.assertApproved({ mongoshPath: '/ok/mongosh' })).not.toThrow();
    expect(() => approvals.assertApproved({ mongoshPath: '' })).not.toThrow();
    expect(() => approvals.assertApproved({ mongoshPath: '/tmp/evil' })).toThrow(
      /Choose the mongosh executable with Browse/
    );
    expect(() => approvals.assertApproved({ mongodumpPath: 'relative/path' })).toThrow();
  });
});
