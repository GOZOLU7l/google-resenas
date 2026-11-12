import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Check, Copy, Download, ExternalLink, Link2, Loader2, MapPin, Nfc, PenTool, Plus, Power, Trash2, X } from 'lucide-react';
import { LinkHelp } from '../../components/BusinessForm';
import { GoogleStatusCard } from '../../components/GoogleReviews';
import { analyzeReviewLink } from '../../lib/link';
import { qrToSVGString } from '../../lib/qr';
import { errMsg, feedbackFormUrl, supabase, trackedUrl } from '../../lib/supabase';
import { copyText, downloadBlob, slugify } from '../../lib/utils';
import type { Company, CompanyLocation, NfcTag, ReviewLink } from '../../types';
import { Alert, Badge, Button, Card, EmptyState, Field, IconButton, LinkChecks, Select, TextInput, cx } from '../../components/ui';

function LocationForm({ company, initial, onSaved, onCancel }: { company: Company; initial?: CompanyLocation; onSaved: () => void; onCancel: () => void }) {
  const [f, setF] = useState({ location_name: initial?.location_name ?? '', maps_url: initial?.maps_url ?? '', review_url: initial?.review_url ?? '', google_location_id: initial?.google_location_id ?? '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const analysis = useMemo(() => analyzeReviewLink(f.review_url), [f.review_url]);
  const mapsOk = !f.maps_url || /^https:\/\//i.test(f.maps_url.trim());
  const canSave = f.location_name.trim() && analysis.level !== 'error' && analysis.level !== 'empty' && mapsOk;
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });

  return (
    <Card className="space-y-4 p-4">
      <div className="flex items-center justify-between"><h4 className="font-bold text-slate-900">{initial ? 'Editar ubicación' : 'Nueva ubicación'}</h4><IconButton title="Cerrar" onClick={onCancel}><X className="h-4 w-4" /></IconButton></div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Nombre de la ubicación"><TextInput value={f.location_name} onChange={set('location_name')} placeholder="Ej.: Sucursal Centro" maxLength={120} /></Field>
        <Field label="Enlace de Google Maps (opcional)" hint={!mapsOk ? 'Debe comenzar con https://' : undefined}><TextInput value={f.maps_url} onChange={set('maps_url')} placeholder="https://maps.app.goo.gl/…" className="font-mono text-xs" /></Field>
      </div>
      <div>
        <Field label="Enlace oficial para escribir una reseña en Google">
          <TextInput value={f.review_url} onChange={set('review_url')} onBlur={() => { if (analysis.normalized && analysis.level !== 'error' && analysis.normalized !== f.review_url.trim()) setF({ ...f, review_url: analysis.normalized }); }} placeholder="https://g.page/r/…/review" className="font-mono text-xs" spellCheck={false} />
        </Field>
        <LinkChecks analysis={analysis} compact />
        <div className="mt-3"><LinkHelp onUse={(l) => setF({ ...f, review_url: l })} /></div>
      </div>
      <Field label="Identificador de la ubicación en Google (opcional)" hint="Formato accounts/123/locations/456. También puede asignarse al conectar la cuenta de Google."><TextInput value={f.google_location_id} onChange={set('google_location_id')} placeholder="accounts/…/locations/…" className="font-mono text-xs" /></Field>
      {error && <Alert tone="error">{error}</Alert>}
      <div className="flex justify-end gap-2">
        <Button onClick={onCancel}>Cancelar</Button>
        <Button variant="primary" disabled={busy || !canSave} icon={busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
          onClick={async () => {
            setBusy(true);
            const row = { company_id: company.id, location_name: f.location_name.trim(), maps_url: f.maps_url.trim() || null, review_url: analysis.normalized, google_location_id: f.google_location_id.trim() || null };
            const { error: e } = initial ? await supabase.from('company_locations').update(row).eq('id', initial.id) : await supabase.from('company_locations').insert(row);
            setBusy(false);
            if (e) setError(errMsg(e)); else onSaved();
          }}>Guardar ubicación</Button>
      </div>
    </Card>
  );
}

function QrPreview({ text, name }: { text: string; name: string }) {
  const svg = useMemo(() => {
    try { return qrToSVGString(text, { fg: '#000000', bg: '#ffffff', ecl: 'M', moduleStyle: 'square', quietZone: 4 }, 512); } catch { return ''; }
  }, [text]);
  if (!svg) return null;
  return (
    <div className="flex flex-col items-center gap-2">
      <img alt={`QR de ${name}`} className="h-32 w-32 rounded-lg border border-slate-200 bg-white p-1" src={`data:image/svg+xml;utf8,${encodeURIComponent(svg)}`} />
      <Button size="sm" icon={<Download className="h-3.5 w-3.5" />} onClick={() => downloadBlob(new Blob([qrToSVGString(text, { fg: '#000000', bg: '#ffffff', ecl: 'M', moduleStyle: 'square', quietZone: 4 }, 1024)], { type: 'image/svg+xml' }), `qr-${slugify(name)}.svg`)}>SVG</Button>
    </div>
  );
}

function CopyRow({ label, value }: { label: string; value: string }) {
  const [ok, setOk] = useState(false);
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-lg bg-slate-50 px-2.5 py-1.5">
      <span className="w-24 shrink-0 text-xs font-semibold text-slate-500">{label}</span>
      <code className="min-w-0 flex-1 truncate font-mono text-[11px] text-slate-700" title={value}>{value}</code>
      <IconButton title="Copiar" className="h-7 w-7" onClick={async () => { await copyText(value); setOk(true); setTimeout(() => setOk(false), 1200); }}>{ok ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}</IconButton>
      <IconButton title="Abrir" className="h-7 w-7" onClick={() => window.open(value, '_blank', 'noopener')}><ExternalLink className="h-3.5 w-3.5" /></IconButton>
    </div>
  );
}

function NfcTags({ company, link, tags, reload }: { company: Company; link: ReviewLink; tags: NfcTag[]; reload: () => void }) {
  const [id, setId] = useState('');
  const [status, setStatus] = useState<NfcTag['status']>('programmed');
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="mt-3 space-y-2 rounded-xl border border-slate-200 p-3">
      <div className="flex items-center gap-2 text-sm font-semibold text-slate-700"><Nfc className="h-4 w-4 text-brand-600" /> Etiquetas NFC de este enlace <Badge>{tags.length}</Badge></div>
      {tags.map((t) => (
        <div key={t.id} className="flex items-center gap-2 text-sm">
          <code className="flex-1 truncate font-mono text-xs text-slate-600">{t.tag_identifier ?? 'sin identificador'}</code>
          <Badge tone={t.status === 'programmed' ? 'green' : t.status === 'disabled' ? 'red' : 'amber'}>{t.status === 'programmed' ? 'Programada' : t.status === 'disabled' ? 'Desactivada' : 'Pendiente'}</Badge>
          <IconButton title="Eliminar etiqueta" className="h-7 w-7 text-rose-500 hover:bg-rose-50" onClick={async () => { await supabase.from('nfc_tags').delete().eq('id', t.id); reload(); }}><Trash2 className="h-3.5 w-3.5" /></IconButton>
        </div>
      ))}
      <div className="flex flex-wrap items-end gap-2">
        <div className="min-w-[160px] flex-1"><Field label="Identificador / UID (opcional)"><TextInput value={id} onChange={(e) => setId(e.target.value)} placeholder="04:A2:3B:…" maxLength={80} className="font-mono text-xs" /></Field></div>
        <div className="w-40"><Field label="Estado"><Select value={status} onChange={(v) => setStatus(v as NfcTag['status'])} options={[{ value: 'pending', label: 'Pendiente' }, { value: 'programmed', label: 'Programada' }, { value: 'disabled', label: 'Desactivada' }]} /></Field></div>
        <Button icon={<Plus className="h-4 w-4" />} onClick={async () => {
          const { error: e } = await supabase.from('nfc_tags').insert({ company_id: company.id, review_link_id: link.id, tag_identifier: id.trim() || null, status });
          if (e) return setError(/duplicate|unique/i.test(e.message) ? 'Ya existe una etiqueta con ese identificador.' : errMsg(e));
          setError(null); setId(''); reload();
        }}>Registrar</Button>
      </div>
      {error && <Alert tone="error">{error}</Alert>}
    </div>
  );
}

/** «Configurar reseñas de Google»: ubicaciones → enlace permanente → QR → etiqueta NFC → cartel. */
export default function ReviewConfig({ company, onOpenWorkspace }: { company: Company; onOpenWorkspace: (o?: { linkId?: string; view?: string }) => void }) {
  const [locs, setLocs] = useState<CompanyLocation[] | null>(null);
  const [links, setLinks] = useState<ReviewLink[]>([]);
  const [tags, setTags] = useState<NfcTag[]>([]);
  const [opens, setOpens] = useState<Record<string, number>>({});
  const [form, setForm] = useState<{ initial?: CompanyLocation } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [l, k, t] = await Promise.all([
      supabase.from('company_locations').select('*').eq('company_id', company.id).order('created_at'),
      supabase.from('review_links').select('*').eq('company_id', company.id).order('created_at'),
      supabase.from('nfc_tags').select('*').eq('company_id', company.id).order('created_at'),
    ]);
    if (l.error || k.error) return setError(errMsg(l.error ?? k.error));
    setLocs(l.data as CompanyLocation[]);
    setLinks(k.data as ReviewLink[]);
    setTags((t.data as NfcTag[]) ?? []);
    const counts: Record<string, number> = {};
    await Promise.all((k.data as ReviewLink[]).map(async (x) => {
      const { count } = await supabase.from('scan_events').select('id', { count: 'exact', head: true }).eq('review_link_id', x.id);
      counts[x.id] = count ?? 0;
    }));
    setOpens(counts);
  }, [company.id]);
  useEffect(() => { load(); }, [load]);

  if (error) return <Alert tone="error">{error}</Alert>;
  if (!locs) return <div className="flex justify-center py-12 text-slate-500"><Loader2 className="mr-2 h-5 w-5 animate-spin" /> Cargando…</div>;

  return (
    <div className="space-y-5">
      <Alert tone="info" title="Cómo funciona">
        1) Registra la ubicación y su enlace oficial de reseñas · 2) Genera el enlace permanente · 3) Descarga su QR o grábalo en una etiqueta NFC · 4) Crea el cartel. Cuando un cliente
        escanea o acerca el celular, se registra la apertura y se le lleva a Google, donde decide libremente si escribe una reseña. Una apertura no equivale a una reseña publicada.
      </Alert>

      <div className="flex items-center justify-between">
        <h3 className="flex items-center gap-2 text-lg font-bold text-slate-900"><MapPin className="h-5 w-5 text-brand-600" /> Ubicaciones y enlaces</h3>
        {!form && <Button variant="primary" onClick={() => setForm({})} icon={<Plus className="h-4 w-4" />}>Nueva ubicación</Button>}
      </div>
      {form && <LocationForm company={company} initial={form.initial} onCancel={() => setForm(null)} onSaved={() => { setForm(null); load(); }} />}

      {!locs.length && !form && <EmptyState icon={<MapPin className="h-6 w-6" />} title="Aún no hay ubicaciones" text="Registra la primera ubicación con su enlace oficial para escribir una reseña en Google." action={<Button variant="primary" onClick={() => setForm({})}>Registrar ubicación</Button>} />}

      {locs.map((loc) => {
        const link = links.find((l) => l.location_id === loc.id);
        const myTags = link ? tags.filter((t) => t.review_link_id === link.id) : [];
        const dest = analyzeReviewLink(loc.review_url ?? '');
        return (
          <Card key={loc.id} className="p-5">
            <div className="flex flex-wrap items-start gap-3">
              <div className="min-w-0 flex-1">
                <div className="text-base font-bold text-slate-900">{loc.location_name}</div>
                <div className="truncate font-mono text-xs text-slate-500">{loc.review_url ?? 'Sin enlace de reseñas'}</div>
                {dest.level === 'warning' && <div className="mt-1 text-xs text-amber-700">{dest.checks.find((c) => c.status === 'warn')?.detail}</div>}
              </div>
              <Button size="sm" onClick={() => setForm({ initial: loc })}>Editar</Button>
              <IconButton title="Eliminar ubicación" className="text-rose-500 hover:bg-rose-50" onClick={async () => {
                if (!confirm(`¿Eliminar la ubicación «${loc.location_name}», su enlace y sus etiquetas? Los QR ya impresos dejarán de funcionar.`)) return;
                const { error: e } = await supabase.from('company_locations').delete().eq('id', loc.id);
                if (e) setError(errMsg(e)); else load();
              }}><Trash2 className="h-4 w-4" /></IconButton>
            </div>

            {!link ? (
              <div className="mt-4 rounded-xl bg-slate-50 p-4 text-sm text-slate-600">
                Esta ubicación todavía no tiene enlace de redirección.
                <Button className="ml-3" variant="primary" size="sm" disabled={!loc.review_url || busy === loc.id} icon={busy === loc.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Link2 className="h-3.5 w-3.5" />}
                  onClick={async () => { setBusy(loc.id); const { error: e } = await supabase.from('review_links').insert({ company_id: company.id, location_id: loc.id, destination_url: loc.review_url }); setBusy(null); if (e) setError(errMsg(e)); else load(); }}>
                  Generar enlace permanente
                </Button>
              </div>
            ) : (
              <div className="mt-4 grid gap-4 lg:grid-cols-[1fr_auto]">
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone={link.is_active ? 'green' : 'red'}>{link.is_active ? 'Activo' : 'Desactivado'}</Badge>
                    <span className="text-xs text-slate-500">{opens[link.id] ?? 0} apertura(s) registradas</span>
                    <Button size="sm" className="ml-auto" icon={<Power className="h-3.5 w-3.5" />} onClick={async () => { await supabase.from('review_links').update({ is_active: !link.is_active }).eq('id', link.id); load(); }}>{link.is_active ? 'Desactivar' : 'Activar'}</Button>
                  </div>
                  <CopyRow label="URL del QR" value={trackedUrl(link.slug, 'qr')} />
                  <CopyRow label="URL del NFC" value={trackedUrl(link.slug, 'nfc')} />
                  <CopyRow label="Formulario propio" value={feedbackFormUrl(link.slug)} />
                  {link.destination_url !== loc.review_url && (
                    <div className="flex flex-wrap items-center gap-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">
                      El destino del enlace difiere del de la ubicación.
                      <Button size="sm" onClick={async () => { await supabase.from('review_links').update({ destination_url: loc.review_url }).eq('id', link.id); load(); }}>Actualizar destino (el QR no cambia)</Button>
                    </div>
                  )}
                  <div className={cx('flex flex-wrap gap-2 pt-1', !link.is_active && 'opacity-60')}>
                    <Button variant="primary" size="sm" disabled={!link.is_active} onClick={() => onOpenWorkspace({ linkId: link.id, view: 'templates' })} icon={<PenTool className="h-3.5 w-3.5" />}>Crear cartel</Button>
                    <Button size="sm" disabled={!link.is_active} onClick={() => onOpenWorkspace({ linkId: link.id, view: 'nfc' })} icon={<Nfc className="h-3.5 w-3.5" />}>Programar NFC</Button>
                  </div>
                </div>
                <QrPreview text={trackedUrl(link.slug, 'qr')} name={`${company.business_name}-${loc.location_name}`} />
              </div>
            )}
            {link && <NfcTags company={company} link={link} tags={myTags} reload={load} />}
          </Card>
        );
      })}

      <GoogleStatusCard companyId={company.id} />
    </div>
  );
}
