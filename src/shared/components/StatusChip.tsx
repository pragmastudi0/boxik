import {
  STATUS_STYLE,
  type OperationalStatus,
} from "@/shared/components/status-meta";

export type { OperationalStatus };

export function StatusChip({ status }: { status: OperationalStatus }) {
  const meta = STATUS_STYLE[status];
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
