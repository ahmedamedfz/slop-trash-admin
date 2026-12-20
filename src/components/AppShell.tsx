import type { ReactNode } from 'react';
import {
  Box,
  Factory,
  GitBranch,
  HardHat,
  KeyRound,
  LogOut,
  Megaphone,
  Package,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Wrench,
} from 'lucide-react';
import type { StudioModuleId } from '../types/database';

interface AppShellProps {
  activeModule: StudioModuleId;
  onSelectModule: (module: StudioModuleId) => void;
  userEmail: string;
  isAdmin: boolean;
  onClaimAdminRetry: () => Promise<void>;
  onOpenChangePassword: () => void;
  onSignOut: () => Promise<void>;
  children: ReactNode;
}

const NAV_ITEMS: Array<{
  id: StudioModuleId;
  label: string;
  subtitle: string;
  icon: typeof Package;
}> = [
  {
    id: 'waste',
    label: 'Waste Catalog & Tags',
    subtitle: '11 Tags · 23 Items · Recipes',
    icon: Package,
  },
  {
    id: 'upgrades',
    label: 'Upgrades & Warung P3K',
    subtitle: 'Bags · Tools · Machines · Healing',
    icon: Wrench,
  },
  {
    id: 'world',
    label: 'World & Physics Tuning',
    subtitle: 'Verlet · Terjeblos · Snapshots',
    icon: Sliders,
  },
  {
    id: 'assets',
    label: 'Asset Manager & 3D',
    subtitle: 'GLB Storage · Live Viewport',
    icon: Box,
  },
  {
    id: 'value_chain',
    label: 'Value-Chain & Margin',
    subtitle: '84 Mats · 70 Recipes · Validator',
    icon: GitBranch,
  },
  {
    id: 'stations',
    label: '27-Station Compound Map',
    subtitle: '6 Clusters · I/O Port Offsets',
    icon: Factory,
  },
  {
    id: 'satire_events',
    label: 'Workers, Rain & Satire',
    subtitle: 'Whistle · DLH · Publish/Rollback',
    icon: Megaphone,
  },
];

export function AppShell({
  activeModule,
  onSelectModule,
  userEmail,
  isAdmin,
  onClaimAdminRetry,
  onOpenChangePassword,
  onSignOut,
  children,
}: AppShellProps) {
  return (
    <div className="flex h-screen overflow-hidden bg-slate-950 text-slate-100">
      <aside className="flex w-68 shrink-0 flex-col border-r border-slate-800/90 bg-slate-900/70">
        <div className="flex items-center gap-3 border-b border-slate-800/80 px-5 py-4">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-amber-500/30 bg-amber-500/15 text-amber-400">
            <HardHat className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <p className="truncate text-[10px] font-semibold tracking-wider text-amber-400 uppercase">
              Bantar Gebang Tycoon
            </p>
            <h1 className="truncate text-sm font-bold text-slate-100">Control & Tuning Studio</h1>
          </div>
        </div>

        <nav className="flex-1 space-y-1.5 overflow-y-auto px-3 py-4" aria-label="Studio Modules">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeModule === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectModule(item.id)}
                className={`flex w-full items-start gap-3 rounded-xl border px-3 py-2.5 text-left transition ${
                  active
                    ? 'border-amber-500/40 bg-amber-500/15 text-amber-100 shadow-sm'
                    : 'border-transparent text-slate-300 hover:border-slate-800 hover:bg-slate-800/60 hover:text-white'
                }`}
              >
                <Icon
                  className={`mt-0.5 h-4 w-4 shrink-0 ${
                    active ? 'text-amber-400' : 'text-slate-400'
                  }`}
                />
                <div className="min-w-0">
                  <div className="truncate text-sm font-semibold">{item.label}</div>
                  <div className="truncate text-[11px] text-slate-400">{item.subtitle}</div>
                </div>
              </button>
            );
          })}
        </nav>

        <div className="border-t border-slate-800/80 p-3.5">
          <div
            className={`mb-2.5 flex items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-xs ${
              isAdmin
                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
                : 'border-amber-500/30 bg-amber-500/10 text-amber-200'
            }`}
          >
            <div className="flex items-center gap-2">
              {isAdmin ? (
                <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-400" />
              ) : (
                <ShieldAlert className="h-4 w-4 shrink-0 text-amber-400" />
              )}
              <span className="font-medium">
                {isAdmin ? 'Admin RLS Active' : 'Read-Only (Not Admin)'}
              </span>
            </div>
            {!isAdmin && (
              <button
                type="button"
                onClick={() => void onClaimAdminRetry()}
                className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-amber-200 hover:bg-amber-500/30"
              >
                Retry
              </button>
            )}
          </div>

          <div className="flex items-center justify-between gap-2 px-1">
            <div className="min-w-0">
              <p className="truncate text-xs font-medium text-slate-200">{userEmail}</p>
              <p className="text-[10px] text-slate-500">ap-southeast-1 · live</p>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={onOpenChangePassword}
                className="flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800/80 px-2 py-1.5 text-xs font-medium text-slate-300 transition hover:border-amber-500/40 hover:bg-slate-800 hover:text-amber-200"
                title="Change Password"
              >
                <KeyRound className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => void onSignOut()}
                className="flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800/80 px-2 py-1.5 text-xs font-medium text-slate-300 transition hover:border-slate-600 hover:bg-slate-800 hover:text-white"
                title="Sign Out"
              >
                <LogOut className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      </aside>

      <main className="flex min-w-0 flex-1 flex-col overflow-hidden">{children}</main>
    </div>
  );
}
