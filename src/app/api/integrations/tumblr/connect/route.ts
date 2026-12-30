import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import { createClient } from '@/utils/supabase/server';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.redirect(new URL('/admin/login', req.url));
  }

  const clientId = process.env.TUMBLR_CLIENT_ID?.trim();
  const clientSecret = process.env.TUMBLR_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) {
    return NextResponse.redirect(
      new URL('/admin/ai-workforce?tumblr=error&reason=missing_tumblr_app_env', req.url)
    );
  }

  const origin = req.nextUrl.origin;
  const redirectUri = `${origin}/api/integrations/tumblr/callback`;
  const nonce = crypto.randomBytes(16).toString('hex');
  const ts = Date.now().toString();
  const payload = `${nonce}.${ts}.${user.id}`;
  const sig = crypto.createHmac('sha256', clientSecret).update(payload).digest('hex');
  const state = `${payload}.${sig}`;

  const params = new URLSearchParams({
    client_id: clientId,
    response_type: 'code',
    scope: 'basic write offline_access',
    state,
    redirect_uri: redirectUri,
  });

  const res = NextResponse.redirect(
    `https://www.tumblr.com/oauth2/authorize?${params.toString()}`
  );
  res.cookies.set('tumblr_oauth_state', state, {
    httpOnly: true,
    sameSite: 'lax',
    secure: origin.startsWith('https://'),
    maxAge: 900,
    path: '/',
  });
  return res;
}
