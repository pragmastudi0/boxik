import { Fragment, type ReactNode } from "react";

/**
 * Muestra docs/MANUAL_DE_USUARIO.md dentro de la app: una sola fuente para el manual.
 * Interpreta solo el subconjunto de Markdown que usa el manual y arma elementos de React
 * (sin HTML crudo). Los enlaces a otros documentos del repositorio quedan como texto.
 */

const ID_PREFIX = "manual-";

export function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/[*`]/g, "")
    .replace(/[^\p{L}\p{N}\s-]/gu, "")
    .trim()
    .replace(/\s/g, "-");
}

function inline(text: string, keyBase: string): ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\([^)]+\))/g);
  return parts.map((part, i) => {
    const key = `${keyBase}-${String(i)}`;
    if (part.startsWith("**") && part.endsWith("**")) {
      return <strong key={key}>{inline(part.slice(2, -2), key)}</strong>;
    }
    if (part.startsWith("`") && part.endsWith("`")) {
      return (
        <code key={key} className="font-mono-data text-[12px]">
          {part.slice(1, -1)}
        </code>
      );
    }
    const link = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(part);
    if (link) {
      const [, label = "", href = ""] = link;
      if (href.startsWith("#")) {
        return (
          <a
            key={key}
            href={`#${ID_PREFIX}${href.slice(1)}`}
            className="font-medium underline underline-offset-2"
            onClick={(e) => {
              e.preventDefault();
              document
                .getElementById(`${ID_PREFIX}${href.slice(1)}`)
                ?.scrollIntoView({ block: "start" });
            }}
          >
            {label}
          </a>
        );
      }
      return <Fragment key={key}>{label}</Fragment>;
    }
    return <Fragment key={key}>{part}</Fragment>;
  });
}

function cells(row: string): string[] {
  return row
    .trim()
    .replace(/^\||\|$/g, "")
    .split("|")
    .map((c) => c.trim());
}

export function renderManual(source: string): ReactNode[] {
  const lines = source.split("\n");
  const out: ReactNode[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i] ?? "";
    const key = `b${String(i)}`;
    const heading = /^(#{1,4})\s+(.*)$/.exec(line);
    if (heading) {
      const level = heading[1]?.length ?? 2;
      const text = heading[2] ?? "";
      const id = ID_PREFIX + slugify(text);
      if (level === 1) {
        // El título lo pone la página
      } else if (level === 2) {
        out.push(
          <h2
            key={key}
            id={id}
            className="scroll-mt-20 pt-4 font-display text-[18px] leading-[26px]"
          >
            {inline(text, key)}
          </h2>,
        );
      } else {
        out.push(
          <h3
            key={key}
            id={id}
            className="scroll-mt-20 pt-2 text-[15px] font-semibold"
          >
            {inline(text, key)}
          </h3>,
        );
      }
      i += 1;
      continue;
    }
    if (line.trim().startsWith("|")) {
      const rows: string[] = [];
      while (i < lines.length && (lines[i] ?? "").trim().startsWith("|")) {
        rows.push(lines[i] ?? "");
        i += 1;
      }
      const [head = "", , ...body] = rows;
      out.push(
        <div key={key} className="overflow-x-auto">
          <table className="w-full min-w-[420px] border-collapse text-left text-[13px]">
            <thead>
              <tr className="border-b border-[var(--borde)]">
                {cells(head).map((c, ci) => (
                  <th key={ci} className="py-2 pr-3 font-semibold">
                    {inline(c, `${key}h${String(ci)}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--borde)]">
              {body.map((r, ri) => (
                <tr key={ri}>
                  {cells(r).map((c, ci) => (
                    <td
                      key={ci}
                      className="py-2 pr-3 align-top text-[var(--texto-2)]"
                    >
                      {inline(c, `${key}r${String(ri)}c${String(ci)}`)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      );
      continue;
    }
    const listMatch = /^(\s*)(-|\d+\.)\s+/.exec(line);
    if (listMatch) {
      const ordered = /\d/.test(listMatch[2] ?? "");
      const items: string[] = [];
      while (i < lines.length && /^(\s*)(-|\d+\.)\s+/.test(lines[i] ?? "")) {
        items.push((lines[i] ?? "").replace(/^(\s*)(-|\d+\.)\s+/, ""));
        i += 1;
      }
      const ListTag = ordered ? "ol" : "ul";
      out.push(
        <ListTag
          key={key}
          className={`space-y-1 pl-5 text-[14px] text-[var(--texto-2)] ${
            ordered ? "list-decimal" : "list-disc"
          }`}
        >
          {items.map((it, ii) => (
            <li key={ii}>{inline(it, `${key}-${String(ii)}`)}</li>
          ))}
        </ListTag>,
      );
      continue;
    }
    if (line.trim() === "") {
      i += 1;
      continue;
    }
    const para: string[] = [];
    while (
      i < lines.length &&
      (lines[i] ?? "").trim() !== "" &&
      !/^(#{1,4}\s|\s*\||\s*(-|\d+\.)\s)/.test(lines[i] ?? "")
    ) {
      para.push(lines[i] ?? "");
      i += 1;
    }
    const text = para.join(" ");
    // El manual usa una línea entera en cursiva para indicar quién y dónde
    const note = /^\*(?!\*)(.*[^*])\*$/.exec(text);
    out.push(
      <p key={key} className="text-[14px] leading-[22px] text-[var(--texto-2)]">
        {note ? <em>{inline(note[1] ?? "", key)}</em> : inline(text, key)}
      </p>,
    );
  }
  return out;
}
