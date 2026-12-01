import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { AiWorkforceService } from '@/services/ai-workforce.service';

export const maxDuration = 60;

export async function GET(req: Request) {
  if (req.headers.get('authorization') !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const summary = await AiWorkforceService.runScheduledAutopilotSweep();

    if (summary.publishedSlugs.length > 0) {
      revalidatePath('/blog');
      for (const slug of summary.publishedSlugs) {
        revalidatePath(`/blog/${slug}`);
      }
      revalidatePath('/sitemap.xml');
      revalidatePath('/blog/feed.xml');
      revalidatePath('/llms-full.txt');
    }

    return NextResponse.json({ success: true, ...summary });
  } catch (error: any) {
    console.error('Cron /api/cron/ai-workforce error:', error);
    return NextResponse.json(
      { success: false, error: error?.message || 'Autonomous sweep failed.' },
      { status: 500 }
    );
  }
}
