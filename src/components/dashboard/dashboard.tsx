"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import type { ButtonHTMLAttributes, CSSProperties, InputHTMLAttributes, ReactNode, RefObject, SelectHTMLAttributes, KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent } from "react";
import { Icon } from "./icon";

/* The shared MYHitch dashboard template (PASS, Connect, Impact and Nexus all use it), so sizes and
   spacing stay as they are in dashboard.css; Nexus's own colours and page styles are in nexus.css.
   Changed here: links go through Next.js, the light and dark button uses the site's own switch, and
   notifications, list rows and small figures can be links.
   The components only draw what they are given: pass real figures, and leave a prop out when there
   is nothing to show (no history = no line, no chart data = the empty message). */

const cx = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(" ");

/** Closes a menu on a press outside it or on Escape. */
function useDismiss(ref: RefObject<HTMLElement | null>, open: boolean, close: () => void) {
  const latest = useRef(close);
  useEffect(() => { latest.current = close; });
  useEffect(() => {
    if (!open) return;
    const onPointer = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) latest.current(); };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      latest.current();
      ref.current?.querySelector<HTMLElement>("[aria-expanded]")?.focus();
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, ref]);
}

/* ── Types ──────────────────────────────────────────────────────────── */

/** A menu entry. Give it an href (a link) or an onClick (a button). */
export type MenuAction = { label: string; icon?: ReactNode; href?: string; onClick?: () => void; danger?: boolean };

export type NavItem = MenuAction & { id: string; badge?: string };
/** `note` is a smaller line under the group's name; it can hold a control, such as the channel switch. */
export type NavGroup = { label: string; note?: ReactNode; items: NavItem[] };

export type SearchResult = { id: string; title: string; note?: string; group?: string; icon?: ReactNode; href?: string; onClick?: () => void };
export type DashboardSearch = {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  /** What to list under the box. Leave out to handle results yourself. */
  results?: SearchResult[];
  loading?: boolean;
  emptyText?: string;
  /** The filter button inside the box: what to search in. Leave out to hide the button. */
  scopes?: { id: string; label: string }[];
  scope?: string;
  onScopeChange?: (id: string) => void;
};

export type Notification = { id: string; title: string; detail?: string; icon?: ReactNode; danger?: boolean; href?: string; unread?: boolean };
export type DashboardUser = { name: string; email?: string; note?: string; avatarUrl?: string };

/* ── Light and dark mode ────────────────────────────────────────────── */

export type Theme = "light" | "dark";

/** The sun and moon button. The site keeps the choice (see providers.tsx). */
export function ThemeToggle({ value, onChange }: { value: Theme; onChange: (theme: Theme) => void }) {
  const next: Theme = value === "dark" ? "light" : "dark";
  return (
    <button type="button" className="mhd-header-btn" aria-label={`Switch to ${next} mode`} title={`Switch to ${next} mode`} onClick={() => onChange(next)}>
      <Icon name={next === "dark" ? "moon" : "sun"} />
    </button>
  );
}

/* ── Shell: side menu, top bar, content area ────────────────────────── */

export type DashboardShellProps = {
  /** Your logo. For separate light and dark files, pass both with mhd-logo-light / mhd-logo-dark classes. */
  logo: ReactNode;
  nav: NavGroup[];
  /** id of the page being shown. */
  active: string;
  /** Called for menu items that have no href or onClick of their own. */
  onNavigate?: (id: string) => void;
  /** Links under the menu, for example "Back to website" and "Log out". */
  footer?: NavItem[];
  search?: DashboardSearch;
  /** Leave out to hide the bell. An empty list shows the "all caught up" message. */
  notifications?: Notification[];
  notificationsLoading?: boolean;
  /** How many are unread: shows the dot on the bell. */
  notificationsUnread?: number;
  /** A link under the list. */
  notificationsFooter?: { label: string; href: string };
  user?: DashboardUser;
  userMenu?: MenuAction[];
  /** The light and dark button. */
  themeToggle?: { value: Theme; onChange: (theme: Theme) => void };
  /** A message about the whole account, shown on every page until it is dismissed. Pass a <Notice>. */
  notice?: ReactNode;
  children: ReactNode;
};

export function DashboardShell({
  logo, nav, active, onNavigate, footer = [], search, notifications, notificationsLoading, user, userMenu = [],
  notificationsUnread = 0, notificationsFooter, themeToggle, notice, children,
}: DashboardShellProps) {
  const [collapsed, setCollapsed] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const sidebar = useRef<HTMLElement>(null);

  useEffect(() => {
    const sync = () => setFullscreen(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", sync);
    return () => document.removeEventListener("fullscreenchange", sync);
  }, []);

  useEffect(() => {
    if (!drawerOpen) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setDrawerOpen(false); };
    document.addEventListener("keydown", onKey);
    sidebar.current?.querySelector<HTMLElement>(".mhd-menu-item")?.focus();
    return () => document.removeEventListener("keydown", onKey);
  }, [drawerOpen]);

  const toggleMenu = () => {
    // Phones and tablets slide the menu in over the page; desktop shrinks it to icons.
    if (window.matchMedia("(max-width: 900px)").matches) setDrawerOpen(o => !o);
    else setCollapsed(c => !c);
  };
  const toggleFullscreen = () => {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    else document.documentElement.requestFullscreen?.().catch(() => {});
  };

  const renderItem = (item: NavItem) => {
    const isActive = item.id === active;
    const shared = {
      className: cx("mhd-menu-item", isActive && "active", item.danger && "is-danger"),
      "aria-current": isActive ? ("page" as const) : undefined,
      "aria-label": collapsed ? item.label : undefined,
      title: collapsed ? item.label : undefined,
    };
    const inner = (
      <>
        <span className="mhd-menu-icon">{item.icon}</span>
        <span className="mhd-menu-label">{item.label}</span>
        {item.badge && <span className="mhd-menu-badge">{item.badge}</span>}
      </>
    );
    const onClick = () => {
      setDrawerOpen(false);
      if (item.onClick) item.onClick();
      else if (!item.href) onNavigate?.(item.id);
    };
    return item.href
      ? <Link key={item.id} href={item.href} onClick={onClick} {...shared}>{inner}</Link>
      : <button key={item.id} type="button" onClick={onClick} {...shared}>{inner}</button>;
  };

  return (
    <div className="mhd">
      <div className="mhd-container">
        {drawerOpen && <div className="mhd-sidebar-scrim open" onClick={() => setDrawerOpen(false)} />}

        <aside ref={sidebar} className={cx("mhd-sidebar", collapsed && "collapsed", drawerOpen && "mobile-open")}>
          <div className="mhd-sidebar-header">{logo}</div>
          <nav className="mhd-sidebar-menu" aria-label="Dashboard">
            {nav.filter(g => g.items.length > 0).map(group => (
              <div key={group.label} className="mhd-menu-group">
                <p className="mhd-menu-section-label">{group.label}</p>
                {group.note && <div className="mhd-menu-section-note">{group.note}</div>}
                {group.items.map(renderItem)}
              </div>
            ))}
          </nav>
          {footer.length > 0 && <div className="mhd-sidebar-footer">{footer.map(renderItem)}</div>}
        </aside>

        <div className={cx("mhd-main", collapsed && "sidebar-collapsed")}>
          <header className="mhd-header">
            <button type="button" className="mhd-header-mobile-toggle" onClick={toggleMenu} aria-label="Menu">
              <Icon name="menu" />
            </button>
            {search && <HeaderSearch {...search} />}
            <div className="mhd-header-right">
              {themeToggle && <ThemeToggle {...themeToggle} />}
              <button type="button" className="mhd-header-btn mhd-header-btn-fullscreen" onClick={toggleFullscreen} aria-label={fullscreen ? "Exit full screen" : "Full screen"}>
                <Icon name={fullscreen ? "minimize" : "maximize"} />
              </button>
              {notifications && <NotificationsButton items={notifications} loading={notificationsLoading} unread={notificationsUnread} footer={notificationsFooter} />}
              {user && <AccountButton user={user} actions={userMenu} />}
            </div>
          </header>
          <main className="mhd-view-area">{notice}{children}</main>
        </div>
      </div>
    </div>
  );
}

function PopItem({ action, onDone }: { action: MenuAction; onDone: () => void }) {
  const shared = { role: "menuitem", className: cx("mhd-pop-item", action.danger && "is-danger"), onClick: () => { onDone(); action.onClick?.(); } };
  return action.href
    ? <Link href={action.href} {...shared}>{action.icon}{action.label}</Link>
    : <button type="button" {...shared}>{action.icon}{action.label}</button>;
}

function HeaderSearch({ value, onChange, placeholder = "Search", results, loading, emptyText = "Nothing matches that search.", scopes, scope, onScopeChange }: DashboardSearch) {
  const [open, setOpen] = useState<null | "results" | "scopes">(null);
  const box = useRef<HTMLDivElement>(null);
  useDismiss(box, open !== null, () => setOpen(null));
  const showResults = open === "results" && value.trim() !== "" && !!results;

  return (
    <div className="mhd-header-search" ref={box} role="search">
      <Icon name="search" />
      <input type="text" placeholder={placeholder} aria-label={placeholder} value={value}
        onChange={e => { onChange(e.target.value); setOpen("results"); }} onFocus={() => setOpen("results")} />
      {scopes && scopes.length > 0 && (
        <button type="button" className="mhd-search-filter" aria-label="Choose what to search" aria-haspopup="menu" aria-expanded={open === "scopes"}
          onClick={() => setOpen(o => (o === "scopes" ? null : "scopes"))}>
          <Icon name="sliders" />
        </button>
      )}
      {open === "scopes" && scopes && (
        <div className="mhd-pop mhd-pop-right" role="menu">
          {scopes.map(s => (
            <button key={s.id} type="button" role="menuitemradio" aria-checked={s.id === scope} className="mhd-pop-item"
              onClick={() => { onScopeChange?.(s.id); setOpen(value.trim() ? "results" : null); }}>
              <span data-check=""><Icon name="check" /></span>{s.label}
            </button>
          ))}
        </div>
      )}
      {showResults && (
        <div className="mhd-pop mhd-pop-search">
          {loading ? <p className="mhd-pop-empty">Searching…</p>
            : results.length === 0 ? <p className="mhd-pop-empty">{emptyText}</p>
            : results.map((r, i) => {
              const inner = <>{r.icon}<span>{r.title}</span>{r.note && <small>{r.note}</small>}</>;
              const onClick = () => { setOpen(null); r.onClick?.(); };
              return (
                <div key={r.id}>
                  {r.group && r.group !== results[i - 1]?.group && <p className="mhd-pop-group">{r.group}</p>}
                  {r.href
                    ? <Link className="mhd-pop-item" href={r.href} onClick={onClick}>{inner}</Link>
                    : <button type="button" className="mhd-pop-item" onClick={onClick}>{inner}</button>}
                </div>
              );
            })}
        </div>
      )}
    </div>
  );
}

function NotificationsButton({ items, loading, unread, footer }: { items: Notification[]; loading?: boolean; unread: number; footer?: { label: string; href: string } }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useDismiss(box, open, () => setOpen(false));
  return (
    <div className="mhd-anchor" ref={box}>
      <button type="button" className="mhd-header-btn" aria-label={unread > 0 ? `Notifications, ${unread} unread` : "Notifications"} aria-expanded={open} onClick={() => setOpen(o => !o)}>
        <Icon name="bell" />
        {unread > 0 && <span className="mhd-header-dot" />}
      </button>
      {open && (
        <div className="mhd-pop mhd-pop-right mhd-pop-wide">
          <p className="mhd-pop-head">Notifications</p>
          {loading ? <p className="mhd-pop-empty">Loading…</p>
            : items.length === 0 ? <p className="mhd-pop-empty">You&apos;re all caught up.</p>
            : (
              <div className="mhd-pop-scroll">
                {items.map(n => {
                  const inner = (
                    <>
                      <i className={cx("mhd-note-icon", n.danger && "is-danger")}>{n.icon ?? <Icon name={n.danger ? "alert" : "bell"} />}</i>
                      <p><b>{n.title}</b>{n.detail && <span>{n.detail}</span>}</p>
                    </>
                  );
                  const className = cx("mhd-note", n.unread && "is-unread");
                  return n.href
                    ? <Link key={n.id} href={n.href} className={className} onClick={() => setOpen(false)}>{inner}</Link>
                    : <div key={n.id} className={className}>{inner}</div>;
                })}
              </div>
            )}
          {footer && <Link href={footer.href} className="mhd-pop-foot" onClick={() => setOpen(false)}>{footer.label}</Link>}
        </div>
      )}
    </div>
  );
}

function AccountButton({ user, actions }: { user: DashboardUser; actions: MenuAction[] }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useDismiss(box, open, () => setOpen(false));
  const initials = user.name.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0].toUpperCase()).join("");
  return (
    <div className="mhd-anchor" ref={box}>
      <button type="button" className="mhd-user-trigger" aria-label={`${user.avatarUrl ? "" : `${initials}, `}account menu for ${user.name}`} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(o => !o)}>
        {user.avatarUrl
          ? <img className="mhd-user-avatar" src={user.avatarUrl} alt="" referrerPolicy="no-referrer" />
          : <span className="mhd-user-avatar">{initials}</span>}
        <Icon name="settings" className="mhd-user-gear" />
      </button>
      {open && (
        <div className="mhd-pop mhd-pop-right" role="menu">
          <div className="mhd-pop-user"><p>{user.name}</p>{user.email && <p>{user.email}</p>}{user.note && <p>{user.note}</p>}</div>
          {actions.map(a => <PopItem key={a.label} action={a} onDone={() => setOpen(false)} />)}
        </div>
      )}
    </div>
  );
}

/* ── Page layout ────────────────────────────────────────────────────── */

/** Wrap each page's content in this: it sets the spacing inside the content area. */
export const DashboardPage = ({ children }: { children: ReactNode }) => <div className="mhd-page">{children}</div>;

/** One-line message in the content area, for example "Your plan is active". Give it to DashboardShell's notice, never above the shell:
    the side menu is fixed and would cover it. */
export function Notice({ tone = "info", icon, onDismiss, dismissLabel = "Dismiss", children }: { tone?: "info" | "plain"; icon?: ReactNode; onDismiss?: () => void; dismissLabel?: string; children: ReactNode }) {
  return (
    <div className={cx("mhd-notice", tone === "plain" && "is-plain")} role="status">
      {icon ?? <Icon name="check" />}
      <span>{children}</span>
      {onDismiss && <button type="button" onClick={onDismiss}>{dismissLabel}</button>}
    </div>
  );
}

/** Page heading, with filters and buttons on the right. */
export function TitleBar({ title, subtitle, children }: { title: ReactNode; subtitle?: ReactNode; children?: ReactNode }) {
  return (
    <div className="mhd-titlebar">
      <div>
        <h1 className="mhd-page-title">{title}</h1>
        {subtitle && <p className="mhd-page-sub">{subtitle}</p>}
      </div>
      {children && <div className="mhd-titlebar-tools">{children}</div>}
    </div>
  );
}

/** The top row: two StatCards, then a StatPair. */
export const StatRow = ({ children }: { children: ReactNode }) => <div className="mhd-stats">{children}</div>;
/** Two MiniStats stacked in the third column. */
export const StatPair = ({ children }: { children: ReactNode }) => <div className="mhd-stats-pair">{children}</div>;
/** The chart row: a ChartCard (wide), then a SideList. */
export const MainRow = ({ children }: { children: ReactNode }) => <div className="mhd-main-row">{children}</div>;

/* ── Cards ──────────────────────────────────────────────────────────── */

/** The "..." button with a small menu. */
export function CardMenu({ label, actions, onDark }: { label: string; actions: MenuAction[]; onDark?: boolean }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useDismiss(box, open, () => setOpen(false));
  if (actions.length === 0) return null;
  return (
    <div className="mhd-card-menu" ref={box}>
      <button type="button" className={cx("mhd-more-btn", onDark && "on-dark")} aria-label={label} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(o => !o)}>
        <Icon name="more" />
      </button>
      {open && <div className="mhd-pop mhd-pop-right" role="menu">{actions.map(a => <PopItem key={a.label} action={a} onDone={() => setOpen(false)} />)}</div>}
    </div>
  );
}

function linePoints(values: number[], w: number, h: number, padY: number, padX: number) {
  const max = Math.max(...values), min = Math.min(...values, 0), range = max - min || 1;
  return values.map((v, i) => [padX + (i / Math.max(1, values.length - 1)) * (w - padX * 2), h - padY - ((v - min) / range) * (h - padY * 2)] as const);
}

export type StatCardProps = {
  /** "deep" is the darkest brand colour, "brand" the main one. */
  tone: "deep" | "brand";
  icon: ReactNode;
  value: ReactNode;
  label: string;
  note?: ReactNode;
  /** Change against the period before, in percent. Leave out when there is nothing to compare with. */
  change?: number;
  changeTitle?: string;
  /** Values for the small line. Needs at least two. */
  trend?: number[];
  /** The two-way switch in the corner, for example Month / Year. */
  toggle?: { label: string; options: { id: string; label: string }[]; value: string; onChange: (id: string) => void };
  menu?: MenuAction[];
};

export function StatCard({ tone, icon, value, label, note, change, changeTitle, trend, toggle, menu }: StatCardProps) {
  const pts = trend && trend.length > 1 ? linePoints(trend, 160, 64, 5, 5) : [];
  const last = pts[pts.length - 1];
  return (
    <section className={`mhd-stat mhd-stat-${tone}`} aria-label={label}>
      <div className="mhd-stat-top">
        <span className="mhd-stat-tile">{icon}</span>
        {toggle && (
          <div className="mhd-toggle" role="group" aria-label={toggle.label}>
            {toggle.options.map(o => <button key={o.id} type="button" aria-pressed={o.id === toggle.value} onClick={() => toggle.onChange(o.id)}>{o.label}</button>)}
          </div>
        )}
        {menu && <CardMenu label={`${label} options`} actions={menu} onDark />}
      </div>
      <div className="mhd-stat-split">
        <div>
          <p className="mhd-stat-value">
            {value}
            {change !== undefined && (
              <span className="mhd-stat-change" title={changeTitle}><Icon name={change < 0 ? "down" : "up"} />{change > 0 ? "+" : ""}{change}%</span>
            )}
          </p>
          <p className="mhd-stat-label">{label}</p>
          {note && <p className="mhd-stat-sub">{note}</p>}
        </div>
        {last && (
          <svg className="mhd-stat-spark" viewBox="0 0 160 64" aria-hidden="true">
            <polyline className="mhd-spark-line" points={pts.map(p => p.join(",")).join(" ")} />
            <circle className="mhd-spark-dot" cx={last[0]} cy={last[1]} r="4" />
          </svg>
        )}
      </div>
    </section>
  );
}

/** Small card. "solid" uses the bright brand colour, "plain" is white. */
export function MiniStat({ tone, icon, value, label }: { tone: "solid" | "plain"; icon: ReactNode; value: ReactNode; label: string }) {
  return (
    <section className={`mhd-mini mhd-mini-${tone}`} aria-label={label}>
      <span className="mhd-mini-tile">{icon}</span>
      <div>
        <p className="mhd-mini-value">{value}</p>
        <p className="mhd-mini-label">{label}</p>
      </div>
    </section>
  );
}

/** White card that holds the chart: heading and big figure on the left, a filter on the right. */
export function ChartCard({ title, value, note, tools, children }: { title: string; value?: ReactNode; note?: ReactNode; tools?: ReactNode; children: ReactNode }) {
  return (
    <section className="mhd-panel mhd-growth">
      <div className="mhd-growth-head">
        <div>
          <h2 className="mhd-growth-label">{title}</h2>
          {value !== undefined && <p className="mhd-growth-value">{value}</p>}
          {note && <p className="mhd-growth-sub">{note}</p>}
        </div>
        {tools}
      </div>
      {children}
    </section>
  );
}

/** Rounds up to a clean axis maximum that splits into four steps. */
function niceMax(v: number, whole?: boolean): number {
  if (v <= 0 || (whole && v <= 4)) return 4;
  const step = v / 4, mag = 10 ** Math.floor(Math.log10(step));
  return [1, 1.5, 2, 2.5, 3, 4, 5, 6, 7.5, 10].find(m => m * mag >= step && (!whole || Number.isInteger(m * mag)))! * mag * 4;
}

export type BarDatum = {
  label: string;
  /** Shorter text for under the bar, when the pop-up says more. */
  axisLabel?: string;
  /** One number per series, bottom part first. */
  values: number[];
  /** Extra lines for the pop-up, for example { label: "Orders", value: "178" }. */
  details?: { label: string; value: string }[];
};

/** Bar chart with one or two stacked parts. Hover, tap or tab to a bar to see its figures. */
export function BarChart({ data, series, format = n => n.toLocaleString(), formatAxis = format, totalLabel = "Total", whole, emptyText = "Nothing in this period yet." }: {
  data: BarDatum[];
  /** Names of the parts, bottom first. One or two. */
  series: [string] | [string, string];
  format?: (n: number) => string;
  /** Shorter format for the axis, for example $12k. */
  formatAxis?: (n: number) => string;
  totalLabel?: string;
  /** For things that are counted (orders, jobs): the axis never says 1.5. */
  whole?: boolean;
  emptyText?: string;
}) {
  const [active, setActive] = useState<number | null>(null);
  const totals = data.map(d => d.values.reduce((a, b) => a + b, 0));
  const max = niceMax(Math.max(0, ...totals), whole);
  const ticks = [4, 3, 2, 1, 0].map(i => (max / 4) * i);
  const empty = totals.every(t => t === 0);
  const two = series.length === 2;
  const every = Math.ceil(data.length / 12);
  const a = active === null ? undefined : data[active];
  const describe = (d: BarDatum, i: number) =>
    [`${d.label}: ${format(totals[i])}`, ...(two ? series.map((s, k) => `${s} ${format(d.values[k] ?? 0)}`) : []), ...(d.details ?? []).map(x => `${x.label} ${x.value}`)].join(", ");
  const stack = (d: BarDatum, i: number) => (
    <span className="mhd-chart-stack" style={{ height: `${(totals[i] / max) * 100}%` }}>
      {series.map((_, k) => series.length - 1 - k).map(k => (d.values[k] ?? 0) > 0 && <span key={k} className={`mhd-seg mhd-seg-${k + 1}`} style={{ flexGrow: d.values[k] }} />)}
    </span>
  );
  // More bars than this are too thin to press one by one, so the whole chart is one control:
  // point at it, drag a finger across it, or use the arrow keys.
  const many = data.length > 7;
  const last = data.length - 1;
  const point = (e: ReactPointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    setActive(Math.min(last, Math.max(0, Math.floor(((e.clientX - box.left) / box.width) * data.length))));
  };
  const step = (e: ReactKeyboardEvent) => {
    const now = active ?? last;
    const to = { ArrowLeft: now - 1, ArrowDown: now - 1, ArrowRight: now + 1, ArrowUp: now + 1, Home: 0, End: last }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    setActive(Math.min(last, Math.max(0, to)));
  };

  return (
    <div>
      <div className="mhd-chart" onMouseLeave={() => setActive(null)}>
        <div className="mhd-chart-axis" aria-hidden="true">{ticks.map(t => <span key={t}>{empty && t > 0 ? "" : formatAxis(t)}</span>)}</div>
        <div className="mhd-chart-plot">
          <div className="mhd-chart-grid" aria-hidden="true">{ticks.map(t => <i key={t} />)}</div>
          {empty && <p className="mhd-chart-empty">{emptyText}</p>}
          {many ? (
            <div className="mhd-chart-bars is-one" role="slider" tabIndex={0} aria-label={series.join(" and ")} aria-valuemin={0} aria-valuemax={last} aria-valuenow={active ?? last}
              aria-valuetext={describe(data[active ?? last], active ?? last)} onKeyDown={step} onPointerMove={point} onPointerDown={point} onFocus={() => setActive(i => i ?? last)} onBlur={() => setActive(null)}>
              {data.map((d, i) => <span key={i} className={cx("mhd-chart-col", active === i && "is-active")}>{stack(d, i)}</span>)}
            </div>
          ) : (
            <div className="mhd-chart-bars">
              {data.map((d, i) => (
                <button key={i} type="button" className={cx("mhd-chart-col", active === i && "is-active")} aria-label={describe(d, i)}
                  onMouseEnter={() => setActive(i)} onFocus={() => setActive(i)} onBlur={() => setActive(null)} onClick={() => setActive(i)}>
                  {stack(d, i)}
                </button>
              ))}
            </div>
          )}
          {a && active !== null && (
            <div className="mhd-chart-tip" style={{ left: `${((active + 0.5) / data.length) * 100}%` }} data-side={active > data.length / 2 ? "left" : "right"} aria-hidden="true">
              <p className="mhd-chart-tip-title">{a.label}</p>
              <p><span>{two ? totalLabel : series[0]}</span><b>{format(totals[active])}</b></p>
              {two && series.map((s, k) => <p key={s}><i className={`mhd-key mhd-seg-${k + 1}`} /><span>{s}</span><b>{format(a.values[k] ?? 0)}</b></p>)}
              {a.details?.map(x => <p key={x.label}><span>{x.label}</span><b>{x.value}</b></p>)}
            </div>
          )}
        </div>
        <div className={cx("mhd-chart-labels", every > 1 && "is-dense")} aria-hidden="true">
          {data.map((d, i) => <span key={i} data-minor={(i / every) % 2 === 1 ? "" : undefined}>{i % every === 0 ? (d.axisLabel ?? d.label) : ""}</span>)}
        </div>
      </div>
      {two && !empty && <div className="mhd-legend">{series.map((s, k) => <span key={s}><i className={`mhd-key mhd-seg-${k + 1}`} />{s}</span>)}</div>}
    </div>
  );
}

export type ListRow = { id: string; title: string; note?: string; value?: string; /** 0 to 100. */ percent?: number; percentTitle?: string; href?: string; /** A word in place of the percentage. */ tag?: { label: string; tone: "good" | "slow" | "danger" } };

/** Side card: a tinted highlight with a small line, then a short ranked list. */
export function SideList({ title, menu = [], highlight, rows, emptyText = "Nothing here yet.", viewAllHref, viewAllLabel = "View all" }: {
  title: string;
  menu?: MenuAction[];
  highlight?: { title: string; note?: string; value: string; trend?: number[] };
  rows: ListRow[];
  emptyText?: string;
  viewAllHref?: string;
  viewAllLabel?: string;
}) {
  const fade = useId();
  const pts = highlight?.trend && highlight.trend.length > 1 ? linePoints(highlight.trend, 300, 70, 3, 0).map(p => p.join(",")).join(" ") : "";
  return (
    <section className="mhd-panel mhd-side">
      <div className="mhd-side-head">
        <h2 className="mhd-panel-title">{title}</h2>
        <CardMenu label={`${title} options`} actions={menu} />
      </div>
      {highlight && (
        <div className="mhd-highlight">
          <div className="mhd-highlight-row">
            <div>
              <p className="mhd-highlight-title">{highlight.title}</p>
              {highlight.note && <p className="mhd-highlight-sub">{highlight.note}</p>}
            </div>
            <p className="mhd-highlight-value">{highlight.value}</p>
          </div>
          {pts && (
            <svg viewBox="0 0 300 70" preserveAspectRatio="none" aria-hidden="true">
              <linearGradient id={fade} className="mhd-area-fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" /><stop offset="1" /></linearGradient>
              <polygon fill={`url(#${fade})`} points={`0,70 ${pts} 300,70`} />
              <polyline className="mhd-area-line" points={pts} />
            </svg>
          )}
        </div>
      )}
      {rows.length === 0 ? <p className="mhd-side-empty">{emptyText}</p> : (
        <ul className="mhd-rank">
          {rows.map(r => (
            <li key={r.id}>
              <div>
                <p className="mhd-rank-title" title={r.title}>{r.href ? <Link href={r.href}>{r.title}</Link> : r.title}</p>
                {r.note && <p className="mhd-rank-sub">{r.note}</p>}
              </div>
              <p className="mhd-rank-value">{r.value}</p>
              {r.percent !== undefined && <span className={cx("mhd-rank-chip", r.percent >= 50 ? "good" : "slow")} title={r.percentTitle}>{r.percent}%</span>}
              {r.tag && <span className={cx("mhd-rank-chip", r.tag.tone)}>{r.tag.label}</span>}
            </li>
          ))}
        </ul>
      )}
      {viewAllHref && <Link href={viewAllHref} className="mhd-view-all">{viewAllLabel}<Icon name="chevron-right" /></Link>}
    </section>
  );
}

/* ── Blocks for the other pages ─────────────────────────────────────── */

/** White card with an optional heading row. Set flush for tables, which bring their own spacing. */
export function Panel({ title, note, tools, flush, line = true, children }: { title?: string; note?: string; tools?: ReactNode; flush?: boolean; /** The line under the heading. */ line?: boolean; children: ReactNode }) {
  return (
    <section className="mhd-panel">
      {(title || tools) && (
        <div className={cx("mhd-panel-head", !line && "is-open")}>
          <div>
            {title && <h2 className="mhd-panel-title">{title}</h2>}
            {note && <p className="mhd-panel-sub">{note}</p>}
          </div>
          {tools}
        </div>
      )}
      <div className={flush ? undefined : "mhd-panel-body"}>{children}</div>
    </section>
  );
}

/** A row of small figures inside a Panel. */
export function Tiles({ items }: { items: { label: string; value: ReactNode; note?: string; /** Red, for things that went wrong. */ danger?: boolean; href?: string }[] }) {
  return <dl className="mhd-tiles">{items.map(t => <div key={t.label} className={cx("mhd-tile", t.danger && "is-danger")}><dt>{t.href ? <Link href={t.href}>{t.label}</Link> : t.label}</dt><dd>{t.value}</dd>{t.note && <dd>{t.note}</dd>}</div>)}</dl>;
}

export type Column<T> = { key: string; label: string; number?: boolean; render: (row: T) => ReactNode };

export function DataTable<T>({ columns, rows, rowKey, emptyText = "Nothing to show yet." }: { columns: Column<T>[]; rows: T[]; rowKey: (row: T) => string; emptyText?: string }) {
  if (rows.length === 0) return <p className="mhd-pop-empty">{emptyText}</p>;
  return (
    <div className="mhd-table-wrap" role="group" aria-label={`Table: ${columns.map(c => c.label).join(", ")}`} tabIndex={0}>
      <table className="mhd-table">
        <thead><tr>{columns.map(c => <th key={c.key} scope="col" className={c.number ? "is-number" : undefined}>{c.label}</th>)}</tr></thead>
        <tbody>{rows.map(r => <tr key={rowKey(r)}>{columns.map(c => <td key={c.key} className={c.number ? "is-number" : undefined}>{c.render(r)}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}

export function Button({ variant = "ghost", className, type = "button", ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "ghost" | "ink" | "danger" }) {
  return <button type={type} className={cx("mhd-btn", `mhd-btn-${variant}`, className)} {...rest} />;
}

/** Dropdown sized for the title row and chart card. Always pass an aria-label. */
export function Select({ className, ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select className={cx("mhd-field mhd-select", className)} {...rest} />;
}

export function Badge({ tone = "info", dot, children }: { tone?: "info" | "good" | "warm" | "danger" | "plain" | "ink"; dot?: boolean; children: ReactNode }) {
  return <span className={cx("mhd-badge", tone !== "info" && `mhd-badge-${tone}`, dot && "mhd-badge-dot")}>{children}</span>;
}

/** Figure cards at the top of an inner page. Give the first one brand. Nexus's pages use Stat from ui/card, which draws the same card. */
export function Kpis({ items }: { items: { label: string; value: ReactNode; icon: ReactNode; note?: string; brand?: boolean }[] }) {
  return (
    <div className="mhd-kpis">
      {items.map(k => (
        <div key={k.label} className={cx("mhd-kpi", k.brand && "mhd-kpi-brand")}>
          <span className="mhd-kpi-icon">{k.icon}</span>
          <div><p className="mhd-kpi-label">{k.label}</p><p className="mhd-kpi-value">{k.value}</p>{k.note && <p className="mhd-kpi-note">{k.note}</p>}</div>
        </div>
      ))}
    </div>
  );
}

/** The row above a table: a SearchField, Selects and Buttons. */
export const Filters = ({ children }: { children: ReactNode }) => <div className="mhd-filters">{children}</div>;
/** Search box for a table. Always pass an aria-label. */
export function SearchField({ className, ...rest }: InputHTMLAttributes<HTMLInputElement>) {
  return <div className="mhd-field-search"><Icon name="search" /><input type="search" className={cx("mhd-field", className)} {...rest} /></div>;
}

/** "Back" above an inner page's heading. */
export const BackLink = ({ href }: { href: string }) => <Link href={href} className="mhd-back"><Icon name="arrow-left" />Back</Link>;

/** First cell of a row: a picture, or initials for a person, with a second line. */
export function CellMain({ title, note, picture, art, initials, href }: { title: string; note?: string; picture?: string; /** A wide picture given as a style, for titles with drawn covers. */ art?: CSSProperties; initials?: boolean; href?: string }) {
  return (
    <div className="mhd-cell">
      {art && <span className="mhd-cell-art" style={art} aria-hidden="true" />}
      {picture && <img className="mhd-cell-pic" src={picture} alt="" />}
      {initials && <span className="mhd-cell-initials" aria-hidden="true">{title.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0].toUpperCase()).join("")}</span>}
      <div><p className="mhd-cell-title" title={title}>{href ? <Link href={href}>{title}</Link> : title}</p>{note && <p className="mhd-cell-note">{note}</p>}</div>
    </div>
  );
}

/** "412/500" with a bar. */
export function SoldBar({ sold, total }: { sold: number; total: number }) {
  return <div className="mhd-sold"><span><b>{sold.toLocaleString()}</b>/{total.toLocaleString()}</span><i aria-hidden="true"><i style={{ width: `${total > 0 ? Math.min(100, (sold / total) * 100) : 0}%` }} /></i></div>;
}

/** Buttons at the end of a row. */
export const RowActions = ({ children }: { children: ReactNode }) => <div className="mhd-row-actions">{children}</div>;
/** Icon-only button. The label is read out and shown on hover. */
export function IconButton({ label, icon, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string; icon: ReactNode }) {
  return <button type="button" className="mhd-icon-btn" aria-label={label} title={label} {...rest}>{icon}</button>;
}

export function EmptyState({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return <div className="mhd-empty"><h3>{title}</h3>{children && <p>{children}</p>}{action}</div>;
}

/** Pop-up window. Escape, the close button and a click beside it all call onClose. Render it inside DashboardShell. */
export function Modal({ open, onClose, title, footer, children }: { open: boolean; onClose: () => void; title: string; footer?: ReactNode; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog ref={ref} className="mhd-modal" aria-label={title} onCancel={e => { e.preventDefault(); onClose(); }} onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      {open && (
        <>
          <div className="mhd-modal-head">
            <h2 className="mhd-modal-title">{title}</h2>
            <button type="button" className="mhd-icon-btn" aria-label="Close" onClick={onClose}><Icon name="close" /></button>
          </div>
          <div className="mhd-modal-body">{children}</div>
          {footer && <div className="mhd-modal-foot">{footer}</div>}
        </>
      )}
    </dialog>
  );
}

/** The same button as a link. */
export function ActionLink({ label, icon, href }: { label: string; icon: ReactNode; href: string }) {
  return <Link href={href} className="mhd-icon-btn" aria-label={label} title={label}>{icon}</Link>;
}
