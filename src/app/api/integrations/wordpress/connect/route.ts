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

  const clientId = process.env.WORDPRESS_CLIENT_ID?.trim();
  const clientSecret = process.env.WORDPRESS_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) {
    return NextResponse.redirect(
      new URL('/admin/ai-workforce?wordpress=error&reason=missing_wordpress_app_env', req.url)
    );
  }

  const origin = req.nextUrl.origin;
  const redirectUri = `${origin}/api/integrations/wordpress/callback`;
  const nonce = crypto.randomBytes(16).toString('hex');
  const ts = Date.now().toString();
  const payload = `${nonce}.${ts}.${user.id}`;
  const sig = crypto.createHmac('sha256', clientSecret).update(payload).digest('hex');
  const state = `${payload}.${sig}`;

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    state,
  });

  const res = NextResponse.redirect(
    `https://public-api.wordpress.com/oauth2/authorize?${params.toString()}`
  );
  res.cookies.set('wordpress_oauth_state', state, {
    httpOnly: true,
    sameSite: 'lax',
    secure: origin.startsWith('https://'),
    maxAge: 900,
    path: '/',
  });
  return res;
}
