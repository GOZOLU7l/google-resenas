// Origen de datos de la Vista previa 3D. Funciona SIN empresas ni carteles: sin empresa elegida el estudio trabaja con un diseño de demostración.
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { BusinessProfile, Company, Design, ReviewLink } from '../../types';
import { companyToProfile } from '../../lib/storage';
import { errMsg, slugOfTracked, supabase } from '../../lib/supabase';
import { useStore } from '../../store';

export interface SavedDesign {
  id: string;
  name: string;
  design: Design;
  status: string;
  updatedAt: string;
}

export interface CompanyContext {
  company: Company;
  profile: BusinessProfile;
  links: ReviewLink[];
  hasLink: boolean;
}

export interface DesignSource {
  mode: 'admin' | 'workspace';
  /** Empresas seleccionables (en el taller, solo la actual). */
  companies: Company[];
  companiesError: string | null;
  companyId: string | null;
  setCompanyId: (id: string | null) => void;
  context: CompanyContext | null;
  loading: boolean;
  error: string | null;
  saved: SavedDesign[];
  /** Guarda (crea o actualiza) el diseño en la empresa elegida. Lanza un Error si falla. */
  save: (d: Design) => Promise<void>;
  openEditor: (designId: string) => void;
}

const isDesign = (x: unknown): x is Design => !!x && typeof x === 'object' && Array.isArray((x as Design).elements) && !!(x as Design).background && typeof (x as Design).width === 'number';

/** Administrador: consulta directamente Supabase para cualquier empresa. */
export function useAdminSource(onOpenEditor: (company: Company, designId: string) => void, initialCompanyId: string | null = null): DesignSource {
  const [companies, setCompanies] = useState<Company[]>([]);
  const [companiesError, setCompaniesError] = useState<string | null>(null);
  const [companyId, setCompanyId] = useState<string | null>(initialCompanyId);
  const [context, setContext] = useState<CompanyContext | null>(null);
  const [saved, setSaved] = useState<SavedDesign[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    supabase.from('companies').select('*').order('business_name').then(({ data, error: e }) => {
      if (e) setCompaniesError(errMsg(e));
      else setCompanies((data as Company[]) ?? []);
    });
  }, []);

  useEffect(() => {
    if (!companyId) {
      setContext(null);
      setSaved([]);
      setError(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    (async () => {
      const [c, l, q] = await Promise.all([
        supabase.from('companies').select('*').eq('id', companyId).single(),
        supabase.from('review_links').select('*').eq('company_id', companyId).order('created_at'),
        supabase.from('qr_codes').select('id, name, status, updated_at, design_data').eq('company_id', companyId).order('updated_at', { ascending: false }),
      ]);
      if (cancelled) return;
      if (c.error || l.error || q.error) {
        setError(errMsg(c.error ?? l.error ?? q.error));
        setContext(null);
        setLoading(false);
        return;
      }
      const company = c.data as Company;
      const links = (l.data as ReviewLink[]).filter((x) => x.is_active);
      const profile = await companyToProfile(company, links[0]);
      if (cancelled) return;
      setSaved(
        ((q.data as { id: string; name: string; status: string; updated_at: string; design_data: unknown }[]) ?? [])
          .filter((r) => isDesign(r.design_data))
          .map((r) => ({ id: r.id, name: r.name, status: r.status, updatedAt: r.updated_at, design: { ...(r.design_data as Design), id: r.id } })),
      );
      setContext({ company, profile, links, hasLink: links.length > 0 });
      setLoading(false);
    })().catch((e) => {
      if (!cancelled) {
        setError(errMsg(e));
        setLoading(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [companyId, tick]);

  const save = useCallback(
    async (d: Design) => {
      if (!context) throw new Error('Elige una empresa para guardar el diseño.');
      const slug = slugOfTracked(d.link);
      const link = slug ? context.links.find((x) => x.slug === slug) : undefined;
      const { error: e } = await supabase.from('qr_codes').upsert({
        id: d.id, company_id: context.company.id, review_link_id: link?.id ?? null, location_id: link?.location_id ?? null,
        name: d.name, qr_content: d.link, status: link ? 'active' : 'draft', design_data: d, updated_at: new Date().toISOString(),
      });
      if (e) throw new Error(errMsg(e));
      setTick((t) => t + 1);
    },
    [context],
  );

  return {
    mode: 'admin', companies, companiesError, companyId, setCompanyId, context, loading, error, saved, save,
    openEditor: (designId) => {
      const company = context?.company ?? companies.find((c) => c.id === companyId);
      if (company) onOpenEditor(company, designId);
    },
  };
}

/** Taller de una empresa: usa su almacén (los cambios se sincronizan solos con «Carteles NFC + QR» y el editor 2D). */
export function useWorkspaceSource(): DesignSource {
  const store = useStore();
  const context = useMemo<CompanyContext>(
    () => ({ company: store.company, profile: store.profile, links: store.links, hasLink: !!store.activeLink }),
    [store.company, store.profile, store.links, store.activeLink],
  );
  const saved = useMemo<SavedDesign[]>(
    () => store.designs.map((d) => ({ id: d.id, name: d.name, design: d, status: 'active', updatedAt: new Date(d.updatedAt).toISOString() })),
    [store.designs],
  );
  const { designs, replaceDesign, addDesign, openDesign } = store;
  const save = useCallback(
    async (d: Design) => {
      if (designs.some((x) => x.id === d.id)) replaceDesign(d);
      else addDesign(d, 'preview');
    },
    [designs, replaceDesign, addDesign],
  );
  return {
    mode: 'workspace', companies: [store.company], companiesError: null, companyId: store.company.id, setCompanyId: () => undefined, context, loading: false, error: null, saved, save,
    openEditor: (id) => openDesign(id, 'editor'),
  };
}
