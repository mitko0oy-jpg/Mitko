// Isolate the integration server. A test DNS failure is simulated locally.
const original = globalThis.fetch;
globalThis.fetch = async (input, options) => {
  const url = new URL(input instanceof Request ? input.url : input);
  if (!["127.0.0.1","localhost","[::1]"].includes(url.hostname))
    throw new TypeError("External fetch disabled in local tests");
  return original(input,{...options,redirect:"error"});
};
