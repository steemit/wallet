// GET /api/isTosAccepted?account=username
// Terms-of-service status of an account, read from Conveyor.
//
// The API is stateless (the session lives in the browser), so the caller
// names the account instead of the server deriving it from a session.
import { NextRequest, NextResponse } from 'next/server';
import { SteemService } from '@/lib/steem/server';
import { rateLimit } from '@/lib/middleware';
import {
  isValidSteemUsernameFormat,
  normalizeSteemUsername,
} from '@/lib/steem/username';

/** The tag Conveyor records when an account accepts the 2018-06-14 terms. */
export const TOS_ACCEPTED_TAG = 'accepted_tos_20180614';

export async function GET(request: NextRequest) {
  try {
    // Rate limiting
    const rateLimitError = await rateLimit(request, 'tos_status', {
      maxRequests: 30,
      windowSeconds: 60,
    });
    if (rateLimitError) return rateLimitError;

    const raw = new URL(request.url).searchParams.get('account');
    const account = raw ? normalizeSteemUsername(raw) : '';

    if (!account) {
      return NextResponse.json(
        { error: 'Missing account parameter' },
        { status: 400 }
      );
    }

    if (!isValidSteemUsernameFormat(account)) {
      return NextResponse.json({ error: 'Invalid account' }, { status: 400 });
    }

    const tags = await SteemService.getTagsForUser(account);

    // Not cached: the status flips once, when the user accepts the terms.
    const response = NextResponse.json({
      accepted: tags.includes(TOS_ACCEPTED_TAG),
    });
    response.headers.set('Cache-Control', 'no-store');
    return response;
  } catch (error) {
    console.error('Error fetching terms-of-service status:', error);
    // Raw error only in server logs (above); clients get a generic message
    // and a non-200 status, so an error can never be mistaken for a verdict.
    return NextResponse.json(
      { error: 'Failed to fetch terms-of-service status' },
      { status: 503 }
    );
  }
}
