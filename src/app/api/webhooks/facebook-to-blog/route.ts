import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { AiWorkforceService } from '@/services/ai-workforce.service';

export const maxDuration = 60;

/**
 * Make.com Facebook Pages -> Aria Blog Writer Webhook.
 * Triggered by Make.com "Facebook Pages -> Watch Posts" via HTTP Make a request:
 *   POST https://www.nilathra.com/api/webhooks/facebook-to-blog
 *   Header: Authorization: Bearer <CRON_SECRET>
 *   Body JSON: { "postId": "...", "message": "...", "imageUrl": "...", "permalink": "..." }
 */
export async function POST(req: Request) {
  if (!process.env.CRON_SECRET || req.headers.get('authorization') !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = await req.json();
    const postId = String(body.postId || body.id || '').trim();
    const message = String(body.message || body.caption || body.story || '').trim();
    const imageUrl = body.imageUrl || body.full_picture || body.picture || null;
    const permalink = body.permalink || body.permalink_url || null;
    const autoPublish = typeof body.autoPublish === 'boolean' ? body.autoPublish : undefined;

    if (!message && !imageUrl) {
      return NextResponse.json(
        { success: false, error: 'Missing Facebook post message or imageUrl.' },
        { status: 400 }
      );
    }

    const result = await AiWorkforceService.createBlogFromFacebookPost({
      postId,
      message,
      imageUrl,
      permalink,
      autoPublish,
    });

    if (result.publishedSlug) {
      revalidatePath('/blog');
      revalidatePath(`/blog/${result.publishedSlug}`);
      revalidatePath('/sitemap.xml');
      revalidatePath('/blog/feed.xml');
      revalidatePath('/llms-full.txt');
      revalidatePath('/admin/ai-workforce');
    }

    return NextResponse.json({
      success: true,
      skippedDuplicate: Boolean(result.skippedDuplicate),
      publishedSlug: result.publishedSlug || null,
      blogUrl: result.publishedSlug ? `https://www.nilathra.com/blog/${result.publishedSlug}` : null,
      syndicated: Boolean(result.syndicated),
      heroImageUrl: result.heroImageUrl || null,
      runId: result.run?.id || null,
      status: result.run?.status || (result.skippedDuplicate ? 'duplicate_skipped' : null),
    });
  } catch (error: any) {
    console.error('Webhook /api/webhooks/facebook-to-blog error:', error);
    return NextResponse.json(
      { success: false, error: error?.message || 'Failed to create blog from Facebook post.' },
      { status: 500 }
    );
  }
}
