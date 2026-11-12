import React from 'react';
import { LogOut } from 'lucide-react';
import { useAuth } from '../auth';
import { Logo } from './Shell';
import { Badge, Button, cx } from './ui';

export interface NavItem<T extends string = string> {
  id: T;
  label: string;
  short?: string;
  Icon: React.ComponentType<{ className?: string }>;
}

/** Marco SaaS: barra lateral (escritorio), barra superior y navegación inferior desplazable (móvil). */
export default function AppShell<T extends string>({
  items, active, onSelect, roleLabel, headline, wide, children,
}: {
  items: NavItem<T>[];
  active: T;
  onSelect: (id: T) => void;
  roleLabel: string;
  headline?: React.ReactNode;
  /** Usa todo el ancho disponible (pantallas con varios paneles, como la Vista previa 3D). */
  wide?: boolean;
  children: React.ReactNode;
}) {
  const { signOut, session } = useAuth();
  return (
    <div className="flex min-h-full">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-slate-200 bg-white lg:flex">
        <div className="px-5 py-5">
          <Logo />
        </div>
        <div className="mx-3 mb-3 rounded-xl border border-slate-200 bg-slate-50 p-2.5">
          <Badge tone="brand">{roleLabel}</Badge>
          {headline && <div className="mt-1.5 truncate text-sm font-bold text-slate-900">{headline}</div>}
          <div className="truncate text-[11px] text-slate-500">{session?.user.email}</div>
        </div>
        <nav className="flex-1 space-y-0.5 overflow-y-auto px-3 scroll-thin">
          {items.map(({ id, label, Icon }) => (
            <button
              key={id}
              onClick={() => onSelect(id)}
              className={cx(
                'flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition-colors',
                active === id ? 'bg-brand-50 text-brand-700' : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900',
              )}
            >
              <Icon className={cx('h-[18px] w-[18px]', active === id ? 'text-brand-600' : 'text-slate-400')} />
              {label}
            </button>
          ))}
        </nav>
        <div className="border-t border-slate-100 p-3">
          <Button className="w-full" size="sm" onClick={signOut} icon={<LogOut className="h-3.5 w-3.5" />}>
            Cerrar sesión
          </Button>
        </div>
      </aside>

      <header className="fixed inset-x-0 top-0 z-30 flex h-14 items-center justify-between gap-2 border-b border-slate-200 bg-white/90 px-4 backdrop-blur lg:hidden">
        <Logo />
        <div className="flex items-center gap-2">
          <Badge tone="brand">{roleLabel}</Badge>
          <button onClick={signOut} aria-label="Cerrar sesión" className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100">
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </header>

      <main className="min-w-0 flex-1 pb-20 pt-14 lg:pb-0 lg:pl-64 lg:pt-0">
        <div className={cx('mx-auto px-4 py-6 sm:px-6 lg:py-10', wide ? 'max-w-none lg:px-6' : 'max-w-7xl lg:px-10')}>{children}</div>
      </main>

      <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white/95 backdrop-blur lg:hidden" style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}>
        <div className="no-scrollbar flex overflow-x-auto">
          {items.map(({ id, label, short, Icon }) => (
            <button
              key={id}
              onClick={() => onSelect(id)}
              className={cx('flex min-w-[72px] flex-1 flex-col items-center gap-0.5 px-1 py-2 text-[10px] font-semibold', active === id ? 'text-brand-700' : 'text-slate-500')}
            >
              <Icon className={cx('h-5 w-5', active === id ? 'text-brand-600' : 'text-slate-400')} />
              <span className="max-w-[72px] truncate">{short ?? label}</span>
            </button>
          ))}
        </div>
      </nav>
    </div>
  );
}

/** Pestañas horizontales dentro de una página. */
export function Tabs<T extends string>({ items, active, onSelect }: { items: { id: T; label: string; Icon?: React.ComponentType<{ className?: string }> }[]; active: T; onSelect: (id: T) => void }) {
  return (
    <div className="no-scrollbar mb-6 flex gap-1 overflow-x-auto border-b border-slate-200">
      {items.map(({ id, label, Icon }) => (
        <button
          key={id}
          onClick={() => onSelect(id)}
          className={cx('flex shrink-0 items-center gap-2 border-b-2 px-3 py-2.5 text-sm font-semibold', active === id ? 'border-brand-600 text-brand-700' : 'border-transparent text-slate-500 hover:text-slate-800')}
        >
          {Icon && <Icon className="h-4 w-4" />} {label}
        </button>
      ))}
    </div>
  );
}
