import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { steem } from '@steemit/steem-js';
import { SteemService } from '@/lib/steem/server';

/**
 * The vitest steem-js mock has no `signedCallAsync`, so each test installs
 * its own stub on the shared `steem.api` object and removes it again.
 */
const signedApi = steem.api as unknown as {
  signedCallAsync?: ReturnType<typeof vi.fn>;
};

const ORIGINAL_ENV = process.env;

describe('SteemService.getTagsForUser', () => {
  beforeEach(() => {
    process.env = {
      ...ORIGINAL_ENV,
      CONVEYOR_USERNAME: 'conveyor',
      CONVEYOR_POSTING_WIF: '5Jmock',
    };
    signedApi.signedCallAsync = vi.fn();
  });

  afterEach(() => {
    process.env = ORIGINAL_ENV;
    delete signedApi.signedCallAsync;
  });

  it('calls conveyor.get_tags_for_user with named parameters', async () => {
    signedApi.signedCallAsync!.mockResolvedValue(['accepted_tos_20180614']);
    await expect(SteemService.getTagsForUser('alice')).resolves.toEqual([
      'accepted_tos_20180614',
    ]);
    // Named object, not a positional array: the Go implementation of
    // conveyor answers an array with -32602 Invalid params.
    expect(signedApi.signedCallAsync).toHaveBeenCalledTimes(1);
    expect(signedApi.signedCallAsync).toHaveBeenCalledWith(
      'conveyor.get_tags_for_user',
      { uid: 'alice' },
      'conveyor',
      '5Jmock'
    );
  });

  it('keeps only the string entries of the result', async () => {
    signedApi.signedCallAsync!.mockResolvedValue([
      'accepted_tos_20180614',
      42,
      null,
      'other',
    ]);
    await expect(SteemService.getTagsForUser('alice')).resolves.toEqual([
      'accepted_tos_20180614',
      'other',
    ]);
  });

  it('throws when the result is not an array', async () => {
    signedApi.signedCallAsync!.mockResolvedValue({ tags: [] });
    await expect(SteemService.getTagsForUser('alice')).rejects.toThrow(
      /unexpected result/
    );
  });

  it('propagates an RPC error', async () => {
    signedApi.signedCallAsync!.mockRejectedValue(new Error('Unauthorized'));
    await expect(SteemService.getTagsForUser('alice')).rejects.toThrow(
      'Unauthorized'
    );
  });

  it('throws without calling conveyor when the service account is not configured', async () => {
    delete process.env.CONVEYOR_POSTING_WIF;
    await expect(SteemService.getTagsForUser('alice')).rejects.toThrow(
      /not configured/
    );
    expect(signedApi.signedCallAsync).not.toHaveBeenCalled();
  });
});
