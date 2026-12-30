import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import { createClient } from '@/utils/supabase/server';
import { WordPressPublisherService } from '@/services/wordpress-publisher.service';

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
      new URL(`/admin/ai-workforce?wordpress=error&reason=${encodeURIComponent(reason)}`, origin)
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

  const clientId = process.env.WORDPRESS_CLIENT_ID?.trim();
  const clientSecret = process.env.WORDPRESS_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) {
    return fail('missing_wordpress_app_env');
  }

  const code = req.nextUrl.searchParams.get('code');
  const state = req.nextUrl.searchParams.get('state');
  const storedState = req.cookies.get('wordpress_oauth_state')?.value;

  const cookieMatches = Boolean(state && storedState && state === storedState);
  const signedValid = Boolean(state && verifySignedState(state, user.id, clientSecret));

  if (!code || !state || (!cookieMatches && !signedValid)) {
    return fail('invalid_oauth_state');
  }

  try {
    const redirectUri = `${origin}/api/integrations/wordpress/callback`;
    const tokenRes = await fetch('https://public-api.wordpress.com/oauth2/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
        code,
        grant_type: 'authorization_code',
      }).toString(),
    });

    const tokenJson = await tokenRes.json().catch(() => ({}));
    if (!tokenRes.ok || !tokenJson.access_token || !tokenJson.blog_id) {
      return fail(tokenJson?.error_description || tokenJson?.error || `token_exchange_failed_${tokenRes.status}`);
    }

    const accessToken = String(tokenJson.access_token);
    const blogId = String(tokenJson.blog_id);
    let blogUrl: string | null = tokenJson.blog_url ? String(tokenJson.blog_url) : null;
    let blogName: string | null = blogUrl;

    try {
      const siteRes = await fetch(
        `https://public-api.wordpress.com/rest/v1.1/sites/${encodeURIComponent(blogId)}`,
        { headers: { Authorization: `Bearer ${accessToken}` } }
      );
      const siteJson = await siteRes.json().catch(() => ({}));
      if (siteRes.ok) {
        if (siteJson?.name) blogName = String(siteJson.name);
        if (siteJson?.URL) blogUrl = String(siteJson.URL);
      }
    } catch {
      // non-fatal
    }

    await WordPressPublisherService.saveConnection({
      accessToken,
      blogId,
      blogUrl,
      blogName,
    });

    const res = NextResponse.redirect(new URL('/admin/ai-workforce?wordpress=connected', origin));
    res.cookies.delete('wordpress_oauth_state');
    return res;
  } catch (err: any) {
    console.error('WordPress OAuth callback error:', err);
    return fail(err?.message || 'oauth_exchange_failed');
  }
}
