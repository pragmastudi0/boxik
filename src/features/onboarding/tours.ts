import type {
  RoleProfile,
  TourContext,
  TourDefinition,
  TourStep,
} from "@/features/onboarding/types";

/**
 * Catálogo único de recorridos de la app operativa.
 * Cada paso se define una sola vez y se reutiliza en el recorrido general y en los de módulo.
 * Para sumar un paso: marcá el elemento con `data-tour="<id>"` y agregalo acá.
 */

const can = (ctx: TourContext, code: string) => ctx.permissions.has(code);

const PROFILE_LABEL: Record<RoleProfile, string> = {
  owner: "Dueño",
  admin: "Administrador",
  receptionist: "Recepción",
  operator: "Operador",
  finance: "Finanzas",
  custom: "tu rol",
};

const S = {
  intro: {
    id: "intro",
    title: (ctx) =>
      ctx.roleProfile === "custom"
        ? "Tu recorrido por Boxik"
        : `Tu recorrido como ${PROFILE_LABEL[ctx.roleProfile]}`,
    body: (ctx) =>
      ctx.roleProfile === "operator"
        ? "En pocos pasos vas a ver cómo encontrar tus trabajos y avanzarlos desde el celular."
        : "Te mostramos dónde está cada herramienta que usás en tu lavadero. Salí cuando quieras: lo retomás desde Ayuda.",
  },
  nav: {
    id: "nav",
    target: "shell-nav",
    mobileTarget: "shell-mobile-menu",
    title: "Tu menú",
    body: (ctx) =>
      ctx.isMobile
        ? "Desde este botón abrís todos los módulos de tu rol. Los más usados también están en la barra de abajo."
        : "Acá están los módulos de tu rol. Si algo no aparece, tu usuario no tiene ese permiso: pedíselo al Dueño.",
  },
  dashboardPeriod: {
    id: "dashboard-period",
    route: "",
    target: "dashboard-period",
    anyPermission: ["dashboard.read"],
    title: "Elegí el período",
    body: "Día, semana o mes, y la fecha. Todo se calcula con la zona horaria del lavadero.",
  },
  dashboardOps: {
    id: "dashboard-ops",
    route: "",
    target: "dashboard-ops-kpis",
    anyPermission: ["dashboard.read"],
    title: "Cómo viene el día",
    body: "Turnos programados y vehículos en cada estado: pendientes de recibir, recibidos, en proceso, listos y entregados.",
  },
  dashboardFinance: {
    id: "dashboard-finance",
    route: "",
    target: "dashboard-finance",
    anyPermission: ["dashboard.finance"],
    title: "Lo cobrado",
    body: "Ingresos netos es plata efectivamente cobrada en el período, descontadas las devoluciones. El resultado neto le resta los egresos.",
  },
  dashboardBalances: {
    id: "dashboard-balances",
    route: "",
    target: "dashboard-balances",
    anyPermission: ["dashboard.finance"],
    title: "Lo que falta cobrar",
    body: "No es plata cobrada: son saldos a hoy y reservas futuras.",
    actions: [
      "Pendiente de cobro: vehículos entregados con saldo.",
      "Saldo en curso: recibidos, en proceso y listos.",
      "Reservas: lo que podrían sumar los turnos del período.",
    ],
  },
  dashboardStatus: {
    id: "dashboard-status",
    route: "",
    target: "dashboard-status-chart",
    anyPermission: ["dashboard.read"],
    title: "Vehículos por estado",
    body: "Un vistazo a la operación del período. Desde Ver agenda vas al detalle de cada turno.",
  },
  dashboardProductivity: {
    id: "dashboard-productivity",
    route: "",
    target: "dashboard-productivity",
    anyPermission: ["dashboard.read"],
    title: "Productividad del equipo",
    body: "Puntos de complejidad de los servicios, repartidos entre quienes trabajaron cada vehículo.",
  },
  agendaViews: {
    id: "agenda-views",
    route: "agenda",
    target: "agenda-views",
    anyPermission: ["agenda.read"],
    title: "Organizá tus turnos",
    body: "Cambiá entre día, semana o mes y movete con las flechas o el calendario. Hoy te trae de vuelta a la fecha actual.",
  },
  agendaBoard: {
    id: "agenda-board",
    route: "agenda",
    target: "agenda-board",
    anyPermission: ["agenda.read"],
    title: "Cada box, su columna",
    body: "En la vista Día ves un box por columna, con horario, cliente, patente y estado. Tocá un turno para abrir su detalle.",
    actions: (ctx) =>
      [
        can(ctx, "appointments.receive") && "Recibir el vehículo.",
        can(ctx, "assignments.manage") && "Asignar quién lo trabaja.",
        can(ctx, "appointments.work") && "Iniciarlo y marcarlo listo.",
        can(ctx, "payments.create") && "Registrar un cobro.",
        can(ctx, "appointments.deliver") && "Entregarlo.",
        can(ctx, "appointments.update") && "Reprogramarlo o editarlo.",
        can(ctx, "appointments.cancel") && "Cancelarlo con motivo.",
        can(ctx, "whatsapp.use") && "Avisar por WhatsApp.",
      ].filter((a): a is string => Boolean(a)),
  },
  agendaNew: {
    id: "agenda-new",
    route: "agenda",
    target: "agenda-new",
    anyPermission: ["appointments.create"],
    title: "Nuevo turno o recepción",
    body: "Reservá un turno o recibí un vehículo que llegó sin turno. Buscás el cliente por patente, teléfono o nombre y, si es nuevo, lo registrás en el mismo formulario.",
  },
  customersSearch: {
    id: "customers-search",
    route: "clientes",
    target: "customers-search",
    anyPermission: ["customers.read"],
    title: "Buscá clientes",
    body: "Por nombre, teléfono o correo. La búsqueda recorre toda la base, no solo lo que ves en pantalla.",
  },
  customersNew: {
    id: "customers-new",
    route: "clientes",
    target: "customers-new",
    anyPermission: ["customers.write"],
    title: "Registrá un cliente",
    body: "Nombre, teléfono, correo opcional y notas. Si el teléfono ya existe, Boxik te avisa.",
  },
  customersList: {
    id: "customers-list",
    route: "clientes",
    target: "customers-list",
    anyPermission: ["customers.read"],
    title: "La ficha del cliente",
    body: "Desde cada cliente ves su alta, última visita, cantidad de visitas, vehículos y últimos turnos.",
  },
  vehiclesSearch: {
    id: "vehicles-search",
    route: "vehiculos",
    target: "vehicles-search",
    anyPermission: ["vehicles.read"],
    title: "Buscá por patente",
    body: "Escribila con o sin espacios: Boxik la normaliza. También podés buscar por marca, modelo o titular.",
  },
  vehiclesNew: {
    id: "vehicles-new",
    route: "vehiculos",
    target: "vehicles-new",
    anyPermission: ["vehicles.write"],
    title: "Registrá un vehículo",
    body: "Elegí el titular, el formato de patente y los datos. Hay opción para patente extranjera o sin patente.",
  },
  vehiclesList: {
    id: "vehicles-list",
    route: "vehiculos",
    target: "vehicles-list",
    anyPermission: ["vehicles.read"],
    title: "Historial del vehículo",
    body: "Cada vehículo guarda los servicios realizados. Si se vende, transferí el titular sin perder la historia.",
  },
  servicesList: {
    id: "services-list",
    route: "servicios",
    target: "services-list",
    anyPermission: ["services.read"],
    title: "Tu catálogo",
    body: "Precio, duración estimada y puntos de complejidad de cada servicio. Lo que ya no ofrecés se desactiva, no se borra.",
  },
  servicesNew: {
    id: "services-new",
    route: "servicios",
    target: "services-new",
    anyPermission: ["services.manage"],
    title: "Configurá tus servicios",
    body: "Cargá nombre, precio y duración. Cambiar un precio no modifica los turnos ya cargados.",
  },
  servicesCategories: {
    id: "services-categories",
    route: "servicios",
    target: "services-categories",
    anyPermission: ["services.manage"],
    title: "Categorías",
    body: "Agrupá el catálogo, por ejemplo en Lavados y Detailing.",
  },
  jobsList: {
    id: "jobs-list",
    route: "trabajos",
    target: "jobs-list",
    anyPermission: ["jobs.read_assigned"],
    title: "Tus trabajos asignados",
    body: "Cada tarjeta es un vehículo: patente, modelo, box, horario y los servicios a realizar, con sus minutos.",
    actions: [
      "Fijate la patente para identificar el vehículo.",
      "Leé las indicaciones y los cuidados antes de empezar.",
    ],
  },
  jobsWork: {
    id: "jobs-work",
    route: "trabajos",
    anyPermission: ["appointments.work"],
    when: (ctx) => can(ctx, "jobs.read_assigned"),
    title: "Avanzá el trabajo",
    body: "Tocá Iniciar lavado cuando empezás y Marcar listo cuando terminás. Recepción avisa al cliente y entrega el vehículo.",
  },
  jobsCompleted: {
    id: "jobs-completed",
    route: "trabajos",
    target: "jobs-completed-toggle",
    anyPermission: ["jobs.read_assigned"],
    title: "Lo que ya terminaste",
    body: "Activalo para ver también los vehículos entregados o finalizados.",
  },
  financeCash: {
    id: "finance-cash",
    route: "caja",
    target: "finance-cash",
    anyPermission: ["cash.read"],
    title: "Tu caja",
    body: (ctx) =>
      can(ctx, "cash.operate")
        ? "Abrí la caja con el fondo inicial. Sin caja abierta no se opera en efectivo. Al cierre, contás el efectivo y Boxik muestra la diferencia."
        : "Acá ves si la caja está abierta y el efectivo esperado. La abren y la cierran el Dueño o Finanzas.",
  },
  financeActions: {
    id: "finance-actions",
    route: "caja",
    target: "finance-actions",
    anyPermission: ["payments.create", "expenses.manage", "refunds.create"],
    title: "Cobros y egresos",
    body: "Nada de lo cobrado se borra ni se edita: los errores se anulan o se corrigen con motivo.",
    actions: (ctx) =>
      [
        can(ctx, "payments.create") &&
          "Registrar cobro: de un turno o por otro ingreso. Nunca más que el saldo.",
        can(ctx, "refunds.create") &&
          "Devolución: sobre un cobro original, hasta lo cobrado.",
        can(ctx, "expenses.manage") &&
          "Registrar egreso: insumos y gastos del negocio.",
      ].filter((a): a is string => Boolean(a)),
  },
  financeTabs: {
    id: "finance-tabs",
    route: "caja",
    target: "finance-tabs",
    anyPermission: ["cash.read", "payments.create", "finance.reports"],
    title: "Movimientos y resultados",
    body: "Consultá cobros, devoluciones y egresos registrados. Con permiso de reportes ves los resultados por medio de pago.",
  },
  financeCorrections: {
    id: "finance-corrections",
    route: "caja",
    anyPermission: ["payments.void", "refunds.create"],
    title: "Anular o corregir",
    body: "Con la caja abierta, un error de carga se anula con motivo. Si la caja ya cerró, no se reabre: usá Corregir registro o Devolución.",
  },
  financeBalances: {
    id: "finance-balances",
    route: "caja",
    anyPermission: ["payments.create"],
    title: "Saldos del turno",
    body: "Cada turno tiene un saldo: total menos lo cobrado. Podés cobrar en partes y con varios medios, pero nunca de más.",
  },
  crmLoyalty: {
    id: "crm-loyalty",
    route: "crm",
    target: "crm-loyalty",
    anyPermission: ["crm.read"],
    title: "Clientes que vuelven",
    body: "Nuevos, recurrentes y recuperados de los últimos 90 días, con la tasa de retorno.",
  },
  crmSegments: {
    id: "crm-segments",
    route: "crm",
    target: "crm-segments",
    anyPermission: ["crm.read"],
    title: "Quién dejó de venir",
    body: "Por recuperar, Inactivos y Sin actividad agrupan a quienes no vuelven hace tiempo. Los plazos se ajustan en Configuración.",
  },
  crmList: {
    id: "crm-list",
    route: "crm",
    target: "crm-list",
    anyPermission: ["crm.read"],
    title: "Seguimientos",
    body: "Abrí un seguimiento, registrá cada contacto y poné la fecha del próximo.",
    actions: (ctx) =>
      [
        can(ctx, "crm.manage") && "Abrir y gestionar seguimientos.",
        can(ctx, "whatsapp.use") &&
          "Preparar un mensaje y abrirlo en WhatsApp.",
      ].filter((a): a is string => Boolean(a)),
  },
  crmWhatsapp: {
    id: "crm-whatsapp",
    route: "crm",
    anyPermission: ["whatsapp.use"],
    title: "WhatsApp, enviado por vos",
    body: "Boxik arma el mensaje con la plantilla; vos lo revisás, tocás Abrir en WhatsApp y lo enviás desde tu cuenta. No hay envíos automáticos.",
  },
  membersInvite: {
    id: "members-invite",
    route: "equipo",
    target: "members-invite",
    anyPermission: ["members.invite"],
    title: "Invitá a tu equipo",
    body: "Cada persona entra con su correo y el rol que le asignes, que también es su puesto. Nadie puede dar permisos que no tiene.",
  },
  employeesNew: {
    id: "employees-new",
    route: "equipo",
    target: "employees-new",
    anyPermission: ["employees.manage"],
    title: "Tu personal",
    body: "Cargá a quienes trabajan con su puesto, tengan o no usuario. Después tocá Dar acceso para que vean sus trabajos.",
  },
  settingsBusiness: {
    id: "settings-business",
    route: "configuracion",
    target: "settings-business",
    anyPermission: ["workspace.settings.manage"],
    title: "Configurá tu lavadero",
    body: "Nombre, contacto, dirección, color y zona horaria. La zona horaria define qué es hoy en la agenda y la caja.",
  },
  settingsAvailability: {
    id: "settings-availability",
    route: "configuracion",
    target: "settings-availability",
    anyPermission: ["availability.manage"],
    title: "Boxes y horarios",
    body: "Creá tus boxes de trabajo y cargá los horarios de cada día y los feriados. La agenda usa esto para mostrar horarios libres.",
  },
  settingsTemplates: {
    id: "settings-templates",
    route: "configuracion",
    target: "settings-templates",
    anyPermission: ["whatsapp.templates.manage"],
    title: "Plantillas de WhatsApp",
    body: "Editá los mensajes de confirmación, recordatorio y aviso de listo. Las palabras entre llaves se completan solas.",
  },
  help: {
    id: "help",
    target: "shell-help",
    title: "La ayuda, siempre a mano",
    body: "Desde acá abrís la guía de la pantalla en la que estás, retomás recorridos y consultás el manual.",
  },
} satisfies Record<string, TourStep>;

type StepKey = keyof typeof S;

const GENERAL_ORDER: Record<RoleProfile, StepKey[]> = {
  owner: [
    "intro",
    "nav",
    "dashboardOps",
    "dashboardFinance",
    "agendaNew",
    "customersSearch",
    "servicesNew",
    "financeCash",
    "crmSegments",
    "membersInvite",
    "settingsBusiness",
    "help",
  ],
  admin: [
    "intro",
    "nav",
    "agendaNew",
    "agendaBoard",
    "servicesNew",
    "customersSearch",
    "employeesNew",
    "membersInvite",
    "settingsBusiness",
    "help",
  ],
  receptionist: [
    "intro",
    "agendaViews",
    "agendaNew",
    "agendaBoard",
    "customersSearch",
    "vehiclesSearch",
    "crmList",
    "help",
  ],
  operator: ["intro", "jobsList", "jobsWork", "help"],
  finance: [
    "intro",
    "financeCash",
    "financeActions",
    "financeTabs",
    "dashboardFinance",
    "help",
  ],
  custom: [
    "intro",
    "nav",
    "dashboardOps",
    "agendaNew",
    "agendaBoard",
    "jobsList",
    "jobsWork",
    "customersSearch",
    "vehiclesSearch",
    "servicesList",
    "financeCash",
    "financeActions",
    "crmSegments",
    "membersInvite",
    "settingsBusiness",
    "help",
  ],
};

export const GENERAL_TOUR_ID = "general";
export const GENERAL_TOUR_VERSION = 2;

export function getGeneralTour(profile: RoleProfile): TourDefinition {
  return {
    id: GENERAL_TOUR_ID,
    version: GENERAL_TOUR_VERSION,
    title: "Recorrido de bienvenida",
    summary: "Lo esencial de Boxik para tu rol, en pocos pasos.",
    steps: GENERAL_ORDER[profile].map((k) => S[k]),
  };
}

const STATUS_FLOW = "Reservado → Recibido → En proceso → Listo → Entregado";

export const MODULE_TOURS: TourDefinition[] = [
  {
    id: "module.dashboard",
    version: 1,
    title: "Panel e indicadores",
    summary: "Qué representa cada indicador y cómo leerlo.",
    route: "",
    anyPermission: ["dashboard.read"],
    steps: [
      S.dashboardPeriod,
      S.dashboardOps,
      S.dashboardFinance,
      S.dashboardBalances,
      S.dashboardStatus,
      S.dashboardProductivity,
    ],
  },
  {
    id: "module.agenda",
    version: 2,
    title: "Agenda y turnos",
    summary:
      "Navegá fechas, consultá disponibilidad y creá un turno paso a paso.",
    route: "agenda",
    anyPermission: ["agenda.read"],
    steps: [
      S.agendaViews,
      S.agendaBoard,
      {
        ...S.agendaNew,
        body: "Tocá el botón para abrir el formulario real y seguimos ahí. No se guarda nada hasta que confirmes.",
        interactive: true,
        advanceOn: "appointment-customer",
      },
      {
        id: "appointment-walkin",
        route: "agenda",
        target: "appointment-walkin",
        anyPermission: ["appointments.receive"],
        title: "¿Llegó sin turno?",
        body: "Marcá recepción directa y el vehículo entra como Recibido, con la hora actual.",
      },
      {
        id: "appointment-search",
        route: "agenda",
        target: "appointment-search",
        anyPermission: ["appointments.create"],
        fallback: "center",
        title: "1. Buscá por patente, teléfono o nombre",
        body: "Con la patente exacta, Boxik completa el cliente y el vehículo. Si hay varias coincidencias, elegís vos cuál corresponde.",
      },
      {
        id: "appointment-customer",
        route: "agenda",
        target: "appointment-customer",
        anyPermission: ["appointments.create"],
        fallback: "center",
        title: "2. Elegí o registrá en el momento",
        body: "Tocá el cliente o su vehículo. Si no existe, usá Registrar nuevo cliente y vehículo, o Registrar otro vehículo para un cliente que ya tenés: no hace falta salir de la agenda.",
        actions: (ctx) =>
          [
            can(ctx, "customers.write") &&
              "Registrar un cliente nuevo con su vehículo.",
            can(ctx, "vehicles.write") &&
              "Sumar otro vehículo a un cliente existente.",
            "Usar el titular registrado si la patente ya existe.",
          ].filter((a): a is string => Boolean(a)),
      },
      {
        id: "appointment-services",
        route: "agenda",
        target: "appointment-services",
        anyPermission: ["appointments.create"],
        fallback: "center",
        title: "3. Servicios",
        body: "Marcá uno o varios. Boxik suma la duración y el precio, que queda congelado en el turno.",
      },
      {
        id: "appointment-schedule",
        route: "agenda",
        target: "appointment-schedule",
        anyPermission: ["appointments.create"],
        fallback: "center",
        title: "4. Box, fecha y hora",
        body: "Elegí el box y la fecha. Dos turnos no pueden pisarse en el mismo box.",
      },
      {
        id: "appointment-availability",
        route: "agenda",
        target: "appointment-availability",
        anyPermission: ["appointments.create"],
        title: "Horarios libres",
        body: "Tocá un horario disponible o escribí la hora. Fuera del horario de atención, Boxik te avisa.",
      },
      {
        id: "appointment-submit",
        route: "agenda",
        target: "appointment-submit",
        anyPermission: ["appointments.create"],
        fallback: "center",
        title: "5. Confirmá el turno o la recepción",
        body: "Todo se guarda recién al confirmar: si registraste cliente o vehículo, se crean junto con el turno, en una sola operación. Si cancelás, no queda nada guardado.",
      },
      {
        id: "agenda-detail",
        route: "agenda",
        target: "agenda-board",
        anyPermission: ["appointments.update", "appointments.cancel"],
        title: "Reprogramar o cancelar",
        body: "Abrí el turno y usá Reprogramar, o Cancelar turno con su motivo. Todo queda en el historial.",
      },
    ],
  },
  {
    id: "module.customers",
    version: 1,
    title: "Clientes y vehículos",
    summary: "Buscá, registrá y consultá el historial.",
    route: "clientes",
    anyPermission: ["customers.read", "vehicles.read"],
    steps: [
      S.customersSearch,
      S.customersNew,
      S.customersList,
      S.vehiclesSearch,
      S.vehiclesNew,
      S.vehiclesList,
    ],
  },
  {
    id: "module.services",
    version: 1,
    title: "Servicios y precios",
    summary: "Creá servicios, definí precio y duración, y mantené el catálogo.",
    route: "servicios",
    anyPermission: ["services.read"],
    steps: [
      S.servicesList,
      {
        ...S.servicesNew,
        body: "Tocá el botón para abrir el formulario y te mostramos cada campo. No se guarda nada hasta que confirmes.",
        interactive: true,
        advanceOn: "service-price",
      },
      {
        id: "service-price",
        route: "servicios",
        target: "service-price",
        anyPermission: ["services.manage"],
        fallback: "center",
        title: "Precio y duración",
        body: "El precio en pesos y los minutos estimados. La duración arma los horarios libres de la agenda.",
      },
      {
        id: "service-complexity",
        route: "servicios",
        target: "service-complexity",
        anyPermission: ["services.manage"],
        title: "Complejidad",
        body: "Los puntos que suma el servicio en la productividad: un pulido vale más que un lavado.",
      },
      S.servicesCategories,
    ],
  },
  {
    id: "module.jobs",
    version: 1,
    title: "Trabajos",
    summary:
      "El circuito de cada vehículo, quién hace cada paso y cómo se asigna.",
    route: "trabajos",
    anyPermission: ["agenda.read", "jobs.read_assigned"],
    steps: [
      {
        id: "jobs-flow",
        title: "El circuito de cada vehículo",
        body: `${STATUS_FLOW}. También puede quedar Cancelado o Ausente.`,
        actions: [
          "Recibir y entregar: Recepción, Administración o Dueño.",
          "Iniciar y marcar listo: el Operador, o Administración y Dueño desde la agenda.",
          "Asignar el trabajo: Recepción, Administración o Dueño.",
        ],
      },
      S.jobsList,
      S.jobsWork,
      {
        id: "jobs-assign",
        route: "agenda",
        target: "agenda-board",
        anyPermission: ["assignments.manage"],
        title: "Asigná el trabajo",
        body: "Abrí el turno, en Equipo asignado elegí la tarea y el empleado, y tocá Asignar. Pueden trabajar varios en el mismo vehículo.",
      },
      {
        id: "jobs-link",
        anyPermission: ["employees.manage"],
        title: "Para que el operador lo vea",
        body: "En Equipo, dale acceso a cada persona o vinculala con su cuenta. Así el vehículo le aparece en Mis trabajos.",
      },
    ],
  },
  {
    id: "module.finance",
    version: 1,
    title: "Caja y finanzas",
    summary: "Abrí y cerrá caja, registrá cobros y egresos, y corregí errores.",
    route: "caja",
    anyPermission: ["cash.read", "payments.create", "finance.reports"],
    steps: [
      S.financeCash,
      S.financeActions,
      S.financeBalances,
      S.financeTabs,
      S.financeCorrections,
    ],
  },
  {
    id: "module.crm",
    version: 1,
    title: "CRM y WhatsApp",
    summary:
      "Detectá quién dejó de venir, registrá seguimientos y prepará mensajes.",
    route: "crm",
    anyPermission: ["crm.read"],
    steps: [S.crmLoyalty, S.crmSegments, S.crmList, S.crmWhatsapp],
  },
  {
    id: "module.team",
    version: 2,
    title: "Equipo",
    summary: "Cargá a tu personal con su puesto y dale acceso con ese rol.",
    route: "equipo",
    anyPermission: ["members.read", "employees.read"],
    steps: [S.employeesNew, S.membersInvite],
  },
  {
    id: "module.settings",
    version: 1,
    title: "Configuración del lavadero",
    summary: "Datos del negocio, boxes, horarios y plantillas.",
    route: "configuracion",
    anyPermission: ["workspace.settings.manage"],
    steps: [S.settingsBusiness, S.settingsAvailability, S.settingsTemplates],
  },
];

/** Guía contextual: el recorrido del módulo de la pantalla actual. */
export function moduleTourForPath(
  relativePath: string,
): TourDefinition | undefined {
  const first = relativePath.split("/")[0] ?? "";
  const alias: Record<string, string> = {
    vehiculos: "clientes",
    personal: "equipo",
  };
  const route = alias[first] ?? first;
  return MODULE_TOURS.find((t) => t.route === route);
}

export function findWorkspaceTour(
  id: string,
  profile: RoleProfile,
): TourDefinition | undefined {
  return id === GENERAL_TOUR_ID
    ? getGeneralTour(profile)
    : MODULE_TOURS.find((t) => t.id === id);
}
