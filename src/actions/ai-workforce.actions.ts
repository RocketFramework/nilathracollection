'use server';

import { revalidatePath } from 'next/cache';
import { AiWorkforceService } from '@/services/ai-workforce.service';
import { BlogService } from '@/services/blog.service';
import {
  BlogDraftOutputDTO,
  BlogWriterBriefDTO,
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
    revalidatePath('/llms-full.txt');
    return { success: true, run: result.run, slug: result.slug };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Failed to publish blog post.' };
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

export async function triggerAutonomousBlogRunAction(agentId: string) {
  try {
    const caller = await AiWorkforceService.assertAdminAccess();
    const result = await AiWorkforceService.runAutonomousBlogCycle(agentId, {
      userId: caller.userId,
      name: `${caller.displayName} (Manual Auto-Pilot Run)`,
    });
    if (result.publishedSlug) {
      revalidatePath('/blog');
      revalidatePath(`/blog/${result.publishedSlug}`);
      revalidatePath('/sitemap.xml');
      revalidatePath('/blog/feed.xml');
      revalidatePath('/llms-full.txt');
    }
    return {
      success: true,
      run: result.run,
      publishedSlug: result.publishedSlug,
      trendRationale: result.trendRationale,
    };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Autonomous trend-sensing run failed.' };
  }
}
