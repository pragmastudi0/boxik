# Manual de usuario — Boxik

Guía para usar Boxik en el día a día. Describe solo lo que el sistema hace hoy. Los menús que ves dependen de tu rol: si algo de este manual no te aparece, tu usuario no tiene ese permiso.

- [Ingresar](#ingresar) · [Qué hace cada perfil](#qué-hace-cada-perfil) · [Ayuda y recorridos](#ayuda-y-recorridos)
- Puesta en marcha: [configuración](#1-configuración-inicial) · [equipo](#2-equipo-personal-y-accesos) · [servicios](#3-servicios) · [boxes y horarios](#4-boxes-y-horarios)
- Todos los días: [clientes y vehículos](#5-clientes-y-vehículos) · [turnos](#6-turnos) · [recepción](#7-recepción) · [asignación](#8-asignación-del-trabajo) · [finalización y entrega](#9-finalización-y-entrega)
- Plata: [abrir caja](#10-apertura-de-caja) · [cobros](#11-cobros-y-devoluciones) · [egresos](#12-egresos-y-movimientos-internos) · [cerrar caja](#13-cierre-de-caja)
- Clientes que vuelven: [seguimiento](#14-seguimiento-de-clientes) · [WhatsApp](#15-whatsapp) · [indicadores](#16-indicadores)
- [Consola de PRAGMA](#consola-de-pragma-superadmin) · [Preguntas frecuentes](#preguntas-frecuentes)

## Ingresar

1. El alta es **por invitación**: te llega un correo con un enlace personal que vence a los 7 días.
2. Abrilo, creá tu contraseña (mínimo 10 caracteres) y aceptá la invitación.
3. Después entrás con tu correo y contraseña. Si trabajás en más de un lavadero, elegís el espacio.

Si olvidaste la clave, usá la recuperación de contraseña en la pantalla de ingreso. En **Mi perfil** podés cambiarla o **cerrar sesión en todos los dispositivos** (hacelo si perdiste el celular).

Boxik se puede instalar como app desde el navegador (en iPhone: Compartir → Agregar a inicio). **Necesita internet para guardar**: sin conexión aparece un aviso y no se registran cambios.

## Qué hace cada perfil

| Perfil | Qué puede hacer |
|---|---|
| **Dueño** (Owner) | Todo el espacio: operación, caja, anulaciones, resultados, equipo, roles y configuración. Es el único que transfiere la propiedad, crea roles personalizados y anonimiza clientes. |
| **Administrador** (Admin) | Operación diaria, servicios, boxes, personal, equipo, CRM y configuración. Ve la caja y registra cobros, pero no la abre ni la cierra, no anula y no ve resultados. |
| **Recepcionista** | Agenda, recepción, entrega, clientes, vehículos, asignación del trabajo, seguimiento y WhatsApp. Cobra, pero no maneja la caja. |
| **Operador** | Solo **Mis trabajos**: los vehículos que tiene asignados, sin datos de contacto del cliente. Inicia el lavado y lo marca como listo. |
| **Finanzas** | Caja completa: apertura, cierre, cobros, devoluciones, egresos, medios de pago y resultados. Consulta agenda, clientes y personal. |
| **SUPERADMIN de PRAGMA** | Administra la plataforma desde una [consola aparte](#consola-de-pragma-superadmin). No ve clientes, turnos ni caja de los lavaderos. |

## Ayuda y recorridos

La primera vez que entrás a un lavadero, Boxik te da la bienvenida y te ofrece un **recorrido** por las pantallas reales, pensado para tu rol. Podés **comenzarlo** o **explorar por tu cuenta**: la bienvenida no vuelve a aparecer, en ningún dispositivo.

- **Durante el recorrido:** se resalta un elemento por vez. Usá **Siguiente** y **Anterior** (o las flechas del teclado). **Esc** o la cruz lo **pausan**, y después lo retomás desde el mismo paso, incluso en otro dispositivo. **Omitir recorrido** lo da por terminado.
- **Nada se guarda solo:** las guías muestran botones y formularios, y a veces te piden abrirlos, pero confirmar un turno, un cobro o un cambio lo hacés siempre vos.
- **Si tu rol no tiene un permiso,** el recorrido saltea ese paso.
- **Botón Ayuda** (barra lateral, o el ícono **?** en el celular): **Guía de esta pantalla**, **Retomar recorrido**, **Recorrido de bienvenida** y **Cómo usar Boxik**.
- **Cómo usar Boxik:** todas las guías por módulo que corresponden a tu rol, con su estado (sin empezar, en curso, completada u omitida) y la marca **Actualizado** cuando una guía cambió. También incluye este manual.
- **Cada lavadero tiene su propio avance:** si trabajás en dos espacios, cada uno guarda el suyo.

### Preparemos tu lavadero

El Dueño y el Administrador ven en el **Panel** una lista de puesta en marcha. Cada paso se marca **solo, a partir de los datos reales** del lavadero; nada se crea para completarla.

- **Indispensable:** datos del lavadero (teléfono y dirección), horarios, boxes, servicios, primer cliente y primer turno.
- **Recomendado:** revisar los medios de pago y abrir la caja por primera vez (solo si tu rol maneja caja).
- **Opcional:** cargar al personal e invitar al equipo.

Podés **minimizarla** u **ocultarla**; se recuerda en todos tus dispositivos. Para volver a verla, andá a **Ayuda → Cómo usar Boxik → Mostrar en el Panel**. Cuando completás lo indispensable, Boxik te avisa que el lavadero está listo para operar.

La consola de PRAGMA tiene su propia guía, que se ofrece la primera vez que se entra con MFA.

## 1. Configuración inicial

*Dueño o Administrador → **Configuración**.*

1. Completá nombre comercial, teléfono, correo y dirección.
2. Subí el **logo** y elegí el **color de marca**. Si no contrasta lo suficiente, el sistema te avisa.
3. Revisá la **zona horaria**: define qué es "hoy" en la agenda, la caja y los indicadores.
4. Definí el **bloque de agenda** en minutos y los plazos del CRM: reciente, recuperar e inactivo (de fábrica, 30, 60 y 90 días).
5. Tocá **Guardar configuración**.

Orden recomendado para arrancar: configuración → boxes y horarios → servicios → equipo → medios de pago.

## 2. Equipo: personal y accesos

*Dueño o Administrador → **Equipo**. Recepción y Finanzas lo consultan sin modificarlo.*

En una sola lista ves a cada persona con su **puesto**, que es su rol (Operador, Recepción, Administrador o un rol personalizado), y si tiene acceso al sistema.

1. **Nueva persona:** cargá su nombre, teléfono y puesto. No necesita cuenta para que le asignes trabajos.
2. **Dar acceso:** desde su fila, ingresá su correo. El rol propuesto es su puesto. Hasta que acepte, la fila muestra la invitación pendiente; si te equivocaste, revocala. Al aceptar, la cuenta queda vinculada sola.
3. **Invitar:** para alguien que todavía no cargaste. Marcá **Sumarla también al personal** si le vas a asignar trabajos.
4. Desde la fila podés **cambiar el rol** (cambia también el puesto), **revocar el acceso** (se corta en el momento) o **reactivarlo**. Una cuenta que no figura en el personal se suma con **Sumar al personal**.

Nadie puede dar permisos que no tiene, y siempre queda al menos un Dueño. Si el plan tiene un máximo de integrantes, el sistema no te deja pasarlo.

**Roles personalizados (solo Dueño):** en **Roles y permisos**, con **Nuevo rol personalizado** armás, por ejemplo, un "Encargado de turno", que queda disponible como puesto. Los permisos se cambian con **Editar permisos**. Los roles de fábrica no se modifican.

El puesto de una persona con cuenta siempre es el rol de esa cuenta: para cambiarlo usá **Cambiar rol**. La ruta anterior **Personal** lleva a **Equipo**.

## 3. Servicios

*Dueño o Administrador → **Servicios**.*

1. Creá las **Categorías** (por ejemplo, Lavados o Detailing).
2. Con **Nuevo servicio** cargás nombre, precio, duración estimada y **complejidad**: los puntos que suma el servicio en la productividad (un pulido vale más que un lavado).

Cambiar un precio **no modifica los turnos ya cargados**. En **Historial** ves los precios anteriores. Lo que ya no ofrecés se desactiva, no se borra.

## 4. Boxes y horarios

*Dueño o Administrador → **Configuración**, sección de disponibilidad.*

- **Boxes de trabajo:** agregá, renombrá o desactivá. El plan puede limitar la cantidad.
- **Horarios semanales:** apertura y cierre de cada día, o cerrado.
- **Feriados y horarios especiales:** fecha, si abrís o no, horario y motivo.

## 5. Clientes y vehículos

*Dueño, Administrador o Recepcionista.*

1. **Clientes → Nuevo cliente:** nombre, teléfono, correo opcional y notas. Si el teléfono ya existe, el sistema te avisa.
2. **Vehículos → Nuevo vehículo:** elegí el propietario, el formato de patente y los datos del vehículo. Hay opciones para patente extranjera y sin patente.

- La **Ficha** del cliente muestra alta, última visita, visitas, gasto, vehículos y últimos turnos.
- El **Historial** del vehículo muestra los servicios realizados.
- Si se vende, usá **Transferir titular**: conserva el historial y queda registrado.
- **Archivar** saca de la lista sin perder la historia.
- **Anonimizar (Ley 25.326)**, solo el Dueño: pide escribir **ANONIMIZAR** y **no tiene vuelta atrás**. Borra los datos del cliente, la patente y las notas de sus vehículos actuales, los textos de sus turnos, cobros y seguimientos, y las copias en auditoría. Conserva importes, fechas e historial. No toca vehículos que ya son de otra persona, ni copias de seguridad o archivos ya exportados.

## 6. Turnos

*Dueño, Administrador o Recepcionista → **Agenda**.* Podés ver **Día**, **Semana** o **Mes**.

1. Tocá **Nuevo turno / recepción**.
2. **Buscá por patente, teléfono o nombre.** Si escribís una patente exacta, Boxik completa el cliente y el vehículo: verificalos y seguí. Si hay varias coincidencias (por ejemplo, un teléfono compartido), elegí vos la correcta.
3. **Elegí o registrá en el momento**, sin salir de la agenda:
   - Tocá el cliente o uno de sus vehículos.
   - **Registrar otro vehículo**: suma un vehículo al cliente elegido, sin duplicarlo.
   - **Registrar nuevo cliente y vehículo**: si no hay coincidencias. Pide nombre y apellido, teléfono (opcional), patente, marca, modelo, tipo y color (opcional). Admite patente extranjera y vehículos **sin patente**.
4. Elegí servicios, box y fecha. Aparecen los **horarios libres**: tocá uno o escribí la hora.
5. Agregá notas para el equipo y confirmá. El botón dice qué se va a guardar: **Confirmar turno**, **Registrar vehículo y turno**, **Registrar cliente, vehículo y turno** o **Confirmar recepción**.

**Nada se guarda hasta confirmar.** Cliente, vehículo y turno se crean juntos: si el turno no se puede reservar (por ejemplo, el box se ocupó), no queda ningún cliente ni vehículo a medias y el formulario conserva lo que cargaste para corregir. Si cancelás, no se guarda nada.

**Patente ya registrada a nombre de otra persona:** Boxik avisa y no crea un vehículo duplicado. Podés **Usar el titular registrado** o, si se vendió el vehículo y tu rol lo permite, **Transferir titularidad** con un motivo. La transferencia se registra en el momento, aunque después no confirmes el turno.

Registrar clientes o vehículos desde acá exige los mismos permisos que en Clientes y Vehículos: reservar turnos no alcanza.

**Dos turnos no pueden pisarse en el mismo box.** Si alguien lo ocupó un segundo antes, te avisa y elegís otro. 

**Fuera del horario de atención:** el sistema avisa. El Dueño y el Administrador pueden autorizarlo escribiendo el **motivo**; el turno queda marcado **Fuera de horario**. Los demás roles no pueden, salvo que el Dueño les dé el permiso en un rol personalizado.

Tocando un turno podés **Reprogramar**, **Editar servicios y notas**, **Marcar ausente** o **Cancelar turno** (pide motivo). Un turno cancelado o ausente se puede reactivar, con motivo. Todo queda en el **Historial**.

Estados: **Reservado → Recibido → En proceso → Listo → Entregado**, más **Cancelado** y **Ausente**.

## 7. Recepción

- **Con turno:** abrí el turno y tocá **Recibir vehículo**.
- **Sin turno:** en **Nuevo turno / recepción** marcá **Recepción directa sin turno previo**, buscá o registrá el cliente y el vehículo igual que en un turno y tocá **Confirmar recepción**. Entra como Recibido.

## 8. Asignación del trabajo

*Dueño, Administrador o Recepcionista, dentro del turno → **Equipo asignado**.*

Elegí la tarea (**Recibió**, **Trabajó** o **Entregó**), el empleado y tocá **Asignar**. Pueden trabajar varios en el mismo vehículo. Si cambia alguien, quitalo y asigná al otro: lo anterior queda en el historial.

El operador lo ve en **Mis trabajos** si en **Equipo** figura con acceso, es decir, con su ficha vinculada a su cuenta.

## 9. Finalización y entrega

1. El operador toca **Iniciar lavado** y, al terminar, **Marcar listo**. También pueden hacerlo el Dueño y el Administrador desde la agenda. Recepción no tiene esos dos pasos.
2. Avisale al cliente con **Avisar por WhatsApp**.
3. Cobrá y tocá **Entregar vehículo**.

Si hay que retocar algo, **Reabrir trabajo** vuelve a En proceso (pide motivo). Un turno entregado ya no cambia de estado.

## 10. Apertura de caja

*Dueño o Finanzas → **Caja y finanzas → Caja y arqueo**.*

Ingresá el **fondo inicial** y tocá **Abrir caja**. Sin caja abierta no se puede operar en **efectivo**; los medios que no pasan por el cajón (por ejemplo, transferencia) sí se pueden registrar.

En **Medios y categorías** se administran los medios de pago y las categorías de ingresos y egresos.

## 11. Cobros y devoluciones

- **Desde el turno:** **Registrar cobro rápido**, con medio de pago e importe. Sirve para señas, pagos parciales y varios medios. **No se puede cobrar más que el saldo del turno.**
- **Desde la caja:** **Registrar cobro**, asociado a un turno o a una categoría de ingreso (por ejemplo, venta de productos).

*Solo Dueño o Finanzas:*

- **Devolver:** elegí el cobro original. No se puede devolver más de lo cobrado.
- **Anular:** para errores de carga **con la caja todavía abierta**. Pide motivo y el registro queda visible como anulado. Un cobro que ya tiene devoluciones no se anula.

**Si la caja ya cerró**, el arqueo no cambia y no se reabre:

| Qué pasó | Qué usar |
|---|---|
| Se cargó mal, pero no devolvés plata | **Corregir registro**: agrega una corrección con motivo. No mueve efectivo. |
| Le devolvés plata al cliente | **Devolver**, con motivo. En efectivo necesitás una caja abierta, y sale de esa caja. |

Las dos reabren el saldo del turno. También podés **Corregir registro** en egresos y movimientos internos.

**Nada de lo cobrado se borra ni se edita.**

## 12. Egresos y movimientos internos

*Dueño o Finanzas.*

- **Registrar egreso:** gastos del negocio (insumos, servicios). Afectan el resultado.
- **Ingreso / retiro interno:** mover plata del cajón (cambio, retiro a resguardo). **No** cuenta como ingreso ni gasto.

## 13. Cierre de caja

*Dueño o Finanzas → **Cerrar y arquear caja**.*

1. Contá el efectivo y cargalo.
2. El sistema muestra el **efectivo esperado** y la **diferencia**.
3. Si no coincide, revisá antes de confirmar.
4. Tocá **Confirmar cierre**. La diferencia queda registrada.

En **Resultados** ves el día, la semana o el mes, por medio de pago y por categoría de egreso.

## 14. Seguimiento de clientes

*Dueño, Administrador o Recepcionista → **CRM y WhatsApp**.*

El sistema agrupa a los clientes según su última visita (con los plazos de Configuración):

| Grupo | Qué significa (plazos de fábrica) |
|---|---|
| Nuevo | Todavía no tiene visitas |
| Reciente | Vino en los últimos 30 días |
| VIP | Reciente, con 5 visitas o más |
| Por recuperar | Entre 31 y 60 días |
| Inactivo | Entre 61 y 90 días |
| Sin actividad | Más de 90 días |

1. **Abrir seguimiento** en el cliente (solo puede haber uno abierto por cliente).
2. Contactalo y registrá la nota o llamada en **Gestionar**.
3. Poné la fecha del **próximo seguimiento**.
4. Actualizá el estado: Pendiente, Contactado, Respondió o Recuperado.

## 15. WhatsApp

Boxik **arma el mensaje; lo enviás vos**. Elegís la plantilla, revisás el texto, tocás **Abrir en WhatsApp** y enviás desde tu cuenta. No hay envíos automáticos, y Boxik no sabe si lo mandaste: registra que se generó el enlace.

Las plantillas (confirmar, recordar, recibido, listo, agradecer, recuperar) se editan en **Configuración → Plantillas de WhatsApp**. Las palabras entre llaves, como `{customer_name}` o `{vehicle_plate}`, se completan solas: no las traduzcas.

## 16. Indicadores

*Dueño, Administrador, Recepcionista o Finanzas → **Panel**.* Elegí **Día**, **Semana** o **Mes** y la fecha.

Muestra la operación, los vehículos por estado, la productividad por operario y los clientes nuevos y recurrentes, según tus permisos. **Solo Dueño y Finanzas** ven ingresos netos, egresos, resultado neto y estos saldos:

- **Pendiente de cobro:** vehículos ya entregados con saldo, a hoy.
- **Saldo de servicios en curso:** recibidos, en proceso y listos, a hoy.
- **Ingresos potenciales por reservas:** reservas del período elegido, con lo ya cobrado y lo que resta.
- **Reservas pendientes de resolución:** ya pasó su horario y siguen reservadas. No suman a los ingresos potenciales.

En **Caja → Resultados**, **Registros a revisar** lista turnos cobrados de más y anulaciones posteriores a un cierre.

La **productividad** se mide en puntos de complejidad, repartidos entre quienes trabajaron. El detalle está en **Equipo**.

Cada operación sensible queda registrada en la auditoría de la base, con quién la hizo. No tiene pantalla en la app.

## Consola de PRAGMA (SUPERADMIN)

Se entra por `/platform.html`, con usuario propio y **código de seis dígitos** de una app de autenticación (obligatorio; la primera vez se escanea un QR).

- **Nuevo lavadero:** crea la empresa y el espacio, e invita al Dueño.
- **Invitar Owner:** para un espacio existente.
- **Planes y módulos:** crear y editar planes, con módulos y límites, y asignarlos. Desactivar un módulo corta el acceso a sus datos, no los borra.
- **Suspender / Reactivar:** suspender pide motivo y bloquea la operación. El Dueño conserva la posibilidad de exportar sus datos.
- **Métricas agregadas**, **auditoría administrativa** y **retención de auditoría** (plazo de 180 a 3650 días y simulación de la limpieza, que está **inactiva**).

## Preguntas frecuentes

| Pasa esto | Qué hacer |
|---|---|
| "Acceso restringido" | Tu rol no incluye esa función. Pedísela al Dueño. |
| No me deja cobrar en efectivo | La caja está cerrada. La abre el Dueño o Finanzas. |
| El operador no ve trabajos | Asignalo en el turno y verificá que su empleado esté vinculado a su cuenta. |
| "El turno cambió" al guardar | Otra persona lo modificó. Cerrá, volvé a abrirlo y repetí. |
| No aparecen horarios libres | Revisá horarios, feriados y boxes en Configuración. |
| Cobré mal | Dueño o Finanzas lo anulan con motivo; después cargalo de nuevo. |
| Aviso de versión nueva | Terminá lo que estás haciendo y tocá **Actualizar**. |
| Cerré la bienvenida y quiero el recorrido | **Ayuda → Recorrido de bienvenida**. |
| Un paso del recorrido no aparece | Tu rol no tiene ese permiso, o la pantalla no tiene ese dato todavía. |
