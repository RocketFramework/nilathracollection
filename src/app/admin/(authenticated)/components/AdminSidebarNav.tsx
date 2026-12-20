'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  LayoutDashboard,
  Users,
  Settings,
  LogOut,
  MapPin,
  Database,
  UserPlus,
  Mail,
  LayoutTemplate,
  Inbox as InboxIcon,
  Shield,
  Bell,
  BarChart3,
  ListChecks,
  Building2,
  Receipt,
  CircleDollarSign,
  Bot,
  Newspaper,
  MessageCircle,
  Compass,
  Crown,
  Landmark,
  ShieldCheck,
  ChevronRight,
  X,
  Menu,
} from 'lucide-react';
import { logoutAction } from '../../../actions/auth';

export interface AdminSidebarPermissions {
  isAdmin: boolean;
  isFinance: boolean;
  isFinanceOnly: boolean;
  canAccessHr: boolean;
  canViewTemplates: boolean;
  pendingSpocCount: number;
}

interface NavItem {
  label: string;
  href: string;
  icon: React.ComponentType<{ size?: number; className?: string }>;
  iconClassName?: string;
  badge?: number;
  visible: boolean;
}

interface NavGroup {
  id: 'tour' | 'leadership' | 'finance' | 'admin';
  label: string;
  description: string;
  icon: React.ComponentType<{ size?: number; className?: string }>;
  items: NavItem[];
}

export default function AdminSidebarNav({
  isAdmin,
  isFinance,
  isFinanceOnly,
  canAccessHr,
  canViewTemplates,
  pendingSpocCount,
}: AdminSidebarPermissions) {
  const pathname = usePathname();
  const [openGroupId, setOpenGroupId] = useState<NavGroup['id'] | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [mobileExpandedGroup, setMobileExpandedGroup] = useState<NavGroup['id'] | null>('tour');
  const navContainerRef = useRef<HTMLDivElement | null>(null);

  const groups = useMemo<NavGroup[]>(() => {
    const allGroups: NavGroup[] = [
      {
        id: 'tour',
        label: 'Tour',
        description: 'Requests, client emails, tasks & commissions',
        icon: Compass,
        items: [
          {
            label: 'Requests',
            href: '/admin/requests',
            icon: MapPin,
            visible: !isFinanceOnly,
          },
          {
            label: 'Inbox',
            href: '/admin/inbox',
            icon: InboxIcon,
            visible: true,
          },
          {
            label: 'Send Email',
            href: '/admin/emails',
            icon: Mail,
            visible: true,
          },
          {
            label: 'Tasks',
            href: '/admin/tasks',
            icon: ListChecks,
            visible: !isFinanceOnly,
          },
          {
            label: 'Commissions & Career',
            href: '/admin/commissions',
            icon: BarChart3,
            visible: true,
          },
        ],
      },
      {
        id: 'leadership',
        label: 'Leadership',
        description: 'Master data, agents & live WhatsApp desk',
        icon: Crown,
        items: [
          {
            label: 'Master Data',
            href: '/admin/master-data',
            icon: Database,
            visible: !isFinanceOnly,
          },
          {
            label: 'Create Agent',
            href: '/admin/users/create-agent',
            icon: UserPlus,
            visible: isAdmin,
          },
          {
            label: 'WhatsApp Chat',
            href: '/admin/whatsapp',
            icon: MessageCircle,
            iconClassName: 'text-green-600 group-hover:text-green-700',
            visible: isAdmin || !isFinanceOnly,
          },
        ],
      },
      {
        id: 'finance',
        label: 'Finance',
        description: 'Reports, receipts & company expenses',
        icon: Landmark,
        items: [
          {
            label: 'Financial Reports',
            href: '/admin/reports/financial',
            icon: BarChart3,
            visible: isAdmin || isFinance,
          },
          {
            label: 'Payment Receive',
            href: '/admin/payment-receive',
            icon: CircleDollarSign,
            visible: isAdmin || isFinance,
          },
          {
            label: 'Company Expenses',
            href: '/admin/company-expenses',
            icon: Receipt,
            visible: isAdmin || isFinance,
          },
        ],
      },
      {
        id: 'admin',
        label: 'Admin',
        description: 'Operations, AI workforce, templates & settings',
        icon: ShieldCheck,
        items: [
          {
            label: 'Email Templates',
            href: '/admin/email-templates',
            icon: LayoutTemplate,
            visible: canViewTemplates,
          },
          {
            label: 'Office HR',
            href: '/admin/hr',
            icon: Building2,
            visible: canAccessHr,
          },
          {
            label: 'Users',
            href: '/admin/user-management',
            icon: Users,
            visible: isAdmin,
          },
          {
            label: 'Create Agent',
            href: '/admin/users/create-agent',
            icon: UserPlus,
            visible: isAdmin,
          },
          {
            label: 'Permissions',
            href: '/admin/settings/permissions',
            icon: Shield,
            visible: isAdmin,
          },
          {
            label: 'Workflow Notifications',
            href: '/admin/settings/workflow-notifications',
            icon: Bell,
            visible: isAdmin,
          },
          {
            label: 'Terms & Conditions',
            href: '/admin/settings/terms',
            icon: LayoutTemplate,
            visible: !isFinanceOnly,
          },
          {
            label: 'Tasks',
            href: '/admin/tasks',
            icon: ListChecks,
            visible: !isFinanceOnly,
          },
          {
            label: isAdmin ? 'AI Workforce' : 'SPOC AI Inbox',
            href: '/admin/ai-workforce',
            icon: Bot,
            badge: pendingSpocCount > 0 ? pendingSpocCount : undefined,
            visible: isAdmin || !isFinanceOnly,
          },
          {
            label: 'Blog Posts',
            href: '/admin/blogs',
            icon: Newspaper,
            visible: isAdmin,
          },
          {
            label: 'Task Templates',
            href: '/admin/task-templates',
            icon: ListChecks,
            visible: isAdmin,
          },
          {
            label: 'Commission Simulator',
            href: '/admin/commission-simulator',
            icon: BarChart3,
            visible: isAdmin,
          },
          {
            label: 'System Logs',
            href: '/admin/logs',
            icon: Database,
            visible: isAdmin,
          },
          {
            label: 'Settings',
            href: '/admin/settings',
            icon: Settings,
            visible: isAdmin,
          },
        ],
      },
    ];

    return allGroups
      .map((g) => ({ ...g, items: g.items.filter((i) => i.visible) }))
      .filter((g) => g.items.length > 0);
  }, [isAdmin, isFinance, isFinanceOnly, canAccessHr, canViewTemplates, pendingSpocCount]);

  // Close pull-out panel on route change
  useEffect(() => {
    setOpenGroupId(null);
    setMobileMenuOpen(false);
  }, [pathname]);

  // Close pull-out panel on outside click or Escape key
  useEffect(() => {
    if (!openGroupId) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (navContainerRef.current && !navContainerRef.current.contains(e.target as Node)) {
        setOpenGroupId(null);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenGroupId(null);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [openGroupId]);

  const activeGroup = useMemo(
    () => groups.find((g) => g.id === openGroupId) || null,
    [groups, openGroupId]
  );

  const isRouteActive = (href: string) => {
    if (href === '/admin') return pathname === '/admin';
    return pathname === href || pathname.startsWith(`${href}/`);
  };

  const isGroupActive = (group: NavGroup) => group.items.some((item) => isRouteActive(item.href));

  return (
    <>
      {/* Mobile Menu Trigger (visible only on small screens) */}
      <button
        type="button"
        onClick={() => setMobileMenuOpen(true)}
        className="md:hidden fixed bottom-5 left-5 z-40 w-12 h-12 rounded-full bg-[#0F2421] text-[#E8C868] shadow-lg flex items-center justify-center border border-[#D4AF37]/40"
        aria-label="Open navigation menu"
      >
        <Menu size={22} />
      </button>

      {/* Mobile Slide-Over Drawer */}
      {mobileMenuOpen && (
        <div className="md:hidden fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-black/45 backdrop-blur-xs"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-72 max-w-[85vw] bg-white h-full flex flex-col shadow-2xl z-10">
            <div className="p-5 border-b border-[#E5E7EB] flex items-center justify-between">
              <div>
                <h2 className="text-xl font-bold tracking-wider uppercase font-playfair text-[#2B2B2B]">
                  Nilathra
                </h2>
                <p className="text-[11px] text-[#6B7280] uppercase tracking-widest mt-0.5">
                  Admin Portal
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1.5 rounded-lg text-neutral-500 hover:bg-neutral-100"
              >
                <X size={18} />
              </button>
            </div>

            <nav className="flex-1 overflow-y-auto py-4 px-3 space-y-1.5">
              {!isFinanceOnly && (
                <Link
                  href="/admin"
                  className={`flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors ${
                    isRouteActive('/admin')
                      ? 'bg-[#F5F3EF] text-[#2B2B2B] font-semibold'
                      : 'text-[#4B5563] hover:bg-[#F5F3EF]'
                  }`}
                >
                  <LayoutDashboard size={18} className="text-[#D4AF37]" />
                  <span>Dashboard</span>
                </Link>
              )}

              {groups.map((group) => {
                const GroupIcon = group.icon;
                const expanded = mobileExpandedGroup === group.id;
                const groupBadge = group.items.reduce((sum, i) => sum + (i.badge || 0), 0);
                return (
                  <div key={group.id} className="space-y-1">
                    <button
                      type="button"
                      onClick={() => setMobileExpandedGroup(expanded ? null : group.id)}
                      className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-semibold transition-colors ${
                        expanded || isGroupActive(group)
                          ? 'bg-[#F5F3EF] text-[#2B2B2B]'
                          : 'text-[#4B5563] hover:bg-[#F5F3EF]'
                      }`}
                    >
                      <span className="flex items-center gap-3">
                        <GroupIcon size={18} className="text-[#D4AF37]" />
                        <span>{group.label}</span>
                      </span>
                      <span className="flex items-center gap-2">
                        {groupBadge > 0 && (
                          <span className="px-1.5 py-0.5 rounded-full bg-amber-500 text-white text-[10px] font-extrabold leading-none">
                            {groupBadge}
                          </span>
                        )}
                        <ChevronRight
                          size={16}
                          className={`text-neutral-400 transition-transform ${expanded ? 'rotate-90' : ''}`}
                        />
                      </span>
                    </button>

                    {expanded && (
                      <div className="pl-4 space-y-0.5">
                        {group.items.map((item) => {
                          const Icon = item.icon;
                          const active = isRouteActive(item.href);
                          return (
                            <Link
                              key={`${group.id}-${item.href}-${item.label}`}
                              href={item.href}
                              className={`flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-xs font-medium transition-colors ${
                                active
                                  ? 'bg-[#0F2421] text-white'
                                  : 'text-[#4B5563] hover:bg-[#F5F3EF] hover:text-[#2B2B2B]'
                              }`}
                            >
                              <span className="flex items-center gap-2.5">
                                <Icon size={15} className={active ? 'text-[#E8C868]' : item.iconClassName || 'text-[#6B7280]'} />
                                <span>{item.label}</span>
                              </span>
                              {item.badge && item.badge > 0 && (
                                <span className="px-1.5 py-0.5 rounded-full bg-amber-500 text-white text-[10px] font-extrabold leading-none">
                                  {item.badge}
                                </span>
                              )}
                            </Link>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </nav>

            <div className="p-4 border-t border-[#E5E7EB]">
              <form action={logoutAction}>
                <button
                  type="submit"
                  className="flex items-center gap-3 px-4 py-2 w-full text-red-600 hover:bg-red-50 rounded-lg transition-colors font-medium text-sm"
                >
                  <LogOut size={18} />
                  <span>Logout</span>
                </button>
              </form>
            </div>
          </aside>
        </div>
      )}

      {/* Desktop Left Sidebar + Pull-Out Flyout Panel */}
      <div
        ref={navContainerRef}
        className="hidden md:flex relative z-30 shrink-0 h-screen"
        onMouseLeave={() => setOpenGroupId(null)}
      >
        {/* Primary Left Rail */}
        <aside className="w-60 bg-white border-r border-[#E5E7EB] flex flex-col shadow-sm z-30">
          <div className="p-6 border-b border-[#E5E7EB]">
            <h2 className="text-2xl font-bold tracking-wider uppercase font-playfair text-[#2B2B2B]">
              Nilathra
            </h2>
            <p className="text-xs text-[#6B7280] uppercase tracking-widest mt-1">
              Admin Portal
            </p>
          </div>

          <nav className="flex-1 py-6 space-y-2 overflow-y-auto">
            {/* Dashboard (Direct Link by Default) */}
            {!isFinanceOnly && (
              <Link
                href="/admin"
                onMouseEnter={() => setOpenGroupId(null)}
                className={`flex items-center gap-3.5 px-6 py-3 transition-colors rounded-r-full mr-4 group ${
                  isRouteActive('/admin')
                    ? 'bg-[#F5F3EF] text-[#2B2B2B] font-semibold'
                    : 'text-[#4B5563] hover:bg-[#F5F3EF] hover:text-[#2B2B2B]'
                }`}
              >
                <LayoutDashboard
                  size={20}
                  className={
                    isRouteActive('/admin')
                      ? 'text-[#D4AF37]'
                      : 'text-[#6B7280] group-hover:text-[#D4AF37] transition-colors'
                  }
                />
                <span className="font-medium tracking-wide">Dashboard</span>
              </Link>
            )}

            {/* Main Pull-Out Menu Groups: Tour, Leadership, Finance, Admin */}
            {groups.map((group) => {
              const GroupIcon = group.icon;
              const isOpen = openGroupId === group.id;
              const active = isGroupActive(group);
              const groupBadge = group.items.reduce((sum, i) => sum + (i.badge || 0), 0);

              return (
                <button
                  key={group.id}
                  type="button"
                  onMouseEnter={() => setOpenGroupId(group.id)}
                  onClick={() => setOpenGroupId(isOpen ? null : group.id)}
                  className={`w-[calc(100%-1rem)] flex items-center justify-between gap-3 px-6 py-3 transition-colors rounded-r-full mr-4 group text-left ${
                    isOpen
                      ? 'bg-[#0F2421] text-white shadow-xs'
                      : active
                        ? 'bg-[#F5F3EF] text-[#2B2B2B] font-semibold'
                        : 'text-[#4B5563] hover:bg-[#F5F3EF] hover:text-[#2B2B2B]'
                  }`}
                >
                  <span className="flex items-center gap-3.5">
                    <GroupIcon
                      size={20}
                      className={
                        isOpen
                          ? 'text-[#E8C868]'
                          : active
                            ? 'text-[#D4AF37]'
                            : 'text-[#6B7280] group-hover:text-[#D4AF37] transition-colors'
                      }
                    />
                    <span className="font-medium tracking-wide">{group.label}</span>
                  </span>

                  <span className="flex items-center gap-1.5">
                    {groupBadge > 0 && (
                      <span className="px-1.5 py-0.5 rounded-full bg-amber-500 text-white text-[10px] font-extrabold leading-none shadow-xs">
                        {groupBadge}
                      </span>
                    )}
                    <ChevronRight
                      size={16}
                      className={
                        isOpen
                          ? 'text-[#E8C868] translate-x-0.5 transition-transform'
                          : 'text-[#9CA3AF] group-hover:text-[#2B2B2B] transition-transform'
                      }
                    />
                  </span>
                </button>
              );
            })}
          </nav>

          {/* Logout */}
          <div className="p-6 border-t border-[#E5E7EB]">
            <form action={logoutAction}>
              <button
                type="submit"
                className="flex items-center gap-3 px-4 py-2 w-full text-red-600 hover:bg-red-50 rounded-lg transition-colors font-medium"
              >
                <LogOut size={20} />
                <span>Logout</span>
              </button>
            </form>
          </div>
        </aside>

        {/* Pull-Out Sub-Navigation Panel */}
        {activeGroup && (
          <div className="absolute left-60 top-0 h-screen w-72 bg-white border-r border-[#E5E7EB] shadow-2xl flex flex-col z-40 animate-in fade-in slide-in-from-left-2 duration-150">
            <div className="px-6 py-5 border-b border-[#E5E7EB] bg-[#FAF8F4] flex items-start justify-between gap-2">
              <div>
                <div className="flex items-center gap-2">
                  <activeGroup.icon size={18} className="text-[#D4AF37]" />
                  <h3 className="text-base font-bold font-playfair text-[#2B2B2B] tracking-wide">
                    {activeGroup.label}
                  </h3>
                </div>
                <p className="text-[11px] text-[#6B7280] mt-1">
                  {activeGroup.description}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOpenGroupId(null)}
                className="p-1 rounded-lg text-neutral-400 hover:text-neutral-700 hover:bg-neutral-200/60"
                aria-label="Close pull-out menu"
              >
                <X size={16} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto py-4 px-3 space-y-1">
              {activeGroup.items.map((item) => {
                const Icon = item.icon;
                const active = isRouteActive(item.href);
                return (
                  <Link
                    key={`${activeGroup.id}-${item.href}-${item.label}`}
                    href={item.href}
                    onClick={() => setOpenGroupId(null)}
                    className={`flex items-center justify-between gap-3 px-4 py-2.5 rounded-xl transition-colors group ${
                      active
                        ? 'bg-[#0F2421] text-white shadow-xs'
                        : 'text-[#4B5563] hover:bg-[#F5F3EF] hover:text-[#2B2B2B]'
                    }`}
                  >
                    <span className="flex items-center gap-3 min-w-0">
                      <Icon
                        size={18}
                        className={
                          active
                            ? 'text-[#E8C868] shrink-0'
                            : `${item.iconClassName || 'text-[#6B7280] group-hover:text-[#D4AF37]'} transition-colors shrink-0`
                        }
                      />
                      <span className="text-sm font-medium truncate">{item.label}</span>
                    </span>
                    {item.badge && item.badge > 0 && (
                      <span className="px-2 py-0.5 rounded-full bg-amber-500 text-white text-[10px] font-extrabold leading-none shadow-xs shrink-0">
                        {item.badge}
                      </span>
                    )}
                  </Link>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </>
  );
}
