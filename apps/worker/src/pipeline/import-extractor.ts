// Lightweight, regex-based import extraction — deliberately not a real AST
// parser (Tree-sitter). Good enough to answer "does file A import file B"
// for JS/TS-family source, at a fraction of the engineering cost/risk of a
// full per-language AST pipeline. Symbol-level extraction (functions,
// classes) is a separate, larger, explicitly deferred piece of work — this
// only ever produces file-to-file edges.

const FROM_IMPORT = /\bfrom\s+['"]([^'"]+)['"]/g;
const SIDE_EFFECT_IMPORT = /\bimport\s+['"]([^'"]+)['"]/g;
const REQUIRE_CALL = /\brequire\s*\(\s*['"]([^'"]+)['"]\s*\)/g;
const DYNAMIC_IMPORT = /\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g;

/**
 * Extracts every relative import specifier (starting with `./` or `../`)
 * from a source file's text. Non-relative specifiers (package imports —
 * `react`, `@aetherintel/shared`, etc.) are dropped: resolving those
 * correctly requires a real module resolver (node_modules, tsconfig path
 * aliases, package.json "exports") that's out of scope here — only
 * same-repo file links are extracted.
 */
export function extractImportSpecifiers(sourceText: string): string[] {
  const specifiers = new Set<string>();
  for (const pattern of [FROM_IMPORT, SIDE_EFFECT_IMPORT, REQUIRE_CALL, DYNAMIC_IMPORT]) {
    pattern.lastIndex = 0; // stateful /g regex — reset before each fresh scan
    let match: RegExpExecArray | null;
    while ((match = pattern.exec(sourceText))) {
      specifiers.add(match[1]);
    }
  }
  return [...specifiers].filter((s) => s.startsWith("./") || s.startsWith("../"));
}

const RESOLUTION_SUFFIXES = ["", ".ts", ".tsx", ".js", ".jsx", "/index.ts", "/index.tsx", "/index.js", "/index.jsx"];

/**
 * Resolves a relative specifier against the importing file's own path into
 * a list of candidate repo-relative paths to try, in order — no filesystem
 * access, since the worker never has a checkout of the repo. The caller
 * tries each candidate against the real tree_nodes (GraphStore.findTreeNodeId)
 * until one exists; this function doesn't know which files actually exist.
 */
export function resolveImportCandidates(fromPath: string, specifier: string): string[] {
  const fromDir = fromPath.includes("/") ? fromPath.slice(0, fromPath.lastIndexOf("/")) : "";
  const segments = fromDir ? fromDir.split("/") : [];
  for (const part of specifier.split("/")) {
    if (part === "." || part === "") continue;
    if (part === "..") segments.pop();
    else segments.push(part);
  }
  const base = segments.join("/");
  return RESOLUTION_SUFFIXES.map((suffix) => `${base}${suffix}`);
}

const TEXT_EXTENSIONS = [".ts", ".tsx", ".js", ".jsx", ".mts", ".cts", ".mjs", ".cjs"];

/** Only worth fetching+parsing files where import syntax could plausibly appear. */
export function isParseableSourceFile(path: string): boolean {
  return TEXT_EXTENSIONS.some((ext) => path.endsWith(ext));
}
