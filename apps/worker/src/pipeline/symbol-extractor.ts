// Lightweight, regex + brace-counting symbol extraction — deliberately not
// a real AST parser (Tree-sitter). Detects top-level function/class
// declarations and their approximate line spans, and which imported names
// a given span actually references. Good enough to draw real "this
// function uses that import" edges at a fraction of the engineering cost
// of a full parser; known limitation: brace counting doesn't understand
// strings/comments/template literals, so a `{` inside a string can throw
// off a span's end line in rare cases.

export type SymbolKind = "function" | "class";

export interface ExtractedSymbol {
  name: string;
  kind: SymbolKind;
  startLine: number; // 1-indexed, inclusive
  endLine: number; // 1-indexed, inclusive
}

const FUNCTION_DECL = /^\s*(?:export\s+)?(?:default\s+)?(?:async\s+)?function\s*\*?\s+(\w+)/;
const CLASS_DECL = /^\s*(?:export\s+)?(?:default\s+)?(?:abstract\s+)?class\s+(\w+)/;
// Arrow/function-expression consts: only when exported, to avoid treating
// every local `const x = () => {}` helper as a top-level "symbol" — this
// keeps the extracted set close to a file's actual public surface.
const EXPORTED_CONST_FN = /^\s*export\s+const\s+(\w+)\s*(?::[^=]+)?=\s*(?:async\s*)?\(/;

const MAX_LOOKAHEAD_NO_BRACE = 3;

function findSpanEnd(lines: string[], startIndex: number): number {
  let braceDepth = 0;
  let sawBrace = false;
  for (let i = startIndex; i < lines.length; i++) {
    for (const ch of lines[i]) {
      if (ch === "{") {
        braceDepth++;
        sawBrace = true;
      } else if (ch === "}") {
        braceDepth--;
      }
    }
    if (sawBrace && braceDepth <= 0) {
      return i + 1; // 1-indexed
    }
    if (!sawBrace && i - startIndex >= MAX_LOOKAHEAD_NO_BRACE) {
      break; // expression-bodied arrow with no braces — give up scanning further
    }
  }
  return sawBrace ? lines.length : Math.min(startIndex + 1, lines.length - 1) + 1;
}

export function extractTopLevelSymbols(sourceText: string): ExtractedSymbol[] {
  const lines = sourceText.split("\n");
  const symbols: ExtractedSymbol[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const fn = FUNCTION_DECL.exec(line);
    const cls = !fn ? CLASS_DECL.exec(line) : null;
    const constFn = !fn && !cls ? EXPORTED_CONST_FN.exec(line) : null;

    const match = fn ?? cls ?? constFn;
    if (!match) continue;

    symbols.push({
      name: match[1],
      kind: cls ? "class" : "function",
      startLine: i + 1,
      endLine: findSpanEnd(lines, i)
    });
  }

  return symbols;
}

export interface NamedImport {
  specifier: string;
  /** Local binding names this file can reference — after `as`, if aliased. */
  names: string[];
}

const IMPORT_WITH_CLAUSE = /\bimport\s+(.+?)\s+from\s+['"]([^'"]+)['"]/g;
const IMPORT_SIDE_EFFECT = /\bimport\s+['"]([^'"]+)['"]/g;

function parseImportClause(clause: string): string[] {
  const namespaceMatch = /^\*\s+as\s+(\w+)$/.exec(clause.trim());
  if (namespaceMatch) return [namespaceMatch[1]];

  const braceStart = clause.indexOf("{");
  const braceEnd = clause.lastIndexOf("}");
  const defaultPart = (braceStart === -1 ? clause : clause.slice(0, braceStart))
    .trim()
    .replace(/,$/, "")
    .trim();
  const names: string[] = [];
  if (defaultPart) names.push(defaultPart);

  if (braceStart !== -1 && braceEnd > braceStart) {
    const named = clause.slice(braceStart + 1, braceEnd).split(",");
    for (const raw of named) {
      const part = raw.trim();
      if (!part) continue;
      const asMatch = /^(\w+)\s+as\s+(\w+)$/.exec(part);
      names.push(asMatch ? asMatch[2] : part);
    }
  }

  return names;
}

/** Relative-specifier named imports only — same scope limitation as import-extractor.ts. */
export function extractNamedImports(sourceText: string): NamedImport[] {
  const results: NamedImport[] = [];

  IMPORT_WITH_CLAUSE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = IMPORT_WITH_CLAUSE.exec(sourceText))) {
    const [, clause, specifier] = match;
    if (!specifier.startsWith("./") && !specifier.startsWith("../")) continue;
    results.push({ specifier, names: parseImportClause(clause) });
  }

  IMPORT_SIDE_EFFECT.lastIndex = 0;
  while ((match = IMPORT_SIDE_EFFECT.exec(sourceText))) {
    const specifier = match[1];
    if (!specifier.startsWith("./") && !specifier.startsWith("../")) continue;
    if (results.some((r) => r.specifier === specifier)) continue;
    results.push({ specifier, names: [] });
  }

  return results;
}

/** Whole-word usage check — a crude but workable "does this span reference this name" heuristic. */
export function spanReferencesName(lines: string[], symbol: ExtractedSymbol, name: string): boolean {
  const pattern = new RegExp(`\\b${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`);
  for (let i = symbol.startLine - 1; i < symbol.endLine && i < lines.length; i++) {
    if (i === symbol.startLine - 1) continue; // skip the declaration line itself (avoids self-matches on the symbol's own name)
    if (pattern.test(lines[i])) return true;
  }
  return false;
}
