import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import { createClient } from '@/utils/supabase/server';
import { PinterestPublisherService } from '@/services/pinterest-publisher.service';

export const dynamic = 'force-dynamic';

function verifySignedState(state: string, userId: string, secret: string): boolean {
  const parts = state.split('.');
  if (parts.length !== 4) return false;
  const [nonce, tsStr, uid, sig] = parts;
  if (!nonce || !tsStr || !uid || !sig) return false;
  if (uid !== userId) return false;

  const ts = Number(tsStr);
  if (Number.isNaN(ts)) return false;
  const ageMs = Date.now() - ts;
  if (ageMs < -60_000 || ageMs > 15 * 60 * 1000) return false;

  const expectedSig = crypto
    .createHmac('sha256', secret)
    .update(`${nonce}.${tsStr}.${uid}`)
    .digest('hex');

  const sigBuf = Buffer.from(sig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(sigBuf, expectedBuf);
}

export async function GET(req: NextRequest) {
  const origin = req.nextUrl.origin;
  const fail = (reason: string) =>
    NextResponse.redirect(
      new URL(`/admin/ai-workforce?pinterest=error&reason=${encodeURIComponent(reason)}`, origin)
    );

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.redirect(new URL('/admin/login', origin));
  }

  const errorParam = req.nextUrl.searchParams.get('error');
  if (errorParam) return fail(errorParam);

  const appId = process.env.PINTEREST_APP_ID?.trim();
  const appSecret = process.env.PINTEREST_APP_SECRET?.trim();
  if (!appId || !appSecret) {
    return fail('missing_pinterest_app_env');
  }

  const code = req.nextUrl.searchParams.get('code');
  const state = req.nextUrl.searchParams.get('state');
  const storedState = req.cookies.get('pinterest_oauth_state')?.value;

  const cookieMatches = Boolean(state && storedState && state === storedState);
  const signedValid = Boolean(state && verifySignedState(state, user.id, appSecret));

  if (!code || !state || (!cookieMatches && !signedValid)) {
    return fail('invalid_oauth_state');
  }

  try {
    const redirectUri = `${origin}/api/integrations/pinterest/callback`;
    const apiBase = PinterestPublisherService.getApiBase();
    const basicAuth = `Basic ${Buffer.from(`${appId}:${appSecret}`).toString('base64')}`;

    const tokenRes = await fetch(`${apiBase}/oauth/token`, {
      method: 'POST',
      headers: {
        Authorization: basicAuth,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code,
        redirect_uri: redirectUri,
      }).toString(),
    });

    const tokenJson = await tokenRes.json().catch(() => ({}));
    if (!tokenRes.ok || !tokenJson.access_token) {
      return fail(tokenJson?.message || `token_exchange_failed_${tokenRes.status}`);
    }

    const accessToken = String(tokenJson.access_token);
    const refreshToken = tokenJson.refresh_token ? String(tokenJson.refresh_token) : null;
    const expiresInSeconds = Number(tokenJson.expires_in) || null;

    // Fetch username and available boards
    const [userRes, boardsRes] = await Promise.all([
      fetch(`${apiBase}/user_account`, { headers: { Authorization: `Bearer ${accessToken}` } }),
      fetch(`${apiBase}/boards?page_size=50`, { headers: { Authorization: `Bearer ${accessToken}` } }),
    ]);

    const userJson = await userRes.json().catch(() => ({}));
    const boardsJson = await boardsRes.json().catch(() => ({}));
    const boards: Array<{ id: string; name: string }> = (boardsJson.items || []).map((b: any) => ({
      id: String(b.id),
      name: String(b.name || 'Untitled Board'),
    }));

    // Pinterest Sandbox starts completely empty (0 boards). Auto-create a default Nilathra board if none exist.
    if (boards.length === 0) {
      const createBoardRes = await fetch(`${apiBase}/boards`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          name: 'Nilathra Collection — Sri Lanka Luxury Travel',
          description: 'Curated luxury travel guides, heritage stays, and wildlife experiences in Sri Lanka by Nilathra Collection.',
          privacy: 'PUBLIC',
        }),
      });
      const createdBoard = await createBoardRes.json().catch(() => ({}));
      if (createBoardRes.ok && createdBoard?.id) {
        boards.push({
          id: String(createdBoard.id),
          name: String(createdBoard.name || 'Nilathra Collection — Sri Lanka Luxury Travel'),
        });
      }
    }

    const preferredBoardId = process.env.PINTEREST_BOARD_ID?.trim();
    const chosenBoard = (preferredBoardId && boards.find((b) => b.id === preferredBoardId)) || boards[0] || null;

    await PinterestPublisherService.saveConnection({
      accessToken,
      refreshToken,
      expiresInSeconds,
      username: userJson?.username || null,
      boardId: chosenBoard?.id || null,
      boardName: chosenBoard?.name || null,
    });

    const res = NextResponse.redirect(new URL('/admin/ai-workforce?pinterest=connected', origin));
    res.cookies.delete('pinterest_oauth_state');
    return res;
  } catch (err: any) {
    console.error('Pinterest OAuth callback error:', err);
    return fail(err?.message || 'oauth_exchange_failed');
  }
}
