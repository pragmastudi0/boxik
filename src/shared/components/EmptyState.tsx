import { EmptyBoxesIllustration } from "@/shared/components/BoxikIcons";
import { Button } from "@/shared/ui/button";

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
      <p className="mt-1.5 text-[14px] leading-[20px] text-[var(--texto-2)]">
        {description}
      </p>
      {actionLabel && onAction && (
        <div className="mt-5">
          <Button type="button" onClick={onAction}>
            {actionLabel}
          </Button>
        </div>
      )}
    </div>
  );
}
