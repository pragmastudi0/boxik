import type { TourDefinition } from "@/features/onboarding/types";

/** Recorrido de la consola SUPERADMIN: separado de los recorridos operativos de los lavaderos. */
export const PLATFORM_TOUR: TourDefinition = {
  id: "platform.console",
  version: 1,
  title: "Consola de plataforma",
  summary: "Organizaciones, lavaderos, planes, estados y métricas de PRAGMA.",
  steps: [
    {
      id: "platform-intro",
      title: "Tu consola de PRAGMA",
      body: "Desde acá administrás la plataforma. Por diseño, solo ves agregados: nunca clientes, turnos ni caja de los lavaderos.",
    },
    {
      id: "platform-metrics",
      target: "platform-metrics",
      title: "Métricas agregadas",
      body: "Organizaciones, espacios activos y suspendidos, miembros activos y turnos de los últimos 30 días, sumados de toda la plataforma.",
    },
    {
      id: "platform-workspaces",
      target: "platform-workspaces",
      title: "Empresas y lavaderos",
      body: "Cada fila es un espacio, con su organización, estado y cantidad de miembros.",
      actions: [
        "Invitar al Owner de un espacio existente.",
        "Suspender con motivo: bloquea la operación, el Dueño conserva la exportación.",
        "Reactivar un espacio suspendido.",
      ],
    },
    {
      id: "platform-new-workspace",
      target: "platform-new-workspace",
      title: "Alta de un lavadero",
      body: "Crea la empresa y su espacio, y opcionalmente invita al Dueño por correo.",
    },
    {
      id: "platform-plans",
      target: "platform-plans",
      title: "Planes y módulos",
      body: "Creá y editá planes con sus módulos y límites, y asignalos a cada organización. Desactivar un módulo corta el acceso a sus datos, no los borra.",
    },
    {
      id: "platform-retention",
      target: "platform-retention",
      title: "Retención de auditoría",
      body: "Plazo de conservación de la auditoría operativa, entre 180 y 3650 días. La limpieza automática está inactiva: podés simularla.",
    },
    {
      id: "platform-audit",
      target: "platform-audit",
      title: "Auditoría administrativa",
      body: "Quién hizo cada operación de plataforma y cuándo.",
    },
  ],
};
