import React from 'react';
import {
  ArrowRight,
  Bell,
  Calendar,
  Compass,
  Globe2,
  Home,
  Lightbulb,
  Menu,
  Plug2,
  Plus,
  Search,
  Settings,
  Share2,
  Sparkles,
  Target,
  X,
} from 'lucide-react';
import { BrandMark } from './BrandMark';

export type AppNavTab =
  | 'home'
  | 'timeline'
  | 'insights'
  | 'ask'
  | 'research'
  | 'plan'
  | 'goals'
  | 'connectors'
  | 'settings';

interface WhiteDiaryShellProps {
  activeTab: AppNavTab;
  onSelectTab: (tab: AppNavTab) => void;
  year: number;
  onYearChange: (year: number) => void;
  userName: string;
  userEmail: string;
  userPhotoUrl?: string | null;
  streakWeeks: number;
  ragChunksCount: number;
  onOpenSearch: () => void;
  onOpenAddEntry: () => void;
  onOpenCheckin: () => void;
  onOpenShare: () => void;
  onReturnLanding: () => void;
  children: React.ReactNode;
}

const SIDEBAR_ITEMS: Array<{
  id: AppNavTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  shortcut?: string;
}> = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'timeline', label: 'Timeline', icon: Compass },
  { id: 'insights', label: 'Insights', icon: Lightbulb },
  { id: 'ask', label: 'Ask', icon: Sparkles, shortcut: '⌘K' },
  { id: 'research', label: 'Research', icon: Globe2 },
  { id: 'plan', label: 'Plan', icon: Calendar },
  { id: 'goals', label: 'Goals & Assets', icon: Target },
  { id: 'connectors', label: 'Connectors', icon: Plug2 },
  { id: 'settings', label: 'Settings', icon: Settings },
];

const MOBILE_TABS: Array<{
  id: AppNavTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'timeline', label: 'Timeline', icon: Compass },
  { id: 'ask', label: 'Ask', icon: Sparkles },
  { id: 'plan', label: 'Plan', icon: Calendar },
];

export const WhiteDiaryShell: React.FC<WhiteDiaryShellProps> = ({
  activeTab,
  onSelectTab,
  year,
  onYearChange,
  userName,
  userEmail,
  userPhotoUrl,
  streakWeeks,
  ragChunksCount,
  onOpenSearch,
  onOpenAddEntry,
  onOpenCheckin,
  onOpenShare,
  onReturnLanding,
  children,
}) => {
  const [mobileMenuOpen, setMobileMenuOpen] = React.useState(false);

  const initials = (userName || userEmail || 'U')
    .split(/[\s@]+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('');

  React.useEffect(() => {
    if (!mobileMenuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileMenuOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mobileMenuOpen]);

  return (
    <div className="min-h-screen bg-[#F7F8F4] text-[#0A0A0A] flex">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[60] focus:rounded-full focus:bg-[#0A0A0A] focus:px-4 focus:py-2 focus:text-xs focus:font-bold focus:text-[#C8F169]"
      >
        Skip to main content
      </a>
      {/* Desktop Left Sidebar */}
      <aside className="hidden lg:flex flex-col w-[240px] shrink-0 bg-white border-r border-[#E6E8E0] sticky top-0 h-screen">
        <div className="px-5 pt-5 pb-4 flex items-center justify-between">
          <button
            type="button"
            onClick={onReturnLanding}
            className="cursor-pointer focus:outline-none text-left"
          >
            <BrandMark size="sm" />
            <p className="text-[10px] font-mono uppercase tracking-[0.14em] text-[#5C6056] mt-0.5 pl-1">
              Your life, diaried.
            </p>
          </button>
        </div>

        <nav aria-label="Primary navigation" className="flex-1 px-3 py-2 space-y-0.5 overflow-y-auto">
          {SIDEBAR_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => onSelectTab(item.id)}
                className={`w-full flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-xl text-[13.5px] font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'lime-nav-active text-[#0A0A0A]'
                    : 'text-[#4E5248] hover:bg-[#F1F3ED] hover:text-[#0A0A0A]'
                }`}
              >
                <span className="inline-flex items-center gap-2.5">
                  <Icon className="w-4 h-4 shrink-0" />
                  {item.label}
                </span>
                {active ? (
                  <span className="w-1.5 h-1.5 rounded-full bg-[#0A0A0A]" />
                ) : item.shortcut ? (
                  <span className="text-[10px] font-mono text-[#5C6056] bg-[#F1F3ED] px-1.5 py-0.5 rounded">
                    {item.shortcut}
                  </span>
                ) : null}
              </button>
            );
          })}
        </nav>

        {/* Weekly Review Nudge Card */}
        <div className="p-3 space-y-3">
          <div className="rounded-2xl bg-[#F7F8F4] border border-[#E6E8E0] p-3.5 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-[12px] font-bold text-[#0A0A0A]">
                <Sparkles className="w-3.5 h-3.5 text-[#7FB81F]" /> Weekly Review
              </span>
              {streakWeeks > 0 && (
                <span className="text-[10px] font-mono text-[#5C6056] tabular-nums">
                  {streakWeeks}w streak
                </span>
              )}
            </div>
            <p className="text-[11.5px] text-[#5C6056] leading-snug">
              Log this week&apos;s energy &amp; wins to sharpen your memory index.
            </p>
            <button
              type="button"
              onClick={onOpenCheckin}
              className="w-full inline-flex items-center justify-center gap-1.5 py-2 rounded-full bg-[#0A0A0A] text-white text-[12px] font-semibold hover:bg-[#232521] cursor-pointer"
            >
              View review <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex items-center justify-between px-1 text-[11px] font-mono text-[#5C6056]">
            <span>{ragChunksCount} memory chunks</span>
            <span className="inline-block w-1.5 h-1.5 rounded-full bg-[#7FB81F]" />
          </div>

          <button
            type="button"
            onClick={() => onSelectTab('settings')}
            className="w-full flex items-center gap-2.5 px-2 py-2 rounded-xl hover:bg-[#F1F3ED] text-left cursor-pointer"
          >
            {userPhotoUrl ? (
              <img
                src={userPhotoUrl}
                alt={userName}
                className="w-8 h-8 rounded-full object-cover border border-[#E6E8E0] shrink-0"
              />
            ) : (
              <div className="w-8 h-8 rounded-full bg-[#0A0A0A] text-[#C8F169] text-[11px] font-bold flex items-center justify-center shrink-0">
                {initials}
              </div>
            )}
            <div className="min-w-0 flex-1">
              <p className="text-[12.5px] font-bold text-[#0A0A0A] truncate">
                {userName || userEmail.split('@')[0]}
              </p>
              <p className="text-[10.5px] text-[#5C6056] truncate">{userEmail}</p>
            </div>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Utility Bar */}
        <header className="sticky top-0 z-30 h-[64px] bg-white/95 backdrop-blur-md border-b border-[#E6E8E0] px-4 lg:px-7 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 lg:hidden">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open menu"
              className="p-2 rounded-xl border border-[#E6E8E0] text-[#0A0A0A] cursor-pointer"
            >
              <Menu className="w-4 h-4" />
            </button>
            <BrandMark size="sm" />
          </div>

          <button
            type="button"
            onClick={onOpenSearch}
            className="hidden sm:flex items-center justify-between gap-3 w-full max-w-[340px] px-3.5 py-2 rounded-full border border-[#E6E8E0] bg-[#F7F8F4] hover:border-[#0A0A0A]/40 text-[13px] text-[#5C6056] transition-colors cursor-pointer"
          >
            <span className="inline-flex items-center gap-2 truncate">
              <Search className="w-3.5 h-3.5 shrink-0" />
              Search memories...
            </span>
            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-white border border-[#E6E8E0] shrink-0">
              ⌘K
            </span>
          </button>

          <div className="flex items-center gap-2 shrink-0">
            <select
              aria-label="Active review year"
              value={year}
              onChange={(e) => onYearChange(Number(e.target.value))}
              className="hidden md:block px-3 py-2 rounded-full border border-[#E6E8E0] bg-white text-[12px] font-semibold text-[#0A0A0A] cursor-pointer focus:outline-none focus:border-[#0A0A0A]"
            >
              {[2026, 2025, 2024].map((y) => (
                <option key={y} value={y}>
                  Jan — Dec {y}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={onOpenSearch}
              aria-label="Search memories"
              className="sm:hidden p-2 rounded-full border border-[#E6E8E0] bg-white text-[#0A0A0A] cursor-pointer"
            >
              <Search className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={onOpenAddEntry}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-[#0A0A0A] text-white text-[12px] font-semibold hover:bg-[#232521] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Add entry
            </button>

            <button
              type="button"
              onClick={onOpenCheckin}
              title="Weekly Check-in"
              aria-label="Weekly Check-in"
              className="p-2 rounded-full border border-[#E6E8E0] bg-white text-[#0A0A0A] hover:bg-[#F1F3ED] cursor-pointer"
            >
              <Bell className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={onOpenShare}
              title="Share Wrapped Story"
              aria-label="Share Wrapped Story"
              className="p-2 rounded-full border border-[#E6E8E0] bg-white text-[#0A0A0A] hover:bg-[#F1F3ED] cursor-pointer"
            >
              <Share2 className="w-4 h-4" />
            </button>
          </div>
        </header>

        <main id="main-content" tabIndex={-1} className="flex-1 w-full max-w-[1360px] mx-auto px-4 lg:px-7 py-6 pb-24 lg:pb-10 focus:outline-none">
          {children}
        </main>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav aria-label="Mobile navigation" className="lg:hidden fixed bottom-0 inset-x-0 z-30 h-[64px] bg-white/95 backdrop-blur-md border-t border-[#E6E8E0] flex items-center justify-around px-2">
        {MOBILE_TABS.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              aria-current={active ? 'page' : undefined}
              onClick={() => onSelectTab(item.id)}
              className={`flex flex-col items-center gap-0.5 px-3 py-1.5 rounded-xl text-[11px] font-semibold cursor-pointer ${
                active ? 'text-[#0A0A0A]' : 'text-[#4E5248]'
              }`}
            >
              <span className={`px-3 py-1 rounded-full ${active ? 'lime-gradient' : ''}`}>
                <Icon className="w-4 h-4" aria-hidden="true" />
              </span>
              {item.label}
            </button>
          );
        })}
      </nav>

      {/* Mobile Drawer Menu for secondary tabs */}
      {mobileMenuOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Navigation menu"
          className="lg:hidden fixed inset-0 z-50 bg-[#0A0A0A]/40 backdrop-blur-xs flex"
        >
          <div className="w-[260px] max-w-[82vw] bg-white h-full p-5 flex flex-col justify-between shadow-xl">
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <BrandMark size="sm" />
                <button
                  type="button"
                  aria-label="Close menu"
                  onClick={() => setMobileMenuOpen(false)}
                  className="p-1.5 rounded-lg border border-[#E6E8E0] cursor-pointer"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
              <div className="space-y-1">
                {SIDEBAR_ITEMS.map((item) => {
                  const Icon = item.icon;
                  const active = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      aria-current={active ? 'page' : undefined}
                      onClick={() => {
                        onSelectTab(item.id);
                        setMobileMenuOpen(false);
                      }}
                      className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-[13.5px] font-semibold cursor-pointer ${
                        active ? 'lime-nav-active text-[#0A0A0A]' : 'text-[#4E5248]'
                      }`}
                    >
                      <Icon className="w-4 h-4" aria-hidden="true" />
                      {item.label}
                    </button>
                  );
                })}
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                onOpenCheckin();
              }}
              className="w-full py-2.5 rounded-full lime-gradient text-[#0A0A0A] text-[13px] font-bold cursor-pointer"
            >
              Weekly Check-in ({streakWeeks}w)
            </button>
          </div>
          <button
            type="button"
            aria-label="Close navigation menu"
            className="flex-1 cursor-default"
            onClick={() => setMobileMenuOpen(false)}
          />
        </div>
      )}
    </div>
  );
};
