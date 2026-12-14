import * as library from "./vendor/web-ifc-api.js";
import { readIfcMassing } from "./ifc-read.js?v=11";
import { rectangularEnvelope } from "./massing-model.js?v=11";

self.addEventListener("message", async ({ data }) => {
  try {
    const api = new library.IfcAPI();
    api.SetWasmPath(new URL("./vendor/", import.meta.url).href, true);
    await api.Init(undefined, true);
    api.SetLogLevel(6);
    const points = readIfcMassing(api, library, new Uint8Array(await data.arrayBuffer()));
    self.postMessage({ dimensions: rectangularEnvelope(points) });
  } catch (error) {
    self.postMessage({ error: error.message || "The massing could not be read." });
  }
});
