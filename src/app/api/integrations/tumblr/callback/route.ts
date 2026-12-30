import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import { createClient } from '@/utils/supabase/server';
import { TumblrPublisherService } from '@/services/tumblr-publisher.service';

export const dynamic = 'force-dynamic';

function verifySignedState(state: string, userId: string, secret: string): boolean {
  const parts = state.split('.');
  if (parts.length !== 4) return false;
  const [nonce, tsStr, uid, sig] = parts;
  if (!nonce || !tsStr || !uid || !sig || uid !== userId) return false;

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
      new URL(`/admin/ai-workforce?tumblr=error&reason=${encodeURIComponent(reason)}`, origin)
    );

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.redirect(new URL('/admin/login', origin));
  }

  const errorParam = req.nextUrl.searchParams.get('error');
  if (errorParam) return fail(errorParam);

  const clientId = process.env.TUMBLR_CLIENT_ID?.trim();
  const clientSecret = process.env.TUMBLR_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) {
    return fail('missing_tumblr_app_env');
  }

  const code = req.nextUrl.searchParams.get('code');
  const state = req.nextUrl.searchParams.get('state');
  const storedState = req.cookies.get('tumblr_oauth_state')?.value;

  const cookieMatches = Boolean(state && storedState && state === storedState);
  const signedValid = Boolean(state && verifySignedState(state, user.id, clientSecret));

  if (!code || !state || (!cookieMatches && !signedValid)) {
    return fail('invalid_oauth_state');
  }

  try {
    const redirectUri = `${origin}/api/integrations/tumblr/callback`;
    const tokenRes = await fetch('https://api.tumblr.com/v2/oauth2/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
      }).toString(),
    });

    const tokenJson = await tokenRes.json().catch(() => ({}));
    if (!tokenRes.ok || !tokenJson.access_token) {
      return fail(tokenJson?.error_description || tokenJson?.error || `token_exchange_failed_${tokenRes.status}`);
    }

    const accessToken = String(tokenJson.access_token);
    const refreshToken = tokenJson.refresh_token ? String(tokenJson.refresh_token) : null;
    const expiresInSeconds = Number(tokenJson.expires_in) || null;

    // Fetch primary Tumblr blog info
    const userRes = await fetch('https://api.tumblr.com/v2/user/info', {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    const userJson = await userRes.json().catch(() => ({}));
    const blogs: any[] = Array.isArray(userJson?.response?.user?.blogs)
      ? userJson.response.user.blogs
      : [];
    const primaryBlog = blogs.find((b) => b?.primary) || blogs[0] || null;

    if (!primaryBlog?.name) {
      return fail('no_tumblr_blog_found');
    }

    await TumblrPublisherService.saveConnection({
      accessToken,
      refreshToken,
      expiresInSeconds,
      blogName: String(primaryBlog.name),
      blogUrl: primaryBlog.url ? String(primaryBlog.url) : `https://${primaryBlog.name}.tumblr.com`,
      blogTitle: primaryBlog.title ? String(primaryBlog.title) : String(primaryBlog.name),
    });

    const res = NextResponse.redirect(new URL('/admin/ai-workforce?tumblr=connected', origin));
    res.cookies.delete('tumblr_oauth_state');
    return res;
  } catch (err: any) {
    console.error('Tumblr OAuth callback error:', err);
    return fail(err?.message || 'oauth_exchange_failed');
  }
}
