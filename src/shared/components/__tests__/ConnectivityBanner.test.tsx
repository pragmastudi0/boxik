import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ConnectivityBanner } from "@/shared/components/ConnectivityBanner";

describe("ConnectivityBanner", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("no se muestra cuando hay conexión", () => {
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(true);
    render(<ConnectivityBanner />);
    expect(screen.queryByTestId("connectivity-banner")).not.toBeInTheDocument();
  });

  it("muestra aviso visible cuando no hay conexión", () => {
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    render(<ConnectivityBanner />);
    expect(screen.getByTestId("connectivity-banner")).toHaveTextContent(
      "Sin conexión",
    );
  });
});
