import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ConfirmDialog } from "@/shared/components/ConfirmDialog";

describe("ConfirmDialog", () => {
  it("ejecuta confirmación y cancelación explícitas", async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn();
    const onOpenChange = vi.fn();

    render(
      <ConfirmDialog
        open
        onOpenChange={onOpenChange}
        title="Cancelar turno"
        description="¿Cancelar el turno de AB 123 CD? El box queda libre."
        confirmLabel="Cancelar turno"
        destructive
        onConfirm={onConfirm}
      />,
    );

    expect(
      screen.getByText("¿Cancelar el turno de AB 123 CD? El box queda libre."),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Cancelar turno" }));
    expect(onConfirm).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole("button", { name: "Volver" }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});
