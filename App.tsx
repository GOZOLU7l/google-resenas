import React from 'react';
import { Loader2 } from 'lucide-react';
import { AuthProvider, useAuth } from './auth';
import { supabaseConfigured } from './lib/supabase';
import { Alert } from './components/ui';
import Login, { Blocked, SetPassword } from './views/Login';
import PublicFeedback from './views/PublicFeedback';
import AdminApp from './views/admin/AdminApp';
import CompanyApp from './views/company/CompanyApp';

function Loading() {
  return (
    <div className="flex h-full items-center justify-center text-slate-500">
      <Loader2 className="mr-2 h-5 w-5 animate-spin" /> Cargando…
    </div>
  );
}

/** Protección de rutas por rol: el rol y el estado vienen del servidor (my_account_state), no del navegador. */
function Router() {
  const { loading, session, account, noAccount, needsPassword } = useAuth();
  if (loading) return <Loading />;
  if (session && needsPassword) return <SetPassword />;
  if (!session) return <Login />;
  if (noAccount || !account) return <Blocked title="Usuario sin rol asignado">La cuenta {session.user.email} existe, pero no es administrador ni está vinculada a una empresa. Pide al administrador general que te asigne acceso.</Blocked>;
  if (account.status === 'suspended') return <Blocked title="Cuenta suspendida">Tu usuario está suspendido. Contacta al administrador general.</Blocked>;
  if (account.role === 'ADMINISTRADOR_GENERAL') return <AdminApp />;
  if (!account.company_id) return <Blocked title="Sin empresa asignada">Tu usuario todavía no está vinculado a una empresa.</Blocked>;
  if (account.company_status === 'suspended') return <Blocked title="Empresa suspendida">El acceso de {account.company_name ?? 'tu empresa'} está suspendido. Contacta al administrador general.</Blocked>;
  return <CompanyApp companyId={account.company_id} />;
}

function SetupNeeded() {
  return (
    <div className="mx-auto max-w-xl px-4 py-16">
      <Alert tone="warning" title="Falta conectar Supabase">
        Crea el archivo <code>.env.local</code> en la carpeta <code>resenas-nfc-qr</code> con <code>VITE_SUPABASE_URL</code> y <code>VITE_SUPABASE_ANON_KEY</code> (puedes copiar <code>.env.example</code>) y reinicia el servidor. Los pasos completos están en el README.
      </Alert>
    </div>
  );
}

export default function App() {
  if (!supabaseConfigured) return <SetupNeeded />;
  // Formulario público de comentarios (el cliente no inicia sesión).
  const slug = new URLSearchParams(window.location.search).get('f');
  if (slug) return <PublicFeedback slug={slug} />;
  return (
    <AuthProvider>
      <Router />
    </AuthProvider>
  );
}
