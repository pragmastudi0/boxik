# Informe de Fase 6 — CRM y WhatsApp (`PHASE_6_REPORT`)

- **Proyecto:** Boxik (PRAGMA Studio)
- **Fase:** 6 — Segmentación CRM configurable, seguimientos únicos y enlaces WhatsApp
- **Fecha:** 2026-12-03
- **Estado:** ✅ Completada y verificada en local

---

## 1. Base de datos y reglas CRM

- **Migración:** [`20261203000004_phase6_crm_and_whatsapp.sql`](../../supabase/migrations/20261203000004_phase6_crm_and_whatsapp.sql)
- **Estructuras:**
  - `public.customer_followups`: índice único parcial `idx_customer_followups_one_open` sobre `(workspace_id, customer_id) where status in ('pending', 'contacted', 'responded')` que garantiza a lo sumo un seguimiento abierto por cliente.
  - `public.followup_activities`: historial append-only de notas, cambios de estado, llamadas y apertura de enlaces WhatsApp (`whatsapp_link_generated`).
  - `public.message_templates`: 6 plantillas configurables autoprovisionadas por workspace (`confirm_appointment`, `remind_appointment`, `vehicle_received`, `vehicle_ready`, `thank_you`, `recover_customer`).
- **RPCs:** `crm_segmented_customers` (clasifica en `vip`, `frequent`, `new`, `at_risk`, `inactive` leyendo umbrales configurados en `workspace_settings`), `open_followup`, `log_followup_activity`, `update_followup_status`.

## 2. Frontend y utilidades

- [`whatsapp.ts`](../../src/shared/lib/whatsapp.ts) y pruebas unitarias [`whatsapp.test.ts`](../../src/shared/lib/__tests__/whatsapp.test.ts): interpolación en texto plano de placeholders y validación E.164 previa mediante `buildWhatsappLink` para generar URLs seguras `https://wa.me/...`.
- [`CrmPage.tsx`](../../src/features/crm/CrmPage.tsx): filtros por segmento, ciclo de seguimiento único, bitácora de actividades y modal generador de WhatsApp (`target="_blank" rel="noopener noreferrer"`).
- Editor de plantillas WhatsApp integrado en [`WorkspaceSettingsPage.tsx`](../../src/features/settings/WorkspaceSettingsPage.tsx).
