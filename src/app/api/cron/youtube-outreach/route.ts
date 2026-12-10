import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { YouTubeOutreachService } from '@/services/youtube-outreach.service';

export const maxDuration = 60;

async function handleYouTubeDrip(req: Request) {
  if (!process.env.CRON_SECRET || req.headers.get('authorization') !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const result = await YouTubeOutreachService.processNextQueuedComment();
    if (result.posted) {
      revalidatePath('/admin/ai-workforce');
    }
    return NextResponse.json({ success: true, ...result });
  } catch (error: any) {
    console.error('Cron /api/cron/youtube-outreach error:', error);
    return NextResponse.json(
      { success: false, error: error?.message || 'YouTube drip cron failed.' },
      { status: 500 }
    );
  }
}

export async function GET(req: Request) {
  return handleYouTubeDrip(req);
}

export async function POST(req: Request) {
  return handleYouTubeDrip(req);
}
