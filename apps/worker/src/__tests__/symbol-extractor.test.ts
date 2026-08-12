import { describe, expect, it } from "vitest";
import { extractTopLevelSymbols, extractNamedImports, spanReferencesName } from "../pipeline/symbol-extractor.js";

describe("extractTopLevelSymbols", () => {
  it("extracts a function declaration and its brace-balanced span", () => {
    const source = ["function add(a, b) {", "  return a + b;", "}"].join("\n");
    const symbols = extractTopLevelSymbols(source);
    expect(symbols).toEqual([{ name: "add", kind: "function", startLine: 1, endLine: 3 }]);
  });

  it("extracts an exported class declaration", () => {
    const source = ["export class Widget {", "  render() {", "    return null;", "  }", "}"].join("\n");
    const symbols = extractTopLevelSymbols(source);
    expect(symbols).toEqual([{ name: "Widget", kind: "class", startLine: 1, endLine: 5 }]);
  });

  it("extracts an exported const arrow function", () => {
    const source = ["export const double = (x) => {", "  return x * 2;", "}"].join("\n");
    const symbols = extractTopLevelSymbols(source);
    expect(symbols).toEqual([{ name: "double", kind: "function", startLine: 1, endLine: 3 }]);
  });

  it("ignores a non-exported const (not a top-level symbol by this heuristic)", () => {
    const source = "const helper = () => { return 1; };";
    expect(extractTopLevelSymbols(source)).toEqual([]);
  });

  it("extracts multiple symbols in one file with correct independent spans", () => {
    const source = ["function a() {", "  return 1;", "}", "", "function b() {", "  return 2;", "}"].join("\n");
    const symbols = extractTopLevelSymbols(source);
    expect(symbols).toEqual([
      { name: "a", kind: "function", startLine: 1, endLine: 3 },
      { name: "b", kind: "function", startLine: 5, endLine: 7 }
    ]);
  });

  it("handles a default export function", () => {
    const source = ["export default function handler() {", "  return true;", "}"].join("\n");
    expect(extractTopLevelSymbols(source)).toEqual([{ name: "handler", kind: "function", startLine: 1, endLine: 3 }]);
  });

  it("returns an empty array for source with no top-level symbols", () => {
    expect(extractTopLevelSymbols("export const x = 1;")).toEqual([]);
  });
});

describe("extractNamedImports", () => {
  it("extracts named imports with their local binding names", () => {
    expect(extractNamedImports(`import { helper, other } from './helper';`)).toEqual([
      { specifier: "./helper", names: ["helper", "other"] }
    ]);
  });

  it("uses the local alias name for a renamed import", () => {
    expect(extractNamedImports(`import { helper as h } from './helper';`)).toEqual([{ specifier: "./helper", names: ["h"] }]);
  });

  it("extracts a default import's local name", () => {
    expect(extractNamedImports(`import Widget from './widget';`)).toEqual([{ specifier: "./widget", names: ["Widget"] }]);
  });

  it("extracts a default + named combination", () => {
    expect(extractNamedImports(`import Widget, { helper } from './widget';`)).toEqual([
      { specifier: "./widget", names: ["Widget", "helper"] }
    ]);
  });

  it("extracts a namespace import", () => {
    expect(extractNamedImports(`import * as utils from './utils';`)).toEqual([{ specifier: "./utils", names: ["utils"] }]);
  });

  it("records a side-effect-only import with no bindings", () => {
    expect(extractNamedImports(`import './styles.css';`)).toEqual([{ specifier: "./styles.css", names: [] }]);
  });

  it("drops non-relative (package) imports", () => {
    expect(extractNamedImports(`import React from 'react';`)).toEqual([]);
  });
});

describe("spanReferencesName", () => {
  it("returns true when the name is referenced inside the span", () => {
    const lines = ["function consumer() {", "  return helper();", "}"];
    const symbol = { name: "consumer", kind: "function" as const, startLine: 1, endLine: 3 };
    expect(spanReferencesName(lines, symbol, "helper")).toBe(true);
  });

  it("returns false when the name never appears in the span", () => {
    const lines = ["function consumer() {", "  return 42;", "}"];
    const symbol = { name: "consumer", kind: "function" as const, startLine: 1, endLine: 3 };
    expect(spanReferencesName(lines, symbol, "helper")).toBe(false);
  });

  it("does not match a substring of a longer identifier (word boundary)", () => {
    const lines = ["function consumer() {", "  return helperFunction();", "}"];
    const symbol = { name: "consumer", kind: "function" as const, startLine: 1, endLine: 3 };
    expect(spanReferencesName(lines, symbol, "helper")).toBe(false);
  });

  it("ignores a mention on the declaration line itself", () => {
    const lines = ["function helper() {", "  return 1;", "}"];
    const symbol = { name: "helper", kind: "function" as const, startLine: 1, endLine: 3 };
    expect(spanReferencesName(lines, symbol, "helper")).toBe(false);
  });
});
