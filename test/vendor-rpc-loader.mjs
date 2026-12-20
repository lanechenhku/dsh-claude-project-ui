// Module loader hook for test/vendor-rpc-checks.mjs: resolve the DSH packages
// the vendored host imports to the local stub module.
const STUB_URL = new URL("./vendor-rpc-stubs.mjs", import.meta.url).href;
const STUBBED = new Set([
  "zod",
  "@deepseek-ai/schemastery",
  "@deepseek-ai/dsh-schemastery",
  "@deepseek-ai/dsh-llm",
  "@deepseek-ai/dsh-subagent",
  "@deepseek-ai/dsh-tools",
  "@deepseek-ai/dsh-storage-domain"
]);
export async function resolve(specifier, context, nextResolve) {
  if (STUBBED.has(specifier)) return { url: STUB_URL, shortCircuit: true };
  return nextResolve(specifier, context);
}
