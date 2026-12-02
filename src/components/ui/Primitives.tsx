"use client";

import React, { useEffect } from "react";
import { BoxikIcon, EmptyBoxesIllustration } from "@/components/brand/BoxikIcons";
import { STATUS_META } from "@/lib/utils";
import type { AppointmentStatus } from "@/types/boxik";

export function StatusChip({ status }: { status: AppointmentStatus }) {
  const meta = STATUS_META[status];
  return (
    <span
      className="inline-flex items-center gap-1.5 h-6 px-[9px] rounded-[6px] text-[12px] font-medium whitespace-nowrap"
      style={{ backgroundColor: meta.bg, color: meta.color }}
    >
      <span
        className="w-1.5 h-1.5 rounded-[2px] shrink-0"
        style={{ backgroundColor: meta.color }}
        aria-hidden="true"
      />
      {meta.label}
    </span>
  );
}

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "secondary" | "tertiary" | "destructive";
  size?: "md" | "sm" | "lg";
  loading?: boolean;
}

export function Button({
  variant = "primary",
  size = "md",
  loading = false,
  className = "",
  children,
  disabled,
  ...props
}: ButtonProps) {
  const sizeCls =
    size === "sm"
      ? "h-9 px-3 text-[13px]"
      : size === "lg"
      ? "h-12 px-5 text-[14px]"
      : "h-10 md:h-10 min-h-[44px] md:min-h-0 px-4 text-[14px]";

  let variantStyle: React.CSSProperties = {};
  let variantCls = "";

  if (variant === "primary") {
    variantStyle = {
      backgroundColor: "var(--accion)",
      color: "var(--accion-texto)",
    };
    variantCls = "hover:brightness-110 active:brightness-95";
  } else if (variant === "secondary") {
    variantStyle = {
      backgroundColor: "var(--superficie)",
      color: "var(--texto)",
      border: "1px solid var(--borde-campo)",
    };
    variantCls = "hover:bg-black/[0.03] dark:hover:bg-white/[0.04]";
  } else if (variant === "tertiary") {
    variantStyle = {
      backgroundColor: "transparent",
      color: "var(--acero)",
    };
    variantCls = "hover:bg-black/[0.04]";
  } else if (variant === "destructive") {
    variantStyle = {
      backgroundColor: "#B91C1C",
      color: "#FFFFFF",
    };
    variantCls = "hover:brightness-110";
  }

  return (
    <button
      {...props}
      disabled={disabled || loading}
      style={{ ...variantStyle, ...props.style }}
      className={`focus-boxik inline-flex items-center justify-center gap-2 rounded-[8px] font-medium whitespace-nowrap transition-all duration-120 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${sizeCls} ${variantCls} ${className}`}
    >
      {loading ? (
        <span className="inline-flex items-center gap-1" aria-label="Cargando">
          <span className="w-1.5 h-1.5 rounded-[2px] bg-current loading-box-1" />
          <span className="w-1.5 h-1.5 rounded-[2px] bg-current loading-box-2" />
          <span className="w-1.5 h-1.5 rounded-[2px] bg-current loading-box-3" />
        </span>
      ) : (
        children
      )}
    </button>
  );
}

export function Card({
  children,
  className = "",
  style,
}: {
  children: React.ReactNode;
  className?: string;
  style?: React.CSSProperties;
}) {
  return (
    <div
      style={{
        backgroundColor: "var(--superficie)",
        borderColor: "var(--borde)",
        ...style,
      }}
      className={`border rounded-[12px] ${className}`}
    >
      {children}
    </div>
  );
}

export function Modal({
  open,
  onClose,
  title,
  wide = false,
  children,
  footer,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  wide?: boolean;
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end md:items-center justify-center p-0 md:p-4"
      style={{ backgroundColor: "rgba(16, 20, 24, 0.55)" }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div
        className={`w-full ${
          wide ? "md:max-w-[720px]" : "md:max-w-[480px]"
        } max-h-[92vh] flex flex-col rounded-t-[16px] md:rounded-[16px] border overflow-hidden`}
        style={{
          backgroundColor: "var(--superficie)",
          borderColor: "var(--borde)",
          boxShadow: "var(--sombra)",
        }}
      >
        {/* Agarre móvil */}
        <div className="md:hidden flex justify-center pt-2.5 pb-1">
          <div className="w-10 h-1 rounded-full bg-black/20 dark:bg-white/20" />
        </div>

        <div
          className="flex items-center justify-between px-6 py-4 border-b"
          style={{ borderColor: "var(--borde)" }}
        >
          <h2 className="text-[18px] leading-[26px] font-semibold tracking-[-0.01em]">
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="focus-boxik w-9 h-9 rounded-[8px] flex items-center justify-center cursor-pointer hover:bg-black/5"
            style={{ color: "var(--texto-3)" }}
          >
            <BoxikIcon name="cerrar" size={18} />
          </button>
        </div>

        <div className="px-6 py-5 overflow-y-auto flex-1">{children}</div>

        {footer && (
          <div
            className="px-6 py-4 border-t flex items-center justify-end gap-2.5"
            style={{
              borderColor: "var(--borde)",
              backgroundColor: "var(--superficie)",
            }}
          >
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}

export function EmptyState({
  title,
  description,
  actionLabel,
  onAction,
}: {
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <div className="max-w-[360px] mx-auto py-12 px-4 text-center">
      <EmptyBoxesIllustration />
      <h3 className="mt-4 text-[18px] leading-[26px] font-semibold">{title}</h3>
      <p className="mt-1.5 text-[14px] leading-[20px]" style={{ color: "var(--texto-2)" }}>
        {description}
      </p>
      {actionLabel && onAction && (
        <div className="mt-5">
          <Button onClick={onAction}>{actionLabel}</Button>
        </div>
      )}
    </div>
  );
}
