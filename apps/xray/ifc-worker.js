import * as library from "./vendor/web-ifc-api.js";
import { readIfc } from "./ifc-read.js?v=11";

self.addEventListener("message", async event => {
  const status = text => self.postMessage({ type: "progress", text });
  try {
    status("Initializing the IFC reader.");
    const api = new library.IfcAPI();
    api.SetWasmPath(new URL("./vendor/", import.meta.url).href, true);
    await api.Init(undefined, true);
    api.SetLogLevel(6);
    const bytes = new Uint8Array(await event.data.arrayBuffer());
    status("Opening the IFC file.");
    const model = readIfc(api, library, bytes, status);
    const transfers = model.elements.map(element => element.points.buffer);
    self.postMessage({ type: "model", model }, transfers);
  } catch (error) {
    self.postMessage({ type: "error", text: error.message || "Could not read the IFC file." });
  }
});
