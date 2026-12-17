'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import type { TaskDTO, LeaderboardEntryDTO } from '@/dtos/task.dto';

const sameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString();

export default function StandupBoard({ tasks, leaderboard }: { tasks: TaskDTO[]; leaderboard: LeaderboardEntryDTO[] }) {
    const [person, setPerson] = useState('');
    const [tour, setTour] = useState('');

    const people = useMemo(() => Array.from(new Map(tasks.map(t => [t.assignedTo, t.assignedToName])).entries()), [tasks]);
    const tours = useMemo(() => Array.from(new Map(tasks.filter(t => t.tourId).map(t => [t.tourId!, t.tourCode || t.tourTitle || t.tourId!])).entries()), [tasks]);

    // Tour-scoped tasks (NOT filtered by selected person) so every person's pill always shows their real open count
    const tourScopedTasks = useMemo(
        () => tasks.filter(t => !tour || t.tourId === tour),
        [tasks, tour]
    );
    const tourScopedOpen = useMemo(
        () => tourScopedTasks.filter(t => t.status !== 'completed' && t.status !== 'cancelled'),
        [tourScopedTasks]
    );

    const list = tourScopedTasks.filter(t => !person || t.assignedTo === person);

    const today = new Date();
    const yesterday = new Date(Date.now() - 86400000);
    const open = list.filter(t => t.status !== 'completed' && t.status !== 'cancelled');

    const overdueItems = open.filter(t => t.isOverdue && t.status !== 'on_hold' && t.status !== 'in_review');
    const dueTodayItems = open.filter(
        t => !t.isOverdue && t.status !== 'on_hold' && t.status !== 'in_review' && Boolean(t.dueAt) && sameDay(new Date(t.dueAt!), today)
    );
    const onHoldItems = open.filter(t => t.status === 'on_hold');
    const inReviewItems = open.filter(t => t.status === 'in_review');
    const shownOpenIds = new Set([...overdueItems, ...dueTodayItems, ...onHoldItems, ...inReviewItems].map(t => t.id));
    const upcomingOpenItems = open.filter(t => !shownOpenIds.has(t.id));

    const columns: { title: string; color: string; items: TaskDTO[] }[] = [
        { title: 'Overdue', color: '#EF4444', items: overdueItems },
        { title: 'Due today', color: '#F59E0B', items: dueTodayItems },
        { title: 'Upcoming / Open', color: '#3B82F6', items: upcomingOpenItems },
        { title: 'On hold', color: '#6B7280', items: onHoldItems },
        { title: 'Awaiting review', color: '#8B5CF6', items: inReviewItems },
        { title: 'Completed yesterday', color: '#10B981', items: list.filter(t => t.status === 'completed' && t.completedAt && sameDay(new Date(t.completedAt), yesterday)) },
    ];
    const workload = people
        .map(([id, name]) => ({ id, name, count: tourScopedOpen.filter(t => t.assignedTo === id).length }))
        .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
    const sel = 'border border-[#E5E7EB] rounded-lg px-3 py-2 text-sm bg-white';

    return (
        <div className="p-8">
            <div className="flex flex-wrap items-center gap-3 mb-6">
                <h1 className="text-2xl font-semibold text-[#2B2B2B] mr-auto">Daily Standup · {today.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'short' })}</h1>
                <select id="standup-person" className={sel} value={person} onChange={e => setPerson(e.target.value)}>
                    <option value="">Everyone</option>{people.map(([id, n]) => <option key={id} value={id}>{n}</option>)}
                </select>
                <select id="standup-tour" className={sel} value={tour} onChange={e => setTour(e.target.value)}>
                    <option value="">All tours</option>{tours.map(([id, n]) => <option key={id} value={id}>{n}</option>)}
                </select>
                <Link href="/admin/tasks" className="text-sm text-[#D4AF37]">Task board →</Link>
            </div>

            <div className="flex flex-wrap gap-2 mb-6">
                {workload.map(w => (
                    <button key={w.id} onClick={() => setPerson(person === w.id ? '' : w.id)}
                        className={`px-3 py-1.5 rounded-full text-xs border cursor-pointer transition-colors ${person === w.id ? 'bg-[#D4AF37] text-white border-[#D4AF37] font-semibold' : 'bg-white border-[#E5E7EB] hover:bg-neutral-50'}`}>
                        {w.name} · {w.count} open
                    </button>
                ))}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4 mb-10">
                {columns.map(c => {
                    const isOverdueCol = c.title === 'Overdue';
                    return (
                        <div key={c.title} className={`rounded-xl p-3 min-h-[240px] ${isOverdueCol ? 'bg-red-50/70 border border-red-200' : 'bg-[#FAF9F6]'}`}>
                            <div className={`flex items-center gap-2 mb-3 text-sm font-semibold ${isOverdueCol ? 'text-red-700' : ''}`}>
                                <span className="w-2 h-2 rounded-full" style={{ background: c.color }} />{c.title}
                                <span className={`ml-auto text-xs font-mono ${isOverdueCol ? 'px-1.5 py-0.5 rounded-full bg-red-600 text-white font-bold' : 'text-[#6B7280]'}`}>{c.items.length}</span>
                            </div>
                            <div className="space-y-2">
                                {c.items.map(t => (
                                    <div key={t.id} className={`rounded-lg border p-3 text-sm ${isOverdueCol ? 'bg-white border-red-300 border-l-4 border-l-red-600' : 'bg-white border-[#E5E7EB]'}`}>
                                        <div className={`font-medium text-xs leading-snug ${isOverdueCol ? 'text-red-900' : ''}`}>{t.title}</div>
                                        <div className="text-[11px] text-[#6B7280] mt-1">{t.assignedToName} · {t.tourCode || 'General'}</div>
                                        {t.dueAt && (
                                            <div className={`text-[10px] mt-0.5 ${isOverdueCol ? 'text-red-600 font-semibold' : 'text-[#6B7280]'}`}>
                                                Due {new Date(t.dueAt).toLocaleDateString()}
                                            </div>
                                        )}
                                        {t.holdNote && t.status === 'on_hold' && <div className="text-xs text-amber-700 mt-1">“{t.holdNote}”</div>}
                                    </div>
                                ))}
                            </div>
                        </div>
                    );
                })}
            </div>

            <h2 className="text-lg font-semibold mb-3">Leaderboard</h2>
            <div className="bg-white rounded-xl border border-[#E5E7EB] overflow-hidden max-w-4xl">
                <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-sm">
                        <thead>
                            <tr className="bg-[#FAF9F6] border-b border-[#E5E7EB] text-[11px] uppercase tracking-wider text-[#6B7280] font-semibold">
                                <th className="px-4 py-2.5 w-14">Rank</th>
                                <th className="px-4 py-2.5">Staff Member</th>
                                <th className="px-4 py-2.5 text-right">Pending</th>
                                <th className="px-4 py-2.5 text-right text-red-600">Overdue</th>
                                <th className="px-4 py-2.5 text-right">Tasks Done</th>
                                <th className="px-4 py-2.5 text-right">Pts (This Week)</th>
                                <th className="px-4 py-2.5 text-right">Pts (This Month)</th>
                                <th className="px-4 py-2.5 text-right">All-Time Pts</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-[#F3F4F6]">
                            {leaderboard.length === 0 ? (
                                <tr>
                                    <td colSpan={8} className="p-4 text-sm text-[#6B7280]">No completed tasks yet.</td>
                                </tr>
                            ) : (
                                leaderboard.map((l, i) => {
                                    const userOpen = tourScopedOpen.filter(t => t.assignedTo === l.userId);
                                    const pendingCount = userOpen.length;
                                    const overdueCount = userOpen.filter(t => t.isOverdue).length;
                                    return (
                                        <tr key={l.userId} className="hover:bg-neutral-50/70">
                                            <td className="px-4 py-3 font-mono text-[#9CA3AF]">#{i + 1}</td>
                                            <td className="px-4 py-3 font-medium text-[#2B2B2B]">{l.userName}</td>
                                            <td className="px-4 py-3 text-right text-xs font-mono text-amber-700 font-semibold">{pendingCount}</td>
                                            <td className="px-4 py-3 text-right text-xs font-mono">
                                                {overdueCount > 0 ? (
                                                    <span className="px-2 py-0.5 rounded-full bg-red-600 text-white font-bold">
                                                        {overdueCount}
                                                    </span>
                                                ) : (
                                                    <span className="text-neutral-300">0</span>
                                                )}
                                            </td>
                                            <td className="px-4 py-3 text-right text-xs text-[#6B7280] font-mono">{l.tasksCompleted}</td>
                                            <td className="px-4 py-3 text-right text-xs font-mono text-neutral-700">{l.pointsWeek}</td>
                                            <td className="px-4 py-3 text-right text-xs font-mono font-semibold text-[#0F2421]">{l.pointsMonth}</td>
                                            <td className="px-4 py-3 text-right text-xs font-mono text-[#8A6D12] font-semibold">{l.pointsTotal}</td>
                                        </tr>
                                    );
                                })
                            )}
                        </tbody>
                    </table>
                </div>
            </div>
        </div>
    );
}
