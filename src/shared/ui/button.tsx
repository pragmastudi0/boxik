import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/shared/lib/cn";

const buttonVariants = cva(
  "focus-boxik inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-[8px] font-medium transition-all duration-120 cursor-pointer disabled:pointer-events-none disabled:opacity-45",
  {
    variants: {
      variant: {
        primary:
          "bg-[var(--accion)] text-[var(--accion-texto)] hover:brightness-110 active:brightness-95",
        secondary:
          "bg-[var(--superficie)] text-[var(--texto)] border border-[var(--borde-campo)] hover:bg-black/[0.03]",
        tertiary: "bg-transparent text-[var(--acero)] hover:bg-black/[0.04]",
        destructive: "bg-[#B91C1C] text-white hover:brightness-110",
      },
      size: {
        sm: "h-9 px-3 text-[13px]",
        md: "h-10 min-h-[44px] md:min-h-0 px-4 text-[14px]",
        lg: "h-12 px-5 text-[14px]",
      },
    },
    defaultVariants: {
      variant: "primary",
      size: "md",
    },
  },
);

export interface ButtonProps
  extends
    React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
  loading?: boolean;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      className,
      variant,
      size,
      asChild = false,
      loading = false,
      children,
      disabled,
      ...props
    },
    ref,
  ) => {
    const Comp = asChild ? Slot : "button";
    return (
      <Comp
        ref={ref}
        disabled={disabled || loading}
        className={cn(buttonVariants({ variant, size }), className)}
        {...props}
      >
        {loading ? (
          <span
            className="inline-flex items-center gap-1"
            aria-label="Cargando"
          >
            <span className="w-1.5 h-1.5 rounded-[2px] bg-current loading-box-1" />
            <span className="w-1.5 h-1.5 rounded-[2px] bg-current loading-box-2" />
            <span className="w-1.5 h-1.5 rounded-[2px] bg-current loading-box-3" />
          </span>
        ) : (
          children
        )}
      </Comp>
    );
  },
);
Button.displayName = "Button";
