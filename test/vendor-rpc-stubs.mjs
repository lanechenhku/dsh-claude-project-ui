// Minimal stubs for the host packages vendor/dsh-threads/dist/index.js imports.
// Only used by test/vendor-rpc-checks.mjs so the real patched host half can be
// loaded and its RPC handlers exercised without installing the DSH packages.

function schema() {
  const proxy = new Proxy(function () {}, {
    get(_target, key) {
      if (key === "safeParse") return (payload) => ({ success: true, data: payload });
      if (key === "parse") return (payload) => payload;
      if (key === "then") return undefined;
      return proxy;
    },
    apply() {
      return proxy;
    }
  });
  return proxy;
}

export const z = schema();
export default schema();
export const boundContextSummary = (value) => value;
export const createUserMessage = (message) => message;
export const finalAssistantOutput = () => "";
export const defineTool = (spec) => spec;
export const defineDomain = (domain) => domain;
export const domainTable = (table) => table;
