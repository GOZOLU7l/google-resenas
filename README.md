# ReseñaTap · Plataforma SaaS multiempresa de carteles NFC + QR para reseñas de Google

Cada empresa tiene su propio panel, su enlace permanente de reseñas, sus carteles y un asistente de IA que responde solo con **sus** datos. El administrador general crea las empresas, configura sus enlaces y diseña sus carteles.

- **Frontend:** React 18 + TypeScript + Tailwind + gráficos SVG propios (interactivos, con tabla accesible).
- **Backend:** Supabase — PostgreSQL, Auth, **RLS en todas las tablas**, Storage, Edge Functions, **pgvector**.
- **IA:** chat con **DeepSeek** (`deepseek-flash`) + búsqueda semántica con embeddings de **Gemini** (`gemini-embedding-2`, 768 dimensiones). DeepSeek no ofrece embeddings, por eso son proveedores distintos y ambos configurables.
- **Google:** Business Profile API con OAuth 2.0 (la empresa autoriza con su cuenta).

## Cómo funciona

```
Cartel QR / etiqueta NFC ──► https://<proyecto>.supabase.co/functions/v1/go/<slug>?s=qr|nfc
                                   │  registra la apertura (sin IP ni datos personales)
                                   ▼
                       Enlace oficial de reseñas de Google  ──► el cliente decide si escribe su reseña
```

- El QR y el NFC llevan una **URL permanente** (una Edge Function pública de Supabase): no depende de dónde publiques la app, y puedes cambiar el destino sin reimprimir.
- **Abrir el enlace no equivale a una reseña publicada.** Los paneles lo dicen explícitamente; no se inventan reseñas ni se asume que alguien publicó por haber escaneado.
- **Comentarios propios (primera parte):** formulario aparte (`/?f=<slug>`) con consentimiento expreso. No se presentan como reseñas de Google. Alimentan las estadísticas y la base vectorial.
- **Reseñas de Google:** solo con autorización OAuth de la empresa y mientras Google lo permita. Se guardan como caché temporal de **máximo 30 días** (lo impone la base de datos con un `CHECK` y una limpieza programada), tal como las entrega Google, **sin agregarlas ni enviarlas a la IA**, y sin exportarlas en reportes.

## Roles

| Rol | Puede |
| --- | --- |
| **ADMINISTRADOR_GENERAL** | Dashboard de la plataforma · CRUD de empresas · ubicaciones y enlaces · etiquetas NFC · editor visual de carteles · **vista previa 3D de cualquier cartel** · invitar/suspender/restablecer usuarios · estadísticas · estado de integraciones · auditoría. **No** ve el contenido de las reseñas de Google. |
| **EMPRESA** | Dashboard · Mis reseñas (Google) · Historial y puntuaciones · Estadísticas · Mis carteles (descarga PNG/SVG/PDF) · Asistente IA · Reportes PDF/Excel · Configuración. Solo ve lo suyo. |

No hay más roles. El rol y el estado de la cuenta los valida el servidor (`my_account_state`, políticas RLS y las Edge Functions), nunca el navegador. Las cuentas y las empresas pueden **suspenderse**: el usuario no entra, los QR dejan de redirigir y el formulario se cierra.

## Puesta en marcha

### 1. Base de datos
```bash
cd resenas-nfc-qr
npx supabase login
npx supabase link --project-ref TU_PROJECT_REF
npx supabase db push --remote          # aplica supabase/migrations/*.sql
```
La migración `20261112000000_saas_v2.sql` crea 17 tablas públicas con RLS (más una privada para los tokens de Google), funciones, triggers de integridad, estadísticas, el bucket `logos` y la purga programada de la caché de Google (pg_cron). Conserva los datos de la versión 1.

### 2. Administrador general (procedimiento inicial controlado)
1. *Authentication → Users → Add user* (correo + contraseña, *Auto Confirm*).
2. En el SQL Editor — solo funciona si **todavía no existe** un administrador:
   ```sql
   insert into public.profiles (user_id, role, email)
   select id, 'ADMINISTRADOR_GENERAL', email from auth.users
   where email = 'TU-CORREO@ejemplo.com'
     and not exists (select 1 from public.profiles where role = 'ADMINISTRADOR_GENERAL');
   ```
Los demás administradores no se pueden crear desde la app (solo existe uno por diseño: «exactamente dos roles»).

### 3. Variables del frontend
Copia `.env.example` como `.env.local`: `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY` (clave **publicable**). `VITE_PUBLIC_URL` es la dirección donde publiques la app (formulario de comentarios e invitaciones).

### 4. Secretos del servidor (nunca en el frontend)
```bash
npx supabase secrets set DEEPSEEK_API_KEY=sk-... GEMINI_API_KEY=AIza...
npm run gen:key                                   # imprime una clave aleatoria de 32 bytes
npx supabase secrets set TOKEN_ENCRYPTION_KEY=<la clave generada> APP_URL=https://tu-app.example
# Solo para reseñas de Google:
npx supabase secrets set GOOGLE_CLIENT_ID=... GOOGLE_CLIENT_SECRET=...
```
Opcionales: `DEEPSEEK_MODEL` (por defecto `deepseek-flash`), `EMBEDDING_MODEL` (`gemini-embedding-2`), `EMBEDDING_DIMENSIONS` (debe ser 768), `GOOGLE_MAX_REVIEW_PAGES` (6 páginas de 50). La sección **Integraciones** del administrador muestra qué falta (sin mostrar los valores).

### 5. Edge Functions
```bash
npx supabase functions deploy --use-api --no-verify-jwt
```
| Función | Pública | Para qué |
| --- | --- | --- |
| `go` | Sí | Redirección de QR/NFC y registro de aperturas |
| `admin-users` | No (solo admin) | Invitaciones por enlace, restablecer acceso, suspender, eliminar |
| `admin-status` | No (solo admin) | Estado de integraciones |
| `chat` | No | RAG: ingesta de vectores, chat y análisis con DeepSeek |
| `google-oauth` | Callback de Google | Conexión OAuth, sincronización y revocación |

### 6. Autenticación
- *Authentication → URL Configuration*: pon la dirección de la app como **Site URL** y añádela a *Redirect URLs* (las invitaciones y recuperaciones vuelven ahí).
- *Authentication → SMTP*: configura tu propio SMTP para enviar correos en producción (el de prueba de Supabase es muy limitado). Sin SMTP funciona igual: el administrador copia un **enlace de un solo uso** (invitación o restablecimiento) y lo entrega por un canal seguro. **No se guardan ni se muestran contraseñas**: cada usuario define la suya.

### 7. Google Business Profile (opcional)
1. Google Cloud → habilita *My Business Account Management API*, *My Business Business Information API* y la API de reseñas de Business Profile; solicita el acceso a la API (Google lo aprueba por proyecto).
2. *OAuth consent screen* + credencial *Web application* con la URI de redirección `https://<proyecto>.supabase.co/functions/v1/google-oauth` (también la ves en *Integraciones*). El alcance es `business.manage`; en modo «Prueba» solo entran usuarios de prueba.
3. Si Google no concede acceso, la empresa ve «Integración pendiente» y puede usar los comentarios propios; nunca se muestran datos inventados.

### 8. Ejecutar y publicar
```bash
npm install
npm run dev        # http://localhost:3000  (o iniciar.bat)
npm run build      # genera dist/ → Vercel / Netlify / Firebase Hosting
```
En el hosting define las mismas variables `VITE_*`. Los QR **no** dependen de ese hosting.

## Pruebas
```bash
npm test           # tipos + aislamiento en base de datos + recorrido de la interfaz
npm run test:db    # 87 comprobaciones sobre un Postgres local (PGlite + pgvector)
npm run test:ui    # 46 comprobaciones con Edge/Chrome contra un Supabase simulado (no toca tu proyecto)
npm run test:ui:3d # 41 comprobaciones de la Vista previa 3D con WebGL real (tarda unos minutos)
```
`test:db` aplica **todas** las migraciones (incluida la migración v1→v2) y verifica, entre otras cosas: una empresa no lee, escribe ni borra datos de otra (empresas, ubicaciones, enlaces, carteles, NFC, escaneos, comentarios, documentos, vectores, conversaciones, caché de Google); la búsqueda vectorial no devuelve vectores ajenos ni pasando otro `company_id`; los vectores se actualizan/eliminan al editar, borrar o revocar el consentimiento; las cuentas suspendidas no ven nada; el público solo envía comentarios con consentimiento; la caché de Google no admite más de 30 días; borrar una empresa elimina todo.

## Seguridad
- Solo la clave publicable viaja al navegador; `service_role`, DeepSeek, Gemini y Google viven como secretos de las Edge Functions. Los tokens OAuth se cifran con AES-GCM y se guardan en un esquema no expuesto (`private`).
- **Aislamiento a prueba de errores de código:** `chat` deduce la empresa de la membresía del usuario (no del navegador) y lee el contexto con **el cliente del usuario**, de modo que la RLS impone el aislamiento aunque la función tuviera un fallo. `match_review_embeddings` es `SECURITY INVOKER`; un trigger impide asociar un vector a la fuente de otra empresa.
- **Inyección de instrucciones:** el texto de los clientes se entrega al modelo dentro de un bloque marcado como no confiable, con reglas que impiden salir de ese alcance; el modelo no recibe ni elige ningún identificador de empresa.
- Los comentarios de clientes se envían a DeepSeek (y los embeddings a Google) para analizarlos; el formulario lo declara y exige consentimiento. Revisa que eso encaje con tu política de privacidad.

## Estructura
```
App.tsx, auth.tsx, store.tsx        enrutado por rol · sesión · almacén del taller de carteles
views/admin/                        AdminApp, CompaniesPage, ReviewConfig, AdminPages (dashboard, enlaces, carteles, usuarios, estadísticas, integraciones, auditoría)
views/company/CompanyApp.tsx        panel de la empresa (8 secciones)
views/PublicFeedback.tsx            formulario público de comentarios
views/ (Dashboard, Templates, Editor, QRGenerator, NFCSetup, Preview3D, ExportView, HistoryView)   taller de carteles (se conserva)
components/                         AppShell, charts, Assistant, GoogleReviews, FeedbackPanel, PosterGallery, UserAdmin, StatsView…
lib/                                supabase, storage (por empresa), reports (PDF/Excel), link, qr, nfc, templates, exporter…
supabase/migrations/                esquema, RLS, funciones y triggers
supabase/functions/                 go, admin-users, admin-status, chat, google-oauth, _shared
supabase/tests/isolation.test.mjs   pruebas de aislamiento
tests/ui/                           recorrido de interfaz + Supabase simulado
```

## Vista previa 3D
Estudio de producto con **Three.js + React Three Fiber** (geometría, materiales físicos e iluminación reales; el arte plano se estampa como textura). Está en el menú del administrador, dentro del taller de cada empresa y desde cada cartel de «Carteles NFC + QR» (botón *Vista 3D*).

- **Arranca siempre con una demostración** (placa acrílica «estilo Google» con un QR ilustrativo, marcado como DEMO y apuntando a un dominio de ejemplo), exista o no alguna empresa o cartel. La demostración **no se puede guardar** como dato real.
- **5 productos:** placa acrílica, soporte de mostrador, tarjeta PVC, cartel de pared (marco con vidrio) y placa de madera.
- **Interacción:** giro de 360°, zoom, desplazamiento, cara frontal/trasera/ambas, escenas (estudio, mostrador, pared), materiales, acabado, grosor, esquinas, medidas y formatos, y personalización del arte (plantilla, textos, colores, logotipo, QR).
- **Empresa:** al elegirla se cargan su nombre, logotipo, enlace de reseñas y QR (URL de seguimiento). «Guardar diseño» escribe en qr_codes con la configuración del producto en design_data.product; por eso aparece solo en «Carteles NFC + QR» y se puede reabrir y modificar, también en el editor 2D.
- **Exportar:** arte plano en SVG y PDF (con sangrado y marcas de corte), PNG del arte y PNG del modelo 3D.

## Taller de carteles (conservado)
Editor visual (15 tipografías, fondos, iconos, capas, deshacer/rehacer), 8 plantillas en múltiples formatos, generador de QR verificado por decodificación, grabación NFC (Web NFC, Chrome Android), vista 3D y exportación a PNG/SVG/PDF con sangrado y marcas de corte. Ahora cada diseño se guarda en la tabla `qr_codes` de su empresa y el QR siempre apunta al enlace de seguimiento de la empresa.

## Limitaciones conocidas
- La grabación NFC solo funciona en Chrome para Android con HTTPS (no en iframes ni en escritorio).
- Las reseñas de Google dependen de que Google apruebe el acceso a la API del proyecto de Google Cloud.
- El formulario de comentarios y las invitaciones necesitan que la app esté publicada para usarse fuera de tu red.
