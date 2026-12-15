'use server';

import { revalidatePath } from 'next/cache';
import { CommunityGrowthService } from '@/services/community-growth.service';
import { YouTubeOutreachService } from '@/services/youtube-outreach.service';
import { BlogService } from '@/services/blog.service';
import { FacebookPageService } from '@/services/facebook-page.service';
import {
  CommunityJoinStatus,
  CommunityMarketRegion,
  CommunityPlatformType,
  CommunityPostStatus,
  GenerateSharePackInputDTO,
  SaveSocialCommunityTargetDTO,
  YouTubeSearchVideoDTO,
} from '@/dtos/community-growth.dto';

export async function getCommunityWorkspaceAction() {
  try {
    const [targets, posts, blogs] = await Promise.all([
      CommunityGrowthService.listTargets(),
      CommunityGrowthService.listPosts(50),
      BlogService.listAdminBlogPosts().catch(() => []),
    ]);
    return { success: true, targets, posts, blogs };
  } catch (e: any) {
    return {
      success: false,
      error: e?.message || 'Failed to load Community Growth workspace.',
      targets: [],
      posts: [],
      blogs: [],
    };
  }
}

export async function listFacebookPostsForCommunityAction() {
  try {
    const posts = await FacebookPageService.listRecentPagePosts(15);
    return { success: true, posts };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Failed to fetch Facebook Page posts.', posts: [] };
  }
}

export async function saveCommunityTargetAction(dto: SaveSocialCommunityTargetDTO) {
  try {
    const target = await CommunityGrowthService.saveTarget(dto);
    revalidatePath('/admin/ai-workforce');
    return { success: true, target };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Failed to save community target.' };
  }
}

export async function updateCommunityJoinStatusAction(id: string, joinStatus: CommunityJoinStatus) {
  try {
    const target = await CommunityGrowthService.updateTargetJoinStatus(id, joinStatus);
    return { success: true, target };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Failed to update status.' };
  }
}

export async function deleteCommunityTargetAction(id: string) {
  try {
    await CommunityGrowthService.deleteTarget(id);
    return { success: true };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Failed to delete community target.' };
  }
}

export async function scoutNewCommunitiesAction(params: {
  marketFocus: string;
  region: CommunityMarketRegion | 'both';
  platformType: CommunityPlatformType | 'both';
}) {
  try {
    const suggestions = await CommunityGrowthService.scoutNewCommunities(params);
    return { success: true, suggestions };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Failed to scout communities.', suggestions: [] };
  }
}

export async function generateCommunitySharePackAction(input: GenerateSharePackInputDTO) {
  try {
    const posts = await CommunityGrowthService.generateSharePack(input);
    return { success: true, posts };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Failed to generate Share Pack.', posts: [] };
  }
}

export async function markCommunityPostSharedAction(postId: string) {
  try {
    await CommunityGrowthService.markPostShared(postId);
    return { success: true };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Failed to mark post as shared.' };
  }
}

export async function updateCommunityPostStatusAction(postId: string, status: CommunityPostStatus) {
  try {
    await CommunityGrowthService.updatePostStatus(postId, status);
    return { success: true };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Failed to update post status.' };
  }
}

export async function recordCommunityPostLeadAction(postId: string) {
  try {
    await CommunityGrowthService.recordLeadOnPost(postId);
    return { success: true };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Failed to record lead.' };
  }
}

export async function deleteCommunityPostAction(postId: string) {
  try {
    await CommunityGrowthService.deletePost(postId);
    return { success: true };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Failed to delete post.' };
  }
}

export async function getYouTubeOutreachWorkspaceAction() {
  try {
    const [comments, config, quota, autoPilot] = await Promise.all([
      YouTubeOutreachService.listComments(50),
      Promise.resolve(YouTubeOutreachService.getConfigStatus()),
      YouTubeOutreachService.getDailyQuotaStatus(),
      YouTubeOutreachService.getAutoPilotStatus(),
    ]);
    return { success: true, comments, config, quota, autoPilot };
  } catch (e: any) {
    return {
      success: false,
      error: e?.message || 'Failed to load YouTube outreach queue.',
      comments: [],
      config: { canSearch: false, canPost: false },
      quota: { postedLast24h: 0, dailyLimit: 8, remainingToday: 8, cooldownMinutesLeft: 0, intervalHours: 3 },
      autoPilot: { enabled: false, lastRunAt: null },
    };
  }
}

export async function toggleYouTubeAutoPilotAction(enabled: boolean) {
  try {
    const res = await YouTubeOutreachService.setAutoPilotEnabled(enabled);
    revalidatePath('/admin/ai-workforce');
    return { success: true, enabled: res.enabled };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Failed to update YouTube Auto-Pilot.' };
  }
}

export async function runYouTubeAutoPilotNowAction() {
  try {
    const result = await YouTubeOutreachService.runAutoPilotSingleCycle({
      skipAuthCheck: false,
      ignoreCooldown: false,
    });
    revalidatePath('/admin/ai-workforce');
    return { success: true, ...result };
  } catch (e: any) {
    return { success: false, error: e?.message || 'YouTube Auto-Pilot run failed.' };
  }
}

export async function searchYouTubeVideosAction(params: {
  query: string;
  publishedWithinDays?: number;
  maxResults?: number;
}) {
  try {
    const videos = await YouTubeOutreachService.searchVideos(params);
    return { success: true, videos };
  } catch (e: any) {
    return { success: false, error: e?.message || 'YouTube search failed.', videos: [] };
  }
}

export async function draftYouTubeCommentAction(video: YouTubeSearchVideoDTO) {
  try {
    const comment = await YouTubeOutreachService.draftCommentForVideo(video);
    return { success: true, comment };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Failed to draft YouTube comment.' };
  }
}

export async function dismissYouTubeVideoAction(video: YouTubeSearchVideoDTO) {
  try {
    await YouTubeOutreachService.dismissVideo(video);
    return { success: true };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Failed to dismiss video.' };
  }
}

export async function saveYouTubeDraftCommentAction(id: string, draftComment: string) {
  try {
    const comment = await YouTubeOutreachService.updateDraftComment(id, draftComment);
    return { success: true, comment };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Failed to save comment draft.' };
  }
}

export async function dismissYouTubeCommentAction(id: string) {
  try {
    await YouTubeOutreachService.dismissComment(id);
    return { success: true };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Failed to dismiss comment.' };
  }
}

export async function approveAndPostYouTubeCommentAction(id: string, editedComment?: string) {
  try {
    const result = await YouTubeOutreachService.approveAndPostComment(id, editedComment);
    return { success: true, comment: result.comment, outcome: result.outcome };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Failed to approve/post YouTube comment.' };
  }
}
