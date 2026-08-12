import { describe, expect, it } from "vitest";
import { extractImportSpecifiers, resolveImportCandidates, isParseableSourceFile } from "../pipeline/import-extractor.js";

describe("extractImportSpecifiers", () => {
  it("extracts a standard named import", () => {
    expect(extractImportSpecifiers(`import { foo } from './bar';`)).toEqual(["./bar"]);
  });

  it("extracts export ... from", () => {
    expect(extractImportSpecifiers(`export * from '../lib/utils';`)).toEqual(["../lib/utils"]);
  });

  it("extracts a side-effect-only import", () => {
    expect(extractImportSpecifiers(`import './styles.css';`)).toEqual(["./styles.css"]);
  });

  it("extracts require() calls", () => {
    expect(extractImportSpecifiers(`const x = require('./legacy');`)).toEqual(["./legacy"]);
  });

  it("extracts dynamic import()", () => {
    expect(extractImportSpecifiers(`const mod = await import('./lazy');`)).toEqual(["./lazy"]);
  });

  it("drops non-relative (package) specifiers", () => {
    expect(extractImportSpecifiers(`import React from 'react';\nimport { z } from '@aetherintel/shared';`)).toEqual([]);
  });

  it("dedupes repeated specifiers", () => {
    expect(extractImportSpecifiers(`import { a } from './x';\nimport { b } from './x';`)).toEqual(["./x"]);
  });

  it("returns an empty array for source with no imports", () => {
    expect(extractImportSpecifiers(`export const x = 1;`)).toEqual([]);
  });
});

describe("resolveImportCandidates", () => {
  it("resolves a sibling-directory specifier relative to the importing file", () => {
    const candidates = resolveImportCandidates("src/lib/parser-auth.ts", "./client-token");
    expect(candidates).toContain("src/lib/client-token");
    expect(candidates).toContain("src/lib/client-token.ts");
    expect(candidates).toContain("src/lib/client-token/index.ts");
  });

  it("walks up a directory for '../' specifiers", () => {
    const candidates = resolveImportCandidates("src/lib/parser-auth.ts", "../components/graph-notify");
    expect(candidates).toContain("src/components/graph-notify.ts");
  });

  it("resolves a top-level file with no directory", () => {
    const candidates = resolveImportCandidates("index.ts", "./config");
    expect(candidates).toContain("config.ts");
  });
});

describe("isParseableSourceFile", () => {
  it.each([".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs"])("accepts %s files", (ext) => {
    expect(isParseableSourceFile(`src/a${ext}`)).toBe(true);
  });

  it.each([".md", ".json", ".png", ".css"])("rejects %s files", (ext) => {
    expect(isParseableSourceFile(`src/a${ext}`)).toBe(false);
  });
});
