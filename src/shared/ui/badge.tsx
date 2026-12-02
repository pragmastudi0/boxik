import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/shared/lib/cn";

const badgeVariants = cva(
  "inline-flex items-center gap-1.5 h-6 px-[9px] rounded-[6px] text-[12px] font-medium whitespace-nowrap",
  {
    variants: {
      variant: {
        neutral: "bg-[var(--borrador-fondo)] text-[var(--borrador)]",
        accent: "bg-[var(--naranja-claro)] text-[var(--naranja-profundo)]",
        success: "bg-[var(--listo-fondo)] text-[var(--listo)]",
        warning: "bg-[var(--pendiente-fondo)] text-[var(--pendiente)]",
        danger: "bg-[var(--cancelado-fondo)] text-[var(--cancelado)]",
        info: "bg-[var(--confirmado-fondo)] text-[var(--confirmado)]",
      },
    },
    defaultVariants: {
      variant: "neutral",
    },
  },
);

export interface BadgeProps
  extends
    React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return (
    <span className={cn(badgeVariants({ variant }), className)} {...props} />
  );
}
