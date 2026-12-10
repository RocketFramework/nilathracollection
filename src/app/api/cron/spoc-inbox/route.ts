import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { ConciergeSpocService } from '@/services/concierge-spoc.service';
import { YouTubeOutreachService } from '@/services/youtube-outreach.service';
import { createAdminClient } from '@/utils/supabase/admin';

export const maxDuration = 60;

async function handleSpocInboxSweep(req: Request) {
  if (!process.env.CRON_SECRET || req.headers.get('authorization') !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const url = new URL(req.url);
    const force = url.searchParams.get('force') === '1';
    const unreadOnly = url.searchParams.get('unreadOnly') !== '0';

    const db = createAdminClient();
    const { data: spocAgent } = await db
      .from('ai_agents')
      .select('id, is_active, autopilot_enabled')
      .eq('slug', 'concierge-spoc')
      .maybeSingle();

    if (!spocAgent) {
      return NextResponse.json(
        { success: false, error: 'Concierge SPOC agent not seeded yet.' },
        { status: 404 }
      );
    }

    if (!force && (!spocAgent.is_active || !spocAgent.autopilot_enabled)) {
      return NextResponse.json({
        success: true,
        skipped: true,
        reason: 'Background Triage is disabled on Rohan (concierge-spoc). Enable it in Role, Authority & Budget.',
      });
    }

    const result = await ConciergeSpocService.scanInboxAndDraftReplies({
      maxResults: 10,
      unreadOnly,
      skipAuthCheck: true,
    });

    await db
      .from('ai_agents')
      .update({ autopilot_last_run_at: new Date().toISOString() })
      .eq('id', spocAgent.id);

    if (result.newlyDraftedCount > 0) {
      revalidatePath('/admin/ai-workforce');
    }

    // Also safely drip-post at most 1 queued YouTube outreach comment (respecting 8/24h & 5-min gap)
    let youtubeDrip: any = null;
    try {
      youtubeDrip = await YouTubeOutreachService.processNextQueuedComment();
      if (youtubeDrip?.posted) {
        revalidatePath('/admin/ai-workforce');
      }
    } catch (ytErr: any) {
      console.error('Cron YouTube drip error:', ytErr);
      youtubeDrip = { posted: false, error: ytErr?.message || 'YouTube drip failed' };
    }

    return NextResponse.json({
      success: true,
      scannedCount: result.scannedCount,
      newlyDraftedCount: result.newlyDraftedCount,
      ignoredNoiseCount: result.ignoredNoiseCount,
      skippedAlreadyProcessedCount: result.skippedAlreadyProcessedCount,
      errors: result.errors,
      youtubeDrip,
    });
  } catch (error: any) {
    console.error('Cron /api/cron/spoc-inbox error:', error);
    return NextResponse.json(
      { success: false, error: error?.message || 'SPOC inbox sweep failed.' },
      { status: 500 }
    );
  }
}

export async function GET(req: Request) {
  return handleSpocInboxSweep(req);
}

export async function POST(req: Request) {
  return handleSpocInboxSweep(req);
}
