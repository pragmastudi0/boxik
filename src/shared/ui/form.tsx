import * as React from "react";
import { Label } from "@/shared/ui/label";
import { cn } from "@/shared/lib/cn";

export function FormField({
  label,
  htmlFor,
  hint,
  error,
  optional = false,
  required = false,
  className,
  children,
}: {
  label: string;
  htmlFor: string;
  hint?: string;
  error?: string;
  optional?: boolean;
  required?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={cn("space-y-1.5", className)}>
      <Label htmlFor={htmlFor}>
        {label}
        {required && (
          <span aria-hidden="true" className="ml-0.5 text-[var(--cancelado)]">
            *
          </span>
        )}
        {optional && (
          <span className="ml-1 font-normal text-[var(--texto-3)]">
            (opcional)
          </span>
        )}
      </Label>
      {children}
      {error ? (
        <p
          role="alert"
          className="text-[12px] leading-[16px] text-[var(--cancelado)]"
        >
          {error}
        </p>
      ) : hint ? (
        <p className="text-[12px] leading-[16px] text-[var(--texto-3)]">
          {hint}
        </p>
      ) : null}
    </div>
  );
}
