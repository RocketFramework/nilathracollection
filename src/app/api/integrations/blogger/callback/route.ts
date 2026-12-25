import { NextRequest, NextResponse } from 'next/server';
import { google } from 'googleapis';
import { createClient } from '@/utils/supabase/server';
import { BloggerPublisherService } from '@/services/blogger-publisher.service';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const origin = req.nextUrl.origin;
  const fail = (reason: string) =>
    NextResponse.redirect(
      new URL(`/admin/ai-workforce?blogger=error&reason=${encodeURIComponent(reason)}`, origin)
    );

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.redirect(new URL('/admin/login', origin));
  }

  const errorParam = req.nextUrl.searchParams.get('error');
  if (errorParam) return fail(errorParam);

  const code = req.nextUrl.searchParams.get('code');
  const state = req.nextUrl.searchParams.get('state');
  const storedState = req.cookies.get('blogger_oauth_state')?.value;

  if (!code || !state || !storedState || state !== storedState) {
    return fail('invalid_oauth_state');
  }

  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) {
    return fail('missing_google_oauth_env');
  }

  try {
    const redirectUri = `${origin}/api/integrations/blogger/callback`;
    const oauth2Client = new google.auth.OAuth2(clientId, clientSecret, redirectUri);
    const { tokens } = await oauth2Client.getToken(code);

    if (!tokens.refresh_token) {
      return fail('no_refresh_token_returned');
    }

    oauth2Client.setCredentials(tokens);
    const blogger = google.blogger({ version: 'v3', auth: oauth2Client });
    const blogsRes = await blogger.blogs.listByUser({ userId: 'self' });
    const blogs = blogsRes.data.items || [];

    if (blogs.length === 0) {
      return fail('no_blogger_blogs_found_on_account');
    }

    const preferredId = process.env.BLOGGER_BLOG_ID?.trim();
    const chosen = (preferredId && blogs.find((b) => b.id === preferredId)) || blogs[0];
    if (!chosen?.id) {
      return fail('no_valid_blog_id');
    }

    await BloggerPublisherService.saveConnection({
      refreshToken: tokens.refresh_token,
      blogId: chosen.id,
      blogName: chosen.name || 'Blogger',
      blogUrl: chosen.url || null,
    });

    const res = NextResponse.redirect(new URL('/admin/ai-workforce?blogger=connected', origin));
    res.cookies.delete('blogger_oauth_state');
    return res;
  } catch (err: any) {
    console.error('Blogger OAuth callback error:', err);
    return fail(err?.message || 'oauth_exchange_failed');
  }
}
