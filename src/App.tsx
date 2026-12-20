import { useCallback, useEffect, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { Loader2 } from 'lucide-react';
import { supabase } from './lib/supabase';
import type { StudioModuleId } from './types/database';
import { AuthGate } from './components/AuthGate';
import { AppShell } from './components/AppShell';
import { ResetPasswordView } from './components/ResetPasswordView';
import { ToastProvider, useToast } from './components/ToastProvider';
import { WasteCatalogModule } from './modules/WasteCatalogModule';
import { UpgradeRoutesModule } from './modules/UpgradeRoutesModule';
import { WorldTuningModule } from './modules/WorldTuningModule';
import { AssetManagerModule } from './modules/AssetManagerModule';
import { ValueChainStudioModule } from './modules/ValueChainStudioModule';
import { StationCompoundModule } from './modules/StationCompoundModule';
import { SatireEventStudioModule } from './modules/SatireEventStudioModule';

function StudioApp() {
  const { notify } = useToast();
  const [session, setSession] = useState<Session | null>(null);
  const [bootstrapping, setBootstrapping] = useState(true);
  const [isAdmin, setIsAdmin] = useState(false);
  const [isRecoveryMode, setIsRecoveryMode] = useState(false);
  const [showChangePassword, setShowChangePassword] = useState(false);
  const [activeModule, setActiveModule] = useState<StudioModuleId>('waste');

  const claimAdminStatus = useCallback(
    async (silent = false) => {
      const { data, error } = await supabase.rpc('claim_first_admin');
      if (error) {
        setIsAdmin(false);
        if (!silent) {
          notify('error', 'Admin claim failed', error.message);
        }
        return false;
      }
      const granted = Boolean(data);
      setIsAdmin(granted);
      if (!silent) {
        if (granted) {
          notify('success', 'Admin access verified', 'RLS write permissions are active.');
        } else {
          notify(
            'info',
            'Signed in as read-only user',
            'Another developer already claimed admin_users. Ask them to add your user_id.',
          );
        }
      }
      return granted;
    },
    [notify],
  );

  useEffect(() => {
    let active = true;

    const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    if (hashParams.get('type') === 'recovery') {
      setIsRecoveryMode(true);
    }

    const init = async () => {
      const { data } = await supabase.auth.getSession();
      if (!active) return;
      setSession(data.session);
      if (data.session) {
        await claimAdminStatus(true);
      }
      if (active) {
        setBootstrapping(false);
      }
    };

    void init();

    const { data: listener } = supabase.auth.onAuthStateChange((event, nextSession) => {
      setSession(nextSession);
      if (event === 'PASSWORD_RECOVERY') {
        setIsRecoveryMode(true);
      }
      if (!nextSession) {
        setIsAdmin(false);
        setIsRecoveryMode(false);
      }
    });

    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, [claimAdminStatus]);

  const handleAuthenticated = useCallback(async () => {
    const { data } = await supabase.auth.getSession();
    setSession(data.session);
    if (data.session) {
      await claimAdminStatus(false);
    }
  }, [claimAdminStatus]);

  const handleSignOut = useCallback(async () => {
    await supabase.auth.signOut();
    setSession(null);
    setIsAdmin(false);
    setIsRecoveryMode(false);
    setShowChangePassword(false);
    notify('info', 'Signed out');
  }, [notify]);

  if (bootstrapping) {
    return (
      <div className="flex h-screen items-center justify-center bg-slate-950 text-slate-300">
        <div className="flex items-center gap-3 rounded-xl border border-slate-800 bg-slate-900/80 px-5 py-3.5">
          <Loader2 className="h-5 w-5 animate-spin text-amber-400" />
          <span className="text-sm font-medium">Connecting to Bantar Gebang Studio...</span>
        </div>
      </div>
    );
  }

  if (isRecoveryMode && session) {
    return (
      <ResetPasswordView
        mode="recovery"
        userEmail={session.user.email ?? session.user.id}
        onComplete={() => {
          setIsRecoveryMode(false);
          if (window.location.hash) {
            window.history.replaceState(null, '', window.location.pathname + window.location.search);
          }
          void claimAdminStatus(true);
        }}
      />
    );
  }

  if (!session) {
    return <AuthGate onAuthenticated={handleAuthenticated} />;
  }

  return (
    <>
      <AppShell
        activeModule={activeModule}
        onSelectModule={setActiveModule}
        userEmail={session.user.email ?? session.user.id}
        isAdmin={isAdmin}
        onClaimAdminRetry={async () => {
          await claimAdminStatus(false);
        }}
        onOpenChangePassword={() => setShowChangePassword(true)}
        onSignOut={handleSignOut}
      >
        {activeModule === 'waste' && <WasteCatalogModule isAdmin={isAdmin} />}
        {activeModule === 'upgrades' && <UpgradeRoutesModule isAdmin={isAdmin} />}
        {activeModule === 'world' && <WorldTuningModule isAdmin={isAdmin} />}
        {activeModule === 'assets' && <AssetManagerModule isAdmin={isAdmin} />}
        {activeModule === 'value_chain' && <ValueChainStudioModule isAdmin={isAdmin} />}
        {activeModule === 'stations' && <StationCompoundModule />}
        {activeModule === 'satire_events' && <SatireEventStudioModule />}
      </AppShell>

      {showChangePassword && (
        <ResetPasswordView
          mode="modal"
          userEmail={session.user.email ?? session.user.id}
          onComplete={() => setShowChangePassword(false)}
          onCancel={() => setShowChangePassword(false)}
        />
      )}
    </>
  );
}

export default function App() {
  return (
    <ToastProvider>
      <StudioApp />
    </ToastProvider>
  );
}
