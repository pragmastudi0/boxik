import * as React from "react";
import { cn } from "@/shared/lib/cn";

export type InputProps = React.InputHTMLAttributes<HTMLInputElement>;

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, type = "text", ...props }, ref) => {
    return (
      <input
        type={type}
        ref={ref}
        className={cn(
          "flex h-12 md:h-10 w-full rounded-[8px] border border-[var(--borde-campo)] bg-[var(--superficie)] px-3 text-[16px] md:text-[14px] text-[var(--texto)] placeholder:text-[var(--texto-3)] transition-colors focus:outline-none focus:border-[var(--texto)] focus:shadow-[0_0_0_3px_rgba(255,90,31,0.25)] disabled:cursor-not-allowed disabled:opacity-50",
          className,
        )}
        {...props}
      />
    );
  },
);
Input.displayName = "Input";
