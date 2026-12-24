"use client";

import React from "react";

function renderInline(text: string): React.ReactNode[] {
  // Parse **bold**, *italic*, and `code` safely without HTML injection
  const tokens = text.split(/(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g);
  return tokens.map((tok, idx) => {
    if (tok.startsWith("**") && tok.endsWith("**") && tok.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-[#1C1917]">
          {tok.slice(2, -2)}
        </strong>
      );
    }
    if (tok.startsWith("*") && tok.endsWith("*") && tok.length > 2) {
      return (
        <em key={idx} className="italic text-[#1C1917]">
          {tok.slice(1, -1)}
        </em>
      );
    }
    if (tok.startsWith("`") && tok.endsWith("`") && tok.length > 2) {
      return (
        <code
          key={idx}
          className="font-mono-code rounded bg-[#F3EDE3] px-1.5 py-0.5 text-[0.85em] text-[#9A3412]"
        >
          {tok.slice(1, -1)}
        </code>
      );
    }
    return <React.Fragment key={idx}>{tok}</React.Fragment>;
  });
}

export function SafeMarkdown({ content }: { content: string }) {
  const lines = content.split(/\r?\n/);
  const nodes: React.ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i] ?? "";
    const trimmed = line.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    // Markdown table block
    if (trimmed.startsWith("|") && trimmed.endsWith("|")) {
      const tableLines: string[] = [];
      while (i < lines.length && (lines[i] ?? "").trim().startsWith("|")) {
        tableLines.push((lines[i] ?? "").trim());
        i += 1;
      }
      const parseCells = (l: string) =>
        l
          .replace(/^\|/, "")
          .replace(/\|$/, "")
          .split("|")
          .map((cell) => cell.trim());

      const isSeparatorRow = (l: string) => {
        const cells = parseCells(l);
        return cells.length > 0 && cells.every((c) => /^:?[-–—]+:?$/.test(c));
      };

      const rows = tableLines.filter((l) => !isSeparatorRow(l)).map(parseCells);
      if (rows.length > 0) {
        const header = rows[0] ?? [];
        const body = rows.slice(1);
        nodes.push(
          <div key={`tbl-${i}`} className="my-2 overflow-x-auto rounded-xl border border-[#E5DDD0]">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F3EDE3]/80 text-[#1C1917]">
                <tr>
                  {header.map((h, hi) => (
                    <th key={hi} className="px-3 py-2 font-semibold">
                      {renderInline(h)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5DDD0] bg-[#FFFDF9]">
                {body.map((r, ri) => (
                  <tr key={ri}>
                    {r.map((cell, ci) => (
                      <td key={ci} className="px-3 py-2 text-[#57534E]">
                        {renderInline(cell)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>,
        );
      }
      continue;
    }

    // Bullet list
    if (/^[-*•]\s+/.test(trimmed) || /^\d+\.\s+/.test(trimmed)) {
      const listItems: string[] = [];
      while (
        i < lines.length &&
        (/^[-*•]\s+/.test((lines[i] ?? "").trim()) || /^\d+\.\s+/.test((lines[i] ?? "").trim()))
      ) {
        listItems.push((lines[i] ?? "").trim().replace(/^([-*•]|\d+\.)\s+/, ""));
        i += 1;
      }
      nodes.push(
        <ul key={`ul-${i}`} className="my-1.5 space-y-1 pl-4 list-disc marker:text-[#E85D04]">
          {listItems.map((item, idx) => (
            <li key={idx} className="leading-relaxed">
              {renderInline(item)}
            </li>
          ))}
        </ul>,
      );
      continue;
    }

    // Headings
    if (/^#{1,3}\s+/.test(trimmed)) {
      nodes.push(
        <p key={`h-${i}`} className="mt-2 mb-1 font-semibold text-[#1C1917]">
          {renderInline(trimmed.replace(/^#{1,3}\s+/, ""))}
        </p>,
      );
      i += 1;
      continue;
    }

    nodes.push(
      <p key={`p-${i}`} className="leading-relaxed">
        {renderInline(trimmed)}
      </p>,
    );
    i += 1;
  }

  return <div className="space-y-1.5 text-sm text-[#1C1917]">{nodes}</div>;
}
