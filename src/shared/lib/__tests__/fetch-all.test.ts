import { describe, expect, it, vi } from "vitest";
import { chunk, fetchAllPages } from "@/shared/lib/fetch-all";

describe("fetchAllPages", () => {
  it("sigue pidiendo páginas hasta agotar las filas", async () => {
    const all = Array.from({ length: 25 }, (_, i) => i);
    const fetchPage = vi.fn((from: number, to: number) =>
      Promise.resolve({ data: all.slice(from, to + 1), error: null }),
    );
    expect(await fetchAllPages(fetchPage, 10)).toEqual(all);
    expect(fetchPage).toHaveBeenCalledTimes(3);
  });

  it("propaga el error de la consulta", async () => {
    await expect(
      fetchAllPages(() =>
        Promise.resolve({ data: null, error: new Error("falló") }),
      ),
    ).rejects.toThrow("falló");
  });

  it("divide listas de ids", () => {
    expect(chunk([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
  });
});
