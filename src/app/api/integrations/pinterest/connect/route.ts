import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import { createClient } from '@/utils/supabase/server';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.redirect(new URL('/admin/login', req.url));
  }

  const appId = process.env.PINTEREST_APP_ID?.trim();
  const appSecret = process.env.PINTEREST_APP_SECRET?.trim();
  if (!appId || !appSecret) {
    return NextResponse.redirect(
      new URL('/admin/ai-workforce?pinterest=error&reason=missing_pinterest_app_env', req.url)
    );
  }

  const origin = req.nextUrl.origin;
  const redirectUri = `${origin}/api/integrations/pinterest/callback`;
  const state = crypto.randomBytes(24).toString('hex');

  const params = new URLSearchParams({
    client_id: appId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: 'boards:read,pins:read,pins:write,user_accounts:read',
    state,
  });

  const res = NextResponse.redirect(`https://www.pinterest.com/oauth/?${params.toString()}`);
  res.cookies.set('pinterest_oauth_state', state, {
    httpOnly: true,
    sameSite: 'lax',
    secure: origin.startsWith('https://'),
    maxAge: 600,
    path: '/',
  });
  return res;
}
