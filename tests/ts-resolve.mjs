// Lets node load the app's TypeScript modules directly in tests: resolves extension-less relative imports
// and "@/..." to .ts / .tsx files.  Use with: node --import ./tests/ts-resolve.mjs ...
import { register } from "node:module";
import { existsSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

if (!globalThis.__tsResolveHooks) {
  globalThis.__tsResolveHooks = true;
  register(import.meta.url, { data: { root: path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..") } });
}

let root;
export function initialize(data) {
  root = data?.root;
}
export async function resolve(specifier, context, next) {
  let base = null;
  if (specifier.startsWith("@/")) base = path.join(root, specifier.slice(2));
  else if ((specifier.startsWith("./") || specifier.startsWith("../")) && context.parentURL?.startsWith("file:") && !path.extname(specifier))
    base = path.resolve(path.dirname(fileURLToPath(context.parentURL)), specifier);
  if (base) for (const ext of [".ts", ".tsx", "/index.ts"]) if (existsSync(base + ext)) return next(pathToFileURL(base + ext).href, context);
  return next(specifier, context);
}
