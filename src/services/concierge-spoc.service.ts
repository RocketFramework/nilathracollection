import { GoogleGenerativeAI } from '@google/generative-ai';
import OpenAI from 'openai';
import { createClient } from '@/utils/supabase/server';
import { createAdminClient } from '@/utils/supabase/admin';
import { UserService, AdminService } from '@/services/user.service';
import { gmailService, GmailMessage } from '@/services/gmail.service';
import { WhatsAppService, InboundWhatsAppMessage } from '@/services/whatsapp.service';
import { AiWorkforceService } from '@/services/ai-workforce.service';
import { TaskService } from '@/services/task.service';
import { TaskDTO, TaskUserOptionDTO } from '@/dtos/task.dto';
import { TaskPriority } from '@/types/types';
import {
  AI_MODEL_OPTIONS,
  AiModelProvider,
  SpocChannel,
  SpocDraftStatus,
  SpocSenderCategory,
  SpocUrgency,
} from '@/types/ai-workforce.type';
import {
  SpocEmailDraftDTO,
  SpocInboxScanResultDTO,
  SpocProposedTaskDTO,
  SpocTourOptionDTO,
  UpdateSpocDraftDTO,
} from '@/dtos/concierge-spoc.dto';

export interface SpocActor {
  userId: string;
  displayName: string;
  email: string;
  isAdmin: boolean;
  isAgentOrSupervisor: boolean;
}

function estimateCostUsd(modelName: string, promptTokens: number, completionTokens: number): number {
  const spec = AI_MODEL_OPTIONS.find((m) => m.model === modelName) || AI_MODEL_OPTIONS[0];
  const inputCost = (promptTokens / 1_000_000) * spec.inputPer1M;
  const outputCost = (completionTokens / 1_000_000) * spec.outputPer1M;
  return Number((inputCost + outputCost).toFixed(6));
}

function extractEmailAddress(raw: string): string {
  if (!raw) return '';
  const m = raw.match(/<\s*([^<>\s@]+@[^<>\s@]+)\s*>/) || raw.match(/([^<>\s,;"']+@[^<>\s,;"']+)/);
  return m ? m[1].trim().toLowerCase() : raw.trim().toLowerCase();
}

/**
 * Computes a clean Reply-All CC list from the original email's To + Cc headers,
 * preserving everyone on the thread while excluding the primary sender (already in To),
 * our own sending alias, and automated/no-reply addresses.
 */
function buildReplyAllCc(params: {
  senderEmail: string;
  receivingAlias: string;
  toHeader?: string;
  ccHeader?: string;
  deliveredTo?: string;
}): string | null {
  const excluded = new Set<string>(
    [
      extractEmailAddress(params.senderEmail),
      extractEmailAddress(params.receivingAlias),
      extractEmailAddress(params.deliveredTo || ''),
      'champikanirosh@gmail.com',
    ].filter(Boolean)
  );

  const combinedRaw = [params.toHeader, params.ccHeader].filter(Boolean).join(', ');
  const ccList: string[] = [];
  const seen = new Set<string>();

  for (const part of combinedRaw.split(/[;\n]|,(?=(?:[^"]*"[^"]*")*[^"]*$)/)) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const addr = extractEmailAddress(trimmed);
    if (!addr || !addr.includes('@')) continue;
    if (excluded.has(addr) || seen.has(addr)) continue;
    if (/^(no-?reply|mailer-daemon|postmaster)@/i.test(addr)) continue;
    seen.add(addr);
    ccList.push(addr);
  }

  return ccList.length > 0 ? ccList.join(', ') : null;
}

function extractSenderName(raw: string): string {
  if (!raw) return '';
  const idx = raw.indexOf('<');
  if (idx > 0) {
    return raw.slice(0, idx).replace(/^["'\s]+|["'\s]+$/g, '').trim();
  }
  return '';
}

function extractReceivingNilathraAlias(to?: string, cc?: string, deliveredTo?: string): string {
  const sources = [to, cc, deliveredTo].filter(Boolean).join(', ');
  const matches = sources.match(/[a-zA-Z0-9._%+-]+@nilathra\.com/gi) || [];
  const preferred = matches.find(
    (addr) => !addr.toLowerCase().startsWith('admin@') && !addr.toLowerCase().startsWith('noreply@')
  );
  return (preferred || matches[0] || process.env.EMAIL_FROM || 'concierge@nilathra.com').toLowerCase();
}

function stripHtmlToPlainText(html: string): string {
  return (html || '')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n\n')
    .replace(/<\/div>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function escapeHtml(val: string): string {
  return String(val || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function plainTextToEmailHtml(plainText: string): string {
  const paragraphs = (plainText || '')
    .trim()
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map(
      (p) =>
        `<p style="margin:0 0 14px;font-family:Georgia,'Times New Roman',serif;font-size:15px;line-height:1.65;color:#1F2937;">${escapeHtml(p).replace(/\n/g, '<br/>')}</p>`
    )
    .join('');

  return `<div style="font-family:Georgia,'Times New Roman',serif;color:#1F2937;max-width:680px;">${paragraphs}</div>`;
}

function extractJsonObject(raw: string): any {
  const trimmed = raw.trim();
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
    throw new Error('SPOC agent response did not contain valid JSON.');
  }
}

function normalizeProposedTasks(rawActions: any, assignedSpocId?: string | null, assignedSpocName?: string | null): {
  suggestedStrings: string[];
  proposedTasks: SpocProposedTaskDTO[];
} {
  if (!Array.isArray(rawActions)) {
    return { suggestedStrings: [], proposedTasks: [] };
  }
  const suggestedStrings: string[] = [];
  const proposedTasks: SpocProposedTaskDTO[] = [];

  rawActions.forEach((item: any, idx: number) => {
    if (typeof item === 'string') {
      const text = item.trim();
      if (!text) return;
      suggestedStrings.push(text);
      const isFinance = /payment|invoice|deposit|refund|receipt|balance|pro\s*forma|rate|cost|settle/i.test(text);
      proposedTasks.push({
        id: `legacy-${idx}`,
        title: text.length > 110 ? `${text.slice(0, 107)}...` : text,
        description: text,
        target_team: isFinance ? 'finance' : 'spoc',
        recommended_assignee_id: isFinance ? null : (assignedSpocId || null),
        recommended_assignee_name: isFinance ? 'Finance Team' : (assignedSpocName || null),
        priority: 'medium',
        due_date: new Date(Date.now() + 2 * 86400000).toISOString().split('T')[0],
        step_key: isFinance ? 'payment' : 'general',
        created_task_id: null,
        created_task_no: null,
      });
    } else if (item && typeof item === 'object' && item.title) {
      suggestedStrings.push(String(item.title));
      proposedTasks.push({
        id: String(item.id || `task-${idx}`),
        title: String(item.title),
        description: String(item.description || item.title),
        target_team: ['finance', 'spoc', 'operations', 'admin'].includes(item.target_team)
          ? item.target_team
          : 'spoc',
        recommended_assignee_id: item.recommended_assignee_id || null,
        recommended_assignee_name: item.recommended_assignee_name || null,
        priority: (['low', 'medium', 'high', 'urgent'].includes(item.priority) ? item.priority : 'medium') as TaskPriority,
        due_date: item.due_date || null,
        step_key: String(item.step_key || 'general'),
        created_task_id: item.created_task_id || null,
        created_task_no: item.created_task_no ?? null,
      });
    }
  });

  return { suggestedStrings, proposedTasks };
}

function phoneDigitsMatch(a?: string | null, b?: string | null): boolean {
  const da = WhatsAppService.normalizePhoneDigits(a);
  const db = WhatsAppService.normalizePhoneDigits(b);
  if (!da || !db) return false;
  if (da === db) return true;
  if (da.length >= 9 && db.length >= 9) {
    return da.slice(-9) === db.slice(-9);
  }
  return false;
}

function mapDraftRow(row: any): SpocEmailDraftDTO {
  const { suggestedStrings, proposedTasks } = normalizeProposedTasks(
    row.suggested_actions,
    row.assigned_spoc_id,
    row.assigned_spoc_name
  );
  return {
    id: row.id,
    agent_id: row.agent_id || null,
    channel: (row.channel || 'email') as SpocChannel,
    gmail_message_id: row.gmail_message_id,
    gmail_thread_id: row.gmail_thread_id,
    message_id_header: row.message_id_header || null,
    sender_email: row.sender_email,
    sender_phone: row.sender_phone || null,
    sender_name: row.sender_name || null,
    recipient_alias: row.recipient_alias || 'concierge@nilathra.com',
    cc_header: row.cc_header || null,
    subject: row.subject || '(No Subject)',
    received_at: row.received_at,
    incoming_snippet: row.incoming_snippet || null,
    incoming_body_text: row.incoming_body_text || null,
    thread_summary: row.thread_summary || null,
    sender_category: (row.sender_category || 'inquiry') as SpocSenderCategory,
    matched_tour_id: row.matched_tour_id || null,
    matched_tour_label: row.matched_tour_label || null,
    assigned_spoc_id: row.assigned_spoc_id || null,
    assigned_spoc_name: row.assigned_spoc_name || null,
    assigned_spoc_email: row.assigned_spoc_email || null,
    match_confidence: Number(row.match_confidence || 0),
    match_reasoning: row.match_reasoning || null,
    detected_intent: row.detected_intent || null,
    urgency: (row.urgency || 'normal') as SpocUrgency,
    spoc_briefing_notes: row.spoc_briefing_notes || null,
    risk_flags: Array.isArray(row.risk_flags) ? row.risk_flags : [],
    suggested_actions: suggestedStrings,
    proposed_tasks: proposedTasks,
    draft_from_alias: row.draft_from_alias || 'concierge@nilathra.com',
    draft_to: row.draft_to,
    draft_cc: row.draft_cc || null,
    draft_subject: row.draft_subject,
    draft_body_html: row.draft_body_html,
    draft_body_text: row.draft_body_text || null,
    status: (row.status || 'pending_approval') as SpocDraftStatus,
    approved_by: row.approved_by || null,
    approved_by_name: row.approved_by_name || null,
    approved_at: row.approved_at || null,
    sent_gmail_message_id: row.sent_gmail_message_id || null,
    rejection_reason: row.rejection_reason || null,
    error_message: row.error_message || null,
    model_used: row.model_used || null,
    prompt_tokens: Number(row.prompt_tokens || 0),
    completion_tokens: Number(row.completion_tokens || 0),
    estimated_cost_usd: Number(row.estimated_cost_usd || 0),
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

export class ConciergeSpocService {
  /**
   * Resolves the current authenticated user and their Admin / Agent / Supervisor permissions.
   */
  static async assertSpocOrAdminAccess(): Promise<SpocActor> {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      throw new Error('Unauthorized: Please sign in.');
    }
    const roles = await UserService.resolveUserRoles(user.id);
    const isAdmin = roles.includes('admin');
    const isAgentOrSupervisor = roles.includes('agent') || roles.includes('agent_supervisor');
    if (!isAdmin && !isAgentOrSupervisor) {
      throw new Error('Forbidden: Concierge SPOC Inbox is restricted to Admin, Agent, or Supervisor users.');
    }
    const profile = await UserService.getCurrentUserProfile().catch(() => null);
    const fullName = [profile?.first_name, profile?.last_name].filter(Boolean).join(' ').trim();
    return {
      userId: user.id,
      displayName: fullName || user.email || 'Team Member',
      email: user.email || '',
      isAdmin,
      isAgentOrSupervisor,
    };
  }

  private static assertCanActOnDraft(actor: SpocActor, draft: SpocEmailDraftDTO) {
    if (actor.isAdmin) return;
    // Assigned Tour SPOC can approve/edit/reject their own tour's drafts, or unassigned general inquiries
    if (draft.assigned_spoc_id && draft.assigned_spoc_id !== actor.userId) {
      throw new Error(
        `Forbidden: Only an Admin or the assigned Tour SPOC (${draft.assigned_spoc_name || 'assigned agent'}) can approve this draft.`
      );
    }
  }

  private static async callLlm(params: {
    provider: AiModelProvider;
    modelName: string;
    systemPrompt: string;
    userPrompt: string;
  }): Promise<{ text: string; promptTokens: number; completionTokens: number }> {
    const { provider, modelName, systemPrompt, userPrompt } = params;

    const callOpenAi = async (openAiModel: string) => {
      const apiKey = process.env.OPENAI_API_KEY || process.env.NEXT_PUBLIC_OPENAI_API_KEY;
      if (!apiKey) throw new Error('OpenAI API key is not configured.');
      const openai = new OpenAI({ apiKey });
      const completion = await openai.chat.completions.create({
        model: openAiModel,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
        response_format: { type: 'json_object' },
      });
      return {
        text: completion.choices[0]?.message?.content || '',
        promptTokens: completion.usage?.prompt_tokens || 0,
        completionTokens: completion.usage?.completion_tokens || 0,
      };
    };

    if (provider === 'openai') {
      return await callOpenAi(modelName || 'gpt-4o');
    }

    const apiKey = process.env.GEMINI_API_KEY || process.env.NEXT_PUBLIC_GEMINI_API_KEY;
    if (!apiKey) {
      if (process.env.OPENAI_API_KEY || process.env.NEXT_PUBLIC_OPENAI_API_KEY) {
        return await callOpenAi('gpt-4o-mini');
      }
      throw new Error('Gemini API key is not configured.');
    }

    const genAI = new GoogleGenerativeAI(apiKey);
    const primary = modelName || 'gemini-2.5-flash';
    const candidates = Array.from(new Set([primary, 'gemini-2.5-flash-lite']));

    const isFallbackEligible = (err: any) => {
      const msg = String(err?.message || err || '');
      return (
        msg.includes('503') ||
        msg.includes('429') ||
        msg.includes('404') ||
        msg.includes('Service Unavailable') ||
        msg.includes('high demand') ||
        msg.includes('overloaded') ||
        msg.includes('RESOURCE_EXHAUSTED')
      );
    };

    let lastError: any = null;
    for (const candidate of candidates) {
      const maxAttempts = candidate === primary ? 2 : 1;
      for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        try {
          const model = genAI.getGenerativeModel({
            model: candidate,
            systemInstruction: systemPrompt,
            generationConfig: { responseMimeType: 'application/json' },
          });
          const result = await model.generateContent(userPrompt);
          const text = result.response.text();
          const usage = result.response.usageMetadata;
          return {
            text,
            promptTokens: usage?.promptTokenCount || 0,
            completionTokens: usage?.candidatesTokenCount || 0,
          };
        } catch (err: any) {
          lastError = err;
          if (!isFallbackEligible(err)) throw err;
          console.warn(`SPOC Gemini "${candidate}" attempt ${attempt}/${maxAttempts} failed:`, err?.message || err);
          if (String(err?.message || '').includes('404')) break;
          if (attempt < maxAttempts) {
            await new Promise((r) => setTimeout(r, 1200));
          }
        }
      }
    }

    // Final fallback to OpenAI if configured
    if (process.env.OPENAI_API_KEY || process.env.NEXT_PUBLIC_OPENAI_API_KEY) {
      console.warn('SPOC Gemini models unavailable; falling back to OpenAI gpt-4o-mini.');
      return await callOpenAi('gpt-4o-mini');
    }

    throw lastError || new Error('All AI models are temporarily unavailable.');
  }

  /**
   * Lists active tours with tourist, real assigned agent (tours.agent_id / requests.admin_assigned_to),
   * companion names, booked hotel names/emails/domains, and PO numbers for surgical tour matching.
   */
  static async listActiveToursForSpoc(): Promise<{
    tours: SpocTourOptionDTO[];
    supplierEmailsByTour: Map<string, Set<string>>;
    supplierDomainsByTour: Map<string, Set<string>>;
    poNumbersByTour: Map<string, Set<string>>;
    tourDetailsForPrompt: Map<string, { hotels: string[]; companions: string[]; poNumbers: string[] }>;
  }> {
    const db = createAdminClient();

    const [{ data: tourRows, error: tourErr }, assignableUsers] = await Promise.all([
      db
        .from('tours')
        .select('id, title, status, start_date, end_date, tourist_id, request_id, agent_id, created_at')
        .not('status', 'in', '("Cancelled")')
        .order('created_at', { ascending: false })
        .limit(80),
      TaskService.listAssignableUsers().catch(() => []),
    ]);

    if (tourErr) throw tourErr;
    const rawTours = tourRows || [];
    if (rawTours.length === 0) {
      return {
        tours: [],
        supplierEmailsByTour: new Map(),
        supplierDomainsByTour: new Map(),
        poNumbersByTour: new Map(),
        tourDetailsForPrompt: new Map(),
      };
    }

    const tourIds = rawTours.map((t: any) => t.id);
    const touristIds = Array.from(new Set(rawTours.map((t: any) => t.tourist_id).filter(Boolean)));
    const requestIds = Array.from(new Set(rawTours.map((t: any) => t.request_id).filter(Boolean)));

    const [touristsRes, requestsRes, posRes, rfqRes, rfpRes, supplierPayEmailsRes, teamRes, itinRes] = await Promise.all([
      touristIds.length > 0
        ? db.from('tourists').select('id, first_name, last_name, email, phone').in('id', touristIds)
        : Promise.resolve({ data: [] }),
      requestIds.length > 0
        ? db.from('requests').select('id, admin_assigned_to, name, email, phone, travel_style').in('id', requestIds)
        : Promise.resolve({ data: [] }),
      db.from('purchase_orders').select('id, tour_id, po_number, vendor_name').in('tour_id', tourIds),
      db.from('tour_rfq_emails').select('tour_id, recipient_email').in('tour_id', tourIds),
      db.from('tour_rfp_emails').select('tour_id, recipient_email').in('tour_id', tourIds),
      db.from('supplier_payment_emails').select('tour_id, recipient_email').in('tour_id', tourIds),
      db.from('tourist_team').select('tour_id, full_name').in('tour_id', tourIds),
      db.from('tour_itineraries').select('tour_id, daily_activities(hotel_id, title, type)').in('tour_id', tourIds),
    ]);

    const poTourMap = new Map<string, string>();
    (posRes.data || []).forEach((po: any) => {
      if (po.id && po.tour_id) poTourMap.set(po.id, po.tour_id);
    });
    const allPoIds = Array.from(poTourMap.keys());
    const supplierInvoicesForIndexRes = allPoIds.length > 0
      ? await db
          .from('supplier_invoices')
          .select('purchase_order_id, invoice_number')
          .in('purchase_order_id', allPoIds)
      : { data: [] };

    // Collect all booked hotel IDs across active tours and fetch their emails & names
    const hotelIdsSet = new Set<string>();
    const hotelIdsByTour = new Map<string, Set<string>>();
    (itinRes.data || []).forEach((it: any) => {
      if (!it.tour_id) return;
      if (!hotelIdsByTour.has(it.tour_id)) hotelIdsByTour.set(it.tour_id, new Set());
      const acts = Array.isArray(it.daily_activities) ? it.daily_activities : [];
      acts.forEach((a: any) => {
        if (a?.hotel_id) {
          hotelIdsSet.add(a.hotel_id);
          hotelIdsByTour.get(it.tour_id)!.add(a.hotel_id);
        }
      });
    });

    const hotelMap = new Map<string, any>();
    if (hotelIdsSet.size > 0) {
      const { data: hotelRows } = await db
        .from('hotels')
        .select('id, name, reservation_email, sales_email, email')
        .in('id', Array.from(hotelIdsSet));
      (hotelRows || []).forEach((h: any) => hotelMap.set(h.id, h));
    }

    const touristMap = new Map<string, any>();
    (touristsRes.data || []).forEach((t: any) => touristMap.set(t.id, t));

    const requestMap = new Map<string, any>();
    (requestsRes.data || []).forEach((r: any) => requestMap.set(r.id, r));

    const staffMap = new Map<string, TaskUserOptionDTO>();
    (assignableUsers || []).forEach((u) => staffMap.set(u.id, u));

    const GENERIC_DOMAINS = new Set(['gmail.com', 'yahoo.com', 'hotmail.com', 'outlook.com', 'icloud.com', 'live.com', 'nilathra.com']);
    const supplierEmailsByTour = new Map<string, Set<string>>();
    const supplierDomainsByTour = new Map<string, Set<string>>();
    const addSupplierEmail = (tid: string, raw: string) => {
      const addr = extractEmailAddress(raw);
      if (!addr || !addr.includes('@')) return;
      if (!supplierEmailsByTour.has(tid)) supplierEmailsByTour.set(tid, new Set());
      supplierEmailsByTour.get(tid)!.add(addr);
      const dom = addr.split('@')[1]?.toLowerCase();
      if (dom && !GENERIC_DOMAINS.has(dom)) {
        if (!supplierDomainsByTour.has(tid)) supplierDomainsByTour.set(tid, new Set());
        supplierDomainsByTour.get(tid)!.add(dom);
      }
    };

    [...(rfqRes.data || []), ...(rfpRes.data || []), ...(supplierPayEmailsRes.data || [])].forEach((row: any) => {
      if (!row.tour_id || !row.recipient_email) return;
      String(row.recipient_email)
        .split(/[,;\n]/)
        .forEach((e) => addSupplierEmail(row.tour_id, e));
    });

    const tourDetailsForPrompt = new Map<string, { hotels: string[]; companions: string[]; poNumbers: string[] }>();
    const ensureDetails = (tid: string) => {
      if (!tourDetailsForPrompt.has(tid)) {
        tourDetailsForPrompt.set(tid, { hotels: [], companions: [], poNumbers: [] });
      }
      return tourDetailsForPrompt.get(tid)!;
    };

    hotelIdsByTour.forEach((hIds, tid) => {
      const det = ensureDetails(tid);
      hIds.forEach((hId) => {
        const h = hotelMap.get(hId);
        if (!h) return;
        if (h.name && !det.hotels.includes(h.name)) det.hotels.push(h.name);
        if (h.reservation_email) addSupplierEmail(tid, h.reservation_email);
        if (h.sales_email) addSupplierEmail(tid, h.sales_email);
        if (h.email) addSupplierEmail(tid, h.email);
      });
    });

    (teamRes.data || []).forEach((row: any) => {
      if (!row.tour_id || !row.full_name) return;
      const det = ensureDetails(row.tour_id);
      if (!det.companions.includes(row.full_name)) det.companions.push(row.full_name);
    });

    const poNumbersByTour = new Map<string, Set<string>>();
    (posRes.data || []).forEach((row: any) => {
      if (!row.tour_id) return;
      const det = ensureDetails(row.tour_id);
      if (row.vendor_name && !det.hotels.includes(row.vendor_name)) det.hotels.push(row.vendor_name);
      if (row.po_number) {
        const poUp = String(row.po_number).toUpperCase();
        if (!poNumbersByTour.has(row.tour_id)) poNumbersByTour.set(row.tour_id, new Set());
        poNumbersByTour.get(row.tour_id)!.add(poUp);
        if (!det.poNumbers.includes(poUp)) det.poNumbers.push(poUp);
      }
    });

    (supplierInvoicesForIndexRes.data || []).forEach((inv: any) => {
      const tid = poTourMap.get(inv.purchase_order_id);
      const invNum = String(inv.invoice_number || '').trim().toUpperCase();
      if (!tid || invNum.length < 4) return;
      const det = ensureDetails(tid);
      if (!poNumbersByTour.has(tid)) poNumbersByTour.set(tid, new Set());
      poNumbersByTour.get(tid)!.add(invNum);
      if (!det.poNumbers.includes(invNum)) det.poNumbers.push(invNum);
    });

    const tours: SpocTourOptionDTO[] = rawTours.map((t: any) => {
      const tourist = touristMap.get(t.tourist_id);
      const req = requestMap.get(t.request_id);
      const resolvedAgentId: string | null = t.agent_id || req?.admin_assigned_to || null;
      const agent = resolvedAgentId ? staffMap.get(resolvedAgentId) : null;

      const touristName = tourist
        ? `${tourist.first_name || ''} ${tourist.last_name || ''}`.trim() || req?.name || t.title || 'Guest'
        : req?.name || t.title || 'Unnamed Guest';
      const touristEmail = (tourist?.email || req?.email || '').toLowerCase() || null;
      const touristPhone = (tourist?.phone || req?.phone || '').trim() || null;
      const dateStr = t.start_date
        ? `${t.start_date}${t.end_date ? ` → ${t.end_date}` : ''}`
        : 'Dates TBD';

      return {
        id: t.id,
        label: `${touristName} — ${dateStr} (${t.status || 'Draft'})`,
        status: t.status || 'Draft',
        start_date: t.start_date || null,
        end_date: t.end_date || null,
        tourist_name: touristName,
        tourist_email: touristEmail,
        tourist_phone: touristPhone,
        assigned_spoc_id: resolvedAgentId,
        assigned_spoc_name: agent?.name || null,
        assigned_spoc_email: agent?.email || null,
      };
    });

    return { tours, supplierEmailsByTour, supplierDomainsByTour, poNumbersByTour, tourDetailsForPrompt };
  }

  /**
   * Assembles the complete live state of a matched tour while enforcing BOTH
   * the agent's configured Role Authority scopes (allowed_tools) AND the
   * strict Tourist vs Supplier confidentiality firewall in code.
   */
  private static async buildFirewalledTourContext(
    tourId: string,
    senderCategory: SpocSenderCategory,
    tourMeta?: SpocTourOptionDTO,
    allowedTools?: string[],
    senderContext?: {
      senderEmail?: string;
      senderName?: string;
      subject?: string;
      bodyText?: string;
    }
  ): Promise<string> {
    const db = createAdminClient();
    const tools = Array.isArray(allowedTools) ? allowedTools : [];
    const hasGranularSpocScopes = tools.some((t) =>
      ['read_tour_tasks', 'read_tour_pos', 'read_tour_financials'].includes(t)
    );
    // Backward-compatible: if agent still has legacy tool list (without the new granular slugs), default all live read scopes ON
    const canReadTours = tools.length === 0 || tools.includes('read_active_tours');
    const canReadPos = !hasGranularSpocScopes || tools.includes('read_tour_pos');
    const canReadTasks = !hasGranularSpocScopes || tools.includes('read_tour_tasks');
    const canReadFinancials = !hasGranularSpocScopes || tools.includes('read_tour_financials');

    const [
      tourRes,
      itinRes,
      teamRes,
      posRes,
      invoicesRes,
      paymentsRes,
      driversRes,
      vehiclesRes,
      tourTasks,
    ] = await Promise.all([
      db.from('tours').select('id, status, start_date, end_date, tourist_id, request_id, travel_style').eq('id', tourId).maybeSingle(),
      canReadTours
        ? db
            .from('tour_itineraries')
            .select('id, day_number, date, title, daily_activities(id, title, type, location_name, meal_plan, quantity, time_start, time_end, description)')
            .eq('tour_id', tourId)
            .order('day_number', { ascending: true })
        : Promise.resolve({ data: [] }),
      canReadTours
        ? db.from('tourist_team').select('full_name, gender, date_of_birth, nationality, room_preference, meal_preference, dietary_preferences, medical_notes').eq('tour_id', tourId)
        : Promise.resolve({ data: [] }),
      canReadPos || (canReadFinancials && senderCategory === 'supplier')
        ? db.from('purchase_orders').select('id, po_number, vendor_type, vendor_name, status, payment_terms').eq('tour_id', tourId)
        : Promise.resolve({ data: [] }),
      canReadFinancials && senderCategory === 'tourist'
        ? db.from('customer_invoices').select('invoice_number, status, total_amount, currency, due_date').eq('tour_id', tourId)
        : Promise.resolve({ data: [] }),
      canReadFinancials && senderCategory === 'tourist'
        ? db.from('customer_advance_payments').select('amount, currency, payment_date, payment_method').eq('tour_id', tourId)
        : Promise.resolve({ data: [] }),
      canReadTours
        ? db.from('tour_daily_drivers').select('day_number, driver_name, status').eq('tour_id', tourId)
        : Promise.resolve({ data: [] }),
      canReadTours
        ? db.from('tour_daily_vehicles').select('day_number, vehicle_name, provider_name, status').eq('tour_id', tourId)
        : Promise.resolve({ data: [] }),
      canReadTasks
        ? TaskService.listTasks({ tourId }).catch(() => [])
        : Promise.resolve([]),
    ]);

    const tour = tourRes.data;
    if (!tour) return 'No tour record found.';

    const [touristRes, reqRes] = await Promise.all([
      tour.tourist_id
        ? db.from('tourists').select('first_name, last_name, email, phone, country').eq('id', tour.tourist_id).maybeSingle()
        : Promise.resolve({ data: null }),
      tour.request_id
        ? db.from('requests').select('adults, children, infants, travel_style, dietary_requirements, medical_conditions, accessibility_requirements, special_notes, arrival_date, departure_date').eq('id', tour.request_id).maybeSingle()
        : Promise.resolve({ data: null }),
    ]);

    const tourist = touristRes.data;
    const req = reqRes.data;

    const lines: string[] = [];
    lines.push(`=== ACTIVE TOUR CONTEXT (ID: ${tour.id}) ===`);
    lines.push(`Tour Status: ${tour.status || 'Draft'} | Style: ${tour.travel_style || req?.travel_style || 'Luxury'}`);
    lines.push(`Travel Dates: ${tour.start_date || req?.arrival_date || 'TBD'} to ${tour.end_date || req?.departure_date || 'TBD'}`);
    lines.push(`Assigned Tour SPOC: ${tourMeta?.assigned_spoc_name || 'Nilathra Concierge Desk'}${tourMeta?.assigned_spoc_email ? ` (${tourMeta.assigned_spoc_email})` : ''}`);

    if (tourist) {
      const leadName = `${tourist.first_name || ''} ${tourist.last_name || ''}`.trim();
      if (senderCategory === 'supplier') {
        // Firewall: do NOT expose private client email/phone to suppliers
        lines.push(`Lead Guest: ${leadName} (Nationality: ${tourist.country || 'N/A'})`);
      } else {
        lines.push(`Lead Guest: ${leadName} | Email: ${tourist.email || 'N/A'} | Phone: ${tourist.phone || 'N/A'} | Country: ${tourist.country || 'N/A'}`);
      }
    }

    if (req) {
      lines.push(`Party Size: ${req.adults || 0} Adults, ${req.children || 0} Children, ${req.infants || 0} Infants`);
      if (req.dietary_requirements) lines.push(`Dietary Requirements: ${req.dietary_requirements}`);
      if (req.medical_conditions) lines.push(`Medical Conditions: ${req.medical_conditions}`);
      if (req.accessibility_requirements) lines.push(`Accessibility: ${req.accessibility_requirements}`);
      if (req.special_notes) lines.push(`Special Notes: ${req.special_notes}`);
    }

    const team = teamRes.data || [];
    if (team.length > 0) {
      lines.push(`\nRegistered Companions (${team.length}):`);
      team.forEach((m: any, i: number) => {
        lines.push(
          `  ${i + 1}. ${m.full_name} (${m.gender || 'N/A'}, DOB: ${m.date_of_birth || 'N/A'}, Nat: ${m.nationality || 'N/A'}, Room: ${m.room_preference || 'N/A'}, Meal: ${m.meal_preference || 'N/A'}${m.dietary_preferences ? `, Dietary: ${m.dietary_preferences}` : ''}${m.medical_notes && m.medical_notes !== 'None' ? `, Medical: ${m.medical_notes}` : ''})`
        );
      });
    }

    const itins = itinRes.data || [];
    if (itins.length > 0) {
      lines.push(`\nDay-by-Day Itinerary (${itins.length} Days):`);
      itins.forEach((day: any) => {
        const acts = (day.daily_activities || []) as any[];
        const summary = acts
          .map((a) => {
            const meta = [a.type, a.location_name, a.meal_plan ? `Meal: ${a.meal_plan}` : null, a.quantity ? `Qty: ${a.quantity}` : null]
              .filter(Boolean)
              .join(' | ');
            return `${a.title || a.type}${meta ? ` [${meta}]` : ''}`;
          })
          .join('; ');
        lines.push(`  Day ${day.day_number}${day.date ? ` (${day.date})` : ''}: ${summary || 'Leisure'}`);
      });
    }

    const pos = posRes.data || [];
    if (pos.length > 0) {
      lines.push(`\nProcurement / Booking Confirmation Status (NO net rates):`);
      pos.forEach((po: any) => {
        lines.push(`  - PO ${po.po_number || 'N/A'} | ${po.vendor_type}: ${po.vendor_name || 'Supplier'} | Status: ${po.status || 'Draft'}`);
      });
    }

    const drivers = driversRes.data || [];
    const vehicles = vehiclesRes.data || [];
    if (drivers.length > 0 || vehicles.length > 0) {
      lines.push(`\nTransport & Crew Assignments: ${drivers.length} driver day-entries, ${vehicles.length} vehicle day-entries assigned.`);
    }

    // Existing tour tasks (so Rohan knows what is already open/completed and avoids duplicate task proposals)
    if (Array.isArray(tourTasks) && tourTasks.length > 0) {
      lines.push(`\nExisting Internal Tour Tasks (${tourTasks.length} — DO NOT duplicate already-open tasks):`);
      tourTasks.slice(0, 20).forEach((tk) => {
        lines.push(
          `  - Task #${tk.taskNo} [${tk.status.toUpperCase()} | ${tk.priority}] "${tk.title}" — Assigned to: ${tk.assignedToName}${tk.dueAt ? ` (Due: ${tk.dueAt.split('T')[0]})` : ''}`
        );
      });
    }

    // Recent cross-channel communication memory (Email + WhatsApp) for this tour
    try {
      const { data: recentComms } = await db
        .from('ai_spoc_email_drafts')
        .select('channel, sender_name, subject, incoming_snippet, draft_body_text, status, received_at')
        .eq('matched_tour_id', tourId)
        .neq('status', 'ignored')
        .order('received_at', { ascending: false })
        .limit(4);

      if (recentComms && recentComms.length > 0) {
        lines.push(`\nRecent Cross-Channel Tour Communications (Email & WhatsApp):`);
        recentComms.forEach((c: any) => {
          const ch = (c.channel || 'email').toUpperCase();
          lines.push(
            `  - [${ch} | ${c.status} | ${String(c.received_at || '').split('T')[0]}] ${c.sender_name || 'Sender'}: "${c.subject}" — ${(c.incoming_snippet || '').slice(0, 140)}`
          );
        });
      }
    } catch {
      // non-fatal
    }

    // Customer financial status ONLY for tourist-facing replies
    if (senderCategory === 'tourist') {
      const invoices = invoicesRes.data || [];
      const payments = paymentsRes.data || [];
      if (invoices.length > 0 || payments.length > 0) {
        const totalInvoiced = invoices.reduce((s: number, inv: any) => s + Number(inv.total_amount || 0), 0);
        const totalPaid = payments.reduce((s: number, p: any) => s + Number(p.amount || 0), 0);
        lines.push(`\nCustomer Billing Summary (Customer-facing only):`);
        invoices.forEach((inv: any) => {
          lines.push(`  - Invoice ${inv.invoice_number}: ${inv.currency || 'USD'} ${Number(inv.total_amount || 0).toFixed(2)} (${inv.status}, Due: ${inv.due_date || 'N/A'})`);
        });
        lines.push(`  - Total Invoiced: USD ${totalInvoiced.toFixed(2)} | Total Received: USD ${totalPaid.toFixed(2)} | Balance: USD ${Math.max(0, totalInvoiced - totalPaid).toFixed(2)}`);
      }
    }

    // Supplier invoice & payment records ONLY for supplier-facing replies, strictly vendor-scoped in code
    if (senderCategory === 'supplier' && canReadFinancials && pos.length > 0) {
      try {
        const poIds = pos.map((po: any) => po.id).filter(Boolean);
        const [supInvRes, supPayByPoRes, supPayEmailsRes] = await Promise.all([
          db
            .from('supplier_invoices')
            .select('id, purchase_order_id, invoice_number, invoice_type, invoice_date, due_date, amount, currency, status, is_tallied, discrepancy_amount, approved_at')
            .in('purchase_order_id', poIds),
          db
            .from('supplier_payments')
            .select('id, purchase_order_id, supplier_invoice_id, payment_date, amount, currency, payment_method, payment_reference, notes, is_refund, refund_reason, refund_description')
            .in('purchase_order_id', poIds),
          db
            .from('supplier_payment_emails')
            .select('id, purchase_order_id, supplier_invoice_id, supplier_payment_id, recipient_email, subject, status, sent_at')
            .eq('tour_id', tourId),
        ]);

        const allSupInvoices = supInvRes.data || [];
        const allSupInvoiceIds = allSupInvoices.map((i: any) => i.id).filter(Boolean);

        const [supItemsRes, supPayByInvRes] = await Promise.all([
          allSupInvoiceIds.length > 0
            ? db
                .from('supplier_invoice_items')
                .select('id, supplier_invoice_id, description, quantity, unit_price, total_price')
                .in('supplier_invoice_id', allSupInvoiceIds)
            : Promise.resolve({ data: [] }),
          allSupInvoiceIds.length > 0
            ? db
                .from('supplier_payments')
                .select('id, purchase_order_id, supplier_invoice_id, payment_date, amount, currency, payment_method, payment_reference, notes, is_refund, refund_reason, refund_description')
                .in('supplier_invoice_id', allSupInvoiceIds)
            : Promise.resolve({ data: [] }),
        ]);

        // Dedupe supplier payments matched by PO or by invoice
        const payMap = new Map<string, any>();
        [...(supPayByPoRes.data || []), ...(supPayByInvRes.data || [])].forEach((p: any) => {
          if (p?.id) payMap.set(p.id, p);
        });
        const allSupPayments = Array.from(payMap.values());
        const allSupItems = supItemsRes.data || [];
        const allSupEmails = supPayEmailsRes.data || [];

        // Vendor-scoping firewall: only expose records belonging to THIS sender's PO(s)
        const senderEmailLower = (senderContext?.senderEmail || '').toLowerCase();
        const senderDom = senderEmailLower.includes('@') ? senderEmailLower.split('@')[1] : '';
        const GENERIC_DOMS = new Set(['gmail.com', 'yahoo.com', 'hotmail.com', 'outlook.com', 'icloud.com', 'live.com', 'nilathra.com']);
        const senderHaystack = `${senderContext?.senderName || ''} ${senderEmailLower} ${senderContext?.subject || ''} ${senderContext?.bodyText || ''}`.toLowerCase();
        const STOP_WORDS = new Set(['hotel', 'hotels', 'resort', 'resorts', 'villa', 'villas', 'ceylon', 'lanka', 'sri', 'private', 'limited', 'ltd', 'pvt', 'tours', 'travels', 'travel', 'collection', 'group', 'boutique', 'beach', 'club', 'estate', 'bungalow']);

        let scopedPos: any[] = [];
        if (pos.length === 1) {
          scopedPos = pos;
        } else {
          scopedPos = pos.filter((po: any) => {
            const poNum = String(po.po_number || '').trim().toLowerCase();
            if (poNum.length >= 4 && senderHaystack.includes(poNum)) return true;

            const poInvs = allSupInvoices.filter((inv: any) => inv.purchase_order_id === po.id);
            if (
              poInvs.some((inv: any) => {
                const invNum = String(inv.invoice_number || '').trim().toLowerCase();
                return invNum.length >= 4 && senderHaystack.includes(invNum);
              })
            ) {
              return true;
            }

            const poEmails = allSupEmails.filter((em: any) => em.purchase_order_id === po.id);
            if (
              senderEmailLower &&
              poEmails.some((em: any) => {
                const rec = String(em.recipient_email || '').toLowerCase();
                return rec.includes(senderEmailLower) || (senderDom && !GENERIC_DOMS.has(senderDom) && rec.includes(`@${senderDom}`));
              })
            ) {
              return true;
            }

            const vendorTokens = String(po.vendor_name || '')
              .toLowerCase()
              .split(/[^a-z0-9]+/)
              .filter((tok) => tok.length >= 4 && !STOP_WORDS.has(tok));
            if (vendorTokens.some((tok) => senderHaystack.includes(tok))) {
              return true;
            }

            return false;
          });
        }

        if (scopedPos.length === 0) {
          lines.push(
            `\nSupplier Payment Records (FIREWALL): Multiple suppliers exist on this tour and this sender could not be unambiguously scoped to a single PO. Do NOT quote supplier financial figures; flag for Finance verification.`
          );
        } else {
          lines.push(`\nSupplier Invoices, Payments & Remittance History (Scoped to this vendor ONLY — NEVER disclose to tourists or other vendors):`);
          scopedPos.forEach((po: any) => {
            const poInvs = allSupInvoices.filter((inv: any) => inv.purchase_order_id === po.id);
            const poInvIdSet = new Set(poInvs.map((i: any) => i.id));
            const poPays = allSupPayments
              .filter((p: any) => p.purchase_order_id === po.id || (p.supplier_invoice_id && poInvIdSet.has(p.supplier_invoice_id)))
              .sort((a: any, b: any) => String(a.payment_date || '').localeCompare(String(b.payment_date || '')));
            const poEmails = allSupEmails
              .filter((e: any) => e.purchase_order_id === po.id || (e.supplier_invoice_id && poInvIdSet.has(e.supplier_invoice_id)))
              .sort((a: any, b: any) => String(b.sent_at || '').localeCompare(String(a.sent_at || '')));

            lines.push(`  [Vendor: ${po.vendor_name || 'Supplier'} | PO: ${po.po_number || 'N/A'} | PO Status: ${po.status || 'N/A'}${po.payment_terms ? ` | Terms: ${po.payment_terms}` : ''}]`);

            if (poInvs.length === 0) {
              lines.push(`    Invoices: None recorded yet against this PO.`);
            } else {
              poInvs.forEach((inv: any) => {
                const curr = inv.currency || 'USD';
                const tallyNote = inv.is_tallied ? 'Tallied' : 'Not yet tallied';
                const discNote = Number(inv.discrepancy_amount || 0) !== 0 ? `, Discrepancy: ${curr} ${Number(inv.discrepancy_amount).toFixed(2)}` : '';
                lines.push(
                  `    - Invoice #${inv.invoice_number || 'N/A'} (${inv.invoice_type || 'Invoice'}): ${curr} ${Number(inv.amount || 0).toFixed(2)} | Status: ${inv.status || 'Pending'} | Date: ${inv.invoice_date || 'N/A'} | Due: ${inv.due_date || 'N/A'} | ${tallyNote}${discNote}`
                );
                const invItems = allSupItems.filter((it: any) => it.supplier_invoice_id === inv.id);
                invItems.slice(0, 12).forEach((it: any) => {
                  lines.push(
                    `        • ${it.description || 'Item'}: Qty ${it.quantity ?? 1} × ${curr} ${Number(it.unit_price || 0).toFixed(2)} = ${curr} ${Number(it.total_price || 0).toFixed(2)}`
                  );
                });
              });
            }

            if (poPays.length === 0) {
              lines.push(`    Payments Recorded: None recorded yet.`);
            } else {
              const totalInvoiced = poInvs.reduce((s: number, inv: any) => s + Number(inv.amount || 0), 0);
              const totalPaidNet = poPays.reduce((s: number, p: any) => s + Number(p.amount || 0), 0);
              const curr = poPays[0]?.currency || poInvs[0]?.currency || 'USD';
              lines.push(`    Payments Recorded (${poPays.length}):`);
              poPays.forEach((p: any) => {
                const pCurr = p.currency || curr;
                const kind = p.is_refund ? `REFUND (${p.refund_reason || 'Refund'})` : (p.payment_method || 'Payment');
                lines.push(
                  `      - ${p.payment_date || 'N/A'}: ${pCurr} ${Number(p.amount || 0).toFixed(2)} via ${kind}${p.payment_reference ? ` | Ref: ${p.payment_reference}` : ''}${p.notes ? ` | Note: ${String(p.notes).slice(0, 120)}` : ''}`
                );
              });
              lines.push(
                `    Payment Summary: Total Invoiced ${curr} ${totalInvoiced.toFixed(2)} | Net Paid ${curr} ${totalPaidNet.toFixed(2)} | Remaining Balance ${curr} ${Math.max(0, totalInvoiced - totalPaidNet).toFixed(2)}`
              );
            }

            if (poEmails.length > 0) {
              lines.push(`    Remittance / Payment Advice Emails Sent (${poEmails.length}):`);
              poEmails.slice(0, 5).forEach((em: any) => {
                const sentDate = em.sent_at ? String(em.sent_at).split('T')[0] : 'N/A';
                lines.push(`      - ${sentDate} to ${em.recipient_email || 'N/A'} | Status: ${em.status || 'sent'} | Subject: "${em.subject || ''}"`);
              });
            }
          });
        }
      } catch (err) {
        console.warn('Could not load supplier payment context for SPOC:', err);
      }
    }

    return lines.join('\n');
  }

  /**
   * Core AI Triage + Reply Drafting Engine for a single Gmail message.
   */
  private static async triageAndDraftSingleMessage(params: {
    agent: any;
    knowledgeText: string;
    message: GmailMessage;
    activeTours: SpocTourOptionDTO[];
    supplierEmailsByTour: Map<string, Set<string>>;
    supplierDomainsByTour?: Map<string, Set<string>>;
    poNumbersByTour: Map<string, Set<string>>;
    tourDetailsForPrompt?: Map<string, { hotels: string[]; companions: string[]; poNumbers: string[] }>;
    assignableUsers?: TaskUserOptionDTO[];
    forcedTourId?: string | null;
    extraInstructions?: string;
  }): Promise<SpocEmailDraftDTO> {
    const {
      agent,
      knowledgeText,
      message,
      activeTours,
      supplierEmailsByTour,
      supplierDomainsByTour,
      poNumbersByTour,
      tourDetailsForPrompt,
      assignableUsers = [],
      forcedTourId,
      extraInstructions,
    } = params;

    const db = createAdminClient();
    const senderEmail = extractEmailAddress(message.replyTo || message.from);
    const senderName = extractSenderName(message.from);
    const receivingAlias = extractReceivingNilathraAlias(message.to, message.cc, message.deliveredTo);
    const rawBodyText = (message.bodyText || stripHtmlToPlainText(message.bodyHtml || '') || message.snippet || '').slice(0, 6000);
    // Download & store any Gmail email attachments permanently in Supabase Storage
    const storedAttachments =
      message.attachments && message.attachments.length > 0
        ? await gmailService.downloadAndStoreAttachments(message).catch(() => [])
        : [];
    const attachmentMarkers = storedAttachments.map((att) =>
      att.isImage ? `[MEDIA_IMAGE:${att.url}]` : `[MEDIA_FILE:${att.url}|${att.filename}]`
    );
    const bodyText =
      attachmentMarkers.length > 0
        ? `${rawBodyText}\n\n${attachmentMarkers.join('\n')}`
        : rawBodyText;
    const attachmentNamesLine =
      storedAttachments.length > 0
        ? `\n[Attachments received: ${storedAttachments.map((a) => a.filename).join(', ')}]`
        : '';

    // 1. Fetch full Gmail thread history so the SPOC reads prior back-and-forth
    const threadMsgs = await gmailService.getThreadMessages(message.threadId);
    const threadTranscript = threadMsgs
      .slice(-6)
      .map((m, idx) => {
        const txt = (m.bodyText || stripHtmlToPlainText(m.bodyHtml || '') || m.snippet || '').slice(0, 1400);
        return `[Message ${idx + 1} | ${m.date} | From: ${m.from} | To: ${m.to}]\n${txt}${idx === threadMsgs.slice(-6).length - 1 ? attachmentNamesLine : ''}`;
      })
      .join('\n\n---\n\n');

    // 2. Deterministic multi-signal tour pre-matching
    let preMatchedTour: SpocTourOptionDTO | undefined;
    let preCategory: SpocSenderCategory | undefined;
    let preConfidence = 0;
    let preReason = '';

    if (forcedTourId) {
      preMatchedTour = activeTours.find((t) => t.id === forcedTourId);
      preConfidence = 100;
      preReason = 'Manually linked to this tour by Admin/SPOC.';
    } else {
      // Check prior draft in same Gmail thread
      const { data: priorThreadDraft } = await db
        .from('ai_spoc_email_drafts')
        .select('matched_tour_id, sender_category')
        .eq('gmail_thread_id', message.threadId)
        .not('matched_tour_id', 'is', null)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (priorThreadDraft?.matched_tour_id) {
        preMatchedTour = activeTours.find((t) => t.id === priorThreadDraft.matched_tour_id);
        if (preMatchedTour) {
          preCategory = priorThreadDraft.sender_category as SpocSenderCategory;
          preConfidence = 98;
          preReason = 'Matched via existing Gmail thread linked to this tour.';
        }
      }

      // Check exact tourist email match
      if (!preMatchedTour && senderEmail) {
        const touristMatch = activeTours.find((t) => t.tourist_email === senderEmail);
        if (touristMatch) {
          preMatchedTour = touristMatch;
          preCategory = 'tourist';
          preConfidence = 98;
          preReason = `Exact match with Lead Guest email (${senderEmail}).`;
        }
      }

      // Check exact supplier/hotel email or PO number match
      if (!preMatchedTour && senderEmail) {
        const combinedTextUpper = `${message.subject} ${bodyText}`.toUpperCase();
        for (const t of activeTours) {
          const poSet = poNumbersByTour.get(t.id);
          if (poSet) {
            for (const poNum of poSet) {
              if (poNum.length >= 4 && combinedTextUpper.includes(poNum)) {
                preMatchedTour = t;
                preCategory = 'supplier';
                preConfidence = 96;
                preReason = `Matched Purchase Order reference (${poNum}) in email.`;
                break;
              }
            }
          }
          if (preMatchedTour) break;
          const supSet = supplierEmailsByTour.get(t.id);
          if (supSet && supSet.has(senderEmail)) {
            preMatchedTour = t;
            preCategory = 'supplier';
            preConfidence = 94;
            preReason = `Exact match with hotel/supplier email (${senderEmail}) linked to this tour.`;
            break;
          }
        }

        // If still unmatched, check supplier email domain + guest name mention
        if (!preMatchedTour && supplierDomainsByTour) {
          const senderDomain = senderEmail.split('@')[1]?.toLowerCase();
          if (senderDomain) {
            const domainMatches = activeTours.filter((t) => supplierDomainsByTour.get(t.id)?.has(senderDomain));
            if (domainMatches.length === 1) {
              preMatchedTour = domainMatches[0];
              preCategory = 'supplier';
              preConfidence = 88;
              preReason = `Matched supplier domain (@${senderDomain}) uniquely linked to this tour.`;
            } else if (domainMatches.length > 1) {
              const lowerAll = `${message.subject} ${bodyText}`.toLowerCase();
              const byGuestName = domainMatches.find((t) => {
                const parts = t.tourist_name.toLowerCase().split(/\s+/).filter((p) => p.length >= 3);
                return parts.some((p) => lowerAll.includes(p));
              });
              if (byGuestName) {
                preMatchedTour = byGuestName;
                preCategory = 'supplier';
                preConfidence = 92;
                preReason = `Matched supplier domain (@${senderDomain}) + guest name (${byGuestName.tourist_name}).`;
              }
            }
          }
        }
      }
    }

    // 3. Load firewalled full live tour context if pre-matched
    let deepTourContext = '';
    if (preMatchedTour) {
      deepTourContext = await this.buildFirewalledTourContext(
        preMatchedTour.id,
        preCategory || 'tourist',
        preMatchedTour,
        agent.allowed_tools,
        { senderEmail, senderName, subject: message.subject, bodyText }
      );
    }

    const activeToursDirectory = activeTours
      .slice(0, 50)
      .map((t) => {
        const det = tourDetailsForPrompt?.get(t.id);
        const hotelsStr = det?.hotels?.length ? ` | Hotels: ${det.hotels.slice(0, 5).join(', ')}` : '';
        const compStr = det?.companions?.length ? ` | Companions: ${det.companions.slice(0, 6).join(', ')}` : '';
        const poStr = det?.poNumbers?.length ? ` | POs: ${det.poNumbers.slice(0, 5).join(', ')}` : '';
        const spocStr = t.assigned_spoc_id
          ? `${t.assigned_spoc_name || 'Assigned Agent'} (User ID: ${t.assigned_spoc_id})`
          : 'Unassigned';
        return `- Tour ID: ${t.id} | Guest: ${t.tourist_name} (${t.tourist_email || 'no email'}) | Dates: ${t.start_date || 'TBD'} to ${t.end_date || 'TBD'} | Status: ${t.status} | Assigned Tour Agent: ${spocStr}${hotelsStr}${compStr}${poStr}`;
      })
      .join('\n');

    const staffDirectory = assignableUsers
      .map((u) => `- User ID: ${u.id} | Name: ${u.name} | Role: ${u.role || 'staff'}`)
      .join('\n');

    const systemPrompt = `${agent.persona_prompt}

${knowledgeText ? `=== KNOWLEDGE BASE ===\n${knowledgeText}\n` : ''}
You MUST respond with a single valid JSON object matching this exact schema:
{
  "sender_category": "tourist" | "supplier" | "inquiry" | "noise",
  "matched_tour_id": "UUID of matched tour or null if unmatched/noise",
  "match_confidence": 0-100,
  "match_reasoning": "1 sentence explaining why this tour/category was chosen",
  "detected_intent": "Short 3-7 word label of what the sender wants",
  "urgency": "low" | "normal" | "high" | "urgent",
  "thread_summary": "1-2 sentence summary of the email thread so far",
  "spoc_briefing_notes": "Concise internal briefing for the approving Admin/Tour SPOC explaining the tour state and why you drafted this reply",
  "risk_flags": ["Array of any risks, unconfirmed items, price/date changes, or approvals the human SPOC must verify before sending"],
  "proposed_tasks": [
    {
      "title": "Short imperative follow-up task title (e.g. 'Record deposit receipt from guest' or 'Confirm early check-in with Amanwella')",
      "description": "Clear operational details extracted from the email so the assignee can act immediately",
      "target_team": "finance" | "spoc" | "operations" | "admin",
      "recommended_assignee_id": "Matching User ID from the Staff Directory below (pick a finance user for payment/invoice/settlement tasks, the assigned Tour SPOC for itinerary/hotel/guest requests, or admin for escalations), or null",
      "recommended_assignee_name": "Name of recommended assignee",
      "priority": "low" | "medium" | "high" | "urgent",
      "due_in_days": 1,
      "step_key": "payment" | "hotel-selection" | "ai-builder" | "transport-selection" | "tourist-data" | "general"
    }
  ],
  "draft_subject": "Reply subject line (start with Re: unless already prefixed)",
  "draft_body_text": "Complete, poised, ready-to-send email reply body in clean plain text with blank lines between paragraphs (NO markdown asterisks, NO JSON, NO placeholder brackets like [Insert X] unless clearly flagged in risk_flags). If sender_category is 'noise', return an empty string."
}
Only include items in proposed_tasks when the email genuinely triggers a concrete human follow-up action (e.g. finance payment/invoice verification, hotel booking change, flight update, driver/transfer adjustment, special dietary/VIP arrangement). Return [] if no follow-up task is needed.
SUPPLIER PAYMENT RULE: For supplier/hotel payment or invoice inquiries, ONLY cite already-recorded invoice statuses, payment dates, amounts, reference numbers, and remittance emails from the Supplier Invoices, Payments & Remittance History section. NEVER promise a new payment date or commit to a transfer without Finance approval — if an invoice is unpaid, partially paid, or disputed, acknowledge receipt politely, note the balance in spoc_briefing_notes / risk_flags, and propose a Finance task with the invoice number and balance due.`;

    const userPrompt = `=== INBOUND EMAIL TO TRIAGE ===
From: ${message.from}
Sender Email: ${senderEmail}
To: ${message.to}
CC: ${message.cc || 'None'}
Receiving Nilathra Alias: ${receivingAlias}
Date: ${message.date}
Subject: ${message.subject}

=== FULL THREAD TRANSCRIPT (CHRONOLOGICAL) ===
${threadTranscript || bodyText}

=== DETERMINISTIC PRE-MATCH ===
${preMatchedTour ? `Pre-Matched Tour: ${preMatchedTour.label} (ID: ${preMatchedTour.id}) | Category: ${preCategory || 'auto-detect'} | Confidence: ${preConfidence}% | Reason: ${preReason}` : 'No exact email/PO pre-match found. Inspect active tours directory below to see if the email mentions a guest name, hotel, or dates.'}

${deepTourContext ? `${deepTourContext}\n` : ''}
=== ACTIVE TOURS DIRECTORY ===
${activeToursDirectory || 'No active tours found.'}

=== STAFF DIRECTORY (FOR TASK ROUTING) ===
${staffDirectory || 'No staff directory available.'}

${extraInstructions ? `=== ADDITIONAL INSTRUCTIONS FROM ADMIN / SPOC ===\n${extraInstructions}\n` : ''}
Analyze the email, classify sender_category (use "noise" ONLY for automated newsletters, marketing promos, social notifications, or system alerts that need no reply), verify/select matched_tour_id, propose any concrete internal follow-up tasks for Finance / Tour SPOC / Operations, and draft the ideal reply respecting the strict Tourist vs Supplier confidentiality firewall.`;

    const llmRes = await this.callLlm({
      provider: (agent.model_provider || 'gemini') as AiModelProvider,
      modelName: agent.model_name || 'gemini-2.5-flash',
      systemPrompt,
      userPrompt,
    });

    const parsed = extractJsonObject(llmRes.text);
    const finalCategory: SpocSenderCategory = ['tourist', 'supplier', 'inquiry', 'noise'].includes(parsed.sender_category)
      ? parsed.sender_category
      : (preCategory || 'inquiry');

    const finalTourId: string | null =
      forcedTourId ||
      (parsed.matched_tour_id && activeTours.some((t) => t.id === parsed.matched_tour_id)
        ? parsed.matched_tour_id
        : preMatchedTour?.id || null);

    const matchedTour = finalTourId ? activeTours.find((t) => t.id === finalTourId) : undefined;

    // If AI discovered a tour match that wasn't pre-matched, do a quick 2nd-pass draft with full firewalled tour context!
    let finalParsed = parsed;
    let totalPromptTokens = llmRes.promptTokens;
    let totalCompletionTokens = llmRes.completionTokens;

    if (matchedTour && !preMatchedTour && finalCategory !== 'noise') {
      const freshContext = await this.buildFirewalledTourContext(
        matchedTour.id,
        finalCategory,
        matchedTour,
        agent.allowed_tools,
        { senderEmail, senderName, subject: message.subject, bodyText }
      );
      const secondPass = await this.callLlm({
        provider: (agent.model_provider || 'gemini') as AiModelProvider,
        modelName: agent.model_name || 'gemini-2.5-flash',
        systemPrompt,
        userPrompt: `${userPrompt}\n\n=== VERIFIED LIVE TOUR CONTEXT (USE THIS AS AUTHORITATIVE SOURCE) ===\n${freshContext}\n\nNow refine your briefing, risk_flags, and draft_body_text using the verified live tour data above.`,
      });
      finalParsed = extractJsonObject(secondPass.text);
      totalPromptTokens += secondPass.promptTokens;
      totalCompletionTokens += secondPass.completionTokens;
    }

    const costUsd = estimateCostUsd(agent.model_name || 'gemini-2.5-flash', totalPromptTokens, totalCompletionTokens);
    const draftBodyText = String(finalParsed.draft_body_text || '').trim();
    const draftSubject =
      String(finalParsed.draft_subject || '').trim() ||
      (message.subject.toLowerCase().startsWith('re:') ? message.subject : `Re: ${message.subject}`);

    const draftStatus: SpocDraftStatus = finalCategory === 'noise' ? 'ignored' : 'pending_approval';
    const receivedAtIso =
      message.internalDate && Number(message.internalDate) > 0
        ? new Date(Number(message.internalDate)).toISOString()
        : new Date().toISOString();

    const validUserIds = new Set(assignableUsers.map((u) => u.id));
    const userById = new Map(assignableUsers.map((u) => [u.id, u]));
    const firstFinanceUser = assignableUsers.find((u) => (u.role || '').toLowerCase().includes('finance'));

    const rawProposed = Array.isArray(finalParsed.proposed_tasks)
      ? finalParsed.proposed_tasks
      : Array.isArray(finalParsed.suggested_actions)
        ? finalParsed.suggested_actions
        : [];

    const structuredProposedTasks: SpocProposedTaskDTO[] = rawProposed
      .map((item: any, idx: number): SpocProposedTaskDTO | null => {
        if (typeof item === 'string') {
          const t = item.trim();
          if (!t) return null;
          const isFin = /payment|invoice|deposit|refund|receipt|balance|pro\s*forma|rate|cost|settle/i.test(t);
          const recId = isFin ? (firstFinanceUser?.id || null) : (matchedTour?.assigned_spoc_id || null);
          return {
            id: `pt-${Date.now()}-${idx}`,
            title: t.length > 110 ? `${t.slice(0, 107)}...` : t,
            description: t,
            target_team: isFin ? 'finance' : 'spoc',
            recommended_assignee_id: recId,
            recommended_assignee_name: recId ? (userById.get(recId)?.name || matchedTour?.assigned_spoc_name || null) : null,
            priority: 'medium',
            due_date: new Date(Date.now() + 2 * 86400000).toISOString().split('T')[0],
            step_key: isFin ? 'payment' : 'general',
            created_task_id: null,
            created_task_no: null,
          };
        }
        if (!item || typeof item !== 'object' || !item.title) return null;
        const targetTeam = ['finance', 'spoc', 'operations', 'admin'].includes(item.target_team)
          ? item.target_team
          : 'spoc';
        let assigneeId: string | null =
          item.recommended_assignee_id && validUserIds.has(item.recommended_assignee_id)
            ? item.recommended_assignee_id
            : null;
        if (!assigneeId && targetTeam === 'finance' && firstFinanceUser) {
          assigneeId = firstFinanceUser.id;
        } else if (!assigneeId && targetTeam === 'spoc' && matchedTour?.assigned_spoc_id && validUserIds.has(matchedTour.assigned_spoc_id)) {
          assigneeId = matchedTour.assigned_spoc_id;
        }
        const dueDays = Math.max(0, Math.min(60, Number(item.due_in_days ?? 2)));
        const dueDate = new Date(Date.now() + dueDays * 86400000).toISOString().split('T')[0];

        return {
          id: `pt-${Date.now()}-${idx}`,
          title: String(item.title).trim(),
          description: String(item.description || item.title).trim(),
          target_team: targetTeam,
          recommended_assignee_id: assigneeId,
          recommended_assignee_name: assigneeId ? (userById.get(assigneeId)?.name || item.recommended_assignee_name || null) : (item.recommended_assignee_name || null),
          priority: (['low', 'medium', 'high', 'urgent'].includes(item.priority) ? item.priority : 'medium') as TaskPriority,
          due_date: dueDate,
          step_key: String(item.step_key || (targetTeam === 'finance' ? 'payment' : 'general')),
          created_task_id: null,
          created_task_no: null,
        };
      })
      .filter((x: SpocProposedTaskDTO | null): x is SpocProposedTaskDTO => x !== null);

    const recordPayload = {
      agent_id: agent.id,
      gmail_message_id: message.id,
      gmail_thread_id: message.threadId,
      message_id_header: message.messageIdHeader || null,
      sender_email: senderEmail || message.from,
      sender_name: senderName || null,
      recipient_alias: receivingAlias,
      cc_header: message.cc || null,
      subject: message.subject || '(No Subject)',
      received_at: receivedAtIso,
      incoming_snippet: message.snippet || null,
      incoming_body_text: bodyText,
      thread_summary: finalParsed.thread_summary || null,
      sender_category: finalCategory,
      matched_tour_id: matchedTour?.id || null,
      matched_tour_label: matchedTour?.label || null,
      assigned_spoc_id: matchedTour?.assigned_spoc_id || null,
      assigned_spoc_name: matchedTour?.assigned_spoc_name || null,
      assigned_spoc_email: matchedTour?.assigned_spoc_email || null,
      match_confidence: Math.min(100, Math.max(0, Number(finalParsed.match_confidence ?? preConfidence ?? 0))),
      match_reasoning: finalParsed.match_reasoning || preReason || null,
      detected_intent: finalParsed.detected_intent || null,
      urgency: (['low', 'normal', 'high', 'urgent'].includes(finalParsed.urgency) ? finalParsed.urgency : 'normal') as SpocUrgency,
      spoc_briefing_notes: finalParsed.spoc_briefing_notes || null,
      risk_flags: Array.isArray(finalParsed.risk_flags) ? finalParsed.risk_flags.map(String) : [],
      suggested_actions: structuredProposedTasks,
      draft_from_alias: receivingAlias,
      draft_to: senderEmail || message.from,
      draft_cc: buildReplyAllCc({
        senderEmail: senderEmail || message.from,
        receivingAlias,
        toHeader: message.to,
        ccHeader: message.cc,
        deliveredTo: message.deliveredTo,
      }),
      draft_subject: draftSubject,
      draft_body_html: plainTextToEmailHtml(draftBodyText),
      draft_body_text: draftBodyText,
      status: draftStatus,
      model_used: `${agent.model_provider}/${agent.model_name}`,
      prompt_tokens: totalPromptTokens,
      completion_tokens: totalCompletionTokens,
      estimated_cost_usd: costUsd,
      updated_at: new Date().toISOString(),
    };

    const { data: saved, error: saveErr } = await db
      .from('ai_spoc_email_drafts')
      .upsert(recordPayload, { onConflict: 'gmail_message_id' })
      .select('*')
      .single();

    if (saveErr) throw saveErr;
    return mapDraftRow(saved);
  }

  /**
   * Scans inbound Gmail messages routed to @nilathra.com, skips already-triaged IDs,
   * and generates approval-ready SPOC replies.
   */
  static async scanInboxAndDraftReplies(options?: {
    maxResults?: number;
    unreadOnly?: boolean;
    skipAuthCheck?: boolean;
  }): Promise<SpocInboxScanResultDTO> {
    if (!options?.skipAuthCheck) {
      await this.assertSpocOrAdminAccess();
    }

    const db = createAdminClient();
    const { data: agent } = await db
      .from('ai_agents')
      .select('*')
      .eq('slug', 'concierge-spoc')
      .maybeSingle();

    if (!agent) {
      throw new Error('Concierge SPOC agent not found. Please run the create_concierge_spoc_agent.sql migration first.');
    }

    const knowledgeEntries = await AiWorkforceService.listKnowledge(agent.id).catch(() => []);
    const knowledgeText = knowledgeEntries
      .filter((k) => k.is_active)
      .map((k) => `### ${k.title} (${k.category})\n${k.content}`)
      .join('\n\n');

    const inbound = await gmailService.getRecentInboundForSpoc(
      options?.maxResults ?? 12,
      options?.unreadOnly ?? false
    );

    if (inbound.length === 0) {
      return {
        scannedCount: 0,
        newlyDraftedCount: 0,
        ignoredNoiseCount: 0,
        skippedAlreadyProcessedCount: 0,
        errors: [],
        draftsCreated: [],
      };
    }

    const msgIds = inbound.map((m) => m.id);
    const { data: existingRows } = await db
      .from('ai_spoc_email_drafts')
      .select('gmail_message_id')
      .in('gmail_message_id', msgIds);

    const existingSet = new Set((existingRows || []).map((r: any) => r.gmail_message_id));
    const freshMessages = inbound.filter((m) => !existingSet.has(m.id));

    if (freshMessages.length === 0) {
      return {
        scannedCount: inbound.length,
        newlyDraftedCount: 0,
        ignoredNoiseCount: 0,
        skippedAlreadyProcessedCount: inbound.length,
        errors: [],
        draftsCreated: [],
      };
    }

    const [{ tours, supplierEmailsByTour, supplierDomainsByTour, poNumbersByTour, tourDetailsForPrompt }, assignableUsers] = await Promise.all([
      this.listActiveToursForSpoc(),
      TaskService.listAssignableUsers().catch(() => []),
    ]);

    const draftsCreated: SpocEmailDraftDTO[] = [];
    const errors: string[] = [];
    let ignoredNoiseCount = 0;

    // Process up to 6 fresh emails per sweep to stay well within Vercel 60s timeout
    for (const msg of freshMessages.slice(0, 6)) {
      try {
        const draft = await this.triageAndDraftSingleMessage({
          agent,
          knowledgeText,
          message: msg,
          activeTours: tours,
          supplierEmailsByTour,
          supplierDomainsByTour,
          poNumbersByTour,
          tourDetailsForPrompt,
          assignableUsers,
        });
        if (draft.status === 'ignored') {
          ignoredNoiseCount++;
        } else {
          draftsCreated.push(draft);
        }
      } catch (err: any) {
        console.error(`SPOC triage failed for message ${msg.id}:`, err);
        errors.push(`"${msg.subject}": ${err?.message || 'Triage failed'}`);
      }
    }

    return {
      scannedCount: inbound.length,
      newlyDraftedCount: draftsCreated.length,
      ignoredNoiseCount,
      skippedAlreadyProcessedCount: existingSet.size,
      errors,
      draftsCreated,
    };
  }

  /**
   * Triages a real-time inbound WhatsApp message (from Meta Cloud API webhook),
   * matches by phone number / prior chat / active tours directory, loads firewalled
   * live tour context + cross-channel memory, and queues a WhatsApp-formatted reply
   * draft for Admin or assigned Tour SPOC approval.
   */
  static async triageInboundWhatsAppMessage(
    msg: InboundWhatsAppMessage,
    options?: { forcedTourId?: string | null; extraInstructions?: string }
  ): Promise<SpocEmailDraftDTO | null> {
    const db = createAdminClient();
    const messageKey = msg.wamid.startsWith('wa:') ? msg.wamid : `wa:${msg.wamid}`;
    const phoneDigits = WhatsAppService.normalizePhoneDigits(msg.fromPhone);
    const threadKey = `wa:${phoneDigits || msg.fromPhone}`;
    const isExplicitRedraft = Boolean(options?.forcedTourId || options?.extraInstructions);

    const formatWaTime = (iso: string) => {
      const d = new Date(iso);
      if (Number.isNaN(d.getTime())) return iso;
      return d.toLocaleString('en-US', {
        timeZone: 'Asia/Colombo',
        day: 'numeric',
        month: 'short',
        hour: 'numeric',
        minute: '2-digit',
        hour12: true,
      });
    };

    const senderDisplay = msg.senderName || `+${phoneDigits}`;
    const formattedEntry = `[${formatWaTime(msg.timestampIso)} · ${senderDisplay}]\n${msg.text}`;

    // Deduplicate & check if an open pending_approval draft already exists for this sender
    let mergeTargetDraft: any = null;
    if (!isExplicitRedraft) {
      const { data: existing } = await db
        .from('ai_spoc_email_drafts')
        .select('id')
        .eq('gmail_message_id', messageKey)
        .maybeSingle();
      if (existing) return null;

      const { data: openPending } = await db
        .from('ai_spoc_email_drafts')
        .select('*')
        .eq('gmail_thread_id', threadKey)
        .eq('channel', 'whatsapp')
        .eq('status', 'pending_approval')
        .order('received_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (openPending) {
        const mergedWamids = String(openPending.cc_header || '')
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);
        if (
          openPending.message_id_header === msg.wamid ||
          mergedWamids.includes(msg.wamid) ||
          mergedWamids.includes(messageKey)
        ) {
          // Duplicate webhook delivery of a message already merged into this draft
          return null;
        }
        mergeTargetDraft = openPending;
      }
    }

    // Build combined incoming body text (merging sequential messages from the same sender into one card)
    let combinedIncomingBody: string;
    if (isExplicitRedraft) {
      combinedIncomingBody = msg.text;
    } else if (mergeTargetDraft) {
      const prevBody = String(mergeTargetDraft.incoming_body_text || mergeTargetDraft.incoming_snippet || '').trim();
      const prevAlreadyTimestamped = prevBody.startsWith('[');
      const prevHeader = `[${formatWaTime(mergeTargetDraft.received_at || mergeTargetDraft.created_at)} · ${mergeTargetDraft.sender_name || senderDisplay}]`;
      const normalizedPrev = prevBody
        ? prevAlreadyTimestamped
          ? prevBody
          : `${prevHeader}\n${prevBody}`
        : '';
      combinedIncomingBody = normalizedPrev
        ? `${normalizedPrev}\n\n${formattedEntry}`
        : formattedEntry;
    } else {
      combinedIncomingBody = formattedEntry;
    }

    const mergedWamidsList = Array.from(
      new Set([
        ...String(mergeTargetDraft?.cc_header || '')
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        ...(mergeTargetDraft?.message_id_header ? [String(mergeTargetDraft.message_id_header)] : []),
        msg.wamid,
      ])
    ).join(',');

    const { data: agent } = await db
      .from('ai_agents')
      .select('*')
      .eq('slug', 'concierge-spoc')
      .maybeSingle();

    if (!agent || !agent.is_active) return null;

    const [knowledgeEntries, tourIndex, assignableUsers, priorChatRes] = await Promise.all([
      AiWorkforceService.listKnowledge(agent.id).catch(() => []),
      this.listActiveToursForSpoc(),
      TaskService.listAssignableUsers().catch(() => []),
      db
        .from('ai_spoc_email_drafts')
        .select('id, incoming_body_text, draft_body_text, status, received_at, matched_tour_id, sender_category')
        .eq('gmail_thread_id', threadKey)
        .order('received_at', { ascending: true })
        .limit(8),
    ]);

    const knowledgeText = knowledgeEntries
      .filter((k) => k.is_active)
      .map((k) => `### ${k.title} (${k.category})\n${k.content}`)
      .join('\n\n');

    // Exclude the mergeTargetDraft itself from priorMsgs so it isn't duplicated in the prompt
    const priorMsgs = (priorChatRes.data || []).filter((m: any) => !mergeTargetDraft || m.id !== mergeTargetDraft.id);
    const chatTranscript = [
      ...priorMsgs.map(
        (m: any, idx: number) =>
          `[WhatsApp ${idx + 1} | ${m.received_at}]\nGuest: ${m.incoming_body_text || ''}${m.status === 'approved_sent' && m.draft_body_text ? `\nNilathra Reply: ${m.draft_body_text}` : ''}`
      ),
      `[Latest Inbound WhatsApp | ${msg.timestampIso}]\nFrom: ${senderDisplay} (+${phoneDigits})\nMessages:\n${combinedIncomingBody}`,
    ].join('\n\n---\n\n');

    // Deterministic phone-number & thread matching
    let preMatchedTour: SpocTourOptionDTO | undefined;
    let preCategory: SpocSenderCategory | undefined;
    let preConfidence = 0;
    let preReason = '';

    if (options?.forcedTourId) {
      preMatchedTour = tourIndex.tours.find((t) => t.id === options.forcedTourId);
      preConfidence = 100;
      preReason = 'Manually linked to this tour by Admin/SPOC.';
    } else {
      const priorTourRow = [...priorMsgs].reverse().find((m: any) => m.matched_tour_id);
      if (priorTourRow?.matched_tour_id) {
        preMatchedTour = tourIndex.tours.find((t) => t.id === priorTourRow.matched_tour_id);
        if (preMatchedTour) {
          preCategory = (priorTourRow.sender_category as SpocSenderCategory) || 'tourist';
          preConfidence = 96;
          preReason = 'Matched via prior WhatsApp conversation linked to this tour.';
        }
      }

      if (!preMatchedTour) {
        const phoneMatch = tourIndex.tours.find((t) => phoneDigitsMatch(t.tourist_phone, msg.fromPhone));
        if (phoneMatch) {
          preMatchedTour = phoneMatch;
          preCategory = 'tourist';
          preConfidence = 98;
          preReason = `Exact match with Lead Guest phone number (${phoneMatch.tourist_phone}).`;
        }
      }
    }

    let deepTourContext = '';
    if (preMatchedTour) {
      deepTourContext = await this.buildFirewalledTourContext(
        preMatchedTour.id,
        preCategory || 'tourist',
        preMatchedTour,
        agent.allowed_tools,
        { senderName: msg.senderName || '', bodyText: msg.text }
      );
    }

    const activeToursDirectory = tourIndex.tours
      .slice(0, 50)
      .map((t) => {
        const det = tourIndex.tourDetailsForPrompt.get(t.id);
        const hotelsStr = det?.hotels?.length ? ` | Hotels: ${det.hotels.slice(0, 5).join(', ')}` : '';
        const compStr = det?.companions?.length ? ` | Companions: ${det.companions.slice(0, 6).join(', ')}` : '';
        const spocStr = t.assigned_spoc_id
          ? `${t.assigned_spoc_name || 'Assigned Agent'} (User ID: ${t.assigned_spoc_id})`
          : 'Unassigned';
        return `- Tour ID: ${t.id} | Guest: ${t.tourist_name} (Phone: ${t.tourist_phone || 'N/A'}) | Dates: ${t.start_date || 'TBD'} to ${t.end_date || 'TBD'} | Status: ${t.status} | Assigned Tour Agent: ${spocStr}${hotelsStr}${compStr}`;
      })
      .join('\n');

    const staffDirectory = assignableUsers
      .map((u) => `- User ID: ${u.id} | Name: ${u.name} | Role: ${u.role || 'staff'}`)
      .join('\n');

    const systemPrompt = `${agent.persona_prompt}

${knowledgeText ? `=== KNOWLEDGE BASE ===\n${knowledgeText}\n` : ''}
CHANNEL: WHATSAPP CONCIERGE (+94 77 727 8282)
Write warm, poised, luxury WhatsApp replies:
- Keep replies concise & mobile-friendly (2 to 5 short sentences or crisp short bullets).
- NO email subject lines, NO "Dear Sir/Madam", NO formal letter signatures. Start warmly (e.g., "Hi Sarah," or "Warm greetings from Nilathra Collection!").
- If this is a brand-new inquiry (unmatched to any active tour), warmly welcome them, answer their question concisely, and politely ask for their preferred travel dates, number of guests, and travel style so we can curate a bespoke Sri Lanka proposal — and propose a follow-up task for an Agent/Admin to create a new Trip Request.
- Strictly enforce the Tourist vs Supplier confidentiality firewall (never expose supplier net costs to guests).

You MUST respond with a single valid JSON object matching this exact schema:
{
  "sender_category": "tourist" | "supplier" | "inquiry" | "noise",
  "matched_tour_id": "UUID of matched tour or null if new inquiry/unmatched",
  "match_confidence": 0-100,
  "match_reasoning": "1 sentence explaining why this tour/category was chosen",
  "detected_intent": "Short 3-7 word label of what the sender wants",
  "urgency": "low" | "normal" | "high" | "urgent",
  "thread_summary": "1-2 sentence summary of the WhatsApp chat so far",
  "spoc_briefing_notes": "Concise internal briefing for the approving Admin/Tour SPOC",
  "risk_flags": ["Array of any risks, unconfirmed items, date/hotel changes, or escalations to verify before sending"],
  "proposed_tasks": [
    {
      "title": "Short imperative follow-up task title",
      "description": "Operational details from the WhatsApp message",
      "target_team": "finance" | "spoc" | "operations" | "admin",
      "recommended_assignee_id": "Matching User ID from Staff Directory or null",
      "recommended_assignee_name": "Name of recommended assignee",
      "priority": "low" | "medium" | "high" | "urgent",
      "due_in_days": 1,
      "step_key": "payment" | "hotel-selection" | "ai-builder" | "transport-selection" | "tourist-data" | "general"
    }
  ],
  "draft_body_text": "Ready-to-send WhatsApp reply in clean plain text (concise, warm, mobile-friendly). Empty string only if sender_category is 'noise'."
}`;

    const userPrompt = `=== INBOUND WHATSAPP MESSAGE ===
From: ${msg.senderName || 'WhatsApp User'} (+${phoneDigits})
Received: ${msg.timestampIso}
Message: ${msg.text}

=== WHATSAPP CONVERSATION HISTORY ===
${chatTranscript}

=== DETERMINISTIC PRE-MATCH ===
${preMatchedTour ? `Pre-Matched Tour: ${preMatchedTour.label} (ID: ${preMatchedTour.id}) | Confidence: ${preConfidence}% | Reason: ${preReason}` : 'No exact phone match found. Check if the message mentions a guest name, hotel, or dates from the active tours directory below, or classify as "inquiry" if this is a brand-new travel inquiry.'}

${deepTourContext ? `${deepTourContext}\n` : ''}
=== ACTIVE TOURS DIRECTORY ===
${activeToursDirectory || 'No active tours found.'}

=== STAFF DIRECTORY (FOR TASK ROUTING) ===
${staffDirectory || 'No staff directory available.'}

${options?.extraInstructions ? `=== ADDITIONAL INSTRUCTIONS FROM ADMIN / SPOC ===\n${options.extraInstructions}\n` : ''}
Draft the best WhatsApp concierge reply and propose any concrete internal follow-up tasks.`;

    let finalParsed: any = {};
    let totalPromptTokens = 0;
    let totalCompletionTokens = 0;
    let aiFailureReason: string | null = null;

    try {
      const llmRes = await this.callLlm({
        provider: (agent.model_provider || 'gemini') as AiModelProvider,
        modelName: agent.model_name || 'gemini-2.5-flash',
        systemPrompt,
        userPrompt,
      });
      finalParsed = extractJsonObject(llmRes.text);
      totalPromptTokens = llmRes.promptTokens;
      totalCompletionTokens = llmRes.completionTokens;
    } catch (llmErr: any) {
      // Never drop a live customer WhatsApp message — still save it to Pending Approval so the team sees it!
      aiFailureReason = llmErr?.message || 'AI drafting temporarily unavailable';
      console.error('WhatsApp AI drafting failed, saving raw message to Pending Approval:', aiFailureReason);
      finalParsed = {
        sender_category: preCategory || 'inquiry',
        matched_tour_id: preMatchedTour?.id || null,
        match_confidence: preConfidence || 0,
        match_reasoning: preReason || 'Saved directly to queue because AI drafting was temporarily unavailable.',
        detected_intent: 'Needs manual reply (AI busy)',
        urgency: 'high',
        thread_summary: msg.text.slice(0, 200),
        spoc_briefing_notes: `AI drafting encountered a temporary error (${aiFailureReason}). Click "Regenerate Draft" or type your reply directly.`,
        risk_flags: ['AI auto-drafting failed — review incoming message and click Regenerate or reply manually.'],
        proposed_tasks: [],
        draft_body_text: '',
      };
    }

    const finalCategory: SpocSenderCategory = ['tourist', 'supplier', 'inquiry', 'noise'].includes(finalParsed.sender_category)
      ? finalParsed.sender_category
      : (preCategory || 'inquiry');

    const finalTourId: string | null =
      options?.forcedTourId ||
      (finalParsed.matched_tour_id && tourIndex.tours.some((t) => t.id === finalParsed.matched_tour_id)
        ? finalParsed.matched_tour_id
        : preMatchedTour?.id || null);

    const matchedTour = finalTourId ? tourIndex.tours.find((t) => t.id === finalTourId) : undefined;

    if (matchedTour && !preMatchedTour && finalCategory !== 'noise') {
      const freshContext = await this.buildFirewalledTourContext(
        matchedTour.id,
        finalCategory,
        matchedTour,
        agent.allowed_tools,
        { senderName: msg.senderName || '', bodyText: msg.text }
      );
      const secondPass = await this.callLlm({
        provider: (agent.model_provider || 'gemini') as AiModelProvider,
        modelName: agent.model_name || 'gemini-2.5-flash',
        systemPrompt,
        userPrompt: `${userPrompt}\n\n=== VERIFIED LIVE TOUR CONTEXT ===\n${freshContext}\n\nRefine your briefing, risk_flags, proposed_tasks, and WhatsApp reply using the live tour data above.`,
      });
      finalParsed = extractJsonObject(secondPass.text);
      totalPromptTokens += secondPass.promptTokens;
      totalCompletionTokens += secondPass.completionTokens;
    }

    const validUserIds = new Set(assignableUsers.map((u) => u.id));
    const userById = new Map(assignableUsers.map((u) => [u.id, u]));
    const firstFinanceUser = assignableUsers.find((u) => (u.role || '').toLowerCase().includes('finance'));

    const rawProposed = Array.isArray(finalParsed.proposed_tasks) ? finalParsed.proposed_tasks : [];
    const structuredProposedTasks: SpocProposedTaskDTO[] = rawProposed
      .map((item: any, idx: number): SpocProposedTaskDTO | null => {
        if (!item || typeof item !== 'object' || !item.title) return null;
        const targetTeam = ['finance', 'spoc', 'operations', 'admin'].includes(item.target_team)
          ? item.target_team
          : 'spoc';
        let assigneeId: string | null =
          item.recommended_assignee_id && validUserIds.has(item.recommended_assignee_id)
            ? item.recommended_assignee_id
            : null;
        if (!assigneeId && targetTeam === 'finance' && firstFinanceUser) {
          assigneeId = firstFinanceUser.id;
        } else if (!assigneeId && targetTeam === 'spoc' && matchedTour?.assigned_spoc_id && validUserIds.has(matchedTour.assigned_spoc_id)) {
          assigneeId = matchedTour.assigned_spoc_id;
        }
        const dueDays = Math.max(0, Math.min(60, Number(item.due_in_days ?? 1)));
        const dueDate = new Date(Date.now() + dueDays * 86400000).toISOString().split('T')[0];

        return {
          id: `pt-wa-${Date.now()}-${idx}`,
          title: String(item.title).trim(),
          description: String(item.description || item.title).trim(),
          target_team: targetTeam,
          recommended_assignee_id: assigneeId,
          recommended_assignee_name: assigneeId ? (userById.get(assigneeId)?.name || item.recommended_assignee_name || null) : (item.recommended_assignee_name || null),
          priority: (['low', 'medium', 'high', 'urgent'].includes(item.priority) ? item.priority : 'medium') as TaskPriority,
          due_date: dueDate,
          step_key: String(item.step_key || (targetTeam === 'finance' ? 'payment' : 'general')),
          created_task_id: null,
          created_task_no: null,
        };
      })
      .filter((x: SpocProposedTaskDTO | null): x is SpocProposedTaskDTO => x !== null);

    const draftBodyText = String(finalParsed.draft_body_text || '').trim();
    const costUsd = estimateCostUsd(agent.model_name || 'gemini-2.5-flash', totalPromptTokens, totalCompletionTokens);
    const subjectLine = `WhatsApp: ${msg.text.slice(0, 70)}${msg.text.length > 70 ? '...' : ''}`;

    const cleanSnippet = combinedIncomingBody
      .replace(/\[MEDIA_(?:IMAGE|FILE):[^\]]+\]/g, '[Attachment]')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 240);

    const recordPayload = {
      agent_id: agent.id,
      channel: 'whatsapp',
      gmail_message_id: messageKey,
      gmail_thread_id: threadKey,
      message_id_header: msg.wamid,
      sender_email: `+${phoneDigits}`,
      sender_phone: `+${phoneDigits}`,
      sender_name: msg.senderName || mergeTargetDraft?.sender_name || `+${phoneDigits}`,
      recipient_alias: 'WhatsApp (+94 77 727 8282)',
      cc_header: mergedWamidsList || null,
      subject: subjectLine,
      received_at: msg.timestampIso,
      incoming_snippet: cleanSnippet,
      incoming_body_text: combinedIncomingBody,
      thread_summary: finalParsed.thread_summary || null,
      sender_category: finalCategory,
      matched_tour_id: matchedTour?.id || mergeTargetDraft?.matched_tour_id || null,
      matched_tour_label: matchedTour?.label || mergeTargetDraft?.matched_tour_label || null,
      assigned_spoc_id: matchedTour?.assigned_spoc_id || mergeTargetDraft?.assigned_spoc_id || null,
      assigned_spoc_name: matchedTour?.assigned_spoc_name || mergeTargetDraft?.assigned_spoc_name || null,
      assigned_spoc_email: matchedTour?.assigned_spoc_email || mergeTargetDraft?.assigned_spoc_email || null,
      match_confidence: Math.min(100, Math.max(0, Number(finalParsed.match_confidence ?? preConfidence ?? 0))),
      match_reasoning: finalParsed.match_reasoning || preReason || null,
      detected_intent: finalParsed.detected_intent || null,
      urgency: (['low', 'normal', 'high', 'urgent'].includes(finalParsed.urgency) ? finalParsed.urgency : 'normal') as SpocUrgency,
      spoc_briefing_notes: finalParsed.spoc_briefing_notes || null,
      risk_flags: Array.isArray(finalParsed.risk_flags) ? finalParsed.risk_flags.map(String) : [],
      suggested_actions: structuredProposedTasks,
      draft_from_alias: 'WhatsApp Business',
      draft_to: `+${phoneDigits}`,
      draft_cc: null,
      draft_subject: subjectLine,
      draft_body_html: plainTextToEmailHtml(draftBodyText),
      draft_body_text: draftBodyText,
      status: mergeTargetDraft ? 'pending_approval' : (finalCategory === 'noise' ? 'ignored' : 'pending_approval'),
      error_message: aiFailureReason,
      model_used: `${agent.model_provider}/${agent.model_name}`,
      prompt_tokens: totalPromptTokens,
      completion_tokens: totalCompletionTokens,
      estimated_cost_usd: costUsd,
      updated_at: new Date().toISOString(),
    };

    const { data: saved, error: saveErr } = mergeTargetDraft
      ? await db
          .from('ai_spoc_email_drafts')
          .update(recordPayload)
          .eq('id', mergeTargetDraft.id)
          .select('*')
          .single()
      : await db
          .from('ai_spoc_email_drafts')
          .upsert(recordPayload, { onConflict: 'gmail_message_id' })
          .select('*')
          .single();

    if (saveErr) throw saveErr;
    return mapDraftRow(saved);
  }

  /**
   * Lists SPOC email drafts visible to the current user (Admins see all;
   * Agents/Supervisors see drafts for their assigned tours + unassigned inquiries).
   */
  static async listDrafts(statusFilter?: SpocDraftStatus | 'all'): Promise<{
    drafts: SpocEmailDraftDTO[];
    actor: SpocActor;
  }> {
    const actor = await this.assertSpocOrAdminAccess();
    const db = createAdminClient();

    let query = db
      .from('ai_spoc_email_drafts')
      .select('*')
      .order('received_at', { ascending: false })
      .limit(100);

    if (statusFilter && statusFilter !== 'all') {
      query = query.eq('status', statusFilter);
    }

    const { data, error } = await query;
    if (error) throw error;

    let drafts = (data || []).map(mapDraftRow);

    // Backfill live assigned agent from tours.agent_id / requests.admin_assigned_to for any matched draft missing SPOC info
    const needsSpocHydration = drafts.some((d) => d.matched_tour_id && !d.assigned_spoc_id);
    if (needsSpocHydration) {
      try {
        const { tours } = await this.listActiveToursForSpoc();
        const tourById = new Map(tours.map((t) => [t.id, t]));
        drafts = drafts.map((d) => {
          if (d.matched_tour_id && !d.assigned_spoc_id) {
            const matched = tourById.get(d.matched_tour_id);
            if (matched?.assigned_spoc_id) {
              return {
                ...d,
                assigned_spoc_id: matched.assigned_spoc_id,
                assigned_spoc_name: matched.assigned_spoc_name,
                assigned_spoc_email: matched.assigned_spoc_email,
              };
            }
          }
          return d;
        });
      } catch {
        // non-fatal hydration fallback
      }
    }

    if (!actor.isAdmin) {
      drafts = drafts.filter((d) => !d.assigned_spoc_id || d.assigned_spoc_id === actor.userId);
    }

    // Consolidate multiple pending_approval WhatsApp drafts from the same sender into ONE sender card
    const formatWaStamp = (iso: string) => {
      const dt = new Date(iso);
      if (Number.isNaN(dt.getTime())) return iso;
      return dt.toLocaleString('en-US', {
        timeZone: 'Asia/Colombo',
        day: 'numeric',
        month: 'short',
        hour: 'numeric',
        minute: '2-digit',
        hour12: true,
      });
    };

    const waPendingBySender = new Map<string, SpocEmailDraftDTO[]>();
    const nonGrouped: SpocEmailDraftDTO[] = [];

    for (const d of drafts) {
      if (d.channel === 'whatsapp' && d.status === 'pending_approval') {
        const senderKey =
          WhatsAppService.normalizePhoneDigits(d.sender_phone || d.draft_to || d.sender_email) ||
          d.gmail_thread_id ||
          d.id;
        if (!waPendingBySender.has(senderKey)) waPendingBySender.set(senderKey, []);
        waPendingBySender.get(senderKey)!.push(d);
      } else {
        nonGrouped.push(d);
      }
    }

    const consolidatedWa: SpocEmailDraftDTO[] = [];
    for (const group of waPendingBySender.values()) {
      if (group.length === 1) {
        consolidatedWa.push(group[0]);
        continue;
      }
      // Sort oldest -> newest so messages read naturally top-to-bottom
      const chrono = [...group].sort(
        (a, b) => new Date(a.received_at || a.created_at).getTime() - new Date(b.received_at || b.created_at).getTime()
      );
      const latest = chrono[chrono.length - 1];
      const combinedBody = chrono
        .map((item) => {
          const raw = String(item.incoming_body_text || item.incoming_snippet || '').trim();
          if (!raw) return '';
          if (raw.startsWith('[')) return raw;
          return `[${formatWaStamp(item.received_at || item.created_at)} · ${item.sender_name || item.sender_phone || 'Guest'}]\n${raw}`;
        })
        .filter(Boolean)
        .join('\n\n');

      const cleanSnippet = combinedBody
        .replace(/\[MEDIA_(?:IMAGE|FILE):[^\]]+\]/g, '[Attachment]')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 240);

      consolidatedWa.push({
        ...latest,
        subject: `${latest.subject} (${chrono.length} messages)`,
        incoming_body_text: combinedBody,
        incoming_snippet: cleanSnippet,
      });
    }

    const finalDrafts = [...nonGrouped, ...consolidatedWa].sort(
      (a, b) => new Date(b.received_at || b.created_at).getTime() - new Date(a.received_at || a.created_at).getTime()
    );

    return { drafts: finalDrafts, actor };
  }

  /**
   * Saves manual edits to a pending draft before approval.
   */
  static async updateDraft(draftId: string, dto: UpdateSpocDraftDTO): Promise<SpocEmailDraftDTO> {
    const actor = await this.assertSpocOrAdminAccess();
    const db = createAdminClient();

    const { data: existing, error: fetchErr } = await db
      .from('ai_spoc_email_drafts')
      .select('*')
      .eq('id', draftId)
      .single();

    if (fetchErr || !existing) throw new Error('Draft not found.');
    const mapped = mapDraftRow(existing);
    this.assertCanActOnDraft(actor, mapped);

    const html = dto.draft_body_html || plainTextToEmailHtml(dto.draft_body_text);

    const { data: updated, error: updErr } = await db
      .from('ai_spoc_email_drafts')
      .update({
        draft_from_alias: dto.draft_from_alias.trim(),
        draft_to: dto.draft_to.trim(),
        draft_cc: dto.draft_cc?.trim() || null,
        draft_subject: dto.draft_subject.trim(),
        draft_body_text: dto.draft_body_text,
        draft_body_html: html,
        updated_at: new Date().toISOString(),
      })
      .eq('id', draftId)
      .select('*')
      .single();

    if (updErr) throw updErr;
    return mapDraftRow(updated);
  }

  /**
   * Re-links a draft to a specific tour (optional) and regenerates the reply
   * with fresh live tour context + optional human instructions.
   */
  static async redraftWithInstructions(
    draftId: string,
    options: { tourId?: string | null; instructions?: string }
  ): Promise<SpocEmailDraftDTO> {
    const actor = await this.assertSpocOrAdminAccess();
    const db = createAdminClient();

    const { data: existing, error: fetchErr } = await db
      .from('ai_spoc_email_drafts')
      .select('*')
      .eq('id', draftId)
      .single();

    if (fetchErr || !existing) throw new Error('Draft not found.');
    const mapped = mapDraftRow(existing);
    this.assertCanActOnDraft(actor, mapped);

    const targetTourId = options.tourId !== undefined ? options.tourId : mapped.matched_tour_id;

    // Handle WhatsApp channel re-drafts
    if (mapped.channel === 'whatsapp') {
      const redrafted = await this.triageInboundWhatsAppMessage(
        {
          wamid: mapped.gmail_message_id.replace(/^wa:/, ''),
          fromPhone: mapped.sender_phone || mapped.sender_email,
          senderName: mapped.sender_name || '',
          text: mapped.incoming_body_text || mapped.incoming_snippet || '',
          timestampIso: mapped.received_at,
          messageType: 'text',
        },
        {
          forcedTourId: targetTourId,
          extraInstructions: options.instructions,
        }
      );
      if (!redrafted) throw new Error('Failed to regenerate WhatsApp draft.');
      return redrafted;
    }

    const { data: agent } = await db
      .from('ai_agents')
      .select('*')
      .eq('slug', 'concierge-spoc')
      .single();
    if (!agent) throw new Error('Concierge SPOC agent not found.');

    const [knowledgeEntries, msgDetails, tourIndex, assignableUsers] = await Promise.all([
      AiWorkforceService.listKnowledge(agent.id).catch(() => []),
      gmailService.getMessageDetails(mapped.gmail_message_id),
      this.listActiveToursForSpoc(),
      TaskService.listAssignableUsers().catch(() => []),
    ]);

    const knowledgeText = knowledgeEntries
      .filter((k) => k.is_active)
      .map((k) => `### ${k.title} (${k.category})\n${k.content}`)
      .join('\n\n');

    const fallbackMsg: GmailMessage = msgDetails || {
      id: mapped.gmail_message_id,
      threadId: mapped.gmail_thread_id,
      snippet: mapped.incoming_snippet || '',
      internalDate: String(new Date(mapped.received_at).getTime()),
      subject: mapped.subject,
      from: mapped.sender_name ? `${mapped.sender_name} <${mapped.sender_email}>` : mapped.sender_email,
      to: mapped.recipient_alias,
      cc: mapped.cc_header || '',
      date: mapped.received_at,
      isUnread: true,
      bodyText: mapped.incoming_body_text || '',
      messageIdHeader: mapped.message_id_header || '',
    };

    return this.triageAndDraftSingleMessage({
      agent,
      knowledgeText,
      message: fallbackMsg,
      activeTours: tourIndex.tours,
      supplierEmailsByTour: tourIndex.supplierEmailsByTour,
      supplierDomainsByTour: tourIndex.supplierDomainsByTour,
      poNumbersByTour: tourIndex.poNumbersByTour,
      tourDetailsForPrompt: tourIndex.tourDetailsForPrompt,
      assignableUsers,
      forcedTourId: targetTourId,
      extraInstructions: options.instructions,
    });
  }

  /**
   * Creates one or more real tasks in the Nilathra Task Manager (tour_tasks) from
   * a Concierge SPOC email draft (e.g. assigning Finance, Tour SPOC, or Admin)
   * and records the created task ID/number back on the draft so it is never duplicated.
   */
  static async createTasksFromSpocDraft(
    draftId: string,
    tasksToCreate: Array<{
      proposedTaskId?: string;
      title: string;
      description?: string;
      assignedTo: string;
      priority: TaskPriority;
      dueDate?: string | null;
      stepKey?: string;
      targetTeam?: 'finance' | 'spoc' | 'operations' | 'admin';
    }>
  ): Promise<{ draft: SpocEmailDraftDTO; createdTasks: TaskDTO[] }> {
    const actor = await this.assertSpocOrAdminAccess();
    const db = createAdminClient();

    const { data: existing, error: fetchErr } = await db
      .from('ai_spoc_email_drafts')
      .select('*')
      .eq('id', draftId)
      .single();

    if (fetchErr || !existing) throw new Error('Draft not found.');
    const draft = mapDraftRow(existing);
    this.assertCanActOnDraft(actor, draft);

    const updatedProposed: SpocProposedTaskDTO[] = [...draft.proposed_tasks];
    const createdTasks: TaskDTO[] = [];

    for (const item of tasksToCreate) {
      const cleanTitle = (item.title || '').trim();
      if (!cleanTitle || !item.assignedTo) continue;

      const emailTrace = `\n\n---\nSource: Concierge SPOC Email from ${draft.sender_name ? `${draft.sender_name} <${draft.sender_email}>` : draft.sender_email}\nSubject: ${draft.subject}`;
      const fullDescription = `${(item.description || cleanTitle).trim()}${emailTrace}`;

      const created = await TaskService.createTask(
        {
          tourId: draft.matched_tour_id || null,
          title: cleanTitle,
          description: fullDescription,
          stepKey: item.stepKey || 'general',
          priority: item.priority || 'medium',
          assignedTo: item.assignedTo,
          dueAt: item.dueDate ? new Date(`${item.dueDate}T17:00:00Z`).toISOString() : null,
          requiresReview: false,
          points: 10,
        },
        actor.userId
      );
      createdTasks.push(created);

      // Mark matching proposed task as created (or append if it was a custom task)
      const matchIdx = item.proposedTaskId
        ? updatedProposed.findIndex((p) => p.id === item.proposedTaskId)
        : -1;

      if (matchIdx >= 0) {
        updatedProposed[matchIdx] = {
          ...updatedProposed[matchIdx],
          title: cleanTitle,
          description: item.description || updatedProposed[matchIdx].description,
          recommended_assignee_id: item.assignedTo,
          recommended_assignee_name: created.assignedToName,
          priority: item.priority,
          due_date: item.dueDate || null,
          created_task_id: created.id,
          created_task_no: created.taskNo,
        };
      } else {
        updatedProposed.push({
          id: `custom-${Date.now()}-${created.taskNo}`,
          title: cleanTitle,
          description: item.description || cleanTitle,
          target_team: item.targetTeam || 'spoc',
          recommended_assignee_id: item.assignedTo,
          recommended_assignee_name: created.assignedToName,
          priority: item.priority,
          due_date: item.dueDate || null,
          step_key: item.stepKey || 'general',
          created_task_id: created.id,
          created_task_no: created.taskNo,
        });
      }
    }

    const { data: savedRow, error: saveErr } = await db
      .from('ai_spoc_email_drafts')
      .update({
        suggested_actions: updatedProposed,
        updated_at: new Date().toISOString(),
      })
      .eq('id', draftId)
      .select('*')
      .single();

    if (saveErr) throw saveErr;
    return { draft: mapDraftRow(savedRow), createdTasks };
  }

  /**
   * Approves and dispatches the reply via Gmail API using the configured
   * verified "Send Mail As" @nilathra.com alias, keeping the Gmail thread intact.
   */
  static async approveAndSendDraft(
    draftId: string,
    override?: UpdateSpocDraftDTO,
    markInboundRead = true
  ): Promise<SpocEmailDraftDTO> {
    const actor = await this.assertSpocOrAdminAccess();
    const db = createAdminClient();

    const { data: existing, error: fetchErr } = await db
      .from('ai_spoc_email_drafts')
      .select('*')
      .eq('id', draftId)
      .single();

    if (fetchErr || !existing) throw new Error('Draft not found.');
    let draft = mapDraftRow(existing);
    this.assertCanActOnDraft(actor, draft);

    if (draft.status === 'approved_sent') {
      throw new Error('This reply has already been approved and sent.');
    }

    if (override) {
      draft = await this.updateDraft(draftId, override);
    }

    let sendRes: { success: boolean; sentMessageId?: string; error?: string };

    if (draft.channel === 'whatsapp') {
      sendRes = await WhatsAppService.sendTextMessage({
        toPhone: draft.draft_to || draft.sender_phone || '',
        bodyText: draft.draft_body_text || '',
        replyToWamid: draft.message_id_header || draft.gmail_message_id,
      });
      if (sendRes.success && markInboundRead) {
        await WhatsAppService.markMessageAsRead(draft.message_id_header || draft.gmail_message_id);
      }
    } else {
      const fromHeader = draft.draft_from_alias.includes('<')
        ? draft.draft_from_alias
        : `Nilathra Collection Concierge <${draft.draft_from_alias}>`;

      sendRes = await gmailService.sendThreadedReply({
        threadId: draft.gmail_thread_id,
        to: draft.draft_to,
        cc: draft.draft_cc || undefined,
        fromAlias: fromHeader,
        subject: draft.draft_subject,
        originalMessageId: draft.message_id_header || undefined,
        replyHtml: draft.draft_body_html || plainTextToEmailHtml(draft.draft_body_text || ''),
      });
      if (sendRes.success && markInboundRead && draft.gmail_message_id) {
        await gmailService.markAsRead(draft.gmail_message_id).catch(() => {});
      }
    }

    if (!sendRes.success) {
      await db
        .from('ai_spoc_email_drafts')
        .update({
          status: 'failed',
          error_message: sendRes.error || `Failed to send ${draft.channel} reply.`,
          updated_at: new Date().toISOString(),
        })
        .eq('id', draftId);
      throw new Error(sendRes.error || `Failed to send ${draft.channel} reply.`);
    }

    // Clear temporary cached email attachments from Supabase Storage once the reply is sent
    const cleanedBodyText =
      draft.channel !== 'whatsapp'
        ? await this.cleanupTemporaryEmailAttachments(draft.incoming_body_text)
        : undefined;

    const { data: updated, error: updErr } = await db
      .from('ai_spoc_email_drafts')
      .update({
        status: 'approved_sent',
        approved_by: actor.userId,
        approved_by_name: actor.displayName,
        approved_at: new Date().toISOString(),
        sent_gmail_message_id: sendRes.sentMessageId || null,
        error_message: null,
        ...(cleanedBodyText !== undefined ? { incoming_body_text: cleanedBodyText } : {}),
        updated_at: new Date().toISOString(),
      })
      .eq('id', draftId)
      .select('*')
      .single();

    if (updErr) throw updErr;

    // If this was a WhatsApp sender card, also clear any other pending_approval rows for the same sender
    // so replying once resolves all grouped messages from that sender together.
    if (draft.channel === 'whatsapp' && draft.gmail_thread_id) {
      await db
        .from('ai_spoc_email_drafts')
        .update({
          status: 'approved_sent',
          draft_body_text: null,
          draft_body_html: null,
          approved_by: actor.userId,
          approved_by_name: actor.displayName,
          approved_at: new Date().toISOString(),
          sent_gmail_message_id: sendRes.sentMessageId || null,
          updated_at: new Date().toISOString(),
        })
        .eq('channel', 'whatsapp')
        .eq('gmail_thread_id', draft.gmail_thread_id)
        .eq('status', 'pending_approval')
        .neq('id', draftId);
    }

    return mapDraftRow(updated);
  }

  /**
   * Deletes temporary cached email attachments (email-attachments/*) from Supabase Storage
   * after an email draft is replied to or dismissed, keeping storage clean since originals remain in Gmail.
   */
  private static async cleanupTemporaryEmailAttachments(
    incomingBodyText?: string | null
  ): Promise<string | undefined> {
    if (!incomingBodyText) return undefined;
    const storagePathRegex = /\/storage\/v1\/object\/public\/payment-proofs\/(email-attachments\/[^|\]]+)/g;
    const paths = new Set<string>();
    let m: RegExpExecArray | null;
    while ((m = storagePathRegex.exec(incomingBodyText)) !== null) {
      if (m[1]) paths.add(decodeURIComponent(m[1].trim()));
    }
    if (paths.size === 0) return undefined;

    try {
      const db = createAdminClient();
      await db.storage.from('payment-proofs').remove(Array.from(paths));
    } catch (err) {
      console.error('Failed to clean up temporary email attachments:', err);
    }

    return incomingBodyText
      .replace(/\[MEDIA_IMAGE:https?:\/\/[^\]]*email-attachments\/[^\]]+\]/g, '[Email image attachment cleared after reply — available in original email]')
      .replace(/\[MEDIA_FILE:https?:\/\/[^\]]*email-attachments\/[^|\]]+\|([^\]]*)\]/g, '[Email attachment "$1" cleared after reply — available in original email]')
      .replace(/\[MEDIA_FILE:https?:\/\/[^\]]*email-attachments\/[^\]]+\]/g, '[Email attachment cleared after reply — available in original email]');
  }

  /**
   * Rejects or dismisses a drafted reply (never sends).
   */
  static async rejectDraft(draftId: string, reason?: string): Promise<SpocEmailDraftDTO> {
    const actor = await this.assertSpocOrAdminAccess();
    const db = createAdminClient();

    const { data: existing, error: fetchErr } = await db
      .from('ai_spoc_email_drafts')
      .select('*')
      .eq('id', draftId)
      .single();

    if (fetchErr || !existing) throw new Error('Draft not found.');
    const draft = mapDraftRow(existing);
    this.assertCanActOnDraft(actor, draft);

    // Clear temporary cached email attachments from Supabase Storage when dismissed
    const cleanedBodyText =
      draft.channel !== 'whatsapp'
        ? await this.cleanupTemporaryEmailAttachments(draft.incoming_body_text)
        : undefined;

    const { data: updated, error: updErr } = await db
      .from('ai_spoc_email_drafts')
      .update({
        status: 'rejected',
        rejection_reason: reason?.trim() || null,
        approved_by: actor.userId,
        approved_by_name: actor.displayName,
        approved_at: new Date().toISOString(),
        ...(cleanedBodyText !== undefined ? { incoming_body_text: cleanedBodyText } : {}),
        updated_at: new Date().toISOString(),
      })
      .eq('id', draftId)
      .select('*')
      .single();

    if (updErr) throw updErr;

    // If dismissing a WhatsApp sender card, also dismiss any other pending_approval rows for that same sender
    if (draft.channel === 'whatsapp' && draft.gmail_thread_id) {
      await db
        .from('ai_spoc_email_drafts')
        .update({
          status: 'rejected',
          rejection_reason: reason?.trim() || 'Dismissed with grouped sender card',
          approved_by: actor.userId,
          approved_by_name: actor.displayName,
          approved_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
        .eq('channel', 'whatsapp')
        .eq('gmail_thread_id', draft.gmail_thread_id)
        .eq('status', 'pending_approval')
        .neq('id', draftId);
    }

    return mapDraftRow(updated);
  }
}
