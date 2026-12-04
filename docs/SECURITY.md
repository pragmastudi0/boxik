# Seguridad — Boxik

## 1. Activos a proteger

| Activo | Sensibilidad |
|---|---|
| Datos personales de clientes (nombre, teléfono, email, patente) | Alta — Ley 25.326 |
| Información financiera (caja, cobros, egresos) | Alta |
| Configuración de acceso (miembros, roles, invitaciones) | Crítica |
| Credenciales y tokens de sesión | Crítica |
| Claves de Supabase (service role/secret) | Crítica — nunca salen del servidor |
| Datos operativos (turnos, trabajos) | Media |

## 2. Modelo de amenazas (resumen)

| Amenaza | Ejemplo | Mitigación |
|---|---|---|
| Acceso cruzado entre tenants | Usuario de A consulta `/rest/v1/customers?id=eq.<uuid de B>` | RLS por permiso y membresía; pruebas de aislamiento ([MULTI_TENANCY.md](MULTI_TENANCY.md)) |
| Referencias cruzadas | Crear un vehículo en A con `customer_id` de B | FK compuestas `(workspace_id, customer_id)` |
| Mover datos de tenant | `UPDATE … SET workspace_id = B` | Privilegio de columna revocado + trigger |
| Escalamiento de privilegios | Admin se asigna Owner o se inserta en `platform_admins` | Escrituras solo por RPC con reglas de [RBAC.md §5](RBAC.md#5-reglas-contra-el-escalamiento-de-privilegios) |
| Bypass vía RPC | RPC `SECURITY DEFINER` que confía en un `workspace_id` del parámetro | Plantilla obligatoria: el workspace sale de la fila bloqueada; `assert_permission` primero |
| Search path hijacking | Función definer que resuelve un objeto de otro esquema | `set search_path = ''` y nombres calificados |
| Acceso tras revocación | Miembro revocado con JWT vigente | Membresía verificada en cada consulta, no en claims |
| Robo de invitación | Reenviar el enlace a otra persona | Token aleatorio de 32 bytes, hash SHA-256 en base, un uso, vence en 7 días, atado al email autenticado y verificado |
| Fuerza bruta de tokens/login | Probar tokens o contraseñas | Tokens de alta entropía; límites de tasa de Supabase Auth; RPC de aceptación con límite de intentos |
| XSS | Nombre de cliente con `<script>` | React escapa por defecto; prohibido `dangerouslySetInnerHTML`; CSP estricta; plantillas de WhatsApp como texto plano |
| Robo de token por XSS | Script lee la sesión | Sin scripts de terceros, CSP, JWT de vida corta, rotación de refresh token (ver §4) |
| Fraude interno en caja | Borrar un cobro en efectivo | Registros de solo inserción, anulación con motivo, auditoría, diferencias de cierre registradas |
| Filtración por caché | Service worker guarda respuestas con datos de clientes | Workbox `NetworkOnly` para la API; sin persistencia de TanStack Query ([PWA.md](PWA.md)) |
| Filtración de secretos | Service role en el bundle | Solo variables `VITE_` públicas; script de verificación en el build; `.env*` ignorados |
| Archivos de otro tenant | Leer `storage/…/<workspace B>/logo.png` | Políticas de Storage por carpeta de workspace + URLs firmadas |
| Dependencias comprometidas | Paquete malicioso | Dependencias mínimas, versiones exactas, lockfile, `npm audit` en cada fase |

## 3. Autenticación

- **Supabase Auth** con email y contraseña, flujo PKCE, confirmación de correo obligatoria.
- **Alta de usuarios solo por invitación** (**D-03 aprobada**): el registro público queda deshabilitado en `[auth] enable_signup = false` (manteniendo `[auth.email] enable_signup = true` para habilitar logins por contraseña de cuentas invitadas). El SUPERADMIN invita al Owner inicial; el Owner/Admin invita a su equipo mediante la Edge Function `boxik-invite-user`.
- Recuperación de contraseña por correo. Política de contraseña: mínimo 10 caracteres.
- **MFA (TOTP)**: obligatorio para SUPERADMIN validado también en backend (`aal2` en `boxik_private.is_platform_admin()`, **D-07 aprobada**), con enrolamiento y desafío TOTP obligatorios en `platform.html`.
- Localmente, los correos se capturan en Mailpit (nunca salen a internet).

## 4. Sesiones y almacenamiento de tokens

**Conflicto resuelto (D-04 aprobada):** en una SPA pura sin BFF, `@supabase/supabase-js` guarda la sesión (`access_token` y `refresh_token`) en `localStorage` para mantener la sesión entre recargas y en modo PWA standalone. Se acepta ese almacenamiento exclusivamente para la sesión de Auth bajo [ADR-0009](ADR/0009-session-token-storage.md), documentando el **riesgo residual** (si hubiera una vulnerabilidad XSS exitosa, el script podría leer tokens vigentes hasta su expiración/rotación) y aplicando estas mitigaciones obligatorias:

- CSP estricta sin `unsafe-inline` en scripts y sin scripts de terceros; prohibición de `dangerouslySetInnerHTML`.
- JWT de vida corta (15 minutos) y rotación de refresh token con detección de reutilización.
- Cierre de sesión y cambio de workspace limpian estado, abortan requests en vuelo y vacían por completo la caché de TanStack Query y cachés temporales que pudieran contener recursos autenticados.
- "Cerrar sesión en todos los dispositivos" disponible para cada usuario.
- **Ningún dato de negocio** (clientes, vehículos, turnos, caja, permisos) en `localStorage`, `sessionStorage` ni IndexedDB. Solo preferencias no sensibles (tema, estado de la barra lateral).

> Si en el futuro el riesgo residual dejara de ser aceptable, la alternativa documentada es incorporar un BFF con cookies `httpOnly`.

## 5. Autorización

Ver [RBAC.md](RBAC.md) y [RLS_POLICIES.md](RLS_POLICIES.md). Principio: **la interfaz decide qué mostrar; la base decide qué se puede hacer.**

## 6. Validación de entradas

- Zod en la SPA para experiencia (mensajes inmediatos).
- Las mismas reglas críticas se repiten en la base: `CHECK` (montos, rangos, formatos de patente), `NOT NULL`, FK, exclusiones y validaciones en RPC.
- Las RPC tratan todo parámetro como no confiable: verifican pertenencia de cada id al workspace de la operación.

## 7. Secretos y configuración

| Secreto | Dónde vive | Nunca |
|---|---|---|
| URL y clave pública (anon/publishable) | `.env.local` como `VITE_*` | — (es pública por diseño; la seguridad la da RLS) |
| Service role / secret key | Solo en Edge Functions (variables del runtime) y en pruebas de integración locales (tomada de `supabase status`) | En el bundle, en variables `VITE_*`, en el repositorio |
| Claves locales de Supabase CLI | Generadas por `supabase start` | Se publican o se reutilizan fuera de local |

El script `scripts/check-env.mjs` falla el build si detecta variables `VITE_*` con nombres como `SERVICE`, `SECRET` o un JWT con `role: service_role`.

## 8. Cabeceras HTTP (para el futuro despliegue)

`Content-Security-Policy` (default-src 'self'; connect-src a Supabase; img-src 'self' data: blob: y Storage; frame-ancestors 'none'), `Strict-Transport-Security`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy` restrictiva. **Implementado:** `vite build` inyecta la CSP como meta etiqueta en `index.html` y `platform.html`, con hash para el único script inline y sin `unsafe-inline` ni `unsafe-eval` en scripts (`vite.config.ts`, probado en `tests/e2e/pwa.spec.ts`). Los estilos sí admiten `unsafe-inline`, por los atributos `style` de la interfaz. El servidor de desarrollo no la aplica. **Pendiente de producción:** `frame-ancestors` y las demás cabeceras, que solo pueden enviarse desde el hosting.

## 9. Auditoría

Se auditan como mínimo: membresías, roles, permisos, invitaciones, configuración del workspace, suspensiones, planes y overrides, acciones de SUPERADMIN, cobros, anulaciones, devoluciones, egresos, movimientos internos, apertura y cierre de caja (con diferencia), cancelaciones de turnos, cambios de precio, archivo, exportación de workspace suspendido y anonimización de clientes.

Cada registro guarda actor, si actuó como SUPERADMIN, acción, entidad, estado anterior y posterior (**evitando acumular datos personales innecesarios, credenciales, tokens o información sensible dentro de los logs**), workspace y fecha. `audit_logs` no admite modificaciones ni borrados desde la app; su retención se gobierna mediante una **política de retención configurable a nivel de plataforma** (**D-10 aprobada**). D-16 fija 24 meses para la auditoría operativa e implementa la limpieza, **desactivada** hasta su aprobación ([DEPLOYMENT](DEPLOYMENT.md#5-limpieza-de-auditoría-d-16)).

**Excepción — onboarding:** `save_onboarding_progress` no audita. Guarda el paso de un recorrido y si la lista de puesta en marcha está minimizada: preferencias de interfaz de la propia persona, sin datos de negocio. Las tablas y RPC del onboarding no amplían permisos: los recorridos y el centro de ayuda filtran los pasos con los permisos que ya resuelve la base (`get_my_permissions`), y ninguna guía ejecuta operaciones. La persona abre los formularios reales y confirma ella misma. Los textos no incluyen datos de clientes.

## 10. Privacidad (Ley 25.326)

- Minimización: solo se piden los datos necesarios (email del cliente es opcional).
- Finalidad: los datos de clientes los administra cada workspace (responsable); PRAGMA actúa como encargado del tratamiento. Requiere términos de servicio y acuerdo de tratamiento de datos (tarea legal, fuera del alcance técnico).
- Derecho de supresión (D-14): `anonymize_customer`, solo Owner, transaccional e idempotente. Deja un evento sin datos personales.
- **Qué no alcanza:** vehículos que ya son de otro titular; nombres escritos a mano en registros de terceros, egresos o movimientos de caja; `payments.reference`; marca, modelo, color y año; exportaciones ya descargadas; registros fuera de la base; [copias de seguridad](BACKUP_AND_RECOVERY.md#3-recuperación-ante-errores-operativos-de-negocio).
- Es una medida técnica. **No garantiza por sí sola el cumplimiento de la Ley 25.326**: requiere revisión legal.
- Exportación: disponible para el Owner de un workspace suspendido (D-06). No hay exportación general para workspaces activos.

## 11. Checklist de seguridad por fase

- [ ] Toda tabla nueva tiene RLS, políticas por operación y pruebas de aislamiento.
- [ ] Toda RPC nueva sigue la plantilla y tiene pruebas de permiso negativo.
- [ ] Sin secretos en el diff (`git diff` revisado; búsqueda de patrones de claves).
- [ ] `npm audit` sin vulnerabilidades altas o críticas, o excepciones documentadas.
- [ ] Sin `dangerouslySetInnerHTML`, `eval` ni scripts externos.
- [ ] Errores de la base no exponen detalles internos al usuario final.
- [ ] Documentación de seguridad actualizada.

> `npm audit` al 2026-12-03: 4 vulnerabilidades moderadas, ninguna alta ni crítica, todas en la cadena de build `vite-plugin-pwa → workbox-build → glob/minimatch`. La corrección que ofrece npm es un downgrade incompatible de `vite-plugin-pwa`, por lo que no se aplicó.

## 12. Respuesta ante incidentes (futuro)

Procedimiento a completar antes del primer despliegue: detección, contención (suspender workspace, revocar sesiones, rotar claves), evaluación, notificación a los responsables de datos y registro. Ver [BACKUP_AND_RECOVERY.md](BACKUP_AND_RECOVERY.md).
