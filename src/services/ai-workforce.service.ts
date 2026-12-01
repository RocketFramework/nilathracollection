import { GoogleGenerativeAI } from '@google/generative-ai';
import OpenAI from 'openai';
import { createClient } from '@/utils/supabase/server';
import { createAdminClient } from '@/utils/supabase/admin';
import { UserService } from '@/services/user.service';
import { BlogService } from '@/services/blog.service';
import {
  AI_MODEL_OPTIONS,
  AiAgentAuthorityLevel,
  AiModelProvider,
} from '@/types/ai-workforce.type';
import {
  AiAgentDTO,
  AiAgentKnowledgeDTO,
  AiAgentRunDTO,
  AiAgentRunMessageDTO,
  BlogDraftOutputDTO,
  BlogWriterBriefDTO,
  SaveAiAgentDTO,
  SaveAiAgentKnowledgeDTO,
} from '@/dtos/ai-workforce.dto';

function estimateCostUsd(modelName: string, promptTokens: number, completionTokens: number): number {
  const spec = AI_MODEL_OPTIONS.find((m) => m.model === modelName) || AI_MODEL_OPTIONS[0];
  const inputCost = (promptTokens / 1_000_000) * spec.inputPer1M;
  const outputCost = (completionTokens / 1_000_000) * spec.outputPer1M;
  return Number((inputCost + outputCost).toFixed(6));
}

function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 90);
}

function extractJsonObject(raw: string): any {
  const trimmed = raw.trim();
  // Strip optional markdown code fences
  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenceMatch ? fenceMatch[1].trim() : trimmed;
  try {
    return JSON.parse(candidate);
  } catch {
    const start = candidate.indexOf('{');
    const end = candidate.lastIndexOf('}');
    if (start !== -1 && end > start) {
      return JSON.parse(candidate.slice(start, end + 1));
    }
    throw new Error('Agent response did not contain valid JSON. Please try again.');
  }
}

export class AiWorkforceService {
  static async assertAdminAccess(): Promise<{ userId: string; displayName: string }> {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      throw new Error('Unauthorized: Please sign in.');
    }
    const roles = await UserService.resolveUserRoles(user.id);
    if (!roles.includes('admin')) {
      throw new Error('Forbidden: AI Workforce is restricted to Admin users.');
    }
    const profile = await UserService.getCurrentUserProfile().catch(() => null);
    const fullName = [profile?.first_name, profile?.last_name].filter(Boolean).join(' ').trim();
    return { userId: user.id, displayName: fullName || user.email || 'Admin' };
  }

  private static async callLlm(params: {
    provider: AiModelProvider;
    modelName: string;
    systemPrompt: string;
    userPrompt: string;
    expectJson?: boolean;
  }): Promise<{ text: string; promptTokens: number; completionTokens: number }> {
    const { provider, modelName, systemPrompt, userPrompt, expectJson } = params;

    if (provider === 'openai') {
      const apiKey = process.env.OPENAI_API_KEY || process.env.NEXT_PUBLIC_OPENAI_API_KEY;
      if (!apiKey) {
        throw new Error('OpenAI API key is not configured (set OPENAI_API_KEY in environment).');
      }
      const openai = new OpenAI({ apiKey });
      const completion = await openai.chat.completions.create({
        model: modelName || 'gpt-4o',
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
        ...(expectJson ? { response_format: { type: 'json_object' } } : {}),
      });
      const text = completion.choices[0]?.message?.content || '';
      return {
        text,
        promptTokens: completion.usage?.prompt_tokens || 0,
        completionTokens: completion.usage?.completion_tokens || 0,
      };
    }

    // Default: Gemini
    const apiKey = process.env.GEMINI_API_KEY || process.env.NEXT_PUBLIC_GEMINI_API_KEY;
    if (!apiKey) {
      throw new Error('Gemini API key is not configured (set GEMINI_API_KEY in environment).');
    }
    const genAI = new GoogleGenerativeAI(apiKey);
    const model = genAI.getGenerativeModel({
      model: modelName || 'gemini-2.5-flash',
      systemInstruction: systemPrompt,
      ...(expectJson
        ? { generationConfig: { responseMimeType: 'application/json' } }
        : {}),
    });

    const result = await model.generateContent(userPrompt);
    const response = result.response;
    const text = response.text();
    const usage = response.usageMetadata;
    return {
      text,
      promptTokens: usage?.promptTokenCount || 0,
      completionTokens: usage?.candidatesTokenCount || 0,
    };
  }

  // ==================== AGENT REGISTRY ====================

  static async listAgents(): Promise<AiAgentDTO[]> {
    await this.assertAdminAccess();
    const db = createAdminClient();

    const startOfMonth = new Date();
    startOfMonth.setUTCDate(1);
    startOfMonth.setUTCHours(0, 0, 0, 0);

    const [agentsRes, kbRes, runsRes] = await Promise.all([
      db.from('ai_agents').select('*').order('created_at', { ascending: true }),
      db.from('ai_agent_knowledge').select('id, agent_id, is_active'),
      db
        .from('ai_agent_runs')
        .select('id, agent_id, estimated_cost_usd, created_at')
        .gte('created_at', startOfMonth.toISOString()),
    ]);

    if (agentsRes.error) {
      if (agentsRes.error.code === '42P01') {
        throw new Error(
          'AI Workforce tables do not exist yet. Please run data/migrations/create_ai_workforce_and_blog_posts.sql in Supabase SQL Editor.'
        );
      }
      throw new Error(agentsRes.error.message);
    }

    const kbRows = kbRes.data || [];
    const runRows = runsRes.data || [];
    const globalKbCount = kbRows.filter((k: any) => k.agent_id === null && k.is_active).length;

    return (agentsRes.data || []).map((a: any): AiAgentDTO => {
      const agentKbCount = kbRows.filter((k: any) => k.agent_id === a.id && k.is_active).length;
      const agentRuns = runRows.filter((r: any) => r.agent_id === a.id);
      const monthlySpend = agentRuns.reduce((sum: number, r: any) => sum + Number(r.estimated_cost_usd || 0), 0);

      return {
        id: a.id,
        slug: a.slug,
        name: a.name,
        job_title: a.job_title,
        department: a.department,
        description: a.description ?? null,
        persona_prompt: a.persona_prompt,
        responsibilities: Array.isArray(a.responsibilities) ? a.responsibilities : [],
        authority_level: a.authority_level as AiAgentAuthorityLevel,
        allowed_tools: Array.isArray(a.allowed_tools) ? a.allowed_tools : [],
        model_provider: a.model_provider as AiModelProvider,
        model_name: a.model_name,
        monthly_budget_usd: Number(a.monthly_budget_usd || 0),
        is_active: a.is_active !== false,
        created_at: a.created_at,
        updated_at: a.updated_at,
        knowledge_count: agentKbCount + globalKbCount,
        monthly_runs_count: agentRuns.length,
        monthly_spend_usd: Number(monthlySpend.toFixed(4)),
      };
    });
  }

  static async saveAgent(dto: SaveAiAgentDTO): Promise<AiAgentDTO> {
    await this.assertAdminAccess();
    const db = createAdminClient();

    const slug = slugify(dto.slug || dto.name);
    if (!slug) throw new Error('Agent slug/name is required.');
    if (!dto.name.trim()) throw new Error('Agent name is required.');
    if (!dto.persona_prompt.trim()) throw new Error('System persona prompt is required.');

    const payload = {
      slug,
      name: dto.name.trim(),
      job_title: dto.job_title.trim(),
      department: dto.department.trim() || 'Operations',
      description: dto.description?.trim() || null,
      persona_prompt: dto.persona_prompt.trim(),
      responsibilities: (dto.responsibilities || []).map((r) => r.trim()).filter(Boolean),
      authority_level: dto.authority_level,
      allowed_tools: dto.allowed_tools || [],
      model_provider: dto.model_provider,
      model_name: dto.model_name,
      monthly_budget_usd: Math.max(0, Number(dto.monthly_budget_usd || 0)),
      is_active: dto.is_active,
      updated_at: new Date().toISOString(),
    };

    if (dto.id) {
      const { data, error } = await db
        .from('ai_agents')
        .update(payload)
        .eq('id', dto.id)
        .select('*')
        .single();
      if (error) throw new Error(error.message);
      return { ...data, monthly_budget_usd: Number(data.monthly_budget_usd || 0) };
    }

    const { data, error } = await db
      .from('ai_agents')
      .insert(payload)
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    return { ...data, monthly_budget_usd: Number(data.monthly_budget_usd || 0) };
  }

  static async deleteAgent(agentId: string): Promise<void> {
    await this.assertAdminAccess();
    const db = createAdminClient();
    const { error } = await db.from('ai_agents').delete().eq('id', agentId);
    if (error) throw new Error(error.message);
  }

  // ==================== KNOWLEDGE BASE ====================

  static async listKnowledge(agentId: string): Promise<AiAgentKnowledgeDTO[]> {
    await this.assertAdminAccess();
    const db = createAdminClient();

    const { data, error } = await db
      .from('ai_agent_knowledge')
      .select('*')
      .or(`agent_id.eq.${agentId},agent_id.is.null`)
      .order('agent_id', { ascending: true, nullsFirst: false })
      .order('created_at', { ascending: false });

    if (error) throw new Error(error.message);
    return (data || []) as AiAgentKnowledgeDTO[];
  }

  static async saveKnowledge(dto: SaveAiAgentKnowledgeDTO): Promise<AiAgentKnowledgeDTO> {
    await this.assertAdminAccess();
    const db = createAdminClient();

    if (!dto.title.trim()) throw new Error('Knowledge entry title is required.');
    if (!dto.content.trim()) throw new Error('Knowledge entry content is required.');

    const payload = {
      agent_id: dto.agent_id || null,
      title: dto.title.trim(),
      category: dto.category.trim() || 'Brand & SOP',
      content: dto.content.trim(),
      is_active: dto.is_active,
      updated_at: new Date().toISOString(),
    };

    if (dto.id) {
      const { data, error } = await db
        .from('ai_agent_knowledge')
        .update(payload)
        .eq('id', dto.id)
        .select('*')
        .single();
      if (error) throw new Error(error.message);
      return data as AiAgentKnowledgeDTO;
    }

    const { data, error } = await db
      .from('ai_agent_knowledge')
      .insert(payload)
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    return data as AiAgentKnowledgeDTO;
  }

  static async deleteKnowledge(id: string): Promise<void> {
    await this.assertAdminAccess();
    const db = createAdminClient();
    const { error } = await db.from('ai_agent_knowledge').delete().eq('id', id);
    if (error) throw new Error(error.message);
  }

  // ==================== RUNS & BUDGET GUARD ====================

  static async listRuns(agentId: string): Promise<AiAgentRunDTO[]> {
    await this.assertAdminAccess();
    const db = createAdminClient();

    const { data, error } = await db
      .from('ai_agent_runs')
      .select('*')
      .eq('agent_id', agentId)
      .order('created_at', { ascending: false })
      .limit(40);

    if (error) throw new Error(error.message);
    return (data || []).map((r: any) => ({
      ...r,
      estimated_cost_usd: Number(r.estimated_cost_usd || 0),
    })) as AiAgentRunDTO[];
  }

  private static async loadAgentAndVerifyBudget(agentId: string): Promise<{
    agent: AiAgentDTO;
    knowledgeContext: string;
  }> {
    const db = createAdminClient();
    const { data: agentRow, error: agentErr } = await db
      .from('ai_agents')
      .select('*')
      .eq('id', agentId)
      .single();

    if (agentErr || !agentRow) throw new Error('Virtual employee not found.');
    if (!agentRow.is_active) throw new Error(`${agentRow.name} is currently paused. Activate this agent to run tasks.`);

    // Check monthly budget cap
    const startOfMonth = new Date();
    startOfMonth.setUTCDate(1);
    startOfMonth.setUTCHours(0, 0, 0, 0);

    const { data: monthRuns } = await db
      .from('ai_agent_runs')
      .select('estimated_cost_usd')
      .eq('agent_id', agentId)
      .gte('created_at', startOfMonth.toISOString());

    const spent = (monthRuns || []).reduce((s: number, r: any) => s + Number(r.estimated_cost_usd || 0), 0);
    const budget = Number(agentRow.monthly_budget_usd || 0);
    if (budget > 0 && spent >= budget) {
      throw new Error(
        `Monthly budget cap ($${budget.toFixed(2)}) reached for ${agentRow.name} (spent $${spent.toFixed(2)}). Increase budget in Authority & Settings to continue.`
      );
    }

    // Load active Knowledge Base docs (agent-specific + global)
    const { data: kbRows } = await db
      .from('ai_agent_knowledge')
      .select('title, category, content, agent_id')
      .or(`agent_id.eq.${agentId},agent_id.is.null`)
      .eq('is_active', true);

    const knowledgeContext = (kbRows || [])
      .map((k: any) => `### [${k.category}] ${k.title}\n${k.content}`)
      .join('\n\n');

    return {
      agent: {
        ...agentRow,
        monthly_budget_usd: budget,
      } as AiAgentDTO,
      knowledgeContext,
    };
  }

  // ==================== BLOG WRITER AGENT EXECUTION ====================

  static async runBlogWriterDraft(agentId: string, brief: BlogWriterBriefDTO): Promise<AiAgentRunDTO> {
    const caller = await this.assertAdminAccess();
    const { agent, knowledgeContext } = await this.loadAgentAndVerifyBudget(agentId);

    if (!brief.topic.trim()) {
      throw new Error('Please provide a blog topic or working title.');
    }

    const existingPosts = await BlogService.getAllPublishedPosts();
    const existingCatalog = existingPosts
      .slice(0, 25)
      .map((p) => `- "${p.title}" (/blog/${p.slug}) [${p.category}]`)
      .join('\n');

    const systemPrompt = [
      agent.persona_prompt,
      '',
      '## Your Responsibilities',
      ...(agent.responsibilities || []).map((r) => `- ${r}`),
      '',
      '## Organization & Agent Knowledge Base',
      knowledgeContext || '(No knowledge base documents attached yet.)',
      '',
      '## Existing Published Articles on Nilathra Journal (do not duplicate; link naturally where relevant)',
      existingCatalog,
      '',
      '## Output Contract',
      'Return ONLY a valid JSON object matching this exact schema:',
      '{',
      '  "title": "Compelling editorial headline",',
      '  "slug": "url-friendly-kebab-case-slug",',
      '  "excerpt": "160-240 character SEO meta description summarizing the article",',
      '  "category": "Category name (e.g. Ultra VIP, Luxury Travel, Wildlife, Gastronomy, Culture, Destinations)",',
      '  "readingTime": "e.g. 9 min read",',
      '  "keywords": ["12 to 16 high-intent SEO keywords"],',
      '  "faq": [{ "question": "...", "answer": "..." }],',
      '  "content": "Full Markdown article starting with # Title, clear ## H2 sections, bullet highlights, and 3-6 internal links to Nilathra routes like /custom-plan, /plans/ultra-vip, /destinations/yala, etc.",',
      '  "editorNotes": "Brief summary of SEO choices, internal links included, and positioning",',
      '  "suggestedImages": [{ "placement": "Hero or Section name", "prompt": "Art-direction prompt for photo selection or generation" }]',
      '}',
    ].join('\n');

    const userPrompt = [
      `Draft a complete, publication-ready luxury travel article for Nilathra Collection.`,
      `- Topic / Working Title: ${brief.topic}`,
      `- Target Audience: ${brief.targetAudience || 'High-Net-Worth international luxury travelers'}`,
      `- Category: ${brief.category || 'Luxury Travel'}`,
      `- Tone: ${brief.tone || 'Evocative, refined, authoritative Condé Nast Traveler editorial'}`,
      `- Target Length: ~${brief.wordCount || 1400} words`,
      brief.destinations ? `- Key Destinations / Routes: ${brief.destinations}` : '',
      brief.mustInclude ? `- Must-Include Details / Angles: ${brief.mustInclude}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    const llmRes = await this.callLlm({
      provider: agent.model_provider,
      modelName: agent.model_name,
      systemPrompt,
      userPrompt,
      expectJson: true,
    });

    const parsed = extractJsonObject(llmRes.text);
    const draft: BlogDraftOutputDTO = {
      title: String(parsed.title || brief.topic).trim(),
      slug: slugify(String(parsed.slug || parsed.title || brief.topic)),
      excerpt: String(parsed.excerpt || '').trim(),
      category: String(parsed.category || brief.category || 'Luxury Travel').trim(),
      readingTime: String(parsed.readingTime || '8 min read').trim(),
      image: brief.heroImage || '/images/ceylon_tea_trails_mansion_suv.webp',
      keywords: Array.isArray(parsed.keywords) ? parsed.keywords.map(String) : [],
      faq: Array.isArray(parsed.faq)
        ? parsed.faq
            .filter((f: any) => f?.question && f?.answer)
            .map((f: any) => ({ question: String(f.question), answer: String(f.answer) }))
        : [],
      content: String(parsed.content || '').trim(),
      editorNotes: parsed.editorNotes ? String(parsed.editorNotes) : undefined,
      suggestedImages: Array.isArray(parsed.suggestedImages) ? parsed.suggestedImages : [],
    };

    const costUsd = estimateCostUsd(agent.model_name, llmRes.promptTokens, llmRes.completionTokens);
    const nowIso = new Date().toISOString();
    const messages: AiAgentRunMessageDTO[] = [
      { role: 'user', content: `Brief: ${brief.topic} (Audience: ${brief.targetAudience || 'Luxury Travelers'})`, timestamp: nowIso },
      { role: 'assistant', content: draft.editorNotes || `Drafted "${draft.title}" (${draft.keywords.length} keywords, ${draft.faq.length} FAQs). Ready for your review.`, timestamp: nowIso },
    ];

    const db = createAdminClient();
    const { data: runRow, error } = await db
      .from('ai_agent_runs')
      .insert({
        agent_id: agent.id,
        initiated_by: caller.userId,
        initiated_by_name: caller.displayName,
        title: draft.title,
        brief_json: brief,
        messages_json: messages,
        output_json: draft,
        status: 'awaiting_approval',
        model_used: `${agent.model_provider}:${agent.model_name}`,
        prompt_tokens: llmRes.promptTokens,
        completion_tokens: llmRes.completionTokens,
        estimated_cost_usd: costUsd,
      })
      .select('*')
      .single();

    if (error) throw new Error(error.message);
    return { ...runRow, estimated_cost_usd: Number(runRow.estimated_cost_usd || 0) } as AiAgentRunDTO;
  }

  static async reviseBlogWriterRun(runId: string, feedback: string): Promise<AiAgentRunDTO> {
    await this.assertAdminAccess();
    if (!feedback.trim()) throw new Error('Please enter revision instructions.');

    const db = createAdminClient();
    const { data: existingRun, error: runErr } = await db
      .from('ai_agent_runs')
      .select('*')
      .eq('id', runId)
      .single();

    if (runErr || !existingRun) throw new Error('Agent run not found.');

    const { agent, knowledgeContext } = await this.loadAgentAndVerifyBudget(existingRun.agent_id);
    const currentDraft = (existingRun.output_json || {}) as BlogDraftOutputDTO;

    const systemPrompt = [
      agent.persona_prompt,
      '',
      '## Knowledge Base',
      knowledgeContext || '(None)',
      '',
      'You are revising an existing blog draft based on the director\'s feedback.',
      'Return ONLY the complete updated JSON object using the exact same schema (title, slug, excerpt, category, readingTime, keywords, faq, content, editorNotes, suggestedImages). Preserve all high-quality parts that were not asked to change.',
    ].join('\n');

    const userPrompt = [
      '## Current Draft JSON',
      JSON.stringify(currentDraft, null, 2),
      '',
      '## Director Revision Feedback',
      feedback.trim(),
    ].join('\n');

    const llmRes = await this.callLlm({
      provider: agent.model_provider,
      modelName: agent.model_name,
      systemPrompt,
      userPrompt,
      expectJson: true,
    });

    const parsed = extractJsonObject(llmRes.text);
    const updatedDraft: BlogDraftOutputDTO = {
      title: String(parsed.title || currentDraft.title).trim(),
      slug: slugify(String(parsed.slug || currentDraft.slug || currentDraft.title)),
      excerpt: String(parsed.excerpt || currentDraft.excerpt || '').trim(),
      category: String(parsed.category || currentDraft.category || 'Luxury Travel').trim(),
      readingTime: String(parsed.readingTime || currentDraft.readingTime || '8 min read').trim(),
      image: currentDraft.image || '/images/ceylon_tea_trails_mansion_suv.webp',
      keywords: Array.isArray(parsed.keywords) ? parsed.keywords.map(String) : (currentDraft.keywords || []),
      faq: Array.isArray(parsed.faq)
        ? parsed.faq
            .filter((f: any) => f?.question && f?.answer)
            .map((f: any) => ({ question: String(f.question), answer: String(f.answer) }))
        : (currentDraft.faq || []),
      content: String(parsed.content || currentDraft.content || '').trim(),
      editorNotes: parsed.editorNotes ? String(parsed.editorNotes) : 'Updated draft per your feedback.',
      suggestedImages: Array.isArray(parsed.suggestedImages) ? parsed.suggestedImages : (currentDraft.suggestedImages || []),
    };

    const addedCost = estimateCostUsd(agent.model_name, llmRes.promptTokens, llmRes.completionTokens);
    const nowIso = new Date().toISOString();
    const prevMsgs: AiAgentRunMessageDTO[] = Array.isArray(existingRun.messages_json) ? existingRun.messages_json : [];
    const nextMsgs: AiAgentRunMessageDTO[] = [
      ...prevMsgs,
      { role: 'user', content: feedback.trim(), timestamp: nowIso },
      { role: 'assistant', content: updatedDraft.editorNotes || 'Revision applied.', timestamp: nowIso },
    ];

    const { data: updatedRow, error: updErr } = await db
      .from('ai_agent_runs')
      .update({
        title: updatedDraft.title,
        output_json: updatedDraft,
        messages_json: nextMsgs,
        status: existingRun.status === 'published' ? 'published' : 'awaiting_approval',
        prompt_tokens: Number(existingRun.prompt_tokens || 0) + llmRes.promptTokens,
        completion_tokens: Number(existingRun.completion_tokens || 0) + llmRes.completionTokens,
        estimated_cost_usd: Number(existingRun.estimated_cost_usd || 0) + addedCost,
        updated_at: nowIso,
      })
      .eq('id', runId)
      .select('*')
      .single();

    if (updErr) throw new Error(updErr.message);
    return { ...updatedRow, estimated_cost_usd: Number(updatedRow.estimated_cost_usd || 0) } as AiAgentRunDTO;
  }

  static async updateRunDraftManually(runId: string, draft: BlogDraftOutputDTO): Promise<AiAgentRunDTO> {
    await this.assertAdminAccess();
    const db = createAdminClient();
    const { data, error } = await db
      .from('ai_agent_runs')
      .update({
        title: draft.title,
        output_json: draft,
        updated_at: new Date().toISOString(),
      })
      .eq('id', runId)
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    return { ...data, estimated_cost_usd: Number(data.estimated_cost_usd || 0) } as AiAgentRunDTO;
  }

  static async approveAndPublishBlogRun(runId: string, editedDraft?: BlogDraftOutputDTO): Promise<{ run: AiAgentRunDTO; slug: string }> {
    const caller = await this.assertAdminAccess();
    const db = createAdminClient();

    const { data: existingRun, error: runErr } = await db
      .from('ai_agent_runs')
      .select('*')
      .eq('id', runId)
      .single();
    if (runErr || !existingRun) throw new Error('Agent run not found.');

    const { data: agentRow } = await db
      .from('ai_agents')
      .select('id, name, authority_level, allowed_tools')
      .eq('id', existingRun.agent_id)
      .single();

    if (agentRow?.authority_level === 'draft_only') {
      throw new Error(
        `${agentRow.name} is set to "Draft Only". Change authority to "Approve to Execute" in Authority & Settings to allow publishing.`
      );
    }

    const draft = (editedDraft || existingRun.output_json) as BlogDraftOutputDTO;
    if (!draft?.title || !draft?.content) {
      throw new Error('Draft title and content are required before publishing.');
    }

    const published = await BlogService.publishPostFromDraft(draft, {
      authorName: 'Nilathra Editorial',
      sourceRunId: runId,
      authorAgentId: existingRun.agent_id,
    });

    const nowIso = new Date().toISOString();
    const { data: updatedRun, error: updErr } = await db
      .from('ai_agent_runs')
      .update({
        title: draft.title,
        output_json: { ...draft, slug: published.slug },
        status: 'published',
        published_entity_id: published.slug,
        approved_by: caller.userId,
        approved_at: nowIso,
        updated_at: nowIso,
      })
      .eq('id', runId)
      .select('*')
      .single();

    if (updErr) throw new Error(updErr.message);
    return {
      run: { ...updatedRun, estimated_cost_usd: Number(updatedRun.estimated_cost_usd || 0) } as AiAgentRunDTO,
      slug: published.slug,
    };
  }

  static async rejectRun(runId: string): Promise<void> {
    await this.assertAdminAccess();
    const db = createAdminClient();
    const { error } = await db
      .from('ai_agent_runs')
      .update({ status: 'rejected', updated_at: new Date().toISOString() })
      .eq('id', runId);
    if (error) throw new Error(error.message);
  }

  // Generic task runner for any custom virtual employee added to the workforce
  static async runGeneralAgentTask(agentId: string, title: string, prompt: string): Promise<AiAgentRunDTO> {
    const caller = await this.assertAdminAccess();
    const { agent, knowledgeContext } = await this.loadAgentAndVerifyBudget(agentId);

    const systemPrompt = [
      agent.persona_prompt,
      '',
      '## Responsibilities',
      ...(agent.responsibilities || []).map((r) => `- ${r}`),
      '',
      '## Knowledge Base',
      knowledgeContext || '(None)',
    ].join('\n');

    const llmRes = await this.callLlm({
      provider: agent.model_provider,
      modelName: agent.model_name,
      systemPrompt,
      userPrompt: prompt,
      expectJson: false,
    });

    const costUsd = estimateCostUsd(agent.model_name, llmRes.promptTokens, llmRes.completionTokens);
    const nowIso = new Date().toISOString();
    const db = createAdminClient();

    const { data: runRow, error } = await db
      .from('ai_agent_runs')
      .insert({
        agent_id: agent.id,
        initiated_by: caller.userId,
        initiated_by_name: caller.displayName,
        title: title.trim() || prompt.slice(0, 80),
        brief_json: { prompt },
        messages_json: [
          { role: 'user', content: prompt, timestamp: nowIso },
          { role: 'assistant', content: llmRes.text, timestamp: nowIso },
        ],
        output_json: { markdown: llmRes.text },
        status: 'awaiting_approval',
        model_used: `${agent.model_provider}:${agent.model_name}`,
        prompt_tokens: llmRes.promptTokens,
        completion_tokens: llmRes.completionTokens,
        estimated_cost_usd: costUsd,
      })
      .select('*')
      .single();

    if (error) throw new Error(error.message);
    return { ...runRow, estimated_cost_usd: Number(runRow.estimated_cost_usd || 0) } as AiAgentRunDTO;
  }
}
