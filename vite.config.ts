import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export default defineConfig({
  plugins: [react()],
  // La caché va fuera de OneDrive: su sincronización bloquea la carpeta y Vite falla con EPERM al arrancar.
  cacheDir: join(tmpdir(), 'vite-resenas-nfc-qr'),
  // '::' escucha en IPv6 e IPv4 a la vez, así "localhost" funciona aunque resuelva a ::1
  server: { port: 3000, host: '::' },
  build: { chunkSizeWarningLimit: 1600 },
});
