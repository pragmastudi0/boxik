import manualSource from "../../../docs/MANUAL_DE_USUARIO.md?raw";
import { renderManual } from "./manual-markdown";

export function ManualView() {
  return (
    <article className="space-y-3 max-w-[760px]" aria-label="Manual de usuario">
      {renderManual(manualSource)}
    </article>
  );
}
