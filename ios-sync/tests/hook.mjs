// Loader fuer node:test: ergaenzt fehlende Endungen bei relativen Imports,
// damit die src-Module (Metro-Stil, ohne ".ts") auch unter Node laden.
// Dasselbe Muster wie web/tests/hook.mjs, ohne dessen Stubs — hier gibt es
// nichts zu stubben, die geprueften Module importieren nichts Natives.
export async function resolve(spec, ctx, next) {
  if (spec.startsWith("./") || spec.startsWith("../")) {
    for (const k of [spec, spec + ".ts", spec + "/index.ts"]) {
      try {
        return await next(k, ctx);
      } catch {
        /* naechste Endung */
      }
    }
  }
  return next(spec, ctx);
}
