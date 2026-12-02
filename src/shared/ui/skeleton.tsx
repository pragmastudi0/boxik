import { cn } from "@/shared/lib/cn";

export function Skeleton({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "animate-pulse rounded-[8px] bg-black/[0.07] dark:bg-white/[0.08]",
        className,
      )}
      {...props}
    />
  );
}
