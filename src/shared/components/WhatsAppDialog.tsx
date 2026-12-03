import { useState } from "react";
import { buildWhatsappLink } from "@/shared/lib/phone";
import {
  findUnresolvedPlaceholders,
  interpolateMessageTemplate,
  type WhatsAppTemplateVariables,
} from "@/shared/lib/whatsapp";
import { Alert } from "@/shared/ui/alert";
import { Button } from "@/shared/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/shared/ui/dialog";
import { FormField } from "@/shared/ui/form";

export interface WhatsAppTemplate {
  id: string;
  template_key: string;
  title: string;
  body: string;
}

/**
 * Arma el mensaje desde una plantilla y abre wa.me. Boxik no envía nada:
 * la persona revisa y envía desde su WhatsApp.
 */
export function WhatsAppDialog({
  recipientName,
  phoneE164,
  templates,
  defaultTemplateKey,
  variables,
  onClose,
  onOpenLink,
}: {
  recipientName: string;
  phoneE164: string;
  templates: WhatsAppTemplate[];
  defaultTemplateKey: string;
  variables: WhatsAppTemplateVariables;
  onClose: () => void;
  onOpenLink?: (templateTitle: string) => void;
}) {
  const initial =
    templates.find((t) => t.template_key === defaultTemplateKey) ??
    templates[0];
  const [templateKey, setTemplateKey] = useState(initial?.template_key ?? "");
  const [message, setMessage] = useState(() =>
    interpolateMessageTemplate(initial?.body ?? "", variables),
  );

  const link = buildWhatsappLink(phoneE164, message);
  const unresolved = findUnresolvedPlaceholders(message);
  const isEmpty = message.trim().length === 0;
  const canOpen = link.valid && unresolved.length === 0 && !isEmpty;

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent className="max-w-[540px]">
        <DialogHeader>
          <DialogTitle>Enviar WhatsApp · {recipientName}</DialogTitle>
        </DialogHeader>
        <div className="px-6 py-4 space-y-4">
          <FormField label="Plantilla" htmlFor="wa-tpl">
            <select
              id="wa-tpl"
              value={templateKey}
              onChange={(e) => {
                const next = templates.find(
                  (t) => t.template_key === e.target.value,
                );
                setTemplateKey(e.target.value);
                setMessage(
                  interpolateMessageTemplate(next?.body ?? "", variables),
                );
              }}
              className="w-full h-10 rounded-[8px] border border-[var(--borde-campo)] bg-[var(--superficie)] px-3 text-[14px]"
            >
              {templates.map((t) => (
                <option key={t.id} value={t.template_key}>
                  {t.title}
                </option>
              ))}
            </select>
          </FormField>

          <FormField
            label="Mensaje (editable antes de abrir WhatsApp)"
            htmlFor="wa-msg"
          >
            <textarea
              id="wa-msg"
              rows={5}
              value={message}
              onChange={(e) => {
                setMessage(e.target.value);
              }}
              className="w-full rounded-[8px] border border-[var(--borde-campo)] bg-[var(--superficie)] p-3 text-[14px]"
            />
          </FormField>

          {!link.valid && (
            <Alert variant="danger">
              {link.error ?? "Teléfono inválido para WhatsApp."}
            </Alert>
          )}
          {unresolved.length > 0 && (
            <Alert variant="warning">
              Completá o borrá estos datos antes de enviar:{" "}
              {unresolved.join(", ")}
            </Alert>
          )}
        </div>
        <DialogFooter>
          <Button type="button" variant="secondary" onClick={onClose}>
            Cerrar
          </Button>
          {canOpen && link.url && (
            <Button asChild>
              <a
                href={link.url}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => {
                  onOpenLink?.(
                    templates.find((t) => t.template_key === templateKey)
                      ?.title ?? "Mensaje libre",
                  );
                }}
              >
                Abrir en WhatsApp
              </a>
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
