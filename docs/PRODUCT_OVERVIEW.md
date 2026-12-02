# Visión del producto — Boxik

## 1. Qué es

**Boxik** es una plataforma SaaS multi-tenant de PRAGMA Studio para administrar lavaderos de vehículos: turnos por box, recepción y entrega, trabajos del equipo, caja, clientes, vehículos, fidelización y avisos por WhatsApp.

- **Lema:** Tu lavadero, box por box.
- **Promesa:** Todo lo que pasa en tus boxes, en una pantalla.
- **Identidad visual:** definida en [`/brand`](../brand/README.md) (Asfalto, Naranja Señal, Acero, Tiza; Archivo + IBM Plex Mono).

## 2. Modelo comercial

PRAGMA vende el mismo producto a muchas empresas, sobre **una única infraestructura**:

- Una **organización** es la empresa cliente de PRAGMA (la que contrata y paga).
- Cada organización tiene uno o más **workspaces** (espacios de trabajo). Un workspace es un lavadero operativo.
- En el futuro, un workspace podrá tener **sucursales** (ubicaciones físicas).
- Cada workspace tiene sus propios usuarios, roles, clientes, vehículos, turnos, empleados, caja, indicadores y configuración, **aislados por completo** del resto.
- PRAGMA administra la plataforma desde un **panel SUPERADMIN** independiente: alta de organizaciones y workspaces, suspensión, planes y módulos habilitados.

Cada empresa debe sentir que usa su propio sistema, aunque todas compartan la misma plataforma.

## 3. Usuarios

| Perfil | Rol típico | Qué necesita | Dispositivo principal |
|---|---|---|---|
| Dueño | Workspace Owner | Saber cuánto entra, cuánto sale y si el negocio crece | Escritorio y celular |
| Administrador | Workspace Admin | Ordenar la operación diaria, el equipo y la configuración | Escritorio |
| Recepción | Receptionist | Agendar, recibir y entregar vehículos, avisar al cliente | Escritorio o tablet en mostrador |
| Lavador / detailer | Operator | Ver qué auto le toca y marcarlo como listo | Celular |
| Finanzas | Finance | Abrir y cerrar caja, cobrar, controlar diferencias | Escritorio |
| Equipo PRAGMA | SUPERADMIN | Dar de alta clientes, suspender, administrar planes | Escritorio |

> Los perfiles son hipótesis de diseño. La guía de marca indica que no hubo entrevistas con usuarios (ver `brand/README.md`, limitación 4). Recomendamos validarlos con 8 a 10 lavaderos antes de la Fase 8.

## 4. Módulos

| # | Módulo | Valor principal | Fase |
|---|---|---|---|
| 1 | Dashboard | El día, la semana y el mes en una pantalla, con datos reales | 7 |
| 2 | Agenda y turnos | Turnos por box sin superposiciones, con estados claros | 3 |
| 3 | Clientes y vehículos | Historial por cliente y por patente | 3 |
| 4 | Empleados y trabajos | Quién recibió, quién lavó, quién entregó | 4 |
| 5 | Servicios | Catálogo con precio histórico protegido | 3 |
| 6 | Caja y finanzas | Caja diaria trazable, sin borrados silenciosos | 5 |
| 7 | CRM y fidelización | Recuperar clientes que dejaron de venir | 6 |
| 8 | WhatsApp | Mensajes prearmados con enlaces `wa.me`, envío manual | 6 |
| 9 | Configuración | Identidad, horarios, usuarios, roles y plantillas | 2–6 |
| — | Panel SUPERADMIN | Administración de la plataforma | 2 y 8 |

## 5. Fuera de alcance de la versión 1

- WhatsApp Business API, bots o envíos automáticos.
- Facturación electrónica (AFIP/ARCA) y cobro automático de suscripciones.
- Reservas online públicas para clientes finales.
- Escritura offline (registrar operaciones sin conexión).
- Sucursales múltiples dentro de un workspace (se prepara el modelo, no la funcionalidad).
- Aplicaciones nativas de tiendas: Boxik es una PWA.
- Multi-moneda: un workspace opera en una sola moneda (ARS por defecto).

## 6. Principios de producto

1. **Construir un producto, no una demo.** Nada simulado se presenta como real.
2. **La acción frecuente primero.** Cada pantalla prioriza lo que el usuario hace diez veces por día.
3. **Sencillo para quien no es técnico.** Palabras del rubro (box, turno, patente, caja), voseo, sin jerga.
4. **Seguro por defecto.** La autorización vive en la base de datos, no en la interfaz.
5. **Trazable.** Lo que mueve plata o cambia permisos queda registrado.
6. **Ordenar para crecer.** Agregar una empresa no requiere tocar código ni infraestructura.

## 7. Glosario

| Término | Significado |
|---|---|
| Organización | Empresa cliente de PRAGMA. Unidad comercial (plan, límites). |
| Workspace / espacio | Lavadero operativo. Unidad de aislamiento de datos. |
| Sucursal (futuro) | Ubicación física dentro de un workspace. |
| Box | Puesto de trabajo donde se atiende un vehículo. |
| Turno / visita | Paso de un vehículo por el lavadero, reservado o espontáneo. |
| Trabajo | Servicio realizado sobre un vehículo dentro de una visita. |
| Miembro | Usuario con acceso a un workspace, con un rol. |
| Empleado | Persona del equipo. Puede o no tener usuario en el sistema. |
| Sesión de caja | Período entre apertura y cierre de una caja. |
| Entitlement | Módulo o límite habilitado por el plan contratado. |

## 8. Nombre del producto

El producto se llama **Boxik** (ver `brand/brand-decision.md`). El pedido de la Fase 0 menciona "LAVORA" en la sección PWA y deja el nombre del proyecto en blanco en el título. Se asume **Boxik** como nombre definitivo hasta que PRAGMA indique lo contrario (decisión pendiente D-02 en el [informe de Fase 0](phases/PHASE_0_REPORT.md)).
