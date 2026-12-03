import type { SVGProps } from "react";

export type BoxikIconName =
  | "agenda"
  | "turno"
  | "vehiculo"
  | "cliente"
  | "equipo"
  | "trabajos"
  | "servicios"
  | "caja"
  | "ingreso"
  | "egreso"
  | "fidelizacion"
  | "mensaje"
  | "reportes"
  | "empresa"
  | "ajustes"
  | "buscar"
  | "mas"
  | "listo"
  | "alerta"
  | "box"
  | "sol"
  | "luna"
  | "cerrar"
  | "chevron-left"
  | "chevron-right"
  | "salir"
  | "wifi-off"
  | "ayuda";

interface IconProps {
  name: BoxikIconName;
  size?: number;
  className?: string;
}

export function BoxikIcon({ name, size = 20, className = "" }: IconProps) {
  const common: SVGProps<SVGSVGElement> = {
    width: size,
    height: size,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 2,
    strokeLinecap: "round",
    strokeLinejoin: "round",
    className: `shrink-0 ${className}`,
    "aria-hidden": true,
  };

  switch (name) {
    case "agenda":
      return (
        <svg {...common}>
          <rect x="3" y="5" width="18" height="16" rx="3" />
          <path d="M3 10h18M8 3v4M16 3v4" />
        </svg>
      );
    case "turno":
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="9" />
          <path d="M12 7v5l3 2" />
        </svg>
      );
    case "vehiculo":
      return (
        <svg {...common}>
          <path d="M5 11l1.6-4.2A2 2 0 0 1 8.5 5.5h7a2 2 0 0 1 1.9 1.3L19 11" />
          <rect x="3" y="11" width="18" height="7" rx="2" />
          <path d="M6.5 18v1.5M17.5 18v1.5M7 14.5h.01M17 14.5h.01" />
        </svg>
      );
    case "cliente":
      return (
        <svg {...common}>
          <circle cx="12" cy="8" r="4" />
          <path d="M4 20c0-3.5 3.6-6 8-6s8 2.5 8 6" />
        </svg>
      );
    case "equipo":
      return (
        <svg {...common}>
          <circle cx="9" cy="8" r="3.5" />
          <path d="M2.5 20c0-3.2 2.9-5.5 6.5-5.5s6.5 2.3 6.5 5.5M16 4.8a3.5 3.5 0 0 1 0 6.4M18 14.8c2.1.7 3.5 2.6 3.5 5.2" />
        </svg>
      );
    case "trabajos":
      return (
        <svg {...common}>
          <path d="M10 6h11M10 12h11M10 18h11M3.5 6l1 1 2-2M3.5 12l1 1 2-2M3.5 18l1 1 2-2" />
        </svg>
      );
    case "servicios":
      return (
        <svg {...common}>
          <path d="M3 11.2V5a2 2 0 0 1 2-2h6.2a2 2 0 0 1 1.4.6l8 8a2 2 0 0 1 0 2.8l-6.2 6.2a2 2 0 0 1-2.8 0l-8-8a2 2 0 0 1-.6-1.4z" />
          <path d="M7.5 7.5h.01" />
        </svg>
      );
    case "caja":
      return (
        <svg {...common}>
          <rect x="3" y="6" width="18" height="13" rx="2" />
          <circle cx="12" cy="12.5" r="2.5" />
          <path d="M6.5 9.5h.01M17.5 15.5h.01" />
        </svg>
      );
    case "ingreso":
      return (
        <svg {...common}>
          <path d="M12 4v10M8 10l4 4 4-4M4 19h16" />
        </svg>
      );
    case "egreso":
      return (
        <svg {...common}>
          <path d="M12 14V4M8 8l4-4 4 4M4 19h16" />
        </svg>
      );
    case "fidelizacion":
      return (
        <svg {...common}>
          <path d="M20 12a8 8 0 1 1-2.9-6.2M20 4v4h-4" />
          <path d="M12 15.5s-3-1.8-3-3.9a1.7 1.7 0 0 1 3-1 1.7 1.7 0 0 1 3 1c0 2.1-3 3.9-3 3.9z" />
        </svg>
      );
    case "mensaje":
      return (
        <svg {...common}>
          <path d="M5 5h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-9l-5 4V7a2 2 0 0 1 2-2z" />
        </svg>
      );
    case "reportes":
      return (
        <svg {...common}>
          <path d="M5 20v-8M11 20V5M17 20v-5M3 20h18" />
        </svg>
      );
    case "empresa":
      return (
        <svg {...common}>
          <rect x="4" y="3" width="12" height="18" rx="1.5" />
          <path d="M16 9h3a1 1 0 0 1 1 1v11M8 7h4M8 11h4M8 15h4M3 21h18" />
        </svg>
      );
    case "ajustes":
      return (
        <svg {...common}>
          <path d="M4 7h10M18 7h2M4 17h2M10 17h10" />
          <circle cx="16" cy="7" r="2" />
          <circle cx="8" cy="17" r="2" />
        </svg>
      );
    case "buscar":
      return (
        <svg {...common}>
          <circle cx="11" cy="11" r="7" />
          <path d="M20 20l-4-4" />
        </svg>
      );
    case "mas":
      return (
        <svg {...common}>
          <path d="M12 5v14M5 12h14" />
        </svg>
      );
    case "listo":
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="9" />
          <path d="M8 12.5l2.5 2.5L16 9.5" />
        </svg>
      );
    case "alerta":
      return (
        <svg {...common}>
          <path d="M10.3 4.9L3.3 17a2 2 0 0 0 1.7 3h14a2 2 0 0 0 1.7-3l-7-12.1a2 2 0 0 0-3.4 0z" />
          <path d="M12 10v4M12 17h.01" />
        </svg>
      );
    case "ayuda":
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="9" />
          <path d="M9.6 9.3a2.5 2.5 0 0 1 4.85.85c0 1.65-2.45 2.2-2.45 3.6M12 17h.01" />
        </svg>
      );
    case "box":
      return (
        <svg {...common}>
          <path d="M3 20V9.2a1 1 0 0 1 .5-.9l8-4.3a1 1 0 0 1 1 0l8 4.3a1 1 0 0 1 .5.9V20" />
          <path d="M7 20v-7h10v7M7 16.5h10" />
        </svg>
      );
    case "sol":
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="4" />
          <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41" />
        </svg>
      );
    case "luna":
      return (
        <svg {...common}>
          <path d="M20.35 14.35A8.5 8.5 0 0 1 9.65 3.65a8.5 8.5 0 1 0 10.7 10.7z" />
        </svg>
      );
    case "cerrar":
      return (
        <svg {...common}>
          <path d="M18 6L6 18M6 6l12 12" />
        </svg>
      );
    case "chevron-left":
      return (
        <svg {...common}>
          <path d="M15 18l-6-6 6-6" />
        </svg>
      );
    case "chevron-right":
      return (
        <svg {...common}>
          <path d="M9 18l6-6-6-6" />
        </svg>
      );
    case "salir":
      return (
        <svg {...common}>
          <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9" />
        </svg>
      );
    case "wifi-off":
      return (
        <svg {...common}>
          <path d="M2 2l20 20M8.5 16.5a5 5 0 0 1 7 0M5 12.859a10 10 0 0 1 5.17-2.69M19 12.859a10 10 0 0 0-2.007-1.523M2 8.82a15 15 0 0 1 4.177-2.643M22 8.82a15 15 0 0 0-11.288-3.764M12 20h.01" />
        </svg>
      );
  }
}

export function BoxikIsotipo({
  size = 24,
  variant = "negativo",
  className = "",
}: {
  size?: number;
  variant?: "negativo" | "color";
  className?: string;
}) {
  const bFill = variant === "negativo" ? "#F5F6F6" : "#101418";
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 100 100"
      width={size}
      height={size}
      role="img"
      aria-label="Boxik"
      className={className}
    >
      <path
        fillRule="evenodd"
        d="M6 4h24v20h44a20 20 0 0 1 20 20v32a20 20 0 0 1-20 20H26A20 20 0 0 1 6 76Z M30 46h40v28H30Z"
        fill={bFill}
      />
      <path
        d="M43 53h14a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3H43a3 3 0 0 1-3-3v-8a3 3 0 0 1 3-3Z"
        fill="#FF5A1F"
      />
    </svg>
  );
}

export function BoxikLogoHorizontal({
  height = 28,
  variant = "negativo",
  className = "",
}: {
  height?: number;
  variant?: "negativo" | "color";
  className?: string;
}) {
  const fill = variant === "negativo" ? "#F5F6F6" : "#101418";
  const width = Math.round((height * 409.2) / 100);
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 409.2 100"
      width={width}
      height={height}
      role="img"
      aria-label="boxik"
      className={className}
    >
      <path
        fillRule="evenodd"
        d="M6 4h24v20h44a20 20 0 0 1 20 20v32a20 20 0 0 1-20 20H26A20 20 0 0 1 6 76Z M30 46h40v28H30Z"
        fill={fill}
      />
      <path
        d="M43 53h14a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3H43a3 3 0 0 1-3-3v-8a3 3 0 0 1 3-3Z"
        fill="#FF5A1F"
      />
      <path
        transform="translate(126 96)"
        d="M38.88 1.22Q33.09 1.22 28.27 -0.91Q23.44 -3.04 20.24 -7.78H19.47L18.31 0H6.82V-73.6H20.91V-47.18H21.59Q23.51 -49.7 26.24 -51.4Q28.97 -53.1 32.37 -53.94Q35.77 -54.78 39.61 -54.78Q46.6 -54.78 51.92 -51.78Q57.24 -48.78 60.25 -42.59Q63.27 -36.41 63.27 -26.81Q63.27 -17.25 60.25 -11.02Q57.24 -4.79 51.79 -1.78Q46.34 1.22 38.88 1.22ZM34.85 -10.45Q39.6 -10.45 42.71 -12.19Q45.83 -13.93 47.34 -17.37Q48.84 -20.81 48.84 -25.88V-27.59Q48.84 -32.7 47.34 -36.14Q45.83 -39.58 42.76 -41.35Q39.69 -43.11 34.93 -43.11Q31.47 -43.11 28.84 -42.04Q26.2 -40.96 24.42 -38.95Q22.64 -36.93 21.75 -33.98Q20.85 -31.03 20.85 -27.28V-26.1Q20.85 -21.13 22.43 -17.64Q24.01 -14.15 27.14 -12.3Q30.28 -10.45 34.85 -10.45ZM99.99 1.22Q90.44 1.22 83.73 -1.86Q77.02 -4.93 73.52 -11.16Q70.01 -17.39 70.01 -26.8Q70.01 -36.31 73.52 -42.5Q77.02 -48.68 83.73 -51.73Q90.44 -54.78 99.99 -54.78Q109.58 -54.78 116.27 -51.73Q122.96 -48.68 126.47 -42.5Q129.97 -36.31 129.97 -26.8Q129.97 -17.39 126.47 -11.16Q122.96 -4.93 116.27 -1.86Q109.58 1.22 99.99 1.22ZM99.99 -9.67Q105.15 -9.67 108.59 -11.52Q112.03 -13.36 113.74 -16.97Q115.44 -20.58 115.44 -25.82V-27.78Q115.44 -33.07 113.74 -36.66Q112.03 -40.24 108.59 -42.07Q105.15 -43.89 99.99 -43.89Q94.83 -43.89 91.39 -42.07Q87.95 -40.24 86.25 -36.66Q84.54 -33.07 84.54 -27.78V-25.82Q84.54 -20.58 86.25 -16.97Q87.95 -13.36 91.39 -11.52Q94.83 -9.67 99.99 -9.67ZM133.36 0 155.65 -27.79 134.87 -53.56H152.36L165.09 -37.11H165.73L178.46 -53.56H194.88L174.01 -27.79L196.1 0H178.78L164.63 -18.47H163.99L149.83 0ZM200.87 -61.81V-73.6H214.96V-61.81ZM200.87 0V-53.56H214.96V0ZM226.61 0V-73.61H240.69V-30.41L263.78 -53.56H280.79L260.38 -32.5L281.66 0H265.24L250.48 -23.3L240.69 -15.17V0Z"
        fill={fill}
      />
    </svg>
  );
}

export function EmptyBoxesIllustration() {
  return (
    <svg
      width="160"
      height="96"
      viewBox="0 0 160 96"
      fill="none"
      aria-hidden="true"
      className="mx-auto"
    >
      <rect
        x="8"
        y="12"
        width="42"
        height="32"
        rx="6"
        stroke="var(--borde-campo)"
        strokeWidth="1.5"
      />
      <rect
        x="59"
        y="12"
        width="42"
        height="32"
        rx="6"
        stroke="var(--borde-campo)"
        strokeWidth="1.5"
      />
      <rect
        x="110"
        y="12"
        width="42"
        height="32"
        rx="6"
        fill="rgba(255, 90, 31, 0.14)"
        stroke="#FF5A1F"
        strokeWidth="1.5"
      />
      <rect x="124" y="24" width="14" height="8" rx="2" fill="#FF5A1F" />
      <rect
        x="8"
        y="52"
        width="42"
        height="32"
        rx="6"
        stroke="var(--borde-campo)"
        strokeWidth="1.5"
      />
      <rect
        x="59"
        y="52"
        width="42"
        height="32"
        rx="6"
        stroke="var(--borde-campo)"
        strokeWidth="1.5"
      />
      <rect
        x="110"
        y="52"
        width="42"
        height="32"
        rx="6"
        stroke="var(--borde-campo)"
        strokeWidth="1.5"
      />
    </svg>
  );
}
