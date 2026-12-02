import { cn } from "@/shared/lib/cn";

export function Separator({ className }: { className?: string }) {
  return (
    <div
      role="separator"
      className={cn("h-px w-full bg-[var(--borde)]", className)}
    />
  );
}
