import { ReactNode } from "react";
import { createClient } from "@/utils/supabase/server";
import { createAdminClient } from "@/utils/supabase/admin";
import NotificationBell from "../components/NotificationBell";
import AdminSidebarNav from "./components/AdminSidebarNav";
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
            {/* Grouped Pull-Out Sidebar Navigation */}
            <AdminSidebarNav
                isAdmin={isAdmin}
                isFinance={isFinance}
                isFinanceOnly={isFinanceOnly}
                canAccessHr={canAccessHr}
                canViewTemplates={canViewTemplates}
                pendingSpocCount={pendingSpocCount}
            />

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
