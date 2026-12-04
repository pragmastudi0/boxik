import * as React from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { cn } from "@/shared/lib/cn";

export const Dialog = DialogPrimitive.Root;
export const DialogTrigger = DialogPrimitive.Trigger;
export const DialogClose = DialogPrimitive.Close;

// Capas que conviven con un diálogo abierto sin cerrarlo (por ejemplo, la guía de Boxik)
function isFromCoexistingLayer(target: EventTarget | null): boolean {
  return (
    target instanceof Element && target.closest("[data-tour-layer]") !== null
  );
}

export function DialogContent({
  className,
  children,
  onInteractOutside,
  onFocusOutside,
  ...props
}: React.ComponentPropsWithoutRef<typeof DialogPrimitive.Content>) {
  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-[#101418]/55" />
      <DialogPrimitive.Content
        className={cn(
          "fixed left-1/2 top-1/2 z-50 w-[calc(100%-24px)] max-w-[480px] -translate-x-1/2 -translate-y-1/2 rounded-[16px] border border-[var(--borde)] bg-[var(--superficie)] text-[var(--texto)] shadow-[var(--sombra)] focus:outline-none",
          className,
        )}
        onInteractOutside={(e) => {
          if (isFromCoexistingLayer(e.target)) {
            e.preventDefault();
            return;
          }
          onInteractOutside?.(e);
        }}
        onFocusOutside={(e) => {
          if (isFromCoexistingLayer(e.target)) {
            e.preventDefault();
            return;
          }
          onFocusOutside?.(e);
        }}
        {...props}
      >
        {children}
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  );
}

export function DialogHeader({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "flex items-center justify-between px-6 py-4 border-b border-[var(--borde)]",
        className,
      )}
      {...props}
    />
  );
}

export function DialogTitle({
  className,
  ...props
}: React.ComponentPropsWithoutRef<typeof DialogPrimitive.Title>) {
  return (
    <DialogPrimitive.Title
      className={cn(
        "text-[18px] leading-[26px] font-semibold tracking-[-0.01em]",
        className,
      )}
      {...props}
    />
  );
}

export function DialogDescription({
  className,
  ...props
}: React.ComponentPropsWithoutRef<typeof DialogPrimitive.Description>) {
  return (
    <DialogPrimitive.Description
      className={cn(
        "text-[14px] leading-[20px] text-[var(--texto-2)]",
        className,
      )}
      {...props}
    />
  );
}

export function DialogFooter({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "flex items-center justify-end gap-2.5 px-6 py-4 border-t border-[var(--borde)]",
        className,
      )}
      {...props}
    />
  );
}
