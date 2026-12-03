import { useState } from "react";
import { BoxikIcon } from "@/shared/components/BoxikIcons";
import { Button } from "@/shared/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/shared/ui/dialog";
import { FormField } from "@/shared/ui/form";
import { Input } from "@/shared/ui/input";

export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel = "Confirmar",
  cancelLabel = "Volver",
  destructive = false,
  loading = false,
  confirmPhrase,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  loading?: boolean;
  /** Texto que hay que escribir para habilitar una acción irreversible. */
  confirmPhrase?: string;
  onConfirm: () => void;
}) {
  const [typed, setTyped] = useState("");
  const handleOpenChange = (next: boolean) => {
    setTyped("");
    onOpenChange(next);
  };
  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <button
            type="button"
            onClick={() => {
              handleOpenChange(false);
            }}
            aria-label="Cerrar"
            className="focus-boxik w-8 h-8 rounded-[6px] flex items-center justify-center text-[var(--texto-3)] hover:bg-black/5 cursor-pointer"
          >
            <BoxikIcon name="cerrar" size={16} />
          </button>
        </DialogHeader>
        <div className="px-6 py-4">
          <DialogDescription>{description}</DialogDescription>
          {confirmPhrase && (
            <div className="mt-4">
              <FormField
                label={`Escribí ${confirmPhrase} para confirmar`}
                htmlFor="confirm-phrase"
              >
                <Input
                  id="confirm-phrase"
                  autoComplete="off"
                  value={typed}
                  onChange={(e) => {
                    setTyped(e.target.value);
                  }}
                />
              </FormField>
            </div>
          )}
        </div>
        <DialogFooter>
          <Button
            type="button"
            variant="secondary"
            disabled={loading}
            onClick={() => {
              handleOpenChange(false);
            }}
          >
            {cancelLabel}
          </Button>
          <Button
            type="button"
            variant={destructive ? "destructive" : "primary"}
            loading={loading}
            disabled={Boolean(confirmPhrase) && typed.trim() !== confirmPhrase}
            onClick={() => {
              setTyped("");
              onConfirm();
            }}
          >
            {confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
