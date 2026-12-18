import { beforeEach, describe, expect, it } from 'vitest';
import { app } from '../src/index';
import { Code } from '@freeidx/shared';
import { l0Clear } from '../src/core/cache';
import { fakeD1Sql, fakeKv } from './helpers/fake-d1';
import { membershipTransition } from '../src/modules/community/membership';

describe('voluntary per-community admission', () => {
  it('invited user, not administrator, must accept', () => {
    expect(membershipTransition('member', 'accept')).toEqual({ from: 'invited', to: 'active' });
    expect(membershipTransition('administrator', 'accept')).toBeUndefined();
  });
  it('requested membership requires administrator approval', () => {
    expect(membershipTransition('administrator', 'approve')).toEqual({ from: 'requested', to: 'active' });
    expect(membershipTransition('member', 'approve')).toBeUndefined();
  });
  it('allows decline, withdrawal and removal without activation', () => {
    expect(membershipTransition('member', 'decline')).toEqual({ from: 'invited', to: 'declined' });
    expect(membershipTransition('member', 'cancel')).toEqual({ from: 'requested', to: 'withdrawn' });
    expect(membershipTransition('member', 'leave')).toEqual({ from: 'active', to: 'withdrawn' });
    expect(membershipTransition('administrator', 'remove')).toEqual({ from: 'active', to: 'revoked' });
  });
});

describe('membership pilot route authorization', () => {
  beforeEach(() => l0Clear());
  function env(enabled: boolean) {
    const fake = fakeD1Sql([
      { test: /FROM bbs_kv/, first: { v: JSON.stringify({ runlevel: 5, lang: 'en-us' }) } },
      { test: /bbs_cache/, first: null },
    ]);
    return { DB: fake.db, CACHE: fakeKv(), FILES: {}, SITE_URL: 'http://localhost', ...(enabled ? { COMMUNITY_MEMBERSHIP_PILOT: '1' } : {}) };
  }
  it('has no membership directory when the pilot is disabled', async () => {
    const res = await app.request('/api/my/community-memberships', {}, env(false) as never);
    expect(await res.json()).toMatchObject({ code: Code.OK, data: { enabled: false, list: [] } });
  });
  it('does not disclose enrollment communities to guests when the pilot is enabled', async () => {
    const res = await app.request('/api/my/community-memberships', {}, env(true) as never);
    expect(await res.json()).toMatchObject({ code: Code.NO_PERMISSION });
  });
  it('does not let visitors administer requests', async () => {
    const res = await app.request('/api/admin/forums/9/memberships', {}, env(true) as never);
    expect(await res.json()).toMatchObject({ code: Code.NO_PERMISSION });
  });
});
