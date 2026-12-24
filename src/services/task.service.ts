import { createAdminClient } from '@/utils/supabase/admin';
import type {
    TaskDTO, CreateTaskDTO, UpdateTaskDTO, TaskTemplateDTO, TaskTemplateInputDTO, TaskCategoryDTO,
    TaskCommentDTO, TaskEventDTO, TaskUserOptionDTO, TaskFiltersDTO, LeaderboardEntryDTO, TaskTourOptionDTO,
    OperationTaskLinkDTO, CreateOperationTaskDTO,
} from '@/dtos/task.dto';
import type { TaskStatus } from '@/types/types';

const TASK_SELECT = `*, tour:tours(tour_code, title, status, start_date, end_date, request_id)`;

export class TaskService {
    private static db() { return createAdminClient(); }

    private static todayIsoDate(): string {
        return new Date().toLocaleDateString('en-CA');
    }

    private static isCancelledStatus(status?: string | null): boolean {
        const st = String(status || '').trim().toLowerCase();
        return st === 'cancelled' || st === 'canceled';
    }

    private static isTourActiveOrFuture(
        tour?: { status?: string | null; start_date?: string | null; end_date?: string | null; request_id?: string | null } | null,
        requestStatusById?: Record<string, string | null>
    ): boolean {
        if (!tour) return false;
        if (this.isCancelledStatus(tour.status)) return false;
        if (tour.request_id && requestStatusById && this.isCancelledStatus(requestStatusById[tour.request_id])) {
            return false;
        }
        const today = this.todayIsoDate();
        if (tour.end_date) {
            return String(tour.end_date).slice(0, 10) >= today;
        }
        if (tour.start_date) {
            return String(tour.start_date).slice(0, 10) >= today;
        }
        return false;
    }

    private static async fetchRequestStatuses(requestIds: (string | null | undefined)[]): Promise<Record<string, string | null>> {
        const uniq = Array.from(new Set(requestIds.filter((id): id is string => Boolean(id))));
        if (!uniq.length) return {};
        const { data } = await this.db().from('requests').select('id, status').in('id', uniq);
        const map: Record<string, string | null> = {};
        (data || []).forEach((r: any) => { map[r.id] = r.status ?? null; });
        return map;
    }

    private static async names(ids: string[]): Promise<Record<string, string>> {
        const uniq = Array.from(new Set(ids.filter(Boolean)));
        if (!uniq.length) return {};
        const db = this.db();
        const [{ data: users }, { data: agents }, { data: admins }, { data: supervisors }, { data: finance }] = await Promise.all([
            db.from('users').select('id, email').in('id', uniq),
            db.from('agent_profiles').select('id, first_name, last_name').in('id', uniq),
            db.from('admin_profiles').select('id, first_name, last_name').in('id', uniq),
            db.from('agent_supervisor_profiles').select('id, first_name, last_name').in('id', uniq),
            db.from('finance_profiles').select('id, first_name, last_name').in('id', uniq),
        ]);
        const map: Record<string, string> = {};
        (users || []).forEach((u: any) => { map[u.id] = u.email; });
        [...(agents || []), ...(admins || []), ...(supervisors || []), ...(finance || [])].forEach((p: any) => {
            const n = `${p.first_name || ''} ${p.last_name || ''}`.trim();
            if (n) map[p.id] = n;
        });
        return map;
    }

    private static toDTO(r: any, names: Record<string, string>): TaskDTO {
        const open = r.status !== 'completed' && r.status !== 'cancelled';
        return {
            id: r.id, taskNo: Number(r.task_no), tourId: r.tour_id,
            tourCode: r.tour?.tour_code ?? null, tourTitle: r.tour?.title ?? null,
            templateId: r.template_id, title: r.title, description: r.description,
            stepKey: r.step_key, contextType: r.context_type ?? null, contextId: r.context_id ?? null,
            priority: r.priority, status: r.status, dueAt: r.due_at,
            assignedTo: r.assigned_to, assignedToName: names[r.assigned_to] || 'Unknown',
            assignedBy: r.assigned_by, assignedByName: names[r.assigned_by] || 'Unknown',
            holdNote: r.hold_note, resumeOn: r.resume_on, reviewNote: r.review_note,
            requiresReview: !!r.requires_review, points: Number(r.points || 0),
            completedAt: r.completed_at, createdAt: r.created_at,
            isOverdue: open && !!r.due_at && new Date(r.due_at).getTime() < Date.now(),
        };
    }

    private static async hydrate(rows: any[]): Promise<TaskDTO[]> {
        const names = await this.names(rows.flatMap(r => [r.assigned_to, r.assigned_by]));
        return rows.map(r => this.toDTO(r, names));
    }

    private static async logEvent(taskId: string, actorId: string, type: string, from?: string | null, to?: string | null, note?: string | null) {
        await this.db().from('tour_task_events').insert({
            task_id: taskId, actor_id: actorId, event_type: type, from_value: from ?? null, to_value: to ?? null, note: note ?? null,
        });
    }

    // ---------- Tasks ----------
    static async listTasks(f: TaskFiltersDTO = {}): Promise<TaskDTO[]> {
        let q = this.db().from('tour_tasks').select(TASK_SELECT).order('due_at', { ascending: true, nullsFirst: false });
        if (f.tourId) q = q.eq('tour_id', f.tourId);
        if (f.assignedTo) q = q.eq('assigned_to', f.assignedTo);
        if (f.stepKey) q = q.eq('step_key', f.stepKey);
        if (f.statuses?.length) q = q.in('status', f.statuses);
        const { data, error } = await q;
        if (error) throw new Error(error.message);
        const rawRows = data || [];
        let rows = rawRows;
        if (f.excludePastTours && !f.tourId) {
            const reqStatuses = await this.fetchRequestStatuses(rawRows.map((r: any) => r.tour?.request_id));
            rows = rawRows.filter((r: any) => {
                if (!r.tour_id) return true;
                if (this.isTourActiveOrFuture(r.tour, reqStatuses)) return true;
                // Keep still-open tasks visible for non-cancelled past tours so post-tour
                // settlement/accounting tasks can still be seen and completed on /admin/tasks.
                const isOpen = r.status !== 'completed' && r.status !== 'cancelled';
                const isTourCancelled =
                    this.isCancelledStatus(r.tour?.status) ||
                    Boolean(r.tour?.request_id && this.isCancelledStatus(reqStatuses[r.tour.request_id]));
                return isOpen && !isTourCancelled;
            });
        }
        return this.hydrate(rows);
    }

    static async createTask(input: CreateTaskDTO, actorId: string): Promise<TaskDTO> {
        const db = this.db();
        let dueAt = input.dueAt ?? null;
        if (!dueAt && input.dueOffsetDays != null) {
            let base = new Date();
            if (input.dueOffsetBasis === 'tour_start' && input.tourId) {
                const { data: t } = await db.from('tours').select('start_date').eq('id', input.tourId).single();
                if (t?.start_date) base = new Date(t.start_date);
            }
            base.setDate(base.getDate() + input.dueOffsetDays);
            dueAt = base.toISOString();
        }
        const { data, error } = await db.from('tour_tasks').insert({
            tour_id: input.tourId ?? null, template_id: input.templateId ?? null,
            title: input.title, description: input.description ?? null, step_key: input.stepKey || 'general',
            context_type: input.contextType ?? null, context_id: input.contextId ?? null,
            priority: input.priority, assigned_to: input.assignedTo, assigned_by: actorId, due_at: dueAt,
            due_offset_days: input.dueOffsetDays ?? null, due_offset_basis: input.dueOffsetBasis ?? null,
            requires_review: input.requiresReview ?? false, points: input.points ?? 10,
        }).select(TASK_SELECT).single();
        if (error) throw new Error(error.message);
        await this.logEvent(data.id, actorId, 'created', null, input.assignedTo);
        return (await this.hydrate([data]))[0];
    }

    static async updateStatus(taskId: string, status: TaskStatus, actorId: string, note?: string, resumeOn?: string): Promise<void> {
        const db = this.db();
        const { data: cur, error: e0 } = await db.from('tour_tasks').select('*').eq('id', taskId).single();
        if (e0 || !cur) throw new Error('Task not found');
        if (status === 'on_hold' && !note?.trim()) throw new Error('A note is required to put a task on hold');
        const patch: Record<string, any> = { status, updated_at: new Date().toISOString() };
        if (status === 'on_hold') { patch.hold_note = note!.trim(); patch.resume_on = resumeOn || null; }
        if (status === 'in_progress' && !cur.started_at) patch.started_at = new Date().toISOString();
        if (status === 'in_review' && note) patch.review_note = note;
        if (status === 'completed') {
            // review-flagged tasks can only be completed by someone other than the assignee (admin/SPOC)
            if (cur.requires_review && cur.status !== 'in_review') throw new Error('This task must be submitted for review first');
            patch.completed_at = new Date().toISOString();
            if (cur.requires_review) { patch.approved_by = actorId; patch.approved_at = patch.completed_at; }
        } else if (cur.status === 'completed') {
            // Re-opening a previously completed task
            patch.completed_at = null;
            patch.approved_by = null;
            patch.approved_at = null;
        }
        const { error } = await db.from('tour_tasks').update(patch).eq('id', taskId);
        if (error) throw new Error(error.message);
        const eventType = cur.status === 'completed' && status !== 'completed' ? 'reopened' : 'status_changed';
        await this.logEvent(taskId, actorId, eventType, cur.status, status, note);
        if (status === 'completed') await this.awardPoints({ ...cur, ...patch });
    }

    static async updateTask(taskId: string, input: UpdateTaskDTO, actorId: string): Promise<{ task: TaskDTO; reassigned: boolean }> {
        const db = this.db();
        const { data: cur, error: e0 } = await db.from('tour_tasks').select('*').eq('id', taskId).single();
        if (e0 || !cur) throw new Error('Task not found');

        const patch: Record<string, any> = { updated_at: new Date().toISOString() };
        if (input.title !== undefined) {
            const trimmed = input.title.trim();
            if (!trimmed) throw new Error('Task title cannot be empty');
            patch.title = trimmed;
        }
        if (input.description !== undefined) patch.description = input.description?.trim() || null;
        if (input.stepKey !== undefined) patch.step_key = input.stepKey || 'general';
        if (input.tourId !== undefined) patch.tour_id = input.tourId || null;
        if (input.priority !== undefined) patch.priority = input.priority;
        if (input.assignedTo !== undefined && input.assignedTo) patch.assigned_to = input.assignedTo;
        if (input.dueAt !== undefined) patch.due_at = input.dueAt || null;
        if (input.requiresReview !== undefined) patch.requires_review = input.requiresReview;
        if (input.points !== undefined) patch.points = input.points;

        const statusChanged = input.status !== undefined && input.status !== cur.status;
        if (statusChanged && input.status) {
            patch.status = input.status;
            if (input.status === 'completed') {
                patch.completed_at = new Date().toISOString();
            } else if (cur.status === 'completed') {
                patch.completed_at = null;
                patch.approved_by = null;
                patch.approved_at = null;
            }
            if (input.status === 'in_progress' && !cur.started_at) {
                patch.started_at = new Date().toISOString();
            }
        }

        const { data: updated, error } = await db
            .from('tour_tasks')
            .update(patch)
            .eq('id', taskId)
            .select(TASK_SELECT)
            .single();
        if (error) throw new Error(error.message);

        const reassigned = Boolean(input.assignedTo && input.assignedTo !== cur.assigned_to);
        if (reassigned) {
            await this.logEvent(taskId, actorId, 'reassigned', cur.assigned_to, input.assignedTo);
        }
        if (statusChanged && input.status) {
            const evType = cur.status === 'completed' && input.status !== 'completed' ? 'reopened' : 'status_changed';
            await this.logEvent(taskId, actorId, evType, cur.status, input.status);
        }
        if (!reassigned && !statusChanged) {
            await this.logEvent(taskId, actorId, 'edited', null, null, 'Task details updated');
        }

        return { task: (await this.hydrate([updated]))[0], reassigned };
    }

    static async bulkUpdateTasks(
        taskIds: string[],
        input: { assignedTo?: string; status?: TaskStatus; priority?: UpdateTaskDTO['priority'] },
        actorId: string
    ): Promise<number> {
        const uniqIds = Array.from(new Set((taskIds || []).filter(Boolean)));
        if (uniqIds.length === 0) return 0;

        let count = 0;
        for (const id of uniqIds) {
            await this.updateTask(
                id,
                {
                    ...(input.assignedTo ? { assignedTo: input.assignedTo } : {}),
                    ...(input.status ? { status: input.status } : {}),
                    ...(input.priority ? { priority: input.priority } : {}),
                },
                actorId
            );
            count++;
        }
        return count;
    }

    static async deleteTask(taskId: string): Promise<void> {
        const { error } = await this.db().from('tour_tasks').delete().eq('id', taskId);
        if (error) throw new Error(error.message);
    }

    static async reassign(taskId: string, newAssignee: string, actorId: string): Promise<void> {
        const db = this.db();
        const { data: cur } = await db.from('tour_tasks').select('assigned_to').eq('id', taskId).single();
        const { error } = await db.from('tour_tasks').update({ assigned_to: newAssignee, updated_at: new Date().toISOString() }).eq('id', taskId);
        if (error) throw new Error(error.message);
        await this.logEvent(taskId, actorId, 'reassigned', cur?.assigned_to, newAssignee);
    }

    static async updateDue(taskId: string, dueAt: string | null, actorId: string): Promise<void> {
        const { error } = await this.db().from('tour_tasks').update({ due_at: dueAt, updated_at: new Date().toISOString() }).eq('id', taskId);
        if (error) throw new Error(error.message);
        await this.logEvent(taskId, actorId, 'due_changed', null, dueAt);
    }

    // ---------- Comments / events ----------
    static async listComments(taskId: string): Promise<TaskCommentDTO[]> {
        const { data } = await this.db().from('tour_task_comments').select('*').eq('task_id', taskId).order('created_at');
        const names = await this.names((data || []).map((c: any) => c.author_id));
        return (data || []).map((c: any) => ({
            id: c.id, taskId: c.task_id, authorId: c.author_id, authorName: names[c.author_id] || 'Unknown',
            body: c.body, attachmentUrl: c.attachment_url, createdAt: c.created_at,
        }));
    }

    static async addComment(taskId: string, authorId: string, body: string | null, attachmentUrl?: string | null): Promise<void> {
        const { error } = await this.db().from('tour_task_comments').insert({
            task_id: taskId, author_id: authorId, body, attachment_url: attachmentUrl ?? null,
        });
        if (error) throw new Error(error.message);
    }

    static async listEvents(taskId: string): Promise<TaskEventDTO[]> {
        const { data } = await this.db().from('tour_task_events').select('*').eq('task_id', taskId).order('created_at');
        const names = await this.names((data || []).map((e: any) => e.actor_id));
        return (data || []).map((e: any) => ({
            id: e.id, eventType: e.event_type, fromValue: e.from_value, toValue: e.to_value,
            note: e.note, actorName: names[e.actor_id] || 'System', createdAt: e.created_at,
        }));
    }

    /** Creates tasks from templates flagged auto_create_on_step the first time a tour reaches a step. Assignee = tour SPOC (agent), else actor. */
    static async autoCreateForStep(tourId: string, stepKey: string, actorId: string): Promise<number> {
        const db = this.db();
        const { data: tpls } = await db.from('task_templates').select('*').eq('step_key', stepKey).eq('is_active', true).eq('auto_create_on_step', true);
        if (!tpls?.length) return 0;
        const { data: existing } = await db.from('tour_tasks').select('template_id').eq('tour_id', tourId).in('template_id', tpls.map((t: any) => t.id));
        const have = new Set((existing || []).map((e: any) => e.template_id));
        const { data: tour } = await db.from('tours').select('agent_id').eq('id', tourId).single();
        const assignee = tour?.agent_id || actorId;
        let n = 0;
        for (const t of tpls.filter((x: any) => !have.has(x.id))) {
            await this.createTask({
                tourId, templateId: t.id, title: t.title, description: t.description, stepKey, priority: t.default_priority,
                assignedTo: assignee, dueOffsetDays: t.due_offset_days, dueOffsetBasis: t.due_offset_basis,
                requiresReview: t.requires_review, points: t.points,
            }, actorId);
            n++;
        }
        return n;
    }

    // ---------- Operational Task Links Framework ----------
    private static readonly OP_LINK_SELECT = `id, tour_id, entity_type, entity_id, operation_key, task_id, created_at, task:tour_tasks(id, task_no, title, status, assigned_to, due_at, created_at)`;

    private static async hydrateOperationLinks(rows: any[]): Promise<OperationTaskLinkDTO[]> {
        const validRows = (rows || []).filter((r: any) => r.task);
        const names = await this.names(validRows.map((r: any) => r.task.assigned_to));
        return validRows.map((r: any) => ({
            id: r.id,
            tourId: r.tour_id ?? null,
            entityType: r.entity_type,
            entityId: r.entity_id,
            operationKey: r.operation_key,
            taskId: r.task_id,
            taskNo: Number(r.task.task_no),
            taskTitle: r.task.title,
            taskStatus: r.task.status,
            assignedTo: r.task.assigned_to,
            assignedToName: names[r.task.assigned_to] || 'Unknown',
            dueAt: r.task.due_at ?? null,
            createdAt: r.created_at,
        }));
    }

    /** Batch-lists all operational task links for a tour (optionally filtered by entityType). */
    static async listOperationTasksForTour(tourId: string, entityType?: string): Promise<OperationTaskLinkDTO[]> {
        let q = this.db()
            .from('task_operation_links')
            .select(this.OP_LINK_SELECT)
            .eq('tour_id', tourId)
            .order('created_at', { ascending: false });
        if (entityType) q = q.eq('entity_type', entityType);
        const { data, error } = await q;
        if (error) {
            // Gracefully return empty if migration hasn't been executed yet
            if (error.code === '42P01' || error.code === 'PGRST205') return [];
            throw new Error(error.message);
        }
        return this.hydrateOperationLinks(data || []);
    }

    /**
     * Idempotently creates a tracked operational task for a specific entity/activity
     * (e.g. customer_invoice + share_invoice) and assigns it to the tour's SPOC (tours.agent_id).
     */
    static async createOperationTask(
        input: CreateOperationTaskDTO,
        actorId: string
    ): Promise<{ link: OperationTaskLinkDTO; created: boolean; task?: TaskDTO }> {
        const db = this.db();

        // 1. Check if a link already exists for (entity_type, entity_id, operation_key)
        const { data: existing, error: existErr } = await db
            .from('task_operation_links')
            .select(this.OP_LINK_SELECT)
            .eq('entity_type', input.entityType)
            .eq('entity_id', input.entityId)
            .eq('operation_key', input.operationKey)
            .maybeSingle();

        if (existErr) {
            if (existErr.code === '42P01' || existErr.code === 'PGRST205') {
                throw new Error('The task_operation_links table is not set up yet. Please run data/migrations/create_task_operation_links.sql in Supabase first.');
            }
            throw new Error(existErr.message);
        }

        if (existing && (existing as any).task) {
            const [hydrated] = await this.hydrateOperationLinks([existing]);
            return { link: hydrated, created: false };
        }

        // 2. Resolve assignee: explicit override -> requested role (e.g. finance) -> tour SPOC (tours.agent_id) -> actor
        let assignee = input.assignedTo || '';
        if (!assignee && input.assigneeRole === 'finance') {
            const { data: finRoles } = await db
                .from('user_roles')
                .select('user_id, roles!inner(name)')
                .eq('roles.name', 'finance')
                .limit(1);
            if (finRoles && finRoles.length > 0 && finRoles[0].user_id) {
                assignee = finRoles[0].user_id;
            } else {
                const { data: finProfiles } = await db
                    .from('finance_profiles')
                    .select('id')
                    .limit(1);
                if (finProfiles && finProfiles.length > 0 && finProfiles[0].id) {
                    assignee = finProfiles[0].id;
                }
            }
        }
        if (!assignee && input.assigneeRole === 'admin') {
            const { data: adminRoles } = await db
                .from('user_roles')
                .select('user_id, roles!inner(name)')
                .eq('roles.name', 'admin')
                .limit(1);
            if (adminRoles && adminRoles.length > 0 && adminRoles[0].user_id) {
                assignee = adminRoles[0].user_id;
            }
        }
        if (!assignee && input.tourId) {
            const { data: tour } = await db
                .from('tours')
                .select('agent_id')
                .eq('id', input.tourId)
                .maybeSingle();
            if (tour?.agent_id) assignee = tour.agent_id;
        }
        if (!assignee) assignee = actorId;

        // 3. Create the task in tour_tasks
        const task = await this.createTask(
            {
                tourId: input.tourId,
                title: input.title,
                description: input.description ?? null,
                stepKey: input.stepKey,
                contextType: input.entityType,
                contextId: input.entityId,
                priority: input.priority || 'high',
                assignedTo: assignee,
                dueOffsetDays: input.dueOffsetDays ?? 1,
                dueOffsetBasis: input.dueOffsetBasis ?? 'creation',
                requiresReview: input.requiresReview ?? false,
                points: input.points ?? 10,
            },
            actorId
        );

        // 4. Persist the operational link (enforces uniqueness at DB level)
        const { data: inserted, error: insErr } = await db
            .from('task_operation_links')
            .insert({
                tour_id: input.tourId,
                entity_type: input.entityType,
                entity_id: input.entityId,
                operation_key: input.operationKey,
                task_id: task.id,
                created_by: actorId,
            })
            .select(this.OP_LINK_SELECT)
            .single();

        if (insErr) {
            // Handle concurrent click race cleanly
            if (insErr.code === '23505') {
                await this.deleteTask(task.id).catch(() => {});
                const { data: raceExisting } = await db
                    .from('task_operation_links')
                    .select(this.OP_LINK_SELECT)
                    .eq('entity_type', input.entityType)
                    .eq('entity_id', input.entityId)
                    .eq('operation_key', input.operationKey)
                    .maybeSingle();
                if (raceExisting) {
                    const [hydrated] = await this.hydrateOperationLinks([raceExisting]);
                    return { link: hydrated, created: false };
                }
            }
            await this.deleteTask(task.id).catch(() => {});
            throw new Error(insErr.message);
        }

        const [hydrated] = await this.hydrateOperationLinks([inserted]);
        return { link: hydrated, created: true, task };
    }

    /** Stores proof photos/files in the existing payment-proofs bucket under task-proofs/. */
    static async uploadProof(file: File): Promise<string> {
        const db = this.db();
        const ext = file.name.split('.').pop() || 'bin';
        const path = `task-proofs/${Date.now()}_${Math.random().toString(36).slice(2, 10)}.${ext}`;
        const { error } = await db.storage.from('payment-proofs').upload(path, Buffer.from(await file.arrayBuffer()), { contentType: file.type || undefined });
        if (error) throw new Error(error.message);
        return db.storage.from('payment-proofs').getPublicUrl(path).data.publicUrl;
    }

    // ---------- Templates & categories ----------
    static async listCategories(): Promise<TaskCategoryDTO[]> {
        const { data } = await this.db().from('task_categories').select('*').order('sort_order');
        return (data || []).map((c: any) => ({ id: c.id, name: c.name, color: c.color, sortOrder: c.sort_order, isActive: c.is_active }));
    }

    static async listTemplates(stepKey?: string, activeOnly = false): Promise<TaskTemplateDTO[]> {
        let q = this.db().from('task_templates').select('*, category:task_categories(name)').order('step_key').order('title');
        if (stepKey) q = q.eq('step_key', stepKey);
        if (activeOnly) q = q.eq('is_active', true);
        const { data, error } = await q;
        if (error) throw new Error(error.message);
        return (data || []).map((t: any) => ({
            id: t.id, title: t.title, description: t.description, stepKey: t.step_key,
            categoryId: t.category_id, categoryName: t.category?.name ?? null,
            defaultPriority: t.default_priority, dueOffsetDays: t.due_offset_days,
            dueOffsetBasis: t.due_offset_basis, requiresReview: t.requires_review, autoCreateOnStep: !!t.auto_create_on_step,
            points: t.points, isActive: t.is_active,
        }));
    }

    static async saveTemplate(i: TaskTemplateInputDTO, actorId: string): Promise<void> {
        const row = {
            title: i.title, description: i.description ?? null, step_key: i.stepKey, category_id: i.categoryId ?? null,
            default_priority: i.defaultPriority, due_offset_days: i.dueOffsetDays ?? null, due_offset_basis: i.dueOffsetBasis,
            requires_review: i.requiresReview, auto_create_on_step: i.autoCreateOnStep, points: i.points, is_active: i.isActive, updated_at: new Date().toISOString(),
        };
        const db = this.db();
        const { error } = i.id
            ? await db.from('task_templates').update(row).eq('id', i.id)
            : await db.from('task_templates').insert({ ...row, created_by: actorId });
        if (error) throw new Error(error.message);
    }

    static async deleteTemplate(id: string): Promise<void> {
        const { error } = await this.db().from('task_templates').delete().eq('id', id);
        if (error) throw new Error(error.message);
    }

    static async getUserName(userId: string): Promise<string> {
        return (await this.names([userId]))[userId] || 'User';
    }

    static async listTourOptions(activeOrFutureOnly = false): Promise<TaskTourOptionDTO[]> {
        const { data } = await this.db()
            .from('tours')
            .select('id, tour_code, title, status, start_date, end_date, request_id')
            .order('created_at', { ascending: false });
        const rawRows = data || [];
        let rows = rawRows;
        if (activeOrFutureOnly) {
            const reqStatuses = await this.fetchRequestStatuses(rawRows.map((t: any) => t.request_id));
            rows = rawRows.filter((t: any) => this.isTourActiveOrFuture(t, reqStatuses));
        }
        return rows.map((t: any) => ({ id: t.id, label: [t.tour_code, t.title].filter(Boolean).join(' · ') || t.id }));
    }

    // ---------- Users ----------
    static async listAssignableUsers(): Promise<TaskUserOptionDTO[]> {
        const db = this.db();
        const { data: users } = await db.from('users').select('id, email');
        const names = await this.names((users || []).map((u: any) => u.id));
        const { data: ur } = await db.from('user_roles').select('user_id, roles(name)');
        const rolesByUser: Record<string, string[]> = {};
        (ur || []).forEach((r: any) => {
            const roleName = r.roles?.name;
            if (!roleName) return;
            if (!rolesByUser[r.user_id]) rolesByUser[r.user_id] = [];
            if (!rolesByUser[r.user_id].includes(roleName)) rolesByUser[r.user_id].push(roleName);
        });
        return (users || [])
            .filter((u: any) => {
                const roles = rolesByUser[u.id] || [];
                // Exclude pure tourist customers, but keep all staff users (including multi-role admin/agent users who also have a tourist role)
                return !(roles.length > 0 && roles.every((role) => role === 'tourist'));
            })
            .map((u: any) => {
                const staffRoles = (rolesByUser[u.id] || []).filter((role) => role !== 'tourist');
                return {
                    id: u.id,
                    name: names[u.id] || u.email,
                    email: u.email ?? null,
                    role: staffRoles.length > 0 ? staffRoles.join(', ') : null,
                };
            })
            .sort((a, b) => a.name.localeCompare(b.name));
    }

    // ---------- Gamification ----------
    private static async awardPoints(task: any): Promise<void> {
        const db = this.db();
        const uid = task.assigned_to;
        const rows: any[] = [{ user_id: uid, task_id: task.id, tour_id: task.tour_id, points: task.points, reason: 'completed' }];
        if (task.due_at && new Date(task.completed_at) <= new Date(task.due_at)) {
            rows.push({ user_id: uid, task_id: task.id, tour_id: task.tour_id, points: Math.ceil(task.points / 2), reason: 'on_time_bonus' });
        }
        await db.from('task_points_ledger').upsert(rows, { onConflict: 'task_id,user_id,reason', ignoreDuplicates: true });
        await this.awardBadges(uid);
    }

    private static async awardBadges(userId: string): Promise<void> {
        const db = this.db();
        const { data: done } = await db.from('tour_tasks').select('completed_at, due_at').eq('assigned_to', userId).eq('status', 'completed');
        const completed = done || [];
        const onTime = completed.filter((t: any) => t.due_at && new Date(t.completed_at) <= new Date(t.due_at)).length;
        const days = new Set(completed.map((t: any) => String(t.completed_at).slice(0, 10)));
        let streak = 0;
        for (let d = new Date(); days.has(d.toISOString().slice(0, 10)) || (streak === 0 && (d.setDate(d.getDate() - 1), days.has(d.toISOString().slice(0, 10)))); d.setDate(d.getDate() - 1)) streak++;
        const { data: badges } = await db.from('task_badges').select('*').eq('is_active', true);
        const earned = (badges || []).filter((b: any) =>
            (b.criteria_type === 'tasks_completed' && completed.length >= b.criteria_value) ||
            (b.criteria_type === 'on_time_count' && onTime >= b.criteria_value) ||
            (b.criteria_type === 'streak_days' && streak >= b.criteria_value));
        if (earned.length) {
            await db.from('user_task_badges').upsert(earned.map((b: any) => ({ user_id: userId, badge_id: b.id })), { onConflict: 'user_id,badge_id', ignoreDuplicates: true });
        }
    }

    static async getLeaderboard(): Promise<LeaderboardEntryDTO[]> {
        const { data } = await this.db().from('v_task_leaderboard').select('*').order('points_month', { ascending: false });
        return (data || []).map((r: any) => ({
            userId: r.user_id, userName: r.user_name, pointsWeek: Number(r.points_week || 0),
            pointsMonth: Number(r.points_month || 0), pointsTotal: Number(r.points_total || 0), tasksCompleted: Number(r.tasks_completed || 0),
        }));
    }
}
