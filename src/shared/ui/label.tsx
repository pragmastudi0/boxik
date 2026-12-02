import * as React from "react";
import { cn } from "@/shared/lib/cn";

export type LabelProps = React.LabelHTMLAttributes<HTMLLabelElement>;

export const Label = React.forwardRef<HTMLLabelElement, LabelProps>(
  ({ className, ...props }, ref) => (
    <label
      ref={ref}
      className={cn(
        "block text-[13px] leading-[18px] font-medium text-[var(--texto-2)]",
        className,
      )}
      {...props}
    />
  ),
);
Label.displayName = "Label";
