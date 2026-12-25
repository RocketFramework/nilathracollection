'use client';

import { useMemo, useState, useTransition } from 'react';
import {
    bulkUpdateTasksAction,
    createTaskAction,
    deleteTaskAction,
    listTasksAction,
    reopenTaskAction,
    updateTaskStatusAction,
} from '@/actions/task.actions';
import TaskDetailPanel from '@/components/tasks/TaskDetailPanel';
import SearchableUserSelect from '@/components/tasks/SearchableUserSelect';
import SearchableTemplateSelect from '@/components/tasks/SearchableTemplateSelect';
import type { TaskDTO, TaskUserOptionDTO, TaskTemplateDTO, TaskTourOptionDTO } from '@/dtos/task.dto';
import { TASK_STEPS, type TaskPriority, type TaskStatus } from '@/types/types';
import {
    AlertTriangle,
    Calendar,
    CheckSquare,
    Clock,
    Columns3,
    Filter,
    List,
    Loader2,
    Pencil,
    Plus,
    RefreshCw,
    RotateCcw,
    Search,
    Trash2,
    Users,
    X,
} from 'lucide-react';

type ViewMode = 'table' | 'board' | 'workload';
type QuickStatus = 'all' | 'open' | 'overdue' | 'due_today' | 'completed';
type SortField = 'dueAt' | 'priority' | 'status' | 'assignee' | 'taskNo';

const COLUMNS: { status: TaskStatus; label: string; color: string }[] = [
    { status: 'pending', label: 'Pending', color: '#6B7280' },
    { status: 'in_progress', label: 'In Progress', color: '#3B82F6' },
    { status: 'on_hold', label: 'On Hold', color: '#F59E0B' },
    { status: 'in_review', label: 'In Review', color: '#8B5CF6' },
    { status: 'completed', label: 'Completed', color: '#10B981' },
];

const PRIORITY_RANK: Record<string, number> = { urgent: 0, high: 1, medium: 2, low: 3 };
const PRIORITY_BADGE: Record<string, string> = {
    urgent: 'bg-rose-100 text-rose-800 border-rose-200',
    high: 'bg-orange-100 text-orange-800 border-orange-200',
    medium: 'bg-amber-50 text-amber-800 border-amber-200',
    low: 'bg-slate-100 text-slate-600 border-slate-200',
};
const STATUS_BADGE: Record<string, string> = {
    pending: 'bg-slate-100 text-slate-700 border-slate-200',
    in_progress: 'bg-blue-50 text-blue-700 border-blue-200',
    on_hold: 'bg-amber-50 text-amber-800 border-amber-200',
    in_review: 'bg-purple-50 text-purple-700 border-purple-200',
    completed: 'bg-emerald-50 text-emerald-700 border-emerald-200',
};

const PAGE_SIZE = 25;

export default function TaskBoard({
    initialTasks,
    users,
    templates,
    tourOptions,
    currentUserId,
    isAdmin,
}: {
    initialTasks: TaskDTO[];
    users: TaskUserOptionDTO[];
    templates: TaskTemplateDTO[];
    tourOptions: TaskTourOptionDTO[];
    currentUserId: string;
    isAdmin: boolean;
}) {
    const [tasks, setTasks] = useState<TaskDTO[]>(initialTasks);
    const [viewMode, setViewMode] = useState<ViewMode>('board');

    // Multi-facet enterprise filters
    const [searchQuery, setSearchQuery] = useState('');
    const [tourFilter, setTourFilter] = useState('');
    const [userFilter, setUserFilter] = useState(isAdmin ? '' : currentUserId);
    const [roleFilter, setRoleFilter] = useState('');
    const [stepFilter, setStepFilter] = useState('');
    const [priorityFilter, setPriorityFilter] = useState('');
    const [quickStatus, setQuickStatus] = useState<QuickStatus>('open');

    // Sorting & pagination (for 100+ staff scale)
    const [sortField, setSortField] = useState<SortField>('dueAt');
    const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
    const [page, setPage] = useState(1);
    const [completedLimit, setCompletedLimit] = useState(10);

    // Workload view search
    const [staffSearch, setStaffSearch] = useState('');

    // Bulk selection (Admin)
    const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
    const [bulkAssignee, setBulkAssignee] = useState('');
    const [bulkStatus, setBulkStatus] = useState<TaskStatus | ''>('');
    const [bulkPriority, setBulkPriority] = useState<TaskPriority | ''>('');

    // Modals / drawer
    const [creating, setCreating] = useState(false);
    const [detail, setDetail] = useState<TaskDTO | null>(null);
    const [error, setError] = useState('');
    const [pending, start] = useTransition();
    const [busyKey, setBusyKey] = useState<string | null>(null);
    const isBusy = pending || busyKey !== null;
    const [form, setForm] = useState({
        title: '',
        description: '',
        stepKey: 'general',
        priority: 'medium' as TaskPriority,
        assignedTo: currentUserId,
        dueAt: '',
        tourId: '',
        templateId: '',
    });

    const todayStr = new Date().toLocaleDateString('en-CA');

    const userRoleMap = useMemo(() => {
        const map: Record<string, string> = {};
        users.forEach(u => {
            map[u.id] = (u.role || '').toLowerCase();
        });
        return map;
    }, [users]);

    const availableRoles = useMemo(() => {
        const set = new Set<string>();
        users.forEach(u => {
            (u.role || '')
                .split(',')
                .map(r => r.trim().toLowerCase())
                .filter(Boolean)
                .forEach(r => set.add(r));
        });
        return Array.from(set).sort();
    }, [users]);

    const tours = useMemo(() => tourOptions.map(t => [t.id, t.label] as [string, string]), [tourOptions]);

    const nonCancelled = useMemo(() => tasks.filter(t => t.status !== 'cancelled'), [tasks]);

    // Executive KPI counts (across all non-cancelled tasks)
    const kpis = useMemo(() => {
        let open = 0;
        let overdue = 0;
        let dueToday = 0;
        let inReview = 0;
        let onHold = 0;
        const activeAssignees = new Set<string>();

        nonCancelled.forEach(t => {
            const isOpen = t.status !== 'completed';
            if (isOpen) {
                open++;
                activeAssignees.add(t.assignedTo);
                if (t.isOverdue) overdue++;
                if (t.dueAt && String(t.dueAt).slice(0, 10) === todayStr) dueToday++;
                if (t.status === 'in_review') inReview++;
                if (t.status === 'on_hold') onHold++;
            }
        });
        return { open, overdue, dueToday, inReview, onHold, activeStaff: activeAssignees.size };
    }, [nonCancelled, todayStr]);

    // Filtered tasks
    const filtered = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();
        return nonCancelled.filter(t => {
            if (tourFilter && t.tourId !== tourFilter) return false;
            if (userFilter && t.assignedTo !== userFilter) return false;
            if (roleFilter) {
                const roles = userRoleMap[t.assignedTo] || '';
                if (!roles.includes(roleFilter)) return false;
            }
            if (stepFilter && t.stepKey !== stepFilter) return false;
            if (priorityFilter && t.priority !== priorityFilter) return false;

            if (viewMode === 'table') {
                if (quickStatus === 'open' && t.status === 'completed') return false;
                if (quickStatus === 'overdue' && !(t.isOverdue && t.status !== 'completed')) return false;
                if (quickStatus === 'due_today' && !(t.status !== 'completed' && t.dueAt && String(t.dueAt).slice(0, 10) === todayStr)) return false;
                if (quickStatus === 'completed' && t.status !== 'completed') return false;
            } else if (viewMode === 'board') {
                if (quickStatus === 'overdue' && !(t.isOverdue && t.status !== 'completed')) return false;
                if (quickStatus === 'due_today' && !(t.status !== 'completed' && t.dueAt && String(t.dueAt).slice(0, 10) === todayStr)) return false;
            }

            if (q) {
                const hay = `#${t.taskNo} ${t.title} ${t.description || ''} ${t.tourCode || ''} ${t.tourTitle || ''} ${t.assignedToName}`.toLowerCase();
                if (!hay.includes(q)) return false;
            }
            return true;
        });
    }, [nonCancelled, tourFilter, userFilter, roleFilter, userRoleMap, stepFilter, priorityFilter, quickStatus, viewMode, searchQuery, todayStr]);

    // Sorted tasks for Table view
    const sortedTableTasks = useMemo(() => {
        const arr = [...filtered];
        const mul = sortDir === 'asc' ? 1 : -1;
        arr.sort((a, b) => {
            if (sortField === 'dueAt') {
                const da = a.dueAt ? new Date(a.dueAt).getTime() : Number.MAX_SAFE_INTEGER;
                const db = b.dueAt ? new Date(b.dueAt).getTime() : Number.MAX_SAFE_INTEGER;
                return (da - db) * mul;
            }
            if (sortField === 'priority') {
                return ((PRIORITY_RANK[a.priority] ?? 9) - (PRIORITY_RANK[b.priority] ?? 9)) * mul;
            }
            if (sortField === 'assignee') {
                return a.assignedToName.localeCompare(b.assignedToName) * mul;
            }
            if (sortField === 'status') {
                return a.status.localeCompare(b.status) * mul;
            }
            return (a.taskNo - b.taskNo) * mul;
        });
        return arr;
    }, [filtered, sortField, sortDir]);

    const totalPages = Math.max(1, Math.ceil(sortedTableTasks.length / PAGE_SIZE));
    const safePage = Math.min(page, totalPages);
    const pagedTasks = useMemo(
        () => sortedTableTasks.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE),
        [sortedTableTasks, safePage]
    );

    // Team Workload rows (scales to 100+ staff)
    const workloadRows = useMemo(() => {
        const counts = new Map<
            string,
            { pending: number; inProgress: number; onHold: number; inReview: number; overdue: number; completed: number }
        >();
        nonCancelled.forEach(t => {
            if (tourFilter && t.tourId !== tourFilter) return;
            if (!counts.has(t.assignedTo)) {
                counts.set(t.assignedTo, { pending: 0, inProgress: 0, onHold: 0, inReview: 0, overdue: 0, completed: 0 });
            }
            const c = counts.get(t.assignedTo)!;
            if (t.status === 'pending') c.pending++;
            else if (t.status === 'in_progress') c.inProgress++;
            else if (t.status === 'on_hold') c.onHold++;
            else if (t.status === 'in_review') c.inReview++;
            else if (t.status === 'completed') c.completed++;
            if (t.isOverdue && t.status !== 'completed') c.overdue++;
        });

        const sq = staffSearch.trim().toLowerCase();
        return users
            .filter(u => {
                if (roleFilter && !(u.role || '').toLowerCase().includes(roleFilter)) return false;
                if (sq) {
                    const hay = `${u.name} ${u.email || ''} ${u.role || ''}`.toLowerCase();
                    if (!hay.includes(sq)) return false;
                }
                return true;
            })
            .map(u => {
                const c = counts.get(u.id) || { pending: 0, inProgress: 0, onHold: 0, inReview: 0, overdue: 0, completed: 0 };
                const openTotal = c.pending + c.inProgress + c.onHold + c.inReview;
                return { user: u, ...c, openTotal };
            })
            .sort((a, b) => b.overdue - a.overdue || b.openTotal - a.openTotal || a.user.name.localeCompare(b.user.name));
    }, [users, nonCancelled, tourFilter, roleFilter, staffSearch]);

    const reload = async () => {
        const fresh = await listTasksAction(
            isAdmin ? { excludePastTours: true } : { assignedTo: currentUserId, excludePastTours: true }
        );
        setTasks(fresh);
        setDetail(prev => (prev ? fresh.find(x => x.id === prev.id) || null : null));
    };

    const move = (t: TaskDTO, status: TaskStatus) => {
        if (busyKey) return;
        let note: string | undefined;
        if (status === 'on_hold') {
            note = prompt('Why is this task on hold? (required)') || undefined;
            if (!note) return;
        }
        setBusyKey(`${t.id}:${status}`);
        start(async () => {
            try {
                await updateTaskStatusAction(t.id, status, note);
                await reload();
            } catch (e: any) {
                alert(e.message);
            } finally {
                setBusyKey(null);
            }
        });
    };

    const handleReopen = (t: TaskDTO) => {
        if (busyKey) return;
        const reason = prompt(`Re-open completed task "#${t.taskNo} ${t.title}"? Optional note:`);
        if (reason === null) return;
        setBusyKey(`${t.id}:reopen`);
        start(async () => {
            try {
                await reopenTaskAction(t.id, reason || undefined, 'pending');
                await reload();
            } catch (e: any) {
                alert(e.message);
            } finally {
                setBusyKey(null);
            }
        });
    };

    const remove = (t: TaskDTO) => {
        if (busyKey) return;
        if (!confirm(`Delete task "${t.title}"? This also removes its comments and history.`)) return;
        setBusyKey(`${t.id}:delete`);
        start(async () => {
            try {
                await deleteTaskAction(t.id);
                setSelectedIds(prev => {
                    const next = new Set(prev);
                    next.delete(t.id);
                    return next;
                });
                await reload();
            } catch (e: any) {
                alert(e.message);
            } finally {
                setBusyKey(null);
            }
        });
    };

    const applyBulkAction = () => {
        if (busyKey || selectedIds.size === 0) return;
        if (!bulkAssignee && !bulkStatus && !bulkPriority) {
            alert('Choose at least one bulk change (Reassign, Status, or Priority).');
            return;
        }
        setBusyKey('bulk');
        start(async () => {
            try {
                await bulkUpdateTasksAction(Array.from(selectedIds), {
                    ...(bulkAssignee ? { assignedTo: bulkAssignee } : {}),
                    ...(bulkStatus ? { status: bulkStatus } : {}),
                    ...(bulkPriority ? { priority: bulkPriority } : {}),
                });
                setSelectedIds(new Set());
                setBulkAssignee('');
                setBulkStatus('');
                setBulkPriority('');
                await reload();
            } catch (e: any) {
                alert(e.message);
            } finally {
                setBusyKey(null);
            }
        });
    };

    const toggleSort = (field: SortField) => {
        if (sortField === field) {
            setSortDir(d => (d === 'asc' ? 'desc' : 'asc'));
        } else {
            setSortField(field);
            setSortDir('asc');
        }
    };

    const pickTemplate = (id: string) => {
        const tpl = templates.find(x => x.id === id);
        setForm(f =>
            tpl
                ? { ...f, templateId: id, title: tpl.title, description: tpl.description || '', stepKey: tpl.stepKey, priority: tpl.defaultPriority }
                : { ...f, templateId: '' }
        );
    };

    const create = () => {
        if (busyKey) return;
        setBusyKey('create');
        start(async () => {
            try {
                setError('');
                const tpl = templates.find(x => x.id === form.templateId);
                await createTaskAction({
                    title: form.title,
                    description: form.description || null,
                    stepKey: form.stepKey,
                    priority: form.priority,
                    assignedTo: form.assignedTo,
                    tourId: form.tourId || null,
                    templateId: form.templateId || null,
                    dueAt: form.dueAt ? new Date(form.dueAt).toISOString() : null,
                    dueOffsetDays: !form.dueAt && tpl ? tpl.dueOffsetDays : null,
                    dueOffsetBasis: tpl?.dueOffsetBasis ?? null,
                    requiresReview: tpl?.requiresReview ?? false,
                    points: tpl?.points,
                });
                setCreating(false);
                setForm({
                    title: '',
                    description: '',
                    stepKey: 'general',
                    priority: 'medium',
                    assignedTo: currentUserId,
                    dueAt: '',
                    tourId: '',
                    templateId: '',
                });
                await reload();
            } catch (e: any) {
                setError(e.message);
            } finally {
                setBusyKey(null);
            }
        });
    };

    const hasActiveFilters = Boolean(searchQuery || tourFilter || (isAdmin && userFilter) || roleFilter || stepFilter || priorityFilter);
    const clearAllFilters = () => {
        setSearchQuery('');
        setTourFilter('');
        if (isAdmin) setUserFilter('');
        setRoleFilter('');
        setStepFilter('');
        setPriorityFilter('');
        setQuickStatus('open');
        setPage(1);
    };

    const allPagedSelected = pagedTasks.length > 0 && pagedTasks.every(t => selectedIds.has(t.id));
    const toggleSelectAllPaged = () => {
        setSelectedIds(prev => {
            const next = new Set(prev);
            if (allPagedSelected) {
                pagedTasks.forEach(t => next.delete(t.id));
            } else {
                pagedTasks.forEach(t => next.add(t.id));
            }
            return next;
        });
    };

    const inp = 'border border-[#E5E7EB] rounded-xl px-3 py-2 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-[#D4AF37]/30';

    return (
        <div className="p-4 sm:p-6 lg:p-8 space-y-5">
            {/* Top Enterprise Header */}
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                    <h1 className="text-2xl font-serif font-bold text-[#0F2421]">Operations Task Command Center</h1>
                    <p className="text-xs text-neutral-500 mt-0.5">
                        {isAdmin
                            ? `Enterprise view across ${users.length} staff members · ${nonCancelled.length} total active-tour tasks`
                            : 'Your assigned tour and operational tasks'}
                    </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    {/* View Switcher */}
                    <div className="inline-flex rounded-xl border border-[#E5E7EB] bg-white p-1 shadow-2xs">
                        <button
                            type="button"
                            onClick={() => setViewMode('table')}
                            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${viewMode === 'table' ? 'bg-[#0F2421] text-[#E8C868]' : 'text-neutral-600 hover:bg-neutral-100'
                                }`}
                        >
                            <List className="w-3.5 h-3.5" /> Table
                        </button>
                        <button
                            type="button"
                            onClick={() => setViewMode('board')}
                            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${viewMode === 'board' ? 'bg-[#0F2421] text-[#E8C868]' : 'text-neutral-600 hover:bg-neutral-100'
                                }`}
                        >
                            <Columns3 className="w-3.5 h-3.5" /> Board
                        </button>
                        {isAdmin && (
                            <button
                                type="button"
                                onClick={() => setViewMode('workload')}
                                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${viewMode === 'workload' ? 'bg-[#0F2421] text-[#E8C868]' : 'text-neutral-600 hover:bg-neutral-100'
                                    }`}
                            >
                                <Users className="w-3.5 h-3.5" /> Team Workload ({users.length})
                            </button>
                        )}
                    </div>

                    <button
                        type="button"
                        disabled={pending}
                        onClick={() => start(() => reload())}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#E5E7EB] bg-white hover:bg-neutral-50 text-xs font-semibold text-neutral-700 cursor-pointer"
                        title="Refresh tasks"
                    >
                        <RefreshCw className={`w-3.5 h-3.5 ${pending ? 'animate-spin' : ''}`} />
                    </button>
                    <a
                        href="/admin/tasks/standup"
                        className="px-3 py-2 rounded-xl border border-[#D4AF37]/40 bg-[#FAF8F4] text-xs font-semibold text-[#8A6D12] hover:bg-[#F3ECE0]"
                    >
                        Daily Standup
                    </a>
                    <button
                        id="new-task-btn"
                        type="button"
                        onClick={() => setCreating(true)}
                        className="inline-flex items-center gap-1.5 bg-[#0F2421] hover:bg-black text-[#E8C868] px-4 py-2 rounded-xl text-xs font-bold shadow-sm cursor-pointer"
                    >
                        <Plus className="w-4 h-4" /> New Task
                    </button>
                </div>
            </div>

            {/* Executive KPI Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                <button
                    type="button"
                    onClick={() => { setQuickStatus('open'); setViewMode(v => v === 'workload' ? 'table' : v); setPage(1); }}
                    className={`text-left p-3.5 rounded-2xl border transition cursor-pointer ${quickStatus === 'open' && viewMode !== 'workload' ? 'bg-[#0F2421] text-white border-[#0F2421]' : 'bg-white border-[#E5E7EB] hover:border-neutral-300'
                        }`}
                >
                    <span className="text-[10px] uppercase tracking-wider font-bold opacity-70 block">Open Tasks</span>
                    <span className="text-2xl font-mono font-bold mt-0.5 block">{kpis.open}</span>
                </button>
                <button
                    type="button"
                    onClick={() => { setQuickStatus('overdue'); setViewMode(v => v === 'workload' ? 'table' : v); setPage(1); }}
                    className={`text-left p-3.5 rounded-2xl border transition cursor-pointer ${quickStatus === 'overdue'
                            ? 'bg-rose-600 text-white border-rose-600'
                            : kpis.overdue > 0
                                ? 'bg-rose-50/70 border-rose-200 text-rose-900 hover:bg-rose-50'
                                : 'bg-white border-[#E5E7EB]'
                        }`}
                >
                    <span className="text-[10px] uppercase tracking-wider font-bold opacity-80 flex items-center gap-1">
                        <AlertTriangle className="w-3 h-3" /> Overdue
                    </span>
                    <span className="text-2xl font-mono font-bold mt-0.5 block">{kpis.overdue}</span>
                </button>
                <button
                    type="button"
                    onClick={() => { setQuickStatus('due_today'); setViewMode(v => v === 'workload' ? 'table' : v); setPage(1); }}
                    className={`text-left p-3.5 rounded-2xl border transition cursor-pointer ${quickStatus === 'due_today' ? 'bg-amber-600 text-white border-amber-600' : 'bg-white border-[#E5E7EB] hover:border-neutral-300'
                        }`}
                >
                    <span className="text-[10px] uppercase tracking-wider font-bold opacity-70 flex items-center gap-1">
                        <Clock className="w-3 h-3" /> Due Today
                    </span>
                    <span className="text-2xl font-mono font-bold mt-0.5 block">{kpis.dueToday}</span>
                </button>
                <div className="p-3.5 rounded-2xl border border-[#E5E7EB] bg-white">
                    <span className="text-[10px] uppercase tracking-wider font-bold text-purple-700 block">In Review</span>
                    <span className="text-2xl font-mono font-bold text-neutral-900 mt-0.5 block">{kpis.inReview}</span>
                </div>
                <div className="p-3.5 rounded-2xl border border-[#E5E7EB] bg-white">
                    <span className="text-[10px] uppercase tracking-wider font-bold text-amber-700 block">On Hold</span>
                    <span className="text-2xl font-mono font-bold text-neutral-900 mt-0.5 block">{kpis.onHold}</span>
                </div>
                <button
                    type="button"
                    onClick={() => isAdmin && setViewMode('workload')}
                    className={`text-left p-3.5 rounded-2xl border transition ${isAdmin ? 'cursor-pointer hover:border-[#D4AF37]' : ''
                        } ${viewMode === 'workload' ? 'bg-[#0F2421] text-[#E8C868] border-[#0F2421]' : 'bg-white border-[#E5E7EB]'}`}
                >
                    <span className="text-[10px] uppercase tracking-wider font-bold opacity-70 block">Active Staff</span>
                    <span className="text-2xl font-mono font-bold mt-0.5 block">
                        {kpis.activeStaff} <span className="text-xs font-normal opacity-60">/ {users.length}</span>
                    </span>
                </button>
            </div>

            {/* Multi-Facet Enterprise Filter Bar */}
            {viewMode !== 'workload' && (
                <div className="bg-white rounded-2xl border border-[#E5E7EB] p-3.5 shadow-2xs space-y-3">
                    <div className="flex flex-wrap items-center gap-2.5">
                        <div className="relative flex-1 min-w-[220px]">
                            <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
                            <input
                                type="text"
                                value={searchQuery}
                                onChange={e => { setSearchQuery(e.target.value); setPage(1); }}
                                placeholder="Search #taskNo, title, tour code, or assignee..."
                                className="w-full pl-8 pr-3 py-2 text-xs border border-[#E5E7EB] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#D4AF37]/30"
                            />
                        </div>

                        {isAdmin && (
                            <div className="w-52">
                                <SearchableUserSelect
                                    id="task-filter-user"
                                    users={users}
                                    value={userFilter}
                                    onChange={v => { setUserFilter(v); setPage(1); }}
                                    allowEmpty
                                    emptyLabel="All Staff (100+)"
                                />
                            </div>
                        )}

                        {isAdmin && availableRoles.length > 0 && (
                            <select
                                className={inp}
                                value={roleFilter}
                                onChange={e => { setRoleFilter(e.target.value); setPage(1); }}
                            >
                                <option value="">All Roles / Teams</option>
                                {availableRoles.map(r => (
                                    <option key={r} value={r} className="capitalize">
                                        Team: {r}
                                    </option>
                                ))}
                            </select>
                        )}

                        <select
                            id="task-filter-tour"
                            className={inp + ' max-w-[190px]'}
                            value={tourFilter}
                            onChange={e => { setTourFilter(e.target.value); setPage(1); }}
                        >
                            <option value="">All Tours</option>
                            {tours.map(([id, label]) => (
                                <option key={id} value={id}>{label}</option>
                            ))}
                        </select>

                        <select
                            className={inp}
                            value={stepFilter}
                            onChange={e => { setStepFilter(e.target.value); setPage(1); }}
                        >
                            <option value="">All Steps</option>
                            {TASK_STEPS.map(s => (
                                <option key={s.key} value={s.key}>{s.label}</option>
                            ))}
                        </select>

                        <select
                            className={inp}
                            value={priorityFilter}
                            onChange={e => { setPriorityFilter(e.target.value); setPage(1); }}
                        >
                            <option value="">All Priorities</option>
                            <option value="urgent">Urgent</option>
                            <option value="high">High</option>
                            <option value="medium">Medium</option>
                            <option value="low">Low</option>
                        </select>

                        {hasActiveFilters && (
                            <button
                                type="button"
                                onClick={clearAllFilters}
                                className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl text-xs font-semibold text-rose-600 hover:bg-rose-50 cursor-pointer"
                            >
                                <X className="w-3.5 h-3.5" /> Reset
                            </button>
                        )}
                    </div>

                    {/* Quick Status Chips */}
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-neutral-100">
                        <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-[10px] uppercase tracking-wider font-bold text-neutral-400 mr-1 flex items-center gap-1">
                                <Filter className="w-3 h-3" /> Quick Filter:
                            </span>
                            {(
                                [
                                    ['open', 'Open Tasks'],
                                    ['overdue', 'Overdue'],
                                    ['due_today', 'Due Today'],
                                    ['completed', 'Completed'],
                                    ['all', 'All Tasks'],
                                ] as [QuickStatus, string][]
                            ).map(([key, label]) => (
                                <button
                                    key={key}
                                    type="button"
                                    onClick={() => { setQuickStatus(key); setPage(1); }}
                                    className={`px-2.5 py-1 rounded-full text-[11px] font-semibold transition cursor-pointer ${quickStatus === key
                                            ? 'bg-[#0F2421] text-[#E8C868]'
                                            : 'bg-neutral-100 text-neutral-600 hover:bg-neutral-200'
                                        }`}
                                >
                                    {label}
                                </button>
                            ))}
                        </div>
                        <span className="text-[11px] text-neutral-500 font-medium">
                            Showing <strong>{filtered.length}</strong> matching task{filtered.length === 1 ? '' : 's'}
                        </span>
                    </div>
                </div>
            )}

            {/* Bulk Actions Toolbar (Table View + Admin) */}
            {isAdmin && viewMode === 'table' && selectedIds.size > 0 && (
                <div className="bg-[#0F2421] text-white rounded-2xl p-3.5 flex flex-wrap items-center gap-3 shadow-md">
                    <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#E8C868]">
                        <CheckSquare className="w-4 h-4" /> {selectedIds.size} selected
                    </span>
                    <div className="w-52 text-neutral-900">
                        <SearchableUserSelect
                            users={users}
                            value={bulkAssignee}
                            onChange={setBulkAssignee}
                            allowEmpty
                            emptyLabel="Bulk Reassign to…"
                        />
                    </div>
                    <select
                        value={bulkStatus}
                        onChange={e => setBulkStatus(e.target.value as TaskStatus | '')}
                        className="rounded-xl px-3 py-2 text-xs bg-white text-neutral-800 font-medium"
                    >
                        <option value="">Bulk Status…</option>
                        <option value="pending">Pending (Re-open)</option>
                        <option value="in_progress">In Progress</option>
                        <option value="on_hold">On Hold</option>
                        <option value="in_review">In Review</option>
                        <option value="completed">Completed</option>
                    </select>
                    <select
                        value={bulkPriority}
                        onChange={e => setBulkPriority(e.target.value as TaskPriority | '')}
                        className="rounded-xl px-3 py-2 text-xs bg-white text-neutral-800 font-medium"
                    >
                        <option value="">Bulk Priority…</option>
                        <option value="urgent">Urgent</option>
                        <option value="high">High</option>
                        <option value="medium">Medium</option>
                        <option value="low">Low</option>
                    </select>
                    <button
                        type="button"
                        disabled={isBusy}
                        onClick={applyBulkAction}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#D4AF37] hover:bg-[#c6a02e] active:scale-95 text-[#0F2421] text-xs font-bold cursor-pointer disabled:opacity-60 transition-all"
                    >
                        {busyKey === 'bulk' ? <><Loader2 className="w-3.5 h-3.5 animate-spin" /> Applying…</> : `Apply to ${selectedIds.size}`}
                    </button>
                    <button
                        type="button"
                        onClick={() => setSelectedIds(new Set())}
                        className="ml-auto text-xs text-white/70 hover:text-white underline cursor-pointer"
                    >
                        Clear selection
                    </button>
                </div>
            )}

            {/* VIEW 1: ENTERPRISE TABLE VIEW */}
            {viewMode === 'table' && (
                <div className="bg-white rounded-2xl border border-[#E5E7EB] shadow-2xs overflow-hidden">
                    <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse text-xs">
                            <thead>
                                <tr className="bg-[#FAF9F6] border-b border-[#E5E7EB] text-[10px] uppercase tracking-wider text-neutral-500 font-bold">
                                    {isAdmin && (
                                        <th className="p-3 w-10">
                                            <input
                                                type="checkbox"
                                                checked={allPagedSelected}
                                                onChange={toggleSelectAllPaged}
                                                className="rounded cursor-pointer"
                                            />
                                        </th>
                                    )}
                                    <th className="p-3 cursor-pointer hover:text-neutral-900" onClick={() => toggleSort('taskNo')}>
                                        # {sortField === 'taskNo' ? (sortDir === 'asc' ? '↑' : '↓') : ''}
                                    </th>
                                    <th className="p-3">Task &amp; Tour</th>
                                    <th className="p-3 cursor-pointer hover:text-neutral-900" onClick={() => toggleSort('assignee')}>
                                        Assignee {sortField === 'assignee' ? (sortDir === 'asc' ? '↑' : '↓') : ''}
                                    </th>
                                    <th className="p-3 cursor-pointer hover:text-neutral-900" onClick={() => toggleSort('priority')}>
                                        Priority {sortField === 'priority' ? (sortDir === 'asc' ? '↑' : '↓') : ''}
                                    </th>
                                    <th className="p-3 cursor-pointer hover:text-neutral-900" onClick={() => toggleSort('status')}>
                                        Status {sortField === 'status' ? (sortDir === 'asc' ? '↑' : '↓') : ''}
                                    </th>
                                    <th className="p-3 cursor-pointer hover:text-neutral-900" onClick={() => toggleSort('dueAt')}>
                                        Due Date {sortField === 'dueAt' ? (sortDir === 'asc' ? '↑' : '↓') : ''}
                                    </th>
                                    <th className="p-3 text-right">Actions</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-neutral-200">
                                {pagedTasks.length === 0 ? (
                                    <tr>
                                        <td colSpan={isAdmin ? 8 : 7} className="p-10 text-center text-neutral-400">
                                            No tasks match the current filters.
                                        </td>
                                    </tr>
                                ) : (
                                    pagedTasks.map(t => {
                                        const isOverdueOpen = t.isOverdue && t.status !== 'completed';
                                        const stepLabel = TASK_STEPS.find(s => s.key === t.stepKey)?.label || t.stepKey;
                                        return (
                                            <tr
                                                key={t.id}
                                                className={`transition-colors ${isOverdueOpen ? 'bg-rose-50/40 hover:bg-rose-50/70' : 'hover:bg-neutral-50/70'
                                                    }`}
                                            >
                                                {isAdmin && (
                                                    <td className="p-3">
                                                        <input
                                                            type="checkbox"
                                                            checked={selectedIds.has(t.id)}
                                                            onChange={() => {
                                                                setSelectedIds(prev => {
                                                                    const next = new Set(prev);
                                                                    if (next.has(t.id)) next.delete(t.id);
                                                                    else next.add(t.id);
                                                                    return next;
                                                                });
                                                            }}
                                                            className="rounded cursor-pointer"
                                                        />
                                                    </td>
                                                )}
                                                <td className="p-3 font-mono font-bold text-neutral-500">#{t.taskNo}</td>
                                                <td className="p-3 max-w-md">
                                                    <button
                                                        type="button"
                                                        onClick={() => setDetail(t)}
                                                        className="font-semibold text-neutral-900 hover:text-emerald-800 hover:underline text-left block cursor-pointer"
                                                    >
                                                        {t.title}
                                                    </button>
                                                    <div className="text-[11px] text-neutral-500 mt-0.5">
                                                        <span className="font-mono font-semibold text-neutral-700">{t.tourCode || 'General'}</span>
                                                        {' · '}
                                                        {stepLabel}
                                                    </div>
                                                </td>
                                                <td className="p-3">
                                                    <span className="font-medium text-neutral-800 block">{t.assignedToName}</span>
                                                    {userRoleMap[t.assignedTo] && (
                                                        <span className="text-[10px] text-neutral-400 capitalize">{userRoleMap[t.assignedTo]}</span>
                                                    )}
                                                </td>
                                                <td className="p-3">
                                                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase border ${PRIORITY_BADGE[t.priority] || PRIORITY_BADGE.medium}`}>
                                                        {t.priority}
                                                    </span>
                                                </td>
                                                <td className="p-3">
                                                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase border ${STATUS_BADGE[t.status] || STATUS_BADGE.pending}`}>
                                                        {t.status.replace('_', ' ')}
                                                    </span>
                                                </td>
                                                <td className="p-3 whitespace-nowrap">
                                                    {t.dueAt ? (
                                                        <span className={`inline-flex items-center gap-1 font-medium ${isOverdueOpen ? 'text-rose-700 font-bold' : 'text-neutral-600'}`}>
                                                            <Calendar className="w-3 h-3" />
                                                            {new Date(t.dueAt).toLocaleDateString()}
                                                            {isOverdueOpen && <span className="px-1.5 py-0.5 rounded bg-rose-600 text-white text-[9px] font-bold">OVERDUE</span>}
                                                        </span>
                                                    ) : (
                                                        <span className="text-neutral-400">—</span>
                                                    )}
                                                </td>
                                                <td className="p-3 text-right whitespace-nowrap">
                                                    <div className="inline-flex items-center gap-1">
                                                        {t.status !== 'completed' ? (
                                                            <>
                                                                {t.status !== 'in_progress' && (
                                                                    <button
                                                                        type="button"
                                                                        disabled={isBusy}
                                                                        onClick={() => move(t, 'in_progress')}
                                                                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 active:scale-95 text-blue-700 font-semibold text-[11px] cursor-pointer disabled:opacity-60 transition-all"
                                                                    >
                                                                        {busyKey === `${t.id}:in_progress` ? <><Loader2 className="w-3 h-3 animate-spin" /> Starting…</> : 'Start'}
                                                                    </button>
                                                                )}
                                                                {(!t.requiresReview || t.status === 'in_review') && (
                                                                    <button
                                                                        type="button"
                                                                        disabled={isBusy}
                                                                        onClick={() => move(t, 'completed')}
                                                                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 active:scale-95 text-emerald-700 font-semibold text-[11px] cursor-pointer disabled:opacity-60 transition-all"
                                                                    >
                                                                        {busyKey === `${t.id}:completed` ? <><Loader2 className="w-3 h-3 animate-spin" /> Saving…</> : 'Done'}
                                                                    </button>
                                                                )}
                                                            </>
                                                        ) : (
                                                            isAdmin && (
                                                                <button
                                                                    type="button"
                                                                    disabled={isBusy}
                                                                    onClick={() => handleReopen(t)}
                                                                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 active:scale-95 text-amber-800 border border-amber-200 font-semibold text-[11px] cursor-pointer disabled:opacity-60 transition-all"
                                                                    title="Re-open this completed task"
                                                                >
                                                                    {busyKey === `${t.id}:reopen` ? <><Loader2 className="w-3 h-3 animate-spin" /> Re-opening…</> : <><RotateCcw className="w-3 h-3" /> Re-open</>}
                                                                </button>
                                                            )
                                                        )}
                                                        <button
                                                            type="button"
                                                            onClick={() => setDetail(t)}
                                                            className="p-1.5 rounded-lg hover:bg-neutral-100 active:scale-95 text-neutral-600 cursor-pointer transition-all"
                                                            title={isAdmin ? 'View / Edit / Reassign' : 'View Details'}
                                                        >
                                                            <Pencil className="w-3.5 h-3.5" />
                                                        </button>
                                                        {isAdmin && (
                                                            <button
                                                                type="button"
                                                                disabled={isBusy}
                                                                onClick={() => remove(t)}
                                                                className="p-1.5 rounded-lg hover:bg-rose-50 active:scale-95 text-rose-500 cursor-pointer disabled:opacity-60 transition-all"
                                                                title="Delete task"
                                                            >
                                                                {busyKey === `${t.id}:delete` ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
                                                            </button>
                                                        )}
                                                    </div>
                                                </td>
                                            </tr>
                                        );
                                    })
                                )}
                            </tbody>
                        </table>
                    </div>

                    {/* Pagination Bar */}
                    {sortedTableTasks.length > PAGE_SIZE && (
                        <div className="px-4 py-3 bg-[#FAF9F6] border-t border-[#E5E7EB] flex items-center justify-between text-xs text-neutral-600">
                            <span>
                                Page <strong>{safePage}</strong> of <strong>{totalPages}</strong> ({sortedTableTasks.length} tasks)
                            </span>
                            <div className="flex items-center gap-2">
                                <button
                                    type="button"
                                    disabled={safePage <= 1}
                                    onClick={() => setPage(p => Math.max(1, p - 1))}
                                    className="px-3 py-1 rounded-lg border border-neutral-200 bg-white disabled:opacity-40 cursor-pointer"
                                >
                                    Previous
                                </button>
                                <button
                                    type="button"
                                    disabled={safePage >= totalPages}
                                    onClick={() => setPage(p => Math.min(totalPages, p + 1))}
                                    className="px-3 py-1 rounded-lg border border-neutral-200 bg-white disabled:opacity-40 cursor-pointer"
                                >
                                    Next
                                </button>
                            </div>
                        </div>
                    )}
                </div>
            )}

            {/* VIEW 2: KANBAN BOARD VIEW */}
            {viewMode === 'board' && (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4">
                    {COLUMNS.map(col => {
                        const isCompletedCol = col.status === 'completed';
                        const allItems = filtered.filter(t => t.status === col.status);
                        const sortedItems = isCompletedCol
                            ? [...allItems].sort((a, b) => {
                                const ta = new Date(a.completedAt || a.createdAt || 0).getTime();
                                const tb = new Date(b.completedAt || b.createdAt || 0).getTime();
                                return tb - ta;
                            })
                            : allItems;
                        const items = isCompletedCol ? sortedItems.slice(0, completedLimit) : sortedItems;
                        const hiddenCompletedCount = isCompletedCol ? Math.max(0, sortedItems.length - items.length) : 0;

                        return (
                            <div key={col.status} className="bg-[#FAF9F6] rounded-2xl p-3 min-h-[320px] border border-[#E5E7EB]/60">
                                <div className="flex items-center gap-2 mb-3 text-sm font-semibold">
                                    <span className="w-2 h-2 rounded-full" style={{ background: col.color }} />
                                    {col.label}
                                    <span className="ml-auto text-xs text-[#6B7280] font-mono">
                                        {isCompletedCol && sortedItems.length > items.length
                                            ? `${items.length} / ${sortedItems.length}`
                                            : sortedItems.length}
                                    </span>
                                </div>
                                <div className="space-y-2">
                                    {items.map(t => {
                                        const isOverdueOpen = t.isOverdue && t.status !== 'completed';
                                        return (
                                            <div
                                                key={t.id}
                                                className={`rounded-xl border p-3 text-sm transition-colors ${isOverdueOpen
                                                        ? 'bg-red-50/70 border-red-300 border-l-4 border-l-red-600'
                                                        : 'bg-white border-[#E5E7EB]'
                                                    }`}
                                            >
                                                <div className="flex items-start justify-between gap-2">
                                                    <div
                                                        className={`font-medium cursor-pointer hover:underline text-xs leading-snug ${isOverdueOpen ? 'text-red-950' : ''}`}
                                                        onClick={() => setDetail(t)}
                                                    >
                                                        <span className="font-mono text-neutral-400 mr-1">#{t.taskNo}</span>
                                                        {t.title}
                                                    </div>
                                                    {isOverdueOpen && (
                                                        <span className="shrink-0 px-1.5 py-0.5 rounded text-[9px] font-bold uppercase bg-red-600 text-white">
                                                            Overdue
                                                        </span>
                                                    )}
                                                </div>
                                                <div className="text-[11px] text-[#6B7280] mt-1">
                                                    {t.tourCode || 'General'} · {TASK_STEPS.find(s => s.key === t.stepKey)?.label}
                                                </div>
                                                <div className="text-[11px] font-medium text-neutral-700 mt-0.5">{t.assignedToName}</div>
                                                {t.dueAt && (
                                                    <div className="mt-1">
                                                        <span
                                                            className={`inline-block text-[11px] ${isOverdueOpen
                                                                    ? 'px-1.5 py-0.5 rounded bg-red-100 text-red-700 font-semibold border border-red-200'
                                                                    : 'text-[#6B7280]'
                                                                }`}
                                                        >
                                                            Due {new Date(t.dueAt).toLocaleDateString()}
                                                        </span>
                                                    </div>
                                                )}
                                                {t.holdNote && t.status === 'on_hold' && (
                                                    <div className="text-xs text-amber-700 mt-1">“{t.holdNote}”</div>
                                                )}
                                                <div className="flex flex-wrap items-center gap-1 mt-2.5 pt-2 border-t border-neutral-100">
                                                    {t.status !== 'completed' ? (
                                                        <>
                                                            {t.status !== 'in_progress' && (
                                                                <button disabled={isBusy} onClick={() => move(t, 'in_progress')} className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded bg-blue-50 hover:bg-blue-100 active:scale-95 text-blue-700 font-medium cursor-pointer disabled:opacity-60 transition-all">
                                                                    {busyKey === `${t.id}:in_progress` ? <><Loader2 className="w-3 h-3 animate-spin" /> Starting…</> : 'Start'}
                                                                </button>
                                                            )}
                                                            {t.status !== 'on_hold' && (
                                                                <button disabled={isBusy} onClick={() => move(t, 'on_hold')} className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded bg-amber-50 hover:bg-amber-100 active:scale-95 text-amber-700 font-medium cursor-pointer disabled:opacity-60 transition-all">
                                                                    {busyKey === `${t.id}:on_hold` ? <><Loader2 className="w-3 h-3 animate-spin" /> Holding…</> : 'Hold'}
                                                                </button>
                                                            )}
                                                            {t.requiresReview && t.status !== 'in_review' && (
                                                                <button disabled={isBusy} onClick={() => move(t, 'in_review')} className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded bg-purple-50 hover:bg-purple-100 active:scale-95 text-purple-700 font-medium cursor-pointer disabled:opacity-60 transition-all">
                                                                    {busyKey === `${t.id}:in_review` ? <><Loader2 className="w-3 h-3 animate-spin" /> Sending…</> : 'Review'}
                                                                </button>
                                                            )}
                                                            {(!t.requiresReview || t.status === 'in_review') && (
                                                                <button disabled={isBusy} onClick={() => move(t, 'completed')} className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded bg-emerald-50 hover:bg-emerald-100 active:scale-95 text-emerald-700 font-medium cursor-pointer disabled:opacity-60 transition-all">
                                                                    {busyKey === `${t.id}:completed` ? <><Loader2 className="w-3 h-3 animate-spin" /> Saving…</> : 'Done'}
                                                                </button>
                                                            )}
                                                        </>
                                                    ) : (
                                                        isAdmin && (
                                                            <button
                                                                type="button"
                                                                disabled={isBusy}
                                                                onClick={() => handleReopen(t)}
                                                                className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded bg-amber-50 hover:bg-amber-100 active:scale-95 text-amber-800 border border-amber-200 font-semibold cursor-pointer disabled:opacity-60 transition-all"
                                                            >
                                                                {busyKey === `${t.id}:reopen` ? <><Loader2 className="w-3 h-3 animate-spin" /> Re-opening…</> : <><RotateCcw className="w-3 h-3" /> Re-open</>}
                                                            </button>
                                                        )
                                                    )}
                                                    {isAdmin && (
                                                        <button
                                                            type="button"
                                                            onClick={() => setDetail(t)}
                                                            className="ml-auto text-[11px] px-2 py-0.5 rounded bg-neutral-100 hover:bg-neutral-200 active:scale-95 text-neutral-700 font-medium cursor-pointer transition-all"
                                                        >
                                                            Edit
                                                        </button>
                                                    )}
                                                    {isAdmin && (
                                                        <button disabled={isBusy} onClick={() => remove(t)} className="inline-flex items-center gap-1 text-[11px] text-rose-500 hover:underline active:scale-95 px-1 cursor-pointer disabled:opacity-60 transition-all">
                                                            {busyKey === `${t.id}:delete` ? <><Loader2 className="w-3 h-3 animate-spin" /> Deleting…</> : 'Del'}
                                                        </button>
                                                    )}
                                                </div>
                                            </div>
                                        );
                                    })}
                                    {isCompletedCol && hiddenCompletedCount > 0 && (
                                        <button
                                            type="button"
                                            onClick={() => setCompletedLimit(l => l + 10)}
                                            className="w-full py-2 px-3 rounded-xl border border-[#E5E7EB] bg-white hover:bg-neutral-50 text-xs font-medium text-[#374151] transition-colors cursor-pointer"
                                        >
                                            Load more ({hiddenCompletedCount} remaining)
                                        </button>
                                    )}
                                    {isCompletedCol && completedLimit > 10 && sortedItems.length > 10 && (
                                        <button
                                            type="button"
                                            onClick={() => setCompletedLimit(10)}
                                            className="w-full py-1.5 text-[11px] font-medium text-[#6B7280] hover:text-[#2B2B2B] underline cursor-pointer"
                                        >
                                            Show latest 10 only
                                        </button>
                                    )}
                                </div>
                            </div>
                        );
                    })}
                </div>
            )}

            {/* VIEW 3: TEAM WORKLOAD MATRIX (100+ STAFF SCALE) */}
            {viewMode === 'workload' && isAdmin && (
                <div className="bg-white rounded-2xl border border-[#E5E7EB] shadow-2xs overflow-hidden">
                    <div className="p-4 border-b border-[#E5E7EB] bg-[#FAF9F6] flex flex-wrap items-center justify-between gap-3">
                        <div>
                            <h2 className="text-sm font-bold text-[#0F2421]">Team Workload Matrix ({workloadRows.length} Staff)</h2>
                            <p className="text-[11px] text-neutral-500">
                                Sorted by overdue &amp; active task load so you can spot bottlenecks and rebalance work across 100+ team members.
                            </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                            <div className="relative w-60">
                                <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
                                <input
                                    type="text"
                                    value={staffSearch}
                                    onChange={e => setStaffSearch(e.target.value)}
                                    placeholder="Find staff by name or role..."
                                    className="w-full pl-8 pr-3 py-1.5 text-xs border border-[#E5E7EB] rounded-xl bg-white"
                                />
                            </div>
                            {availableRoles.length > 0 && (
                                <select className={inp} value={roleFilter} onChange={e => setRoleFilter(e.target.value)}>
                                    <option value="">All Roles</option>
                                    {availableRoles.map(r => (
                                        <option key={r} value={r}>Role: {r}</option>
                                    ))}
                                </select>
                            )}
                        </div>
                    </div>
                    <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse text-xs">
                            <thead>
                                <tr className="bg-neutral-50 border-b border-[#E5E7EB] text-[10px] uppercase tracking-wider text-neutral-500 font-bold">
                                    <th className="p-3">Staff Member</th>
                                    <th className="p-3">Role / Team</th>
                                    <th className="p-3 text-center">Overdue</th>
                                    <th className="p-3 text-center">Open Total</th>
                                    <th className="p-3 text-center">Pending</th>
                                    <th className="p-3 text-center">In Progress</th>
                                    <th className="p-3 text-center">On Hold</th>
                                    <th className="p-3 text-center">In Review</th>
                                    <th className="p-3 text-center">Completed</th>
                                    <th className="p-3 text-right">Drilldown</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-neutral-200">
                                {workloadRows.map(row => (
                                    <tr key={row.user.id} className="hover:bg-neutral-50/80">
                                        <td className="p-3">
                                            <span className="font-semibold text-neutral-900 block">{row.user.name}</span>
                                            {row.user.email && <span className="text-[10px] text-neutral-400">{row.user.email}</span>}
                                        </td>
                                        <td className="p-3 capitalize text-neutral-600">{row.user.role || 'Staff'}</td>
                                        <td className="p-3 text-center">
                                            {row.overdue > 0 ? (
                                                <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 font-mono font-bold">
                                                    {row.overdue}
                                                </span>
                                            ) : (
                                                <span className="text-neutral-300">0</span>
                                            )}
                                        </td>
                                        <td className="p-3 text-center font-mono font-bold text-neutral-900">{row.openTotal}</td>
                                        <td className="p-3 text-center font-mono text-neutral-600">{row.pending}</td>
                                        <td className="p-3 text-center font-mono text-blue-700">{row.inProgress}</td>
                                        <td className="p-3 text-center font-mono text-amber-700">{row.onHold}</td>
                                        <td className="p-3 text-center font-mono text-purple-700">{row.inReview}</td>
                                        <td className="p-3 text-center font-mono text-emerald-700">{row.completed}</td>
                                        <td className="p-3 text-right">
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    setUserFilter(row.user.id);
                                                    setQuickStatus('open');
                                                    setViewMode('table');
                                                    setPage(1);
                                                }}
                                                className="px-3 py-1 rounded-lg bg-[#0F2421] hover:bg-black text-[#E8C868] text-[11px] font-semibold cursor-pointer"
                                            >
                                                View Tasks →
                                            </button>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </div>
            )}

            {/* Task Detail / Edit / Reassign / Re-open Drawer */}
            {detail && (
                <TaskDetailPanel
                    task={detail}
                    onClose={() => setDetail(null)}
                    isAdmin={isAdmin}
                    users={users}
                    tourOptions={tourOptions}
                    onTaskUpdated={async () => {
                        await reload();
                    }}
                />
            )}

            {/* New Task Modal */}
            {creating && (
                <div className="fixed inset-0 z-[100] bg-black/40 flex items-center justify-center p-4" onClick={() => setCreating(false)}>
                    <div className="bg-white rounded-2xl w-full max-w-lg p-6 space-y-3 shadow-2xl" onClick={e => e.stopPropagation()}>
                        <h2 className="font-serif font-bold text-lg text-[#0F2421]">Create &amp; Assign New Task</h2>
                        <SearchableTemplateSelect
                            id="new-task-template"
                            templates={templates}
                            value={form.templateId}
                            onChange={pickTemplate}
                        />
                        <input
                            id="new-task-title"
                            className="w-full border border-[#E5E7EB] rounded-xl px-3 py-2 text-sm"
                            placeholder="Task Title"
                            value={form.title}
                            onChange={e => setForm({ ...form, title: e.target.value })}
                        />
                        <textarea
                            className="w-full border border-[#E5E7EB] rounded-xl px-3 py-2 text-sm"
                            rows={3}
                            placeholder="Instructions / Description"
                            value={form.description}
                            onChange={e => setForm({ ...form, description: e.target.value })}
                        />
                        <div className="grid grid-cols-2 gap-3">
                            <SearchableUserSelect
                                id="new-task-assignee"
                                users={users}
                                value={form.assignedTo}
                                onChange={v => setForm({ ...form, assignedTo: v })}
                            />
                            <select
                                className="w-full border border-[#E5E7EB] rounded-xl px-3 py-2 text-sm bg-white"
                                value={form.tourId}
                                onChange={e => setForm({ ...form, tourId: e.target.value })}
                            >
                                <option value="">General (no tour)</option>
                                {tours.map(([id, label]) => (
                                    <option key={id} value={id}>{label}</option>
                                ))}
                            </select>
                            <select
                                className="w-full border border-[#E5E7EB] rounded-xl px-3 py-2 text-sm bg-white"
                                value={form.stepKey}
                                onChange={e => setForm({ ...form, stepKey: e.target.value })}
                            >
                                {TASK_STEPS.map(s => (
                                    <option key={s.key} value={s.key}>{s.label}</option>
                                ))}
                            </select>
                            <select
                                className="w-full border border-[#E5E7EB] rounded-xl px-3 py-2 text-sm bg-white"
                                value={form.priority}
                                onChange={e => setForm({ ...form, priority: e.target.value as TaskPriority })}
                            >
                                {(['low', 'medium', 'high', 'urgent'] as TaskPriority[]).map(p => (
                                    <option key={p} value={p}>{p}</option>
                                ))}
                            </select>
                        </div>
                        <input
                            type="date"
                            className="w-full border border-[#E5E7EB] rounded-xl px-3 py-2 text-sm"
                            value={form.dueAt}
                            onChange={e => setForm({ ...form, dueAt: e.target.value })}
                        />
                        {error && <p className="text-sm text-rose-600">{error}</p>}
                        <div className="flex justify-end gap-2 pt-2">
                            <button type="button" onClick={() => setCreating(false)} className="px-4 py-2 text-xs font-semibold text-neutral-600">
                                Cancel
                            </button>
                            <button
                                id="create-task-submit"
                                type="button"
                                disabled={isBusy || !form.title.trim() || !form.assignedTo}
                                onClick={create}
                                className="inline-flex items-center gap-1.5 bg-[#0F2421] hover:bg-black active:scale-95 text-[#E8C868] px-5 py-2 rounded-xl text-xs font-bold disabled:opacity-60 cursor-pointer transition-all"
                            >
                                {busyKey === 'create' ? <><Loader2 className="w-3.5 h-3.5 animate-spin" /> Creating…</> : 'Create Task'}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
