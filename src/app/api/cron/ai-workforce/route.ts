import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { AiWorkforceService } from '@/services/ai-workforce.service';
import { ConciergeSpocService } from '@/services/concierge-spoc.service';
import { YouTubeOutreachService } from '@/services/youtube-outreach.service';
import { createAdminClient } from '@/utils/supabase/admin';

export const maxDuration = 120;

export async function GET(req: Request) {
  if (req.headers.get('authorization') !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const summary = await AiWorkforceService.runScheduledAutopilotSweep();

    // Also run Concierge SPOC inbox triage if enabled (drafts only — always gated by human approval)
    let spocScan: any = null;
    try {
      const db = createAdminClient();
      const { data: spocAgent } = await db
        .from('ai_agents')
        .select('id, is_active, autopilot_enabled')
        .eq('slug', 'concierge-spoc')
        .maybeSingle();

      if (spocAgent?.is_active && spocAgent?.autopilot_enabled) {
        spocScan = await ConciergeSpocService.scanInboxAndDraftReplies({
          maxResults: 10,
          unreadOnly: true,
          skipAuthCheck: true,
        });
      }
    } catch (spocErr: any) {
      console.error('Cron SPOC inbox sweep error:', spocErr);
      spocScan = { error: spocErr?.message || 'SPOC sweep failed' };
    }

    if (summary.publishedSlugs.length > 0) {
      revalidatePath('/blog');
      for (const slug of summary.publishedSlugs) {
        revalidatePath(`/blog/${slug}`);
      }
      revalidatePath('/sitemap.xml');
      revalidatePath('/blog/feed.xml');
      revalidatePath('/blog/rss.xml');
      revalidatePath('/llms.txt');
      revalidatePath('/llms-full.txt');
    }

    let youtubeDrip: any = null;
    try {
      youtubeDrip = await YouTubeOutreachService.processNextQueuedComment();
    } catch (ytErr: any) {
      youtubeDrip = { posted: false, error: ytErr?.message || 'YouTube drip failed' };
    }

    return NextResponse.json({ success: true, ...summary, spocScan, youtubeDrip });
  } catch (error: any) {
    console.error('Cron /api/cron/ai-workforce error:', error);
    return NextResponse.json(
      { success: false, error: error?.message || 'Autonomous sweep failed.' },
      { status: 500 }
    );
  }
}
