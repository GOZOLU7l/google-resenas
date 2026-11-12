// Persistencia por empresa en Supabase.
// - Marca (colores y logotipo)  → tabla companies + Storage (bucket «logos»)
// - Carteles (diseños)          → tabla qr_codes (se guardan solo los que cambian)
// También permite leer los diseños antiguos guardados en este navegador (IndexedDB) para importarlos.
import type { BusinessProfile, BusinessType, Company, Design, ReviewLink } from '../types';
import { slugOfTracked, supabase, trackedUrl } from './supabase';

async function urlToDataUrl(url: string): Promise<string | undefined> {
  try {
    const res = await fetch(url);
    if (!res.ok) return undefined;
    const blob = await res.blob();
    return await new Promise((resolve) => {
      const r = new FileReader();
      r.onload = () => resolve(r.result as string);
      r.onerror = () => resolve(undefined);
      r.readAsDataURL(blob);
    });
  } catch {
    return undefined;
  }
}

function dataUrlToBlob(dataUrl: string): Blob {
  const [head, b64] = dataUrl.split(',');
  const mime = /data:([^;]+)/.exec(head)?.[1] ?? 'image/png';
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}

export { urlToDataUrl };

/** Sube el logotipo al bucket «logos» (carpeta de la empresa), actualiza la empresa y devuelve la URL pública. */
export async function uploadCompanyLogo(companyId: string, dataUrl: string): Promise<string> {
  const blob = dataUrlToBlob(dataUrl);
  const ext = blob.type === 'image/jpeg' ? 'jpg' : blob.type === 'image/webp' ? 'webp' : 'png';
  const path = `${companyId}/logo-${Date.now()}.${ext}`;
  const up = await supabase.storage.from('logos').upload(path, blob, { contentType: blob.type, upsert: false });
  if (up.error) throw up.error;
  const { data } = supabase.storage.from('logos').getPublicUrl(path);
  const { error } = await supabase.from('companies').update({ logo_url: data.publicUrl }).eq('id', companyId);
  if (error) throw error;
  return data.publicUrl;
}

export async function clearCompanyLogo(companyId: string) {
  const { error } = await supabase.from('companies').update({ logo_url: null }).eq('id', companyId);
  if (error) throw error;
}

/** Perfil de marca usado por las plantillas: nombre, colores, logotipo y enlace de seguimiento por defecto. */
export async function companyToProfile(c: Company, link?: ReviewLink): Promise<BusinessProfile> {
  return {
    name: c.business_name,
    type: (c.industry as BusinessType) || 'other',
    link: link ? trackedUrl(link.slug, 'qr') : '',
    logo: c.logo_url ? await urlToDataUrl(c.logo_url) : undefined,
    primary: c.primary_color,
    secondary: c.secondary_color,
  };
}

export function createCompanyStorage(company: Company, getLinks: () => ReviewLink[]) {
  /** id → updatedAt de la última versión guardada en la nube. */
  const saved = new Map<string, number>();

  return {
    async saveBrand(p: { primary: string; secondary: string }) {
      const { error } = await supabase.from('companies').update({ primary_color: p.primary, secondary_color: p.secondary }).eq('id', company.id);
      return !error;
    },

    uploadLogo: (dataUrl: string) => uploadCompanyLogo(company.id, dataUrl),
    clearLogo: () => clearCompanyLogo(company.id),

    async loadDesigns(): Promise<Design[]> {
      const { data, error } = await supabase.from('qr_codes').select('id, design_data').eq('company_id', company.id);
      if (error) throw error;
      const list = (data ?? []).map((r) => ({ ...(r.design_data as Design), id: r.id as string }));
      saved.clear();
      for (const d of list) saved.set(d.id, d.updatedAt);
      return list;
    },

    async saveDesigns(list: Design[]): Promise<boolean> {
      const changed = list.filter((d) => saved.get(d.id) !== d.updatedAt);
      const ids = new Set(list.map((d) => d.id));
      const removed = [...saved.keys()].filter((id) => !ids.has(id));
      const links = getLinks();
      try {
        if (changed.length) {
          const rows = changed.map((d) => {
            const slug = slugOfTracked(d.link);
            const link = slug ? links.find((l) => l.slug === slug) : undefined;
            return {
              id: d.id, company_id: company.id, review_link_id: link?.id ?? null, location_id: link?.location_id ?? null,
              name: d.name, qr_content: d.link, status: link ? 'active' : 'draft', design_data: d, updated_at: new Date(d.updatedAt).toISOString(),
            };
          });
          const { error } = await supabase.from('qr_codes').upsert(rows);
          if (error) throw error;
          for (const d of changed) saved.set(d.id, d.updatedAt);
        }
        if (removed.length) {
          const { error } = await supabase.from('qr_codes').delete().in('id', removed).eq('company_id', company.id);
          if (error) throw error;
          for (const id of removed) saved.delete(id);
        }
        return true;
      } catch {
        return false;
      }
    },

    loadCurrentId: () => {
      try {
        return localStorage.getItem(`rt-current-${company.id}`);
      } catch {
        return null;
      }
    },
    saveCurrentId: (id: string | null) => {
      try {
        if (id) localStorage.setItem(`rt-current-${company.id}`, id);
        else localStorage.removeItem(`rt-current-${company.id}`);
      } catch {
        /* almacenamiento no disponible */
      }
    },
  };
}

export type CompanyStorage = ReturnType<typeof createCompanyStorage>;

/** Lee los diseños que la versión anterior de la app guardaba en este navegador (IndexedDB "resenatap"). */
export function loadLegacyDesigns(): Promise<Design[]> {
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open('resenatap', 1);
      req.onupgradeneeded = () => req.result.createObjectStore('kv');
      req.onerror = () => resolve([]);
      req.onsuccess = () => {
        try {
          const g = req.result.transaction('kv', 'readonly').objectStore('kv').get('designs');
          g.onsuccess = () => resolve(Array.isArray(g.result) ? (g.result as Design[]) : []);
          g.onerror = () => resolve([]);
        } catch {
          resolve([]);
        }
      };
    } catch {
      resolve([]);
    }
  });
}
