import React, { useState } from 'react';
import { KeyRound, Loader2, LogIn, MailCheck } from 'lucide-react';
import { useAuth } from '../auth';
import { Logo } from '../components/Shell';
import { Alert, Button, Card, Field, TextInput } from '../components/ui';

function Frame({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-full items-center justify-center px-4 py-10">
      <Card className="w-full max-w-sm p-6">
        <div className="mb-6 flex justify-center">
          <Logo />
        </div>
        {children}
      </Card>
    </div>
  );
}

/** Pantalla para definir la contraseña tras una invitación o un enlace de recuperación. */
export function SetPassword() {
  const { setPassword, session, signOut } = useAuth();
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const mismatch = pw2.length > 0 && pw !== pw2;
  return (
    <Frame>
      <form
        className="space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          if (pw.length < 8 || pw !== pw2) return;
          setBusy(true);
          setError(await setPassword(pw));
          setBusy(false);
        }}
      >
        <div>
          <h1 className="text-lg font-extrabold text-slate-900">Define tu contraseña</h1>
          <p className="text-sm text-slate-500">Cuenta: {session?.user.email}. Elige una contraseña de al menos 8 caracteres; nadie más la verá.</p>
        </div>
        <Field label="Nueva contraseña">
          <TextInput type="password" autoComplete="new-password" required minLength={8} value={pw} onChange={(e) => setPw(e.target.value)} />
        </Field>
        <Field label="Repite la contraseña" hint={mismatch ? 'Las contraseñas no coinciden.' : undefined}>
          <TextInput type="password" autoComplete="new-password" required minLength={8} value={pw2} onChange={(e) => setPw2(e.target.value)} />
        </Field>
        {error && <Alert tone="error">{error}</Alert>}
        <Button type="submit" variant="primary" size="lg" className="w-full" disabled={busy || pw.length < 8 || pw !== pw2} icon={busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <KeyRound className="h-4 w-4" />}>
          Guardar y entrar
        </Button>
        <button type="button" className="w-full text-center text-xs font-semibold text-slate-500 hover:underline" onClick={signOut}>
          Cancelar
        </button>
      </form>
    </Frame>
  );
}

/** Cuenta con sesión pero sin acceso (sin rol, usuario o empresa suspendidos). */
export function Blocked({ title, children }: { title: string; children: React.ReactNode }) {
  const { signOut } = useAuth();
  return (
    <Frame>
      <div className="space-y-4">
        <Alert tone="warning" title={title}>
          {children}
        </Alert>
        <Button className="w-full" onClick={signOut}>
          Cerrar sesión
        </Button>
      </div>
    </Frame>
  );
}

export default function Login() {
  const { signIn, forgotPassword, linkError } = useAuth();
  const [mode, setMode] = useState<'login' | 'forgot' | 'sent'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (mode === 'sent')
    return (
      <Frame>
        <div className="space-y-4 text-center">
          <MailCheck className="mx-auto h-10 w-10 text-emerald-500" />
          <p className="text-sm text-slate-600">Si <b>{email}</b> está registrado, recibirás un correo con un enlace para crear una contraseña nueva. Revisa también la carpeta de spam.</p>
          <Button className="w-full" onClick={() => setMode('login')}>
            Volver a iniciar sesión
          </Button>
        </div>
      </Frame>
    );

  return (
    <Frame>
      <form
        className="space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError(null);
          if (mode === 'forgot') {
            const err = await forgotPassword(email);
            if (err) setError(err);
            else setMode('sent');
          } else {
            setError(await signIn(email, password));
          }
          setBusy(false);
        }}
      >
        <div>
          <h1 className="text-lg font-extrabold text-slate-900">{mode === 'forgot' ? 'Recuperar contraseña' : 'Iniciar sesión'}</h1>
          <p className="text-sm text-slate-500">{mode === 'forgot' ? 'Te enviaremos un enlace para crear una nueva.' : 'Usa las credenciales que te entregó el administrador.'}</p>
        </div>
        {linkError && <Alert tone="error">El enlace no es válido o ya venció ({linkError}). Pide una nueva invitación al administrador.</Alert>}
        <Field label="Correo">
          <TextInput type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </Field>
        {mode === 'login' && (
          <Field label="Contraseña">
            <TextInput type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
          </Field>
        )}
        {error && <Alert tone="error">{error}</Alert>}
        <Button type="submit" variant="primary" size="lg" className="w-full" disabled={busy} icon={busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <LogIn className="h-4 w-4" />}>
          {mode === 'forgot' ? 'Enviar enlace' : 'Entrar'}
        </Button>
        <button
          type="button"
          className="w-full text-center text-xs font-semibold text-brand-700 hover:underline"
          onClick={() => {
            setMode(mode === 'login' ? 'forgot' : 'login');
            setError(null);
          }}
        >
          {mode === 'login' ? '¿Olvidaste tu contraseña?' : 'Volver a iniciar sesión'}
        </button>
      </form>
    </Frame>
  );
}
