import React, { useEffect, useState } from 'react';
import { Activity, Building2, LayoutDashboard, Link2, Loader2, Plug, QrCode, Rotate3d, ScrollText, Users } from 'lucide-react';
import AppShell, { type NavItem } from '../../components/AppShell';
import Shell from '../../components/Shell';
import { Alert, Button } from '../../components/ui';
import { StoreProvider, useStore } from '../../store';
import { errMsg, supabase } from '../../lib/supabase';
import type { Company, ReviewLink } from '../../types';
import Dashboard from '../Dashboard';
import Templates from '../Templates';
import Editor from '../Editor';
import QRGenerator from '../QRGenerator';
import NFCSetup from '../NFCSetup';
import Preview3D from '../Preview3D';
import ExportView from '../ExportView';
import HistoryView from '../HistoryView';
import CompaniesPage from './CompaniesPage';
import { AdminPreview } from '../Preview3D';
import { AdminDashboard, AuditPage, IntegrationsPage, LinksPage, PostersPage, StatsPage, UsersPage } from './AdminPages';

type Page = 'dashboard' | 'companies' | 'links' | 'posters' | 'preview' | 'users' | 'stats' | 'integrations' | 'audit';

const NAV: NavItem<Page>[] = [
  { id: 'dashboard', label: 'Dashboard general', short: 'Inicio', Icon: LayoutDashboard },
  { id: 'companies', label: 'Gestión de empresas', short: 'Empresas', Icon: Building2 },
  { id: 'links', label: 'Enlaces de reseñas', short: 'Enlaces', Icon: Link2 },
  { id: 'posters', label: 'Carteles NFC + QR', short: 'Carteles', Icon: QrCode },
  { id: 'preview', label: 'Vista previa 3D', short: 'Vista 3D', Icon: Rotate3d },
  { id: 'users', label: 'Gestión de usuarios', short: 'Usuarios', Icon: Users },
  { id: 'stats', label: 'Estadísticas', Icon: Activity },
  { id: 'integrations', label: 'Integraciones', Icon: Plug },
  { id: 'audit', label: 'Auditoría', Icon: ScrollText },
];

interface WorkspaceTarget { company: Company; linkId?: string; view?: string; designId?: string }

/** Herramientas de diseño de carteles NFC + QR de UNA empresa (editor visual, QR, NFC, vista 3D, exportación). */
function WorkspaceInner({ onBack }: { onBack: () => void }) {
  const { view, ready, loadError, links, company } = useStore();
  if (!ready) return <div className="flex h-full items-center justify-center text-slate-500"><Loader2 className="mr-2 h-5 w-5 animate-spin" /> Cargando…</div>;
  return (
    <Shell onBack={onBack}>
      {loadError && <Alert tone="error" className="mb-6">{loadError}</Alert>}
      {!links.length && (
        <Alert tone="warning" title="Falta el enlace de reseñas" className="mb-6">
          {company.business_name} aún no tiene un enlace de reseñas activo, así que los carteles no podrán redirigir a Google. Configúralo en «Reseñas de Google» de la ficha de la empresa.
          <div className="mt-2"><Button size="sm" onClick={onBack}>Ir a configurar</Button></div>
        </Alert>
      )}
      {view === 'dashboard' && <Dashboard />}
      {view === 'templates' && <Templates />}
      {view === 'editor' && <Editor />}
      {view === 'qr' && <QRGenerator />}
      {view === 'nfc' && <NFCSetup />}
      {view === 'preview' && <Preview3D />}
      {view === 'export' && <ExportView />}
      {view === 'history' && <HistoryView />}
    </Shell>
  );
}

function Workspace({ target, onBack }: { target: WorkspaceTarget; onBack: () => void }) {
  const [state, setState] = useState<{ links: ReviewLink[] } | { error: string } | null>(null);
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { data, error } = await supabase.from('review_links').select('*').eq('company_id', target.company.id).order('created_at');
      if (cancelled) return;
      if (error) return setState({ error: errMsg(error) });
      // Estado inicial del taller: diseño abierto, enlace seleccionado y pantalla.
      try {
        if (target.designId) localStorage.setItem(`rt-current-${target.company.id}`, target.designId);
        if (target.linkId) localStorage.setItem(`rt-link-${target.company.id}`, target.linkId);
        sessionStorage.setItem('rt-view', target.view ?? 'dashboard');
      } catch { /* almacenamiento no disponible */ }
      setState({ links: data as ReviewLink[] });
    })();
    return () => { cancelled = true; };
  }, [target]);
  if (!state) return <div className="flex h-full items-center justify-center text-slate-500"><Loader2 className="mr-2 h-5 w-5 animate-spin" /> Cargando…</div>;
  if ('error' in state) return <div className="mx-auto max-w-lg px-4 py-16"><Alert tone="error">{state.error}</Alert><Button className="mt-3" onClick={onBack}>Volver</Button></div>;
  return (
    <StoreProvider key={target.company.id} company={target.company} links={state.links}>
      <WorkspaceInner onBack={onBack} />
    </StoreProvider>
  );
}

export default function AdminApp() {
  const [page, setPageState] = useState<Page>(() => { try { return (sessionStorage.getItem('rt-admin-page') as Page) || 'dashboard'; } catch { return 'dashboard'; } });
  const [companyId, setCompanyId] = useState<string | null>(() => { try { return sessionStorage.getItem('rt-admin-company'); } catch { return null; } });
  const [workspace, setWorkspace] = useState<WorkspaceTarget | null>(null);
  // Destino de la Vista previa 3D: sin empresa ni diseño muestra la demostración.
  const [preview, setPreview] = useState<{ companyId: string | null; designId: string | null; n: number }>({ companyId: null, designId: null, n: 0 });
  const openPreview = (companyId: string, designId: string) => {
    setPreview((p) => ({ companyId, designId, n: p.n + 1 }));
    setPage('preview');
  };

  const setPage = (p: Page) => {
    setPageState(p);
    if (p !== 'companies') setCompanyId(null);
    try { sessionStorage.setItem('rt-admin-page', p); } catch { /* sin almacenamiento */ }
    window.scrollTo({ top: 0 });
  };
  useEffect(() => {
    try { if (companyId) sessionStorage.setItem('rt-admin-company', companyId); else sessionStorage.removeItem('rt-admin-company'); } catch { /* sin almacenamiento */ }
  }, [companyId]);

  if (workspace) return <Workspace target={workspace} onBack={() => setWorkspace(null)} />;

  return (
    <AppShell items={NAV} active={page} onSelect={setPage} roleLabel="Administrador general" headline="Panel de la plataforma" wide={page === 'preview'}>
      {page === 'dashboard' && <AdminDashboard go={(p) => setPage(p as Page)} />}
      {page === 'companies' && <CompaniesPage openId={companyId} onOpenId={setCompanyId} onWorkspace={(company, o) => setWorkspace({ company, ...o })} onPreview3D={openPreview} />}
      {page === 'links' && <LinksPage onOpenCompany={(id) => { setPage('companies'); setCompanyId(id); }} />}
      {page === 'posters' && <PostersPage onOpen={(company, o) => setWorkspace({ company, ...o })} onPreview={openPreview} />}
      {page === 'preview' && <AdminPreview key={`${preview.companyId}-${preview.designId}-${preview.n}`} initialCompanyId={preview.companyId} initialDesignId={preview.designId} onOpenEditor={(company, designId) => setWorkspace({ company, designId, view: 'editor' })} />}
      {page === 'users' && <UsersPage />}
      {page === 'stats' && <StatsPage />}
      {page === 'integrations' && <IntegrationsPage />}
      {page === 'audit' && <AuditPage />}
    </AppShell>
  );
}
