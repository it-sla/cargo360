import React, { useEffect, useRef, useState } from "react";
import { Link, Outlet, useLocation, useNavigate } from "react-router-dom";
import * as Collapsible from "@radix-ui/react-collapsible";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import * as Separator from "@radix-ui/react-separator";
import {
  Search, Users, Contact, FileText, ChevronDown, Bell,
  LogOut, PanelLeftClose, PanelLeftOpen, X, Sun, Moon,
  Activity, LineChart, ShieldCheck, MapPin, Filter, Plane,
  LayoutDashboard, ListChecks, UserCheck, Package,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { cn } from "./lib/utils";
import { useAuth } from '../auth/useAuth';
import { useTheme } from '../lib/theme';
import { useSearch } from '../api/useReports';
import { useMarkAllSeen, useMarkSeen, useNotifications, useSnooze } from '../api/useNotifications';
import type { NotificationOut } from '../api/types';
import { Tooltip, TooltipProvider, TooltipTrigger, TooltipContent } from './ui/tooltip';

const APP_NAME = "Cargo360";

function useDebounce<T>(value: T, delay: number): T {
  const [debouncedValue, setDebouncedValue] = useState<T>(value);
  useEffect(() => {
    const handler = setTimeout(() => setDebouncedValue(value), delay);
    return () => clearTimeout(handler);
  }, [value, delay]);
  return debouncedValue;
}

type NavItem = {
  label: string;
  path: string;
  icon: LucideIcon;
  group: string;
  alsoActive?: string[];
  subItems?: { label: string; path: string; icon?: LucideIcon }[];
};

// One array drives the whole sidebar (05-frontend.md §1: VIEWER menu, ADR-032).
const NAV_ITEMS: NavItem[] = [
  { label: "Executive Overview", path: "/dashboard", icon: LayoutDashboard, group: "Overview" },
  { label: "Revenue Drivers", path: "/dashboard/overview-details", icon: ListChecks, group: "Overview" },
  { label: "Revenue & Profitability", path: "/dashboard/trend", icon: LineChart, group: "Sales Intelligence" },
  { label: "Customer Directory", path: "/dashboard/customer-directory", icon: Contact, group: "Sales Intelligence" },
  { label: "Customer Intelligence", path: "/dashboard/customers", icon: Users, group: "Sales Intelligence" },
  { label: "AE Performance", path: "/dashboard/aes", icon: UserCheck, group: "Sales Intelligence" },
  { label: "Sales Pipeline", path: "/dashboard/pipeline", icon: Filter, group: "Sales Intelligence" },
  { label: "Territory & Geography", path: "/dashboard/destinations", alsoActive: ["/dashboard/lanes", "/dashboard/shipments/lane"], icon: MapPin, group: "Market Intelligence" },
  { label: "Product Analysis", path: "/dashboard/products", icon: Package, group: "Market Intelligence" },
  { label: "Airline Analysis", path: "/dashboard/airlines", icon: Plane, group: "Operations & Costs" },
  { label: "Operational Performance", path: "/dashboard/operations", alsoActive: ["/dashboard/shipments/weight", "/dashboard/shipments/type"], icon: Activity, group: "Operations & Costs" },
];

const GROUP_ORDER = ["Overview", "Sales Intelligence", "Market Intelligence", "Operations & Costs"];

// /reports/search result type -> report page + filter param (same mapping the old ViewerNav used).
const RESULT_PAGE = {
  customer: ["/dashboard/customers", "customer_id"],
  destination: ["/dashboard/destinations", "destination_airport_id"],
  ae: ["/dashboard/aes", "ae_id"],
} as const;

function isItemActive(pathname: string, item: NavItem) {
  if (item.subItems) return item.subItems.some((s) => pathname === s.path);
  return pathname === item.path || (item.path !== "/dashboard" && pathname.startsWith(`${item.path}/`)) || (item.alsoActive?.some((p) => pathname === p || pathname.startsWith(`${p}/`)) ?? false);
}

function activeGroupFor(pathname: string): string {
  for (const item of NAV_ITEMS) {
    if (isItemActive(pathname, item)) {
      return item.group || '';
    }
  }
  return GROUP_ORDER[0];
}

const SEVERITY_BORDER: Record<NotificationOut['severity'], string> = {
  critical: "border-rose-500",
  warning: "border-amber-400",
  info: "border-blue-400",
};

export function AppShell() {
  const location = useLocation();
  const navigate = useNavigate();
  const [desktopOpen, setDesktopOpen] = useState(true);
  const [mobileOpen, setMobileOpen] = useState(false);
  const sidebarOpen = desktopOpen || mobileOpen;
  const [bellOpen, setBellOpen] = useState(false);
  const [category, setCategory] = useState<string | null>(null);
  const { user, logout } = useAuth();
  const { theme, toggle: toggleTheme } = useTheme();

  // Header search: type-ahead over /reports/search (customers, destinations, AEs).
  const [searchQuery, setSearchQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const searchContainerRef = useRef<HTMLDivElement>(null);
  const debouncedSearchQuery = useDebounce(searchQuery, 250);
  const { data: searchData, isFetching: isSearchFetching } = useSearch(
    debouncedSearchQuery.trim().length >= 2 ? debouncedSearchQuery : '',
  );
  const searchResults = (searchData ?? []).slice(0, 8);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (searchContainerRef.current && !searchContainerRef.current.contains(e.target as Node)) {
        setSearchOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleSearchSelect = (item: { type: keyof typeof RESULT_PAGE; id: number }) => {
    const [path, param] = RESULT_PAGE[item.type];
    setSearchQuery('');
    setSearchOpen(false);
    navigate(`${path}?${param}=${item.id}`);
  };

  // Notifications (ADR-025): derived server-side; seen / snooze state per user.
  const { data: notifications } = useNotifications(category ?? undefined);
  const markSeen = useMarkSeen();
  const markAllSeen = useMarkAllSeen();
  const snooze = useSnooze();
  const items = notifications?.items.slice(0, 8) ?? [];
  const unreadCount = notifications?.unread_count ?? 0;
  const categories = notifications?.categories ?? [];

  const handleItemClick = (item: NotificationOut) => {
    markSeen.mutate([item.key]);
    navigate(item.link);
  };

  const handleDismiss = (e: React.MouseEvent, key: string) => {
    e.stopPropagation();
    snooze.mutate({ key, days: null });
  };

  // Only 11 items in 4 groups (ADR-032), so every group starts open; groups can still be collapsed.
  const [openGroups, setOpenGroups] = useState<Set<string>>(() => new Set(GROUP_ORDER));
  useEffect(() => {
    setOpenGroups((prev) => new Set(prev).add(activeGroupFor(location.pathname)));
  }, [location.pathname]);
  const toggleGroup = (name: string) => setOpenGroups((prev) => {
    const next = new Set(prev);
    if (next.has(name)) next.delete(name); else next.add(name);
    return next;
  });

  const visibleItems = NAV_ITEMS;

  const groups = visibleItems.reduce((acc, item) => {
    if (!acc[item.group || "Unknown"]) acc[item.group || "Unknown"] = [];
    acc[item.group || "Unknown"].push(item);
    return acc;
  }, {} as Record<string, typeof NAV_ITEMS>);

  const visibleGroups = GROUP_ORDER;

  return (
    <TooltipProvider><div className="viewer-ui viewer-shell flex h-screen w-full bg-background font-sans overflow-hidden text-foreground">
      {mobileOpen && (
        <button type="button" aria-label="Close navigation" onClick={() => setMobileOpen(false)}
          className="fixed inset-0 z-40 bg-black/40 md:hidden" />
      )}
      <aside
        onClick={(e) => { if ((e.target as Element).closest('a')) setMobileOpen(false); }}
        onKeyDown={(e) => { if (e.key === 'Escape') setMobileOpen(false); }}
        className={cn(
          "bg-background md:bg-transparent text-muted-foreground flex-col justify-between shrink-0 border-r border-border transition-[width] duration-200",
          mobileOpen ? "fixed inset-y-0 left-0 z-50 flex md:static md:z-20" : "hidden md:flex",
          sidebarOpen ? "w-[240px]" : "w-[64px]"
        )}
      >
        <div className={cn("border-b border-border flex items-center justify-center", sidebarOpen ? "px-5 py-4" : "px-2 py-4")}>
          {sidebarOpen ? (
            <div className="flex flex-col items-center gap-1">
              <img src="/shangrila-logo.png" alt="Shangri La Tours" width={1024} height={341} className="h-auto w-full rounded" />
              <span className="text-lg font-black tracking-tight text-foreground">{APP_NAME}</span>
            </div>
          ) : (
            <span className="text-lg font-black text-foreground">{APP_NAME[0]}</span>
          )}
        </div>

        <div className="flex-1 overflow-y-auto py-4 px-3 space-y-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {visibleGroups.map(groupName => {
            const items = groups[groupName];
            if (!items) return null;
            const groupActive = activeGroupFor(location.pathname) === groupName;
            const isOpen = openGroups.has(groupName);

            if (!sidebarOpen) {
              // Icon rail: flat list, no group headers, tooltip carries the label.
              const isLastGroup = groupName === visibleGroups[visibleGroups.length - 1];
              return (
                <div key={groupName} className={cn("space-y-1", !isLastGroup && "mb-2 pb-2 border-b border-border/50")}>
                  {items.map(item => {
                    const isActive = isItemActive(location.pathname, item);
                    const badge: number = 0;

                    if (item.subItems) {
                      return (
                        <DropdownMenu.Root key={item.path}>
                          <Tooltip delayDuration={200}>
                            <TooltipTrigger asChild>
                              <DropdownMenu.Trigger asChild>
                                <button
                                  className={cn(
                                    "relative w-full flex items-center justify-center py-2.5 rounded-md transition-colors",
                                    isActive ? "text-foreground bg-muted" : "text-muted-foreground hover:bg-muted hover:text-foreground"
                                  )}
                                >
                                  <item.icon size={20} />
                                  {badge > 0 && <span className="absolute top-1 right-2.5 w-1.5 h-1.5 rounded-full bg-rose-500" />}
                                </button>
                              </DropdownMenu.Trigger>
                            </TooltipTrigger>
                            <TooltipContent side="right">{item.label}</TooltipContent>
                          </Tooltip>
                          <DropdownMenu.Portal>
                            <DropdownMenu.Content
                              side="right"
                              align="start"
                              sideOffset={8}
                              className="z-50 min-w-[220px] bg-popover border border-border rounded-md p-1 shadow-md animate-in fade-in zoom-in-95"
                            >
                              <DropdownMenu.Item asChild>
                                <Link
                                  to={{ pathname: item.path, search: location.search }}
                                  className={cn(
                                    "flex items-center gap-2.5 px-2.5 py-2 rounded-sm text-[13px] font-semibold outline-none cursor-pointer transition-colors",
                                    isActive ? "text-foreground bg-muted" : "text-foreground hover:bg-muted"
                                  )}
                                >
                                  <item.icon size={14} />
                                  {item.label}
                                </Link>
                              </DropdownMenu.Item>
                              <DropdownMenu.Separator className="h-px bg-muted my-1" />
                              {item.subItems.map(subItem => {
                                const subActive = location.pathname + location.hash === subItem.path;
                                return (
                                  <DropdownMenu.Item key={subItem.path} asChild>
                                    <Link
                                      to={subItem.path}
                                      className={cn(
                                        "flex items-center gap-2.5 px-2.5 py-1.5 rounded-sm text-[12px] font-medium outline-none cursor-pointer transition-colors",
                                        subActive ? "text-emerald-400 bg-background" : "text-muted-foreground hover:bg-muted hover:text-foreground"
                                      )}
                                    >
                                      {subItem.icon && <subItem.icon size={13} className="shrink-0" />}
                                      {subItem.label}
                                    </Link>
                                  </DropdownMenu.Item>
                                );
                              })}
                            </DropdownMenu.Content>
                          </DropdownMenu.Portal>
                        </DropdownMenu.Root>
                      );
                    }

                    return (
                      <Tooltip key={item.path} delayDuration={200}>
                        <TooltipTrigger asChild>
                          <Link
                            to={{ pathname: item.path, search: location.search }}
                            className={cn(
                              "relative w-full flex items-center justify-center py-2.5 rounded-full transition-colors",
                              isActive ? "text-primary-foreground bg-primary" : "text-muted-foreground hover:bg-muted hover:text-foreground"
                            )}
                          >
                            <item.icon size={20} />
                            {badge > 0 && <span className="absolute top-1 right-2.5 w-1.5 h-1.5 rounded-full bg-rose-500" />}
                          </Link>
                        </TooltipTrigger>
                        <TooltipContent side="right">
                          {item.label}
                          {badge > 0 ? (` (${badge} critical)`) : ''}
                        </TooltipContent>
                      </Tooltip>
                    );
                  })}
                </div>
              );
            }

            return (
              <Collapsible.Root open={isOpen} onOpenChange={() => toggleGroup(groupName)} key={groupName} className="space-y-1">
                <Collapsible.Trigger className={cn(
                  "flex items-center w-full justify-between text-[10px] font-bold uppercase tracking-widest px-3 py-2 transition-colors",
                  groupActive ? "text-foreground" : "text-muted-foreground hover:text-foreground"
                )}>
                  <span className="flex items-center gap-1.5">
                    {groupActive && <span className="w-1 h-1 rounded-full bg-emerald-400" />}
                    {groupName}
                  </span>
                  <ChevronDown size={12} className={cn("transition-transform", isOpen && "rotate-180")} />
                </Collapsible.Trigger>
                <Collapsible.Content className="space-y-0.5">
                  {items.map(item => {
                    const isActive = isItemActive(location.pathname, item);
                    const badge: number = 0;

                    if (item.subItems) {
                      return (
                        <div key={item.path} className="space-y-0.5">
                          <Link to={{ pathname: item.path, search: location.search }} className={cn(
                            "w-full flex items-center gap-3 px-3 py-2 rounded-md text-[13px] font-medium transition-colors",
                            isActive ? "text-foreground bg-muted" : "text-muted-foreground hover:bg-muted hover:text-foreground"
                          )}>
                            <item.icon size={15} className={isActive ? "text-foreground" : "text-muted-foreground"} />
                            {item.label}
                          </Link>
                          <div className="pl-9 space-y-0.5 py-1">
                            {item.subItems.map(subItem => (
                              <Link
                                key={subItem.path}
                                to={subItem.path}
                                className={cn(
                                  "w-full flex items-center gap-2 py-1.5 px-2 rounded-md text-[12px] font-medium transition-colors",
                                  location.pathname + location.hash === subItem.path
                                    ? "text-emerald-400 bg-popover"
                                    : "text-muted-foreground hover:text-foreground"
                                )}
                              >
                                {subItem.icon && <subItem.icon size={13} className="shrink-0" />}
                                {subItem.label}
                              </Link>
                            ))}
                          </div>
                        </div>
                      );
                    }

                    return (
                      <Link
                        key={item.path}
                        to={{ pathname: item.path, search: location.search }}
                        className={cn(
                          "w-full flex items-center gap-3 px-3.5 py-2 rounded-full text-[13px] font-semibold transition-colors",
                          isActive ? "text-primary-foreground bg-primary" : "text-muted-foreground hover:bg-muted hover:text-foreground"
                        )}
                      >
                        <item.icon size={15} />
                        <span className="flex-1">{item.label}</span>
                        {badge > 0 && (
                          <span
                            title={`${badge} critical-severity alert${badge === 1 ? '' : 's'}`}
                            className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-rose-500/20 text-rose-400"
                          >
                            {badge} crit
                          </span>
                        )}
                      </Link>
                    );
                  })}
                </Collapsible.Content>
              </Collapsible.Root>
            );
          })}
        </div>

      </aside>

      {/* Main Content Area */}
      <main className="flex-1 flex flex-col min-w-0 overflow-hidden relative">
        {/* TopHeader */}
        <header className="h-14 border-b border-border flex items-center justify-between px-5 flex-shrink-0 z-30 sticky top-0">
          <div className="flex items-center gap-4">
            <Tooltip delayDuration={300}>
              <TooltipTrigger asChild>
                <button
                  onClick={() => setDesktopOpen(!desktopOpen)}
                  aria-label={sidebarOpen ? "Collapse navigation" : "Expand navigation"}
                  aria-expanded={sidebarOpen}
                  className="hidden md:block p-2 text-muted-foreground hover:bg-muted hover:text-foreground rounded-md transition-colors"
                >
                  {sidebarOpen ? <PanelLeftClose size={20} /> : <PanelLeftOpen size={20} />}
                </button>
              </TooltipTrigger>
              <TooltipContent side="bottom">{sidebarOpen ? 'Collapse navigation' : 'Expand navigation'}</TooltipContent>
            </Tooltip>

            <button type="button" aria-label="Open navigation" aria-expanded={mobileOpen}
              className="rounded-md p-2 hover:bg-muted md:hidden" onClick={() => setMobileOpen(true)}>
              <PanelLeftOpen size={20} />
            </button>
            <div ref={searchContainerRef} className="relative group w-56 hidden lg:block">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" size={15} />
              <input
                type="text"
                placeholder="Search reports…"
                aria-label="Search customers, destinations and AEs"
                value={searchQuery}
                onChange={(e) => { setSearchQuery(e.target.value); setSearchOpen(true); }}
                onFocus={() => setSearchOpen(true)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') { setSearchQuery(''); setSearchOpen(false); e.currentTarget.blur(); }
                  else if (e.key === 'Enter' && searchResults[0]) handleSearchSelect(searchResults[0]);
                }}
                className="w-full bg-popover border border-border rounded-full py-1.5 pl-9 pr-3 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring/30 focus:border-ring transition-colors"
              />

              {searchOpen && searchQuery.trim().length >= 2 && (
                <div className="absolute left-0 top-full mt-1.5 w-96 bg-popover border border-border rounded-lg shadow-2xl overflow-hidden z-50">
                  {isSearchFetching && searchResults.length === 0 ? (
                    <div className="px-4 py-6 text-center text-xs text-muted-foreground">Searching…</div>
                  ) : searchResults.length === 0 ? (
                    <div className="px-4 py-6 text-center text-xs text-muted-foreground">No matches for "{searchQuery}"</div>
                  ) : (
                    <div className="max-h-96 overflow-y-auto py-1">
                      {searchResults.map((item) => {
                        const Icon = FileText;
                        return (
                          <button
                            key={`${item.type}-${item.id}`}
                            onClick={() => handleSearchSelect(item)}
                            className="w-full flex items-start gap-2.5 px-3 py-2 text-left hover:bg-muted transition-colors"
                          >
                            <Icon size={15} className="text-muted-foreground mt-0.5 shrink-0" />
                            <div className="min-w-0">
                              <p className="text-xs font-semibold text-foreground truncate">{item.label}</p>
                              <p className="text-[11px] text-muted-foreground truncate capitalize">{item.type}</p>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-3">
            <DropdownMenu.Root open={bellOpen} onOpenChange={setBellOpen}>
              <DropdownMenu.Trigger asChild>
                <button
                  aria-label="Key insights"
                  className="relative p-2 text-muted-foreground hover:bg-muted hover:text-foreground rounded-md transition-colors focus:outline-none"
                >
                  <Bell size={18} />
                  {unreadCount > 0 && (
                    <span className="absolute top-1 right-1 min-w-[15px] h-[15px] px-[3px] rounded-full bg-rose-500 text-white text-[9px] font-bold flex items-center justify-center leading-none">
                      {unreadCount > 99 ? '99+' : unreadCount}
                    </span>
                  )}
                </button>
              </DropdownMenu.Trigger>
              <DropdownMenu.Portal>
                <DropdownMenu.Content
                  align="end"
                  sideOffset={8}
                  className="z-50 w-[380px] max-w-[95vw] max-h-[480px] flex flex-col overflow-hidden bg-popover border border-border rounded-md shadow-md animate-in fade-in zoom-in-95"
                >
                  {/* Header */}
                  <div className="flex items-center justify-between px-3 py-2.5 border-b border-border shrink-0">
                    <span className="text-xs font-bold text-foreground">Key Insights</span>
                    {unreadCount > 0 ? (
                      <button
                        onClick={(e) => { e.stopPropagation(); markAllSeen.mutate(undefined); }}
                        className="text-[11px] font-semibold text-muted-foreground hover:text-foreground transition-colors"
                      >
                        Mark all read
                      </button>
                    ) : (
                      <span className="text-[11px] text-muted-foreground">All caught up</span>
                    )}
                  </div>

                  {/* Category filter */}
                  {categories.length > 1 && (
                    <div className="flex items-center gap-4 px-3 border-b border-border shrink-0">
                      {[null, ...categories].map((cat) => {
                        const active = category === cat;
                        return (
                          <button
                            key={cat ?? 'all'}
                            onClick={(e) => { e.stopPropagation(); setCategory(cat); }}
                            className={cn(
                              "py-2 text-[11px] font-semibold border-b-2 -mb-px transition-colors",
                              active ? "text-foreground border-foreground" : "text-muted-foreground border-transparent hover:text-foreground"
                            )}
                          >
                            {cat ?? 'All'}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {/* Feed */}
                  <div className="overflow-y-auto flex-1">
                    {items.length === 0 ? (
                      <div className="px-3 py-10 text-center">
                        <p className="text-xs font-semibold text-muted-foreground">Nothing needs your attention</p>
                        <p className="text-[11px] text-muted-foreground mt-1">New high-priority items will show up here.</p>
                      </div>
                    ) : (
                      items.map((item) => {
                        const Icon = Bell;
                        return (
                          <DropdownMenu.Item
                            key={item.key}
                            onClick={() => handleItemClick(item)}
                            className={cn(
                              "group flex items-start gap-2.5 px-3 py-2.5 cursor-pointer outline-none hover:bg-muted transition-colors border-l-2",
                              item.seen ? "border-transparent" : SEVERITY_BORDER[item.severity]
                            )}
                          >
                            <Icon size={13} className="text-muted-foreground mt-0.5 shrink-0" />
                            <div className="min-w-0 flex-1">
                              <p className="text-xs font-semibold text-foreground leading-snug">{item.title}</p>
                              <div className="flex items-center gap-1.5 mt-1.5">
                                <span className="text-[9px] font-bold uppercase tracking-wider text-muted-foreground bg-muted px-1.5 py-0.5 rounded">{item.category}</span>
                              </div>
                            </div>
                            <button
                              onClick={(e) => handleDismiss(e, item.key)}
                              title="Dismiss"
                              className="shrink-0 p-0.5 rounded text-muted-foreground opacity-0 group-hover:opacity-100 hover:text-foreground hover:bg-accent transition-opacity"
                            >
                              <X size={12} />
                            </button>
                          </DropdownMenu.Item>
                        );
                      })
                    )}
                  </div>

                  {/* Footer */}
                  <DropdownMenu.Item
                    onClick={() => navigate('/dashboard/alerts')}
                    className="px-3 py-2.5 text-center text-xs font-semibold text-muted-foreground hover:text-foreground hover:bg-muted cursor-pointer outline-none border-t border-border shrink-0 transition-colors"
                  >
                    View all in Alerts
                  </DropdownMenu.Item>
                </DropdownMenu.Content>
              </DropdownMenu.Portal>
            </DropdownMenu.Root>

            <Tooltip delayDuration={300}>
              <TooltipTrigger asChild>
                <button
                  onClick={toggleTheme}
                  aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
                  className="p-2 text-muted-foreground hover:bg-muted hover:text-foreground rounded-md transition-colors"
                >
                  {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
                </button>
              </TooltipTrigger>
              <TooltipContent side="bottom">{theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}</TooltipContent>
            </Tooltip>

            <DropdownMenu.Root>
              <DropdownMenu.Trigger asChild>
                <button aria-label="Account menu" className="flex items-center gap-1.5 text-xs text-muted-foreground font-medium hover:text-foreground transition-colors focus:outline-none">
                  <ShieldCheck size={14} className="text-emerald-400" />
                  <span className="hidden md:inline">{user?.full_name ?? 'Account'}</span>
                  <span className="hidden md:inline text-muted-foreground">· {user?.role}</span>
                  <ChevronDown size={14} className="opacity-50" />
                </button>
              </DropdownMenu.Trigger>
              <DropdownMenu.Portal>
                <DropdownMenu.Content
                  align="end"
                  className="z-50 min-w-[160px] bg-popover border border-border rounded-md p-1 shadow-md animate-in fade-in zoom-in-95"
                >
                  <DropdownMenu.Item
                    onClick={() => logout()}
                    className="flex items-center gap-2 px-2 py-1.5 text-sm text-rose-400 hover:bg-muted hover:text-rose-300 rounded-sm cursor-pointer outline-none transition-colors"
                  >
                    <LogOut size={14} />
                    Logout
                  </DropdownMenu.Item>
                </DropdownMenu.Content>
              </DropdownMenu.Portal>
            </DropdownMenu.Root>
            <Separator.Root decorative orientation="vertical" className="w-[1px] h-6 bg-muted" />
            <span className="text-xs font-medium text-muted-foreground">{APP_NAME}</span>
          </div>
        </header>

        <Outlet />
      </main>
    </div></TooltipProvider>
  );
}
