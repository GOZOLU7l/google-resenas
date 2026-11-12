import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { BusinessProfile, Company, Design, ReviewLink, View } from './types';
import { companyToProfile, createCompanyStorage } from './lib/storage';
import { errMsg, trackedUrl } from './lib/supabase';
import { layoutText, clearTextCache } from './lib/text';
import { FONTS } from './lib/catalog';
import { uid } from './lib/utils';

export const DEFAULT_PROFILE: BusinessProfile = {
  name: '',
  type: 'restaurant',
  link: '',
  logo: undefined,
  primary: '#4f46e5',
  secondary: '#0f172a',
};

export interface Toast {
  id: string;
  kind: 'success' | 'error' | 'info' | 'warning';
  text: string;
}

interface Store {
  ready: boolean;
  company: Company;
  loadError: string | null;
  view: View;
  go: (v: View) => void;
  profile: BusinessProfile;
  /** Enlaces de reseñas activos de la empresa (cada uno con su URL de seguimiento para QR/NFC). */
  links: ReviewLink[];
  activeLink: ReviewLink | null;
  setActiveLinkId: (id: string) => void;
  /** Colores y logotipo de la marca (se guardan en la empresa). */
  updateBrand: (p: { primary?: string; secondary?: string; logo?: string | null }) => Promise<void>;
  designs: Design[];
  current: Design | null;
  currentId: string | null;
  openDesign: (id: string, view?: View) => void;
  addDesign: (d: Design, view?: View) => void;
  updateDesign: (id: string, updater: (d: Design) => Design) => void;
  replaceDesign: (d: Design) => void;
  deleteDesign: (id: string) => void;
  duplicateDesign: (id: string) => void;
  importDesigns: (list: Design[]) => number;
  fontsVersion: number;
  toast: (text: string, kind?: Toast['kind']) => void;
  toasts: Toast[];
  dismissToast: (id: string) => void;
  saveState: 'saved' | 'saving' | 'error';
}

const Ctx = createContext<Store | null>(null);

/** Recalcula la altura de los textos según su ajuste de línea actual. */
export function normalizeDesign(d: Design): Design {
  let changed = false;
  const elements = d.elements.map((e) => {
    if (e.type !== 'text') return e;
    const h = layoutText(e, d.businessName).height;
    if (Math.abs(h - e.h) < 0.001) return e;
    changed = true;
    return { ...e, h };
  });
  return changed ? { ...d, elements } : d;
}

function isDesign(x: unknown): x is Design {
  const d = x as Design;
  return !!d && typeof d === 'object' && typeof d.width === 'number' && typeof d.height === 'number' && Array.isArray(d.elements) && !!d.background;
}

export function StoreProvider({ company, links: allLinks, children }: { company: Company; links: ReviewLink[]; children: React.ReactNode }) {
  const links = useMemo(() => allLinks.filter((l) => l.is_active), [allLinks]);
  const linksRef = useRef(allLinks);
  linksRef.current = allLinks;
  const storage = useMemo(() => createCompanyStorage(company, () => linksRef.current), [company.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const [activeLinkId, setActiveLinkIdState] = useState<string | null>(() => {
    try {
      return localStorage.getItem(`rt-link-${company.id}`);
    } catch {
      return null;
    }
  });
  const activeLink = links.find((l) => l.id === activeLinkId) ?? links[0] ?? null;
  const setActiveLinkId = useCallback((id: string) => {
    setActiveLinkIdState(id);
    try {
      localStorage.setItem(`rt-link-${company.id}`, id);
    } catch {
      /* almacenamiento no disponible */
    }
  }, [company.id]);
  const [ready, setReady] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [view, setView] = useState<View>(() => {
    try {
      return (sessionStorage.getItem('rt-view') as View) || 'dashboard';
    } catch {
      return 'dashboard';
    }
  });
  const [brand, setBrand] = useState<BusinessProfile>({
    ...DEFAULT_PROFILE, name: company.business_name, type: (company.industry as BusinessProfile['type']) || 'other', primary: company.primary_color, secondary: company.secondary_color,
  });
  const profile = useMemo<BusinessProfile>(() => ({ ...brand, link: activeLink ? trackedUrl(activeLink.slug, 'qr') : '' }), [brand, activeLink]);
  const [designs, setDesigns] = useState<Design[]>([]);
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [fontsVersion, setFontsVersion] = useState(0);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [saveState, setSaveState] = useState<Store['saveState']>('saved');
  const loaded = useRef(false);

  // Carga inicial
  useEffect(() => {
    (async () => {
      try {
        const base = await companyToProfile(company);
        setBrand((b) => ({ ...b, logo: base.logo }));
        const ds = await storage.loadDesigns();
        const cid = storage.loadCurrentId();
        const valid = (ds || []).filter(isDesign);
        setDesigns(valid);
        if (cid && valid.some((d) => d.id === cid)) setCurrentId(cid);
        loaded.current = true;
      } catch (e) {
        setLoadError(`No se pudieron cargar los diseños: ${errMsg(e)}`);
      }
      setReady(true);
    })();
  }, [storage]);

  // Carga de fuentes: se recalculan los textos cuando terminan de cargarse.
  useEffect(() => {
    const bump = () => {
      clearTextCache();
      setFontsVersion((v) => v + 1);
    };
    const fonts = (document as Document & { fonts?: FontFaceSet }).fonts;
    if (!fonts) return;
    const loads: Promise<unknown>[] = [];
    for (const f of FONTS) for (const w of f.weights) loads.push(fonts.load(`${w} 16px "${f.family}"`).catch(() => null));
    for (const fam of ['Playfair Display', 'Cormorant Garamond', 'Lora']) loads.push(fonts.load(`italic 600 16px "${fam}"`).catch(() => null));
    Promise.all(loads).then(bump);
    fonts.addEventListener?.('loadingdone', bump);
    return () => fonts.removeEventListener?.('loadingdone', bump);
  }, []);

  // Cuando cambian las métricas de las fuentes, se renormalizan alturas de texto.
  useEffect(() => {
    if (!fontsVersion) return;
    setDesigns((list) => {
      let changed = false;
      const next = list.map((d) => {
        const n = normalizeDesign(d);
        if (n !== d) changed = true;
        return n;
      });
      return changed ? next : list;
    });
  }, [fontsVersion]);

  // Autoguardado
  useEffect(() => {
    if (!loaded.current) return;
    setSaveState('saving');
    const t = setTimeout(async () => {
      const ok = await storage.saveDesigns(designs);
      setSaveState(ok ? 'saved' : 'error');
    }, 350);
    return () => clearTimeout(t);
  }, [designs]);

  // Colores de marca: se guardan en la empresa (con espera para no escribir en cada movimiento del selector).
  const firstBrand = useRef(true);
  useEffect(() => {
    if (firstBrand.current) {
      firstBrand.current = false;
      return;
    }
    if (company.primary_color === brand.primary && company.secondary_color === brand.secondary) return;
    setSaveState('saving');
    const t = setTimeout(async () => {
      const ok = await storage.saveBrand({ primary: brand.primary, secondary: brand.secondary });
      setSaveState(ok ? 'saved' : 'error');
    }, 700);
    return () => clearTimeout(t);
  }, [brand.primary, brand.secondary, storage]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!loaded.current) return;
    storage.saveCurrentId(currentId);
  }, [currentId, storage]);

  const toast = useCallback((text: string, kind: Toast['kind'] = 'success') => {
    const id = uid('t');
    setToasts((t) => [...t.slice(-3), { id, kind, text }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), kind === 'error' ? 6500 : 3800);
  }, []);

  const dismissToast = useCallback((id: string) => setToasts((t) => t.filter((x) => x.id !== id)), []);

  const go = useCallback((v: View) => {
    setView(v);
    try {
      sessionStorage.setItem('rt-view', v);
    } catch {
      /* almacenamiento no disponible */
    }
    window.scrollTo({ top: 0 });
  }, []);

  const updateBrand = useCallback(
    async (p: { primary?: string; secondary?: string; logo?: string | null }) => {
      if (p.primary !== undefined || p.secondary !== undefined) {
        setBrand((b) => ({ ...b, primary: p.primary ?? b.primary, secondary: p.secondary ?? b.secondary }));
      }
      if (p.logo !== undefined) {
        try {
          if (p.logo) await storage.uploadLogo(p.logo);
          else await storage.clearLogo();
          setBrand((b) => ({ ...b, logo: p.logo ?? undefined }));
        } catch (e) {
          toast(`No se pudo guardar el logotipo: ${errMsg(e)}`, 'error');
        }
      }
    },
    [storage, toast],
  );

  const updateDesign = useCallback((id: string, updater: (d: Design) => Design) => {
    setDesigns((list) => list.map((d) => (d.id === id ? normalizeDesign({ ...updater(d), updatedAt: Date.now() }) : d)));
  }, []);

  const replaceDesign = useCallback((d: Design) => {
    setDesigns((list) => list.map((x) => (x.id === d.id ? normalizeDesign({ ...d, updatedAt: Date.now() }) : x)));
  }, []);

  const addDesign = useCallback(
    (d: Design, v: View = 'editor') => {
      setDesigns((list) => [normalizeDesign(d), ...list]);
      setCurrentId(d.id);
      go(v);
    },
    [go],
  );

  const openDesign = useCallback(
    (id: string, v: View = 'editor') => {
      setCurrentId(id);
      go(v);
    },
    [go],
  );

  const deleteDesign = useCallback((id: string) => {
    setDesigns((list) => list.filter((d) => d.id !== id));
    setCurrentId((c) => (c === id ? null : c));
  }, []);

  const duplicateDesign = useCallback((id: string) => {
    setDesigns((list) => {
      const src = list.find((d) => d.id === id);
      if (!src) return list;
      const now = Date.now();
      const copy: Design = {
        ...JSON.parse(JSON.stringify(src)),
        id: uid('dsn'),
        name: `${src.name} (copia)`,
        createdAt: now,
        updatedAt: now,
      };
      return [copy, ...list];
    });
  }, []);

  const importDesigns = useCallback((list: Design[]) => {
    const valid = list.filter(isDesign).map((d) => ({ ...d, id: uid('dsn'), updatedAt: Date.now(), createdAt: d.createdAt || Date.now() }));
    if (valid.length) setDesigns((cur) => [...valid.map(normalizeDesign), ...cur]);
    return valid.length;
  }, []);

  const current = useMemo(() => designs.find((d) => d.id === currentId) ?? null, [designs, currentId]);

  const value: Store = {
    ready, company, loadError, view, go, profile, links, activeLink, setActiveLinkId, updateBrand, designs, current, currentId, openDesign, addDesign, updateDesign, replaceDesign,
    deleteDesign, duplicateDesign, importDesigns, fontsVersion, toast, toasts, dismissToast, saveState,
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/** Como useStore, pero devuelve null fuera de un StoreProvider (p. ej. en la vista previa del administrador). */
export function useStoreOptional() {
  return useContext(Ctx);
}

export function useStore() {
  const s = useContext(Ctx);
  if (!s) throw new Error('useStore fuera de StoreProvider');
  return s;
}
