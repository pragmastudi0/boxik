import * as React from "react";
import { cn } from "@/shared/lib/cn";

type AlertVariant = "info" | "warning" | "danger" | "success";

const VARIANT_STYLES: Record<AlertVariant, string> = {
  info: "bg-[var(--confirmado-fondo)] text-[var(--confirmado)]",
  warning: "bg-[var(--pendiente-fondo)] text-[var(--pendiente)]",
  danger: "bg-[var(--cancelado-fondo)] text-[var(--cancelado)]",
  success: "bg-[var(--listo-fondo)] text-[var(--listo)]",
};

export function Alert({
  variant = "info",
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement> & { variant?: AlertVariant }) {
  return (
    <div
      role="status"
      className={cn(
        "flex items-start gap-2.5 rounded-[8px] px-3.5 py-2.5 text-[13px] leading-[18px]",
        VARIANT_STYLES[variant],
        className,
      )}
      {...props}
    />
  );
}
