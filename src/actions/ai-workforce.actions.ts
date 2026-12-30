'use server';

import { revalidatePath } from 'next/cache';
import { AiWorkforceService } from '@/services/ai-workforce.service';
import { BlogService } from '@/services/blog.service';
import { LinkedInPublisherService } from '@/services/linkedin-publisher.service';
import { BloggerPublisherService } from '@/services/blogger-publisher.service';
import { PinterestPublisherService } from '@/services/pinterest-publisher.service';
import { WordPressPublisherService } from '@/services/wordpress-publisher.service';
import { TumblrPublisherService } from '@/services/tumblr-publisher.service';
import { FacebookPageService } from '@/services/facebook-page.service';
import { GoogleTrendsService } from '@/services/google-trends.service';
import { GoogleTrendsResearchResultDTO, TrendCountryCode } from '@/dtos/google-trends.dto';
import { TravellerPromptsService } from '@/services/traveller-prompts.service';
import {
  TravellerPromptSourceId,
  TravellerPromptsResearchResultDTO,
} from '@/dtos/traveller-prompts.dto';
import {
  AriaMarketFocus,
  AriaSourceMode,
  BlogDraftOutputDTO,
  BlogWriterBriefDTO,
  LinkedInBriefDTO,
  LinkedInPostDraftDTO,
  SaveAiAgentDTO,
  SaveAiAgentKnowledgeDTO,
} from '@/dtos/ai-workforce.dto';

export async function listAiAgentsAction() {
  try {
    const agents = await AiWorkforceService.listAgents();
    return { success: true, agents };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Failed to load AI workforce.', agents: [] };
  }
}

export async function saveAiAgentAction(dto: SaveAiAgentDTO) {
  try {
    const agent = await AiWorkforceService.saveAgent(dto);
    revalidatePath('/admin/ai-workforce');
    return { success: true, agent };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Failed to save virtual employee.' };
  }
}

export async function deleteAiAgentAction(agentId: string) {
  try {
    await AiWorkforceService.deleteAgent(agentId);
    revalidatePath('/admin/ai-workforce');
    return { success: true };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Failed to delete virtual employee.' };
  }
}

export async function getAgentWorkspaceDataAction(agentId: string) {
  try {
    const [knowledge, runs] = await Promise.all([
      AiWorkforceService.listKnowledge(agentId),
      AiWorkforceService.listRuns(agentId),
    ]);
    return { success: true, knowledge, runs };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Failed to load agent workspace.', knowledge: [], runs: [] };
  }
}

export async function saveAgentKnowledgeAction(dto: SaveAiAgentKnowledgeDTO) {
  try {
    const entry = await AiWorkforceService.saveKnowledge(dto);
    return { success: true, entry };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Failed to save knowledge base entry.' };
  }
}

export async function deleteAgentKnowledgeAction(id: string) {
  try {
    await AiWorkforceService.deleteKnowledge(id);
    return { success: true };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Failed to delete knowledge entry.' };
  }
}

export async function runBlogWriterDraftAction(agentId: string, brief: BlogWriterBriefDTO) {
  try {
    const run = await AiWorkforceService.runBlogWriterDraft(agentId, brief);
    return { success: true, run };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Failed to generate blog draft.' };
  }
}

export async function reviseBlogWriterRunAction(runId: string, feedback: string) {
  try {
    const run = await AiWorkforceService.reviseBlogWriterRun(runId, feedback);
    return { success: true, run };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Failed to revise draft.' };
  }
}

export async function saveRunDraftManuallyAction(runId: string, draft: BlogDraftOutputDTO) {
  try {
    const run = await AiWorkforceService.updateRunDraftManually(runId, draft);
    return { success: true, run };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Failed to save draft edits.' };
  }
}

export async function approveAndPublishBlogRunAction(runId: string, editedDraft?: BlogDraftOutputDTO) {
  try {
    const result = await AiWorkforceService.approveAndPublishBlogRun(runId, editedDraft);
    revalidatePath('/blog');
    revalidatePath(`/blog/${result.slug}`);
    revalidatePath('/sitemap.xml');
    revalidatePath('/blog/feed.xml');
    revalidatePath('/blog/rss.xml');
    revalidatePath('/llms-full.txt');
    return { success: true, run: result.run, slug: result.slug };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Failed to publish blog post.' };
  }
}

export async function syndicateBlogRunAction(runId: string) {
  try {
    const result = await AiWorkforceService.syndicatePublishedBlogRun(runId);
    revalidatePath('/admin/ai-workforce');
    revalidatePath('/blog/rss.xml');
    return { success: true, run: result.run, canonicalUrl: result.canonicalUrl };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Failed to syndicate blog post.' };
  }
}

export async function getBloggerConnectionStatusAction() {
  try {
    await AiWorkforceService.assertAdminAccess();
    const status = await BloggerPublisherService.getConnectionStatus();
    return { success: true, status };
  } catch (e: any) {
    return {
      success: false,
      error: e?.message || 'Failed to check Blogger status.',
      status: { connected: false, blogId: null, blogName: null, blogUrl: null, hasGoogleOAuthCreds: false, source: null },
    };
  }
}

export async function disconnectBloggerAction() {
  try {
    await AiWorkforceService.assertAdminAccess();
    await BloggerPublisherService.disconnect();
    revalidatePath('/admin/ai-workforce');
    return { success: true };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Failed to disconnect Blogger.' };
  }
}

export async function getPinterestConnectionStatusAction() {
  try {
    await AiWorkforceService.assertAdminAccess();
    const status = await PinterestPublisherService.getConnectionStatus();
    return { success: true, status };
  } catch (e: any) {
    return {
      success: false,
      error: e?.message || 'Failed to check Pinterest status.',
      status: { connected: false, username: null, boardId: null, boardName: null, hasAppCreds: false, useSandbox: false },
    };
  }
}

export async function listPinterestBoardsAction() {
  try {
    await AiWorkforceService.assertAdminAccess();
    const boards = await PinterestPublisherService.listBoards();
    return { success: true, boards };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Failed to load Pinterest boards.', boards: [] };
  }
}

export async function selectPinterestBoardAction(boardId: string, boardName: string) {
  try {
    await AiWorkforceService.assertAdminAccess();
    await PinterestPublisherService.setSelectedBoard(boardId, boardName);
    revalidatePath('/admin/ai-workforce');
    return { success: true };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Failed to save Pinterest board.' };
  }
}

export async function disconnectPinterestAction() {
  try {
    await AiWorkforceService.assertAdminAccess();
    await PinterestPublisherService.disconnect();
    revalidatePath('/admin/ai-workforce');
    return { success: true };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Failed to disconnect Pinterest.' };
  }
}

export async function getWordPressConnectionStatusAction() {
  try {
    await AiWorkforceService.assertAdminAccess();
    const status = await WordPressPublisherService.getConnectionStatus();
    return { success: true, status };
  } catch (e: any) {
    return {
      success: false,
      error: e?.message || 'Failed to check WordPress connection.',
      status: { connected: false, blogId: null, blogUrl: null, blogName: null, hasAppCreds: false },
    };
  }
}

export async function disconnectWordPressAction() {
  try {
    await AiWorkforceService.assertAdminAccess();
    await WordPressPublisherService.disconnect();
    revalidatePath('/admin/ai-workforce');
    return { success: true };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Failed to disconnect WordPress.' };
  }
}

export async function getTumblrConnectionStatusAction() {
  try {
    await AiWorkforceService.assertAdminAccess();
    const status = await TumblrPublisherService.getConnectionStatus();
    return { success: true, status };
  } catch (e: any) {
    return {
      success: false,
      error: e?.message || 'Failed to check Tumblr connection.',
      status: { connected: false, blogName: null, blogUrl: null, blogTitle: null, hasAppCreds: false },
    };
  }
}

export async function disconnectTumblrAction() {
  try {
    await AiWorkforceService.assertAdminAccess();
    await TumblrPublisherService.disconnect();
    revalidatePath('/admin/ai-workforce');
    return { success: true };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Failed to disconnect Tumblr.' };
  }
}

export async function listFacebookPagePostsAction() {
  try {
    await AiWorkforceService.assertAdminAccess();
    const posts = await FacebookPageService.listRecentPagePosts(15);
    return { success: true, posts };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Failed to load Facebook Page posts.', posts: [] };
  }
}

export async function createBlogFromFacebookPostAction(params: {
  postId: string;
  message: string;
  imageUrl?: string | null;
  permalink?: string | null;
  autoPublish: boolean;
}) {
  try {
    await AiWorkforceService.assertAdminAccess();
    const result = await AiWorkforceService.createBlogFromFacebookPost(params);
    if (result.publishedSlug) {
      revalidatePath('/blog');
      revalidatePath(`/blog/${result.publishedSlug}`);
      revalidatePath('/sitemap.xml');
      revalidatePath('/blog/feed.xml');
      revalidatePath('/llms-full.txt');
    }
    revalidatePath('/admin/ai-workforce');
    return {
      success: true,
      skippedDuplicate: Boolean(result.skippedDuplicate),
      run: result.run || null,
      publishedSlug: result.publishedSlug || null,
      syndicated: Boolean(result.syndicated),
    };
  } catch (e: any) {
    return {
      success: false,
      error: e?.message || 'Failed to convert Facebook post to blog.',
      run: null,
    };
  }
}

export async function rejectAgentRunAction(runId: string) {
  try {
    await AiWorkforceService.rejectRun(runId);
    return { success: true };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Failed to reject run.' };
  }
}

export async function runGeneralAgentTaskAction(agentId: string, title: string, prompt: string) {
  try {
    const run = await AiWorkforceService.runGeneralAgentTask(agentId, title, prompt);
    return { success: true, run };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Failed to run agent task.' };
  }
}

export async function uploadBlogAgentImageAction(formData: FormData) {
  try {
    await AiWorkforceService.assertAdminAccess();
    const file = formData.get('file') as File | null;
    if (!file) return { success: false, error: 'No image file provided.' };
    const { url } = await BlogService.uploadBlogImage(file);
    return { success: true, url };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Failed to upload blog image.' };
  }
}

export async function triggerAutonomousBlogRunAction(
  agentId: string,
  options?: { sourceMode?: AriaSourceMode; targetMarket?: AriaMarketFocus }
) {
  try {
    const caller = await AiWorkforceService.assertAdminAccess();
    const result = await AiWorkforceService.runAutonomousBlogCycle(
      agentId,
      {
        userId: caller.userId,
        name: `${caller.displayName} (Aria Studio Run)`,
      },
      options
    );
    if (result.publishedSlug) {
      revalidatePath('/blog');
      revalidatePath(`/blog/${result.publishedSlug}`);
      revalidatePath('/sitemap.xml');
      revalidatePath('/blog/feed.xml');
      revalidatePath('/llms.txt');
      revalidatePath('/llms-full.txt');
    }
    return {
      success: true,
      run: result.run,
      publishedSlug: result.publishedSlug,
      trendRationale: result.trendRationale,
      sourceUsed: result.sourceUsed,
      marketUsed: result.marketUsed,
    };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Autonomous trend-sensing run failed.' };
  }
}

export async function getLinkedInStatusAction() {
  try {
    await AiWorkforceService.assertAdminAccess();
    return { success: true, status: LinkedInPublisherService.getConnectionStatus() };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Failed to check LinkedIn status.' };
  }
}

export async function runLinkedInDraftAction(agentId: string, brief: LinkedInBriefDTO) {
  try {
    const run = await AiWorkforceService.runLinkedInDraft(agentId, brief);
    return { success: true, run };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Failed to draft LinkedIn post.' };
  }
}

export async function reviseLinkedInRunAction(runId: string, feedback: string) {
  try {
    const run = await AiWorkforceService.reviseLinkedInRun(runId, feedback);
    return { success: true, run };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Failed to revise LinkedIn post.' };
  }
}

export async function publishLinkedInRunAction(runId: string, editedDraft?: LinkedInPostDraftDTO) {
  try {
    const result = await AiWorkforceService.approveAndPublishLinkedInRun(runId, editedDraft);
    return { success: true, run: result.run, postUrn: result.postUrn, channel: result.channel };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Failed to publish to LinkedIn Company Page.' };
  }
}

export async function triggerAutonomousLinkedInRunAction(agentId: string) {
  try {
    const caller = await AiWorkforceService.assertAdminAccess();
    const result = await AiWorkforceService.runAutonomousLinkedInCycle(agentId, {
      userId: caller.userId,
      name: `${caller.displayName} (Manual LinkedIn Auto-Pilot)`,
    });
    return {
      success: true,
      run: result.run,
      publishedUrn: result.publishedUrn,
      publishWarning: result.publishWarning,
    };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Autonomous LinkedIn cycle failed.' };
  }
}

export async function researchGoogleTrendsForAriaAction(countries: TrendCountryCode[]) {
  try {
    const result = await GoogleTrendsService.researchLuxuryAgencyTrends(countries);
    return { success: true, result };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Failed to research Google Trends.' };
  }
}

export async function saveGoogleTrendsToKnowledgeAction(
  agentId: string,
  result: GoogleTrendsResearchResultDTO
) {
  try {
    const saved = await GoogleTrendsService.saveTrendsToAriaKnowledgeBase(agentId, result);
    revalidatePath('/admin/ai-workforce');
    return { success: true, saved };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Failed to save Google Trends to Knowledge Base.' };
  }
}

export async function researchTravellerPromptsForAriaAction(
  countries: TrendCountryCode[],
  sources: TravellerPromptSourceId[]
) {
  try {
    const result = await TravellerPromptsService.researchTravellerPrompts(countries, sources);
    return { success: true, result };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Failed to scan Traveller AI Prompts.' };
  }
}

export async function saveTravellerPromptsToKnowledgeAction(
  agentId: string,
  result: TravellerPromptsResearchResultDTO
) {
  try {
    const saved = await TravellerPromptsService.savePromptsToAriaKnowledgeBase(agentId, result);
    revalidatePath('/admin/ai-workforce');
    return { success: true, saved };
  } catch (e: any) {
    return {
      success: false,
      error: e?.message || 'Failed to save Traveller AI Prompts to Knowledge Base.',
    };
  }
}
