import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import {
  GET,
  TOS_ACCEPTED_TAG,
} from '@/app/api/isTosAccepted/route';

vi.mock('@/lib/middleware', () => ({
  rateLimit: vi.fn().mockResolvedValue(null),
}));

vi.mock('@/lib/steem/server', () => ({
  SteemService: { getTagsForUser: vi.fn() },
}));

import { rateLimit } from '@/lib/middleware';
import { SteemService } from '@/lib/steem/server';

const getTagsForUser = vi.mocked(SteemService.getTagsForUser);

function request(query = '') {
  return new NextRequest(`http://localhost/api/isTosAccepted${query}`);
}

describe('GET /api/isTosAccepted', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(rateLimit).mockResolvedValue(null);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('is rate limited', async () => {
    const limited = new Response('Too many requests', { status: 429 });
    vi.mocked(rateLimit).mockResolvedValueOnce(limited as never);
    const response = await GET(request('?account=alice'));
    expect(response.status).toBe(429);
    expect(getTagsForUser).not.toHaveBeenCalled();
  });

  it('rejects a request without an account', async () => {
    const response = await GET(request());
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      error: 'Missing account parameter',
    });
    expect(getTagsForUser).not.toHaveBeenCalled();
  });

  it('rejects an account name that is not a valid Steem username', async () => {
    const response = await GET(request('?account=not%20a%20username'));
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: 'Invalid account' });
    expect(getTagsForUser).not.toHaveBeenCalled();
  });

  it('normalizes the account name before asking Conveyor', async () => {
    getTagsForUser.mockResolvedValue([]);
    await GET(request('?account=%40Alice'));
    expect(getTagsForUser).toHaveBeenCalledWith('alice');
  });

  it('reports acceptance when the terms tag is assigned', async () => {
    getTagsForUser.mockResolvedValue(['other', TOS_ACCEPTED_TAG]);
    const response = await GET(request('?account=alice'));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ accepted: true });
  });

  it('reports no acceptance when the terms tag is missing', async () => {
    getTagsForUser.mockResolvedValue(['other']);
    const response = await GET(request('?account=alice'));
    expect(await response.json()).toEqual({ accepted: false });
  });

  it('is never cached: the status flips when the user accepts', async () => {
    getTagsForUser.mockResolvedValue([]);
    const response = await GET(request('?account=alice'));
    expect(response.headers.get('Cache-Control')).toBe('no-store');
  });

  it('answers a Conveyor failure with 503 and a generic message', async () => {
    getTagsForUser.mockRejectedValue(new Error('upstream detail'));
    const response = await GET(request('?account=alice'));
    expect(response.status).toBe(503);
    const body = await response.json();
    expect(body).toEqual({
      error: 'Failed to fetch terms-of-service status',
    });
    // An error body must never read as a verdict.
    expect(body).not.toHaveProperty('accepted');
  });
});
