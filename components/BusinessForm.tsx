import React, { useState } from 'react';
import { ChevronDown, ExternalLink, Lock, WandSparkles as Wand2Icon } from 'lucide-react';
import { useStore } from '../store';
import { getBusinessType } from '../lib/catalog';
import { buildWriteReviewLink } from '../lib/link';
import { readImageFile } from '../lib/utils';
import { Alert, Button, ColorField, Field, FileDrop, Select, TextInput, cx } from './ui';

/** Ayuda para obtener el enlace oficial de reseñas de Google. `onUse` recibe el enlace construido a partir de un Place ID. */
export function LinkHelp({ onUse }: { onUse?: (link: string) => void }) {
  const [open, setOpen] = useState(false);
  const [placeId, setPlaceId] = useState('');
  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/70">
      <button type="button" onClick={() => setOpen(!open)} className="flex w-full items-center justify-between px-3 py-2.5 text-left text-xs font-semibold text-slate-600">
        ¿Cómo obtengo el enlace oficial de reseñas?
        <ChevronDown className={cx('h-4 w-4 transition-transform', open && 'rotate-180')} />
      </button>
      {open && (
        <div className="space-y-3 border-t border-slate-200 px-3 py-3 text-xs leading-relaxed text-slate-600">
          <div>
            <p className="font-semibold text-slate-700">Opción A · Perfil de Empresa de Google (recomendada)</p>
            <ol className="ml-4 mt-1 list-decimal space-y-0.5">
              <li>Inicia sesión con la cuenta que administra el negocio y busca su nombre en Google o abre Google Maps.</li>
              <li>En el panel del perfil, pulsa <b>«Pedir reseñas»</b> (o «Obtener más reseñas»).</li>
              <li>Copia el enlace que aparece (por ejemplo, <code className="rounded bg-white px-1">https://g.page/r/…/review</code>) y pégalo en el campo.</li>
            </ol>
          </div>
          <div>
            <p className="font-semibold text-slate-700">Opción B · A partir del Place ID</p>
            <p className="mt-0.5">
              Busca el negocio en el{' '}
              <a className="font-semibold text-brand-700 underline" href="https://developers.google.com/maps/documentation/places/web-service/place-id" target="_blank" rel="noreferrer">
                buscador oficial de Place ID
              </a>
              , copia el identificador y pégalo aquí:
            </p>
            <div className="mt-2 flex gap-2">
              <TextInput value={placeId} onChange={(e) => setPlaceId(e.target.value)} placeholder="Place ID (p. ej. ChIJ…)" className="h-9 font-mono text-xs" />
              <Button size="sm" variant="dark" className="h-9" disabled={placeId.trim().length < 10 || !onUse} onClick={() => onUse?.(buildWriteReviewLink(placeId))}>
                Usar
              </Button>
            </div>
          </div>
          <p className="text-slate-500">ReseñaTap nunca inventa enlaces ni identificadores: el cliente llegará exactamente al enlace de Google que indiques.</p>
        </div>
      )}
    </div>
  );
}

/** Muestra y permite elegir el enlace de seguimiento que codifican el QR y el NFC. */
export function QrDestination() {
  const { links, activeLink, setActiveLinkId, go, profile } = useStore();
  const url = profile.link;
  if (!links.length) {
    return (
      <Alert tone="warning" title="Esta empresa aún no tiene enlace de reseñas">
        Configura primero el enlace oficial de Google en la ficha de la empresa («Configurar reseñas de Google»). Sin él, el QR y el NFC no pueden redirigir al formulario de reseñas.
      </Alert>
    );
  }
  return (
    <div className="space-y-2 rounded-xl border border-brand-100 bg-brand-50/60 p-3 text-xs text-brand-900">
      <div className="flex items-center gap-2 font-semibold">
        <Lock className="h-3.5 w-3.5" /> El QR y la etiqueta NFC usan un enlace permanente que registra las aperturas y redirige a Google.
      </div>
      {links.length > 1 && (
        <Field label="Ubicación / enlace">
          <Select value={activeLink?.id ?? ''} onChange={setActiveLinkId} options={links.map((l, i) => ({ value: l.id, label: `Enlace ${i + 1} · ${l.slug}` }))} />
        </Field>
      )}
      <code className="block break-all font-mono text-[12px] text-brand-800">{url}</code>
      <div className="flex flex-wrap items-center gap-3 text-brand-800">
        <span>Destino final: <span className="break-all font-mono">{activeLink?.destination_url}</span></span>
        <button type="button" className="inline-flex items-center gap-1 font-semibold underline" onClick={() => window.open(url, '_blank', 'noopener')}>
          <ExternalLink className="h-3 w-3" /> Probar
        </button>
        <button type="button" className="font-semibold underline" onClick={() => go('qr')}>
          Ver QR
        </button>
      </div>
    </div>
  );
}

/** Marca de la empresa: colores y logotipo. El nombre y el tipo se editan en la ficha de la empresa. */
export default function BusinessForm({ compact }: { compact?: boolean }) {
  const { profile, updateBrand, current, updateDesign, toast } = useStore();
  const differs = current && (current.businessName !== profile.name || current.logo !== profile.logo || current.businessType !== profile.type);

  return (
    <div className="space-y-4">
      <div className={cx('grid gap-4', !compact && 'sm:grid-cols-2')}>
        <Field label="Nombre comercial" hint="Se edita en la ficha de la empresa.">
          <TextInput value={profile.name} readOnly className="bg-slate-50 text-slate-600" />
        </Field>
        <Field label="Tipo de negocio">
          <TextInput value={getBusinessType(profile.type).label} readOnly className="bg-slate-50 text-slate-600" />
        </Field>
      </div>

      <QrDestination />

      <Field label="Logotipo">
        <FileDrop
          label="Subir logotipo"
          preview={profile.logo}
          onClear={() => updateBrand({ logo: null })}
          onFile={async (f) => {
            try {
              await updateBrand({ logo: await readImageFile(f, 900) });
              toast('Logotipo guardado.');
            } catch (e) {
              toast((e as Error).message, 'error');
            }
          }}
        />
      </Field>

      <div className="grid gap-4 sm:grid-cols-2">
        <ColorField label="Color corporativo principal" value={profile.primary} onChange={(v) => updateBrand({ primary: v })} swatches={!compact} />
        <ColorField label="Color corporativo secundario" value={profile.secondary} onChange={(v) => updateBrand({ secondary: v })} swatches={!compact} />
      </div>

      {differs && current && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-brand-50 px-3 py-2.5 text-xs text-brand-900">
          <span>Tu diseño actual usa datos distintos.</span>
          <Button
            size="sm"
            variant="primary"
            icon={<Wand2Icon className="h-3.5 w-3.5" />}
            onClick={() => {
              updateDesign(current.id, (d) => ({ ...d, businessName: profile.name, logo: profile.logo, businessType: profile.type }));
              toast('Datos de la empresa aplicados al diseño actual.');
            }}
          >
            Aplicar al diseño actual
          </Button>
        </div>
      )}
    </div>
  );
}
