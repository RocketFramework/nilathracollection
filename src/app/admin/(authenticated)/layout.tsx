import { ReactNode } from "react";
import Link from "next/link";
import { LayoutDashboard, Users, Settings, LogOut, MapPin, Database, UserPlus, Mail, LayoutTemplate, Inbox as InboxIcon, Shield, BarChart3, ListChecks, Building2, Receipt, CircleDollarSign, Bot, Newspaper } from "lucide-react";
import { logoutAction } from "../../actions/auth";

import { createClient } from "@/utils/supabase/server";
import { createAdminClient } from "@/utils/supabase/admin";
import NotificationBell from "../components/NotificationBell";
import { checkPermission } from "@/utils/auth-enforcer";
import { UserService, ROLE_LABELS, AGENT_ROLES, SUPERVISOR_ROLES } from "@/services/user.service";

export default async function AdminLayout({ children }: { children: ReactNode }) {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();

    let isAdmin = false;
    let isFinance = false;
    let isFinanceOnly = false;
    let canAccessHr = false;
    let userInitials = "NC";
    let displayRole = "Guest";
    let canViewTemplates = false;
    let pendingSpocCount = 0;

    if (user) {
        // Evaluate email templates permission dynamically
        try {
            canViewTemplates = await checkPermission("urn:nilathra:resource:email-templates", "scopes:email-templates:view");
        } catch (e) {
            console.error("Error evaluating email templates permission in layout:", e);
        }

        const profile = await UserService.getCurrentUserProfile();
        const effectiveRole = profile?.role || user.user_metadata?.role;
        const userRoles = profile?.roles && profile.roles.length > 0
            ? profile.roles
            : (effectiveRole ? [effectiveRole] : []);

        isAdmin = userRoles.includes('admin');
        isFinance = userRoles.includes('finance');
        const hasOperationalRole = userRoles.some((r: string) => AGENT_ROLES.has(r) || SUPERVISOR_ROLES.has(r));
        isFinanceOnly = isFinance && !isAdmin && !hasOperationalRole;
        canAccessHr = isAdmin || isFinance || hasOperationalRole;

        if (isAdmin || isFinance || hasOperationalRole) {
            displayRole = profile?.role_labels && profile.role_labels.length > 0
                ? profile.role_labels.join(' • ')
                : (ROLE_LABELS[effectiveRole] || "Staff");
            if (profile?.first_name) {
                userInitials = profile.first_name.substring(0, 2).toUpperCase();
            } else if (isAdmin) {
                userInitials = "AD";
            }

            // Lightweight pending approval badge count for Concierge SPOC Inbox
            if (isAdmin || !isFinanceOnly) {
                try {
                    const adminDb = createAdminClient();
                    let q = adminDb
                        .from('ai_spoc_email_drafts')
                        .select('id', { count: 'exact', head: true })
                        .eq('status', 'pending_approval');
                    if (!isAdmin) {
                        q = q.or(`assigned_spoc_id.is.null,assigned_spoc_id.eq.${user.id}`);
                    }
                    const { count } = await q;
                    pendingSpocCount = count || 0;
                } catch {
                    pendingSpocCount = 0;
                }
            }
        } else {
            // Tourist or unrecognized role — strictly restrict to Tourist Portal
            const { redirect } = await import('next/navigation');
            redirect('/tourist');
        }
    } else {
        const { redirect } = await import('next/navigation');
        redirect('/admin/login');
    }

    return (
        <div className="flex h-screen bg-[#F5F3EF] text-[#2B2B2B] font-sans overflow-hidden">
            {/* Sidebar */}
            <aside className="w-64 bg-white border-r border-[#E5E7EB] flex flex-col shadow-sm hidden md:flex z-20 relative">
                <div className="p-6 border-b border-[#E5E7EB]">
                    <h2 className="text-2xl font-bold tracking-wider uppercase font-playfair text-[#2B2B2B]">Nilathra</h2>
                    <p className="text-xs text-[#6B7280] uppercase tracking-widest mt-1">Admin Portal</p>
                </div>
                <nav className="flex-1 py-6 space-y-2 overflow-y-auto">
                    {!isFinanceOnly && (
                        <>
                            <Link href="/admin" className="flex items-center gap-4 px-6 py-3 text-[#4B5563] hover:bg-[#F5F3EF] hover:text-[#2B2B2B] transition-colors rounded-r-full mr-4 group">
                                <LayoutDashboard size={20} className="text-[#6B7280] group-hover:text-[#D4AF37] transition-colors" />
                                <span className="font-medium tracking-wide">Dashboard</span>
                            </Link>
                            <Link href="/admin/requests" className="flex items-center gap-4 px-6 py-3 text-[#4B5563] hover:bg-[#F5F3EF] hover:text-[#2B2B2B] transition-colors rounded-r-full mr-4 group">
                                <MapPin size={20} className="text-[#6B7280] group-hover:text-[#D4AF37] transition-colors" />
                                <span className="font-medium tracking-wide">Requests</span>
                            </Link>
                        </>
                    )}
                    <Link href="/admin/emails" className="flex items-center gap-4 px-6 py-3 text-[#4B5563] hover:bg-[#F5F3EF] hover:text-[#2B2B2B] transition-colors rounded-r-full mr-4 group">
                        <Mail size={20} className="text-[#6B7280] group-hover:text-[#D4AF37] transition-colors" />
                        <span className="font-medium tracking-wide">Send Email</span>
                    </Link>
                    <Link href="/admin/inbox" className="flex items-center gap-4 px-6 py-3 text-[#4B5563] hover:bg-[#F5F3EF] hover:text-[#2B2B2B] transition-colors rounded-r-full mr-4 group">
                        <InboxIcon size={20} className="text-[#6B7280] group-hover:text-[#D4AF37] transition-colors" />
                        <span className="font-medium tracking-wide">Inbox</span>
                    </Link>
                    {canViewTemplates && (
                        <Link href="/admin/email-templates" className="flex items-center gap-4 px-6 py-3 text-[#4B5563] hover:bg-[#F5F3EF] hover:text-[#2B2B2B] transition-colors rounded-r-full mr-4 group">
                            <LayoutTemplate size={20} className="text-[#6B7280] group-hover:text-[#D4AF37] transition-colors" />
                            <span className="font-medium tracking-wide">Email Templates</span>
                        </Link>
                    )}

                    {canAccessHr && (
                        <Link href="/admin/hr" className="flex items-center gap-4 px-6 py-3 text-[#4B5563] hover:bg-[#F5F3EF] hover:text-[#2B2B2B] transition-colors rounded-r-full mr-4 group">
                            <Building2 size={20} className="text-[#6B7280] group-hover:text-[#D4AF37] transition-colors" />
                            <span className="font-medium tracking-wide">Office HR</span>
                        </Link>
                    )}

                    {isAdmin && (
                        <>
                            <Link href="/admin/user-management" className="flex items-center gap-4 px-6 py-3 text-[#4B5563] hover:bg-[#F5F3EF] hover:text-[#2B2B2B] transition-colors rounded-r-full mr-4 group">
                                <Users size={20} className="text-[#6B7280] group-hover:text-[#D4AF37] transition-colors" />
                                <span className="font-medium tracking-wide">Users</span>
                            </Link>
                            <Link href="/admin/users/create-agent" className="flex items-center gap-4 px-6 py-3 text-[#4B5563] hover:bg-[#F5F3EF] hover:text-[#2B2B2B] transition-colors rounded-r-full mr-4 group">
                                <UserPlus size={20} className="text-[#6B7280] group-hover:text-[#D4AF37] transition-colors" />
                                <span className="font-medium tracking-wide">Create Agent</span>
                            </Link>
                            <Link href="/admin/settings/permissions" className="flex items-center gap-4 px-6 py-3 text-[#4B5563] hover:bg-[#F5F3EF] hover:text-[#2B2B2B] transition-colors rounded-r-full mr-4 group">
                                <Shield size={20} className="text-[#6B7280] group-hover:text-[#D4AF37] transition-colors" />
                                <span className="font-medium tracking-wide">Permissions</span>
                            </Link>
                        </>
                    )}

                    {!isFinanceOnly && (
                        <>
                            <Link href="/admin/master-data" className="flex items-center gap-4 px-6 py-3 text-[#4B5563] hover:bg-[#F5F3EF] hover:text-[#2B2B2B] transition-colors rounded-r-full mr-4 group">
                                <Database size={20} className="text-[#6B7280] group-hover:text-[#D4AF37] transition-colors" />
                                <span className="font-medium tracking-wide">Master Data</span>
                            </Link>

                            <Link href="/admin/settings/terms" className="flex items-center gap-4 px-6 py-3 text-[#4B5563] hover:bg-[#F5F3EF] hover:text-[#2B2B2B] transition-colors rounded-r-full mr-4 group">
                                <LayoutTemplate size={20} className="text-[#6B7280] group-hover:text-[#D4AF37] transition-colors" />
                                <span className="font-medium tracking-wide">Terms & Conditions</span>
                            </Link>

                            <Link href="/admin/tasks" className="flex items-center gap-4 px-6 py-3 text-[#4B5563] hover:bg-[#F5F3EF] hover:text-[#2B2B2B] transition-colors rounded-r-full mr-4 group">
                                <ListChecks size={20} className="text-[#6B7280] group-hover:text-[#D4AF37] transition-colors" />
                                <span className="font-medium tracking-wide">Tasks</span>
                            </Link>
                        </>
                    )}

                    <Link href="/admin/commissions" className="flex items-center gap-4 px-6 py-3 text-[#4B5563] hover:bg-[#F5F3EF] hover:text-[#2B2B2B] transition-colors rounded-r-full mr-4 group">
                        <BarChart3 size={20} className="text-[#6B7280] group-hover:text-[#D4AF37] transition-colors" />
                        <span className="font-medium tracking-wide">Commissions &amp; Career</span>
                    </Link>

                    {(isAdmin || isFinance) && (
                        <>
                            <Link href="/admin/company-expenses" className="flex items-center gap-4 px-6 py-3 text-[#4B5563] hover:bg-[#F5F3EF] hover:text-[#2B2B2B] transition-colors rounded-r-full mr-4 group">
                                <Receipt size={20} className="text-[#6B7280] group-hover:text-[#D4AF37] transition-colors" />
                                <span className="font-medium tracking-wide">Company Expenses</span>
                            </Link>
                            <Link href="/admin/payment-receive" className="flex items-center gap-4 px-6 py-3 text-[#4B5563] hover:bg-[#F5F3EF] hover:text-[#2B2B2B] transition-colors rounded-r-full mr-4 group">
                                <CircleDollarSign size={20} className="text-[#6B7280] group-hover:text-[#D4AF37] transition-colors" />
                                <span className="font-medium tracking-wide">Payment Receive</span>
                            </Link>
                            <Link href="/admin/reports/financial" className="flex items-center gap-4 px-6 py-3 text-[#4B5563] hover:bg-[#F5F3EF] hover:text-[#2B2B2B] transition-colors rounded-r-full mr-4 group">
                                <BarChart3 size={20} className="text-[#6B7280] group-hover:text-[#D4AF37] transition-colors" />
                                <span className="font-medium tracking-wide">Financial Reports</span>
                            </Link>
                        </>
                    )}

                    {(isAdmin || !isFinanceOnly) && (
                        <Link href="/admin/ai-workforce" className="flex items-center justify-between gap-3 px-6 py-3 text-[#4B5563] hover:bg-[#F5F3EF] hover:text-[#2B2B2B] transition-colors rounded-r-full mr-4 group">
                            <span className="flex items-center gap-4">
                                <Bot size={20} className="text-[#6B7280] group-hover:text-[#D4AF37] transition-colors" />
                                <span className="font-medium tracking-wide">{isAdmin ? 'AI Workforce' : 'SPOC AI Inbox'}</span>
                            </span>
                            {pendingSpocCount > 0 && (
                                <span className="px-2 py-0.5 rounded-full bg-amber-500 text-white text-[10px] font-extrabold leading-none shadow-xs">
                                    {pendingSpocCount}
                                </span>
                            )}
                        </Link>
                    )}

                    {isAdmin && (
                        <>
                            <Link href="/admin/blogs" className="flex items-center gap-4 px-6 py-3 text-[#4B5563] hover:bg-[#F5F3EF] hover:text-[#2B2B2B] transition-colors rounded-r-full mr-4 group">
                                <Newspaper size={20} className="text-[#6B7280] group-hover:text-[#D4AF37] transition-colors" />
                                <span className="font-medium tracking-wide">Blog Posts</span>
                            </Link>
                            <Link href="/admin/task-templates" className="flex items-center gap-4 px-6 py-3 text-[#4B5563] hover:bg-[#F5F3EF] hover:text-[#2B2B2B] transition-colors rounded-r-full mr-4 group">
                                <ListChecks size={20} className="text-[#6B7280] group-hover:text-[#D4AF37] transition-colors" />
                                <span className="font-medium tracking-wide">Task Templates</span>
                            </Link>
                            <Link href="/admin/commission-simulator" className="flex items-center gap-4 px-6 py-3 text-[#4B5563] hover:bg-[#F5F3EF] hover:text-[#2B2B2B] transition-colors rounded-r-full mr-4 group">
                                <BarChart3 size={20} className="text-[#6B7280] group-hover:text-[#D4AF37] transition-colors" />
                                <span className="font-medium tracking-wide">Commission Simulator</span>
                            </Link>
                            <Link href="/admin/logs" className="flex items-center gap-4 px-6 py-3 text-[#4B5563] hover:bg-[#F5F3EF] hover:text-[#2B2B2B] transition-colors rounded-r-full mr-4 group">
                                <Database size={20} className="text-[#6B7280] group-hover:text-[#D4AF37] transition-colors" />
                                <span className="font-medium tracking-wide">System Logs</span>
                            </Link>
                            <Link href="/admin/settings" className="flex items-center gap-4 px-6 py-3 text-[#4B5563] hover:bg-[#F5F3EF] hover:text-[#2B2B2B] transition-colors rounded-r-full mr-4 group">
                                <Settings size={20} className="text-[#6B7280] group-hover:text-[#D4AF37] transition-colors" />
                                <span className="font-medium tracking-wide">Settings</span>
                            </Link>
                        </>
                    )}
                </nav>
                <div className="p-6 border-t border-[#E5E7EB]">
                    <form action={logoutAction}>
                        <button type="submit" className="flex items-center gap-3 px-4 py-2 w-full text-red-600 hover:bg-red-50 rounded-lg transition-colors font-medium">
                            <LogOut size={20} />
                            <span>Logout</span>
                        </button>
                    </form>
                </div>
            </aside>

            {/* Main Content */}
            <main className="flex-1 flex flex-col h-screen overflow-hidden relative">
                {/* Top Header */}
                <header className="h-16 bg-white/80 backdrop-blur-md border-b border-[#E5E7EB] flex items-center px-8 justify-between shrink-0 shadow-sm z-10">
                    <h1 className="text-xl font-semibold text-[#2B2B2B] font-playfair tracking-wide flex-shrink-0">Admin Dashboard</h1>
                    <div className="flex items-center gap-4">
                        <NotificationBell />
                        <div className="flex flex-col items-end mr-2">
                            <span className="text-xs font-semibold text-[#6B7280] uppercase tracking-wider">{displayRole}</span>
                        </div>
                        <div className="w-10 h-10 rounded-full bg-[#2B2B2B] flex items-center justify-center text-[#D4AF37] font-bold text-sm shadow-md">
                            {userInitials}
                        </div>
                    </div>
                </header>

                {/* Page Content */}
                <div className="flex-1 overflow-auto bg-[#F5F3EF]">
                    <div className="h-full w-full">
                        {children}
                    </div>
                </div>
            </main>
        </div>
    );
}
