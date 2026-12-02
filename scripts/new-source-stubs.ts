/**
 * Typed stubs for `npm run new:source` (scripts/new-source.ts), read from the contracts themselves with the TypeScript
 * checker, so a new source's server.ts and test always match the capabilities as they are now.
 *
 * stubFor writes a value of a type: each required method a stub that throws "not built yet", each required field a
 * placeholder, and the optional ones named in a comment. fixturesFor writes the arguments a contract kit takes.
 */
import ts from "typescript";
import { readdirSync } from "node:fs";
import { join } from "node:path";

/** Placeholders the stubs use: the generated file declares both. */
export const NOT_BUILT = "notBuilt";
export const TODO = "TODO";

/** Each capability's contract kit, where it has one: the file in lib/capabilities/ and the function a test calls. */
export const KITS: Readonly<Record<string, { file: string; fn: string }>> = {
  weather: { file: "weather", fn: "weatherContract" },
  geocode: { file: "geocode", fn: "geocodeContract" },
  fx: { file: "fx", fn: "fxContract" },
  "search.web": { file: "search", fn: "webSearchContract" },
  "map.tiles": { file: "maps", fn: "mapTilesContract" },
  art: { file: "art", fn: "artContract" },
  metadata: { file: "metadata", fn: "metadataContract" },
  genres: { file: "genres", fn: "genresContract" },
  transactions: { file: "transactions", fn: "transactionsContract" },
  energy: { file: "energy", fn: "energyContract" },
  vehicle: { file: "vehicle", fn: "vehicleContract" },
  health: { file: "health", fn: "healthContract" },
  appliances: { file: "appliances", fn: "appliancesContract" },
  flights: { file: "flights", fn: "flightsContract" },
  "transit.route": { file: "transit", fn: "routeContract" },
  "transit.lines": { file: "transit", fn: "linesContract" },
  "transit.departures": { file: "transit", fn: "departuresContract" },
  mail: { file: "mail", fn: "mailContract" },
  calendar: { file: "calendar", fn: "calendarContract" },
  work: { file: "work", fn: "workContract" },
  documents: { file: "documents", fn: "documentsContract" },
  plays: { file: "plays", fn: "playsContract" },
  parcels: { file: "parcels", fn: "carrierContract" },
};

/** What a fixture is when the kit's parameter is one of these. */
export interface FixtureNames {
  label: string;
  /** The implementation stub's name, by capability. */
  implementation: string;
}

export interface Contracts {
  /** Capabilities with an implementation to write, and the file that declares it (lib/capabilities/<x>.server.ts). */
  implemented: Map<string, string>;
  /** A value of the capability's implementation type. */
  capability(cap: string, indent: string, prefer?: string[]): string;
  /** What the manifest says about the capability (CapabilityMeta), or `{}` for a capability that's only a tag. */
  meta(cap: string, indent: string): string;
  /** A direct adapter, a settings server and an import server: the other parts of a server module. */
  part(name: "DirectAdapter" | "SettingsServer" | "ImportServer" | "Importer", indent: string, force?: string[]): string;
  /** The kit call's arguments, or null when the capability has no kit. */
  fixtures(cap: string, names: FixtureNames, indent: string): string | null;
}

const VIRTUAL = "__new_source_contracts.ts";

/** Load the contracts once (a few seconds: the checker reads everything they reach). */
export function loadContracts(root: string): Contracts {
  const caps = join(root, "lib/capabilities");
  const servers = readdirSync(caps).filter((f) => f.endsWith(".server.ts"));
  const kits = [...new Set(Object.values(KITS).map((k) => k.file))];
  const text = [
    `import type { CapabilityImplementations } from "./netlify/lib/sources";`,
    `import type { DirectAdapter } from "./netlify/lib/connectors/direct";`,
    `import type { SettingsServer } from "./netlify/lib/source-settings";`,
    `import type { ImportServer } from "./netlify/lib/days/importer";`,
    `import type { Importer } from "./lib/capabilities/importer";`,
    `import type { CapabilityMeta } from "./lib/sources/types";`,
    ...servers.map((f) => `import type {} from "./lib/capabilities/${f.replace(/\.ts$/, "")}";`),
    ...kits.map((k, i) => `import * as kit${i} from "./lib/capabilities/${k}.test-kit";`),
    `export type Parts = { DirectAdapter: DirectAdapter; SettingsServer: SettingsServer; ImportServer: ImportServer; Importer: Importer };`,
    `export type Caps = CapabilityImplementations;`,
    `export type Metas = CapabilityMeta;`,
    `export const kits = { ${kits.map((k, i) => `${JSON.stringify(k)}: kit${i}`).join(", ")} };`,
  ].join("\n");
  const options: ts.CompilerOptions = { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, moduleResolution: ts.ModuleResolutionKind.Bundler, strict: true, skipLibCheck: true, noEmit: true, esModuleInterop: true, resolveJsonModule: true, lib: ["lib.es2022.d.ts", "lib.dom.d.ts"] };
  const host = ts.createCompilerHost(options);
  const virtual = join(root, VIRTUAL);
  const getSourceFile = host.getSourceFile.bind(host);
  host.getSourceFile = (name, lang, ...rest) => (name === virtual ? ts.createSourceFile(name, text, lang) : getSourceFile(name, lang, ...rest));
  const fileExists = host.fileExists.bind(host);
  host.fileExists = (name) => name === virtual || fileExists(name);
  const program = ts.createProgram([virtual], options, host);
  const checker = program.getTypeChecker();
  const sf = program.getSourceFile(virtual)!;
  const exports = checker.getExportsOfModule(checker.getSymbolAtLocation(sf)!);
  const exported = (name: string) => exports.find((s) => s.name === name)!;
  const typeOf = (alias: string) => checker.getDeclaredTypeOfSymbol(exported(alias));
  const capsType = typeOf("Caps");
  const partsType = typeOf("Parts");
  const metasType = typeOf("Metas");
  const kitsType = checker.getTypeOfSymbolAtLocation(exported("kits"), sf);

  const implemented = new Map<string, string>();
  for (const p of capsType.getProperties()) implemented.set(p.name, p.declarations?.[0]?.getSourceFile().fileName.replace(`${root}/`, "") ?? "");

  const propType = (t: ts.Type, name: string) => {
    const p = t.getProperty(name);
    return p ? checker.getTypeOfSymbol(p) : undefined;
  };
  const implTypes = new Map<string, ts.Type>();
  for (const cap of implemented.keys()) implTypes.set(cap, propType(capsType, cap)!);

  const write = new Writer(checker);
  return {
    implemented,
    capability: (cap, indent, prefer = []) => write.value(implTypes.get(cap)!, indent, cap, 0, [], prefer),
    meta: (cap, indent) => {
      const t = propType(metasType, cap);
      return t ? write.value(t, indent, cap, 0) : "{}";
    },
    part: (name, indent, force = []) => write.value(propType(partsType, name)!, indent, name, 0, force),
    fixtures(cap, names, indent) {
      const kit = KITS[cap];
      if (!kit) return null;
      const fn = propType(propType(kitsType, kit.file)!, kit.fn);
      const sig = fn?.getCallSignatures()[0];
      if (!sig) return null;
      const impl = implTypes.get(cap);
      return sig.parameters
        .map((p) => {
          const t = checker.getTypeOfSymbol(p);
          if (t.flags & ts.TypeFlags.String) return JSON.stringify(names.label);
          return write.fixture(t, indent, p.name, { impl, names }, 0);
        })
        .join(", ");
    },
  };
}

const IDENT = /^[A-Za-z_$][A-Za-z0-9_$]*$/;
const key = (name: string) => (IDENT.test(name) ? name : JSON.stringify(name));

class Writer {
  constructor(private checker: ts.TypeChecker) {}

  private required(t: ts.Type): ts.Symbol[] {
    return t.getProperties().filter((p) => !(p.flags & ts.SymbolFlags.Optional));
  }
  private optional(t: ts.Type): string[] {
    return t.getProperties().filter((p) => p.flags & ts.SymbolFlags.Optional).map((p) => p.name);
  }
  private isPromise(t: ts.Type): boolean {
    const s = t.getSymbol()?.name;
    return s === "Promise" || (t.isUnion() && t.types.some((x) => x.getSymbol()?.name === "Promise"));
  }
  private params(sig: ts.Signature): string {
    return sig.parameters
      .map((p) => {
        const d = p.valueDeclaration;
        const name = d && ts.isParameter(d) && ts.isIdentifier(d.name) ? d.name.text : p.name.startsWith("__") ? "input" : p.name;
        return d && ts.isParameter(d) && d.dotDotDotToken ? `..._${name}` : `_${name}`;
      })
      .join(", ");
  }
  private primitive(t: ts.Type, field: string): string | null {
    const f = t.flags;
    if (t.isStringLiteral()) return JSON.stringify(t.value);
    if (t.isNumberLiteral()) return String(t.value);
    if (f & ts.TypeFlags.BooleanLiteral) return this.checker.typeToString(t);
    if (f & ts.TypeFlags.String) return /^(id|source|provider)$/.test(field) ? "manifest.id" : '""';
    if (f & ts.TypeFlags.Number) return "0";
    if (f & ts.TypeFlags.Boolean) return "false";
    if (f & (ts.TypeFlags.Undefined | ts.TypeFlags.Void)) return "undefined";
    if (f & ts.TypeFlags.Null) return "null";
    if (t.isUnion()) {
      if (t.types.some((x) => x.flags & ts.TypeFlags.Null)) return "null";
      if (t.types.every((x) => x.flags & ts.TypeFlags.BooleanLiteral)) return "false";
      const lit = t.types.find((x) => x.isStringLiteral() || x.isNumberLiteral());
      if (lit) return this.primitive(lit, field);
    }
    if (this.checker.isArrayType(t)) return "[]";
    if (t.getSymbol()?.name === "RegExp") return "/^$/";
    return null;
  }

  /** A value of `t` for a server module: methods that throw, fields with placeholders. */
  value(t: ts.Type, indent: string, path: string, depth: number, force: readonly string[] = [], prefer: readonly string[] = []): string {
    const sigs = t.getCallSignatures();
    if (sigs.length) {
      const sig = sigs[0];
      return `${this.isPromise(sig.getReturnType()) ? "async " : ""}(${this.params(sig)}) => ${NOT_BUILT}(${JSON.stringify(path)})`;
    }
    const prim = this.primitive(t, path.split(".").pop() ?? "");
    if (prim !== null) return prim;
    // A union of shapes (an hourly check or an import): the one with a preferred field, else the first.
    const shapes = t.isUnion() ? t.types.filter((x) => x.getProperties().length) : [t];
    const shape = shapes.find((x) => this.required(x).some((p) => prefer.includes(p.name))) ?? shapes[0];
    if (!shape || !shape.getProperties().length || depth > 3 || shape.getSymbol()?.name === "Map" || shape.getSymbol()?.name === "Set") return `${TODO} /* ${this.short(t)} */`;
    const inner = `${indent}  `;
    const props = [...this.required(shape), ...shape.getProperties().filter((p) => force.includes(p.name))];
    const lines = props.map((p) => `${inner}${key(p.name)}: ${this.value(this.checker.getNonNullableType(this.checker.getTypeOfSymbol(p)), inner, `${path}.${p.name}`, depth + 1)},`);
    const opt = this.optional(shape).filter((n) => !force.includes(n));
    if (opt.length) lines.push(`${inner}// Optional: ${opt.join(", ")}.`);
    return `{\n${lines.join("\n")}\n${indent}}`;
  }

  /** A contract kit's fixture: the manifest, the stub, its hosts, and made-up answers left for the contributor. */
  fixture(t: ts.Type, indent: string, field: string, ctx: { impl?: ts.Type; names: FixtureNames }, depth: number): string {
    if (ctx.impl && (t === ctx.impl || this.checker.isTypeAssignableTo(ctx.impl, t)) && !(t.flags & ts.TypeFlags.Any) && t.getProperties().length) return ctx.names.implementation;
    if (field === "manifest") return "manifest";
    if (field === "hosts") return "[...manifest.hosts]";
    if (field === "server") return "server";
    const sigs = t.getCallSignatures();
    if (sigs.length) {
      const ret = sigs[0].getReturnType();
      if (ret.flags & ts.TypeFlags.Void) return `() => {} /* ${TODO} */`;
      if (this.isPromise(ret)) return `async () => ${TODO} /* ${this.short(ret)} */`;
      const nullable = ret.flags & (ts.TypeFlags.Null | ts.TypeFlags.Unknown | ts.TypeFlags.Any) || (ret.isUnion() && ret.types.some((x) => x.flags & ts.TypeFlags.Null));
      return nullable ? `() => null /* ${TODO}: the service's answer, made up */` : `${TODO} /* ${this.short(t)} */`;
    }
    const prim = this.primitive(t, field);
    if (prim !== null) return prim === '""' ? `"" /* ${TODO} */` : prim;
    if (!t.getProperties().length && t.getStringIndexType()) return `{} /* ${TODO}: ${this.short(t)} */`;
    if (depth > 3 || !t.getProperties().length || t.isUnion()) return `${TODO} /* ${this.short(t)} */`;
    const inner = `${indent}  `;
    const lines = this.required(t).map((p) => {
      const v = this.fixture(this.checker.getTypeOfSymbol(p), inner, p.name, ctx, depth + 1);
      return `${inner}${v === p.name ? v : `${key(p.name)}: ${v}`},`;
    });
    const opt = this.optional(t);
    if (opt.length) lines.push(`${inner}// Optional: ${opt.join(", ")}.`);
    return `{\n${lines.join("\n")}\n${indent}}`;
  }

  private short(t: ts.Type): string {
    const s = this.checker.typeToString(t, undefined, ts.TypeFormatFlags.NoTruncation);
    return (s.length > 80 ? `${s.slice(0, 77)}...` : s).replace(/\*\//g, "* /");
  }
}
