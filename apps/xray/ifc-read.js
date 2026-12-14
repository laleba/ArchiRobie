const typeNames = [
  "IFCWALL", "IFCWALLSTANDARDCASE", "IFCSLAB", "IFCROOF", "IFCDOOR", "IFCWINDOW",
  "IFCCURTAINWALL", "IFCPLATE", "IFCMEMBER", "IFCCOLUMN", "IFCBEAM", "IFCFOOTING",
  "IFCSTAIR", "IFCSTAIRFLIGHT", "IFCRAILING", "IFCOPENINGELEMENT",
];
const columnAndBeamSubtypes = {
  IFCCOLUMNSTANDARDCASE: "IFCCOLUMN",
  IFCBEAMSTANDARDCASE: "IFCBEAM",
};

const idsOf = (api, id, type) => {
  const ids = api.GetLineIDsWithType(id, type);
  return Array.from({ length: ids.size() }, (_, i) => ids.get(i));
};
const val = attribute => attribute?.value;
const metricPrefixes = {
  EXA:1e18,PETA:1e15,TERA:1e12,GIGA:1e9,MEGA:1e6,KILO:1e3,HECTO:1e2,DECA:1e1,
  DECI:1e-1,CENTI:1e-2,MILLI:1e-3,MICRO:1e-6,NANO:1e-9,PICO:1e-12,FEMTO:1e-15,ATTO:1e-18,
};

function metresPerUnit(api, model, library) {
  const deref = handle => handle ? api.GetLine(model, val(handle)) : null;
  const [key] = idsOf(api, model, library.IFCPROJECT);
  if (key == null) return 1;
  const project = api.GetLine(model, key);
  const units = deref(project.UnitsInContext)?.Units ?? [];
  const length = units.map(deref).find(unit => val(unit?.UnitType) === "LENGTHUNIT");
  if (!length) return 1;
  if (val(length.Name) === "METRE") return metricPrefixes[val(length.Prefix)] ?? 1;
  const conversion = deref(length.ConversionFactor);
  const multiplier = val(conversion?.ValueComponent);
  const base = deref(conversion?.UnitComponent);
  return Number.isFinite(multiplier) && val(base?.Name) === "METRE" ?
    multiplier * (metricPrefixes[val(base.Prefix)] ?? 1) : 1;
}

const forEachPart = (parts, apply) => {
  for (let i = 0; i < parts.size(); i++) apply(parts.get(i));
};

function appendTriangles(api, id, part, destination, bounds) {
  const geom = api.GetGeometry(id, part.geometryExpressID);
  try {
    const vertices = api.GetVertexArray(geom.GetVertexData(), geom.GetVertexDataSize());
    const indices = api.GetIndexArray(geom.GetIndexData(), geom.GetIndexDataSize());
    const m = part.flatTransformation;
    const next = new Float64Array(vertices.length / 2);
    for (let i = 0; i < vertices.length; i += 6) {
      const x = vertices[i], y = vertices[i + 1], z = vertices[i + 2];
      const j = i / 2;
      next[j] = m[0] * x + m[4] * y + m[8] * z + m[12];
      next[j + 1] = m[1] * x + m[5] * y + m[9] * z + m[13];
      next[j + 2] = m[2] * x + m[6] * y + m[10] * z + m[14];
    }
    for (let i = 0; i + 2 < indices.length; i += 3) {
      const a = indices[i] * 3, b = indices[i + 1] * 3, c = indices[i + 2] * 3;
      if (![a, b, c].every(k => Number.isFinite(next[k]) && Number.isFinite(next[k + 1]) && Number.isFinite(next[k + 2]))) continue;
      for (const k of [a, b, c]) {
        for (let j = 0; j < 3; j++) {
          const v = next[k + j];
          destination.push(v);
          bounds[j] = Math.min(bounds[j], v);
          bounds[j + 3] = Math.max(bounds[j + 3], v);
        }
      }
    }
  } finally {
    geom.delete();
  }
}

export function readIfc(api, library, bytes, status = () => {}) {
  const id = api.OpenModel(bytes, { COORDINATE_TO_ORIGIN: false });
  if (id < 0) throw new Error("Could not open the IFC file. Select an exported .ifc file.");
  try {
    const schema = api.GetModelSchema(id);
    const unit = metresPerUnit(api, id, library);
    const levels = idsOf(api, id, library.IFCBUILDINGSTOREY).map(key => {
      const line = api.GetLine(id, key);
      const placement = api.GetLine(id, val(line.ObjectPlacement));
      const relative = api.GetLine(id, val(placement?.RelativePlacement));
      const location = api.GetLine(id, val(relative?.Location));
      const placementZ = val(location?.Coordinates?.[2]);
      const elevation = val(line.Elevation) ?? placementZ;
      return { key, name: val(line.Name) ?? ("Level #" + key), elevation: typeof elevation === "number" ? elevation * unit : NaN };
    }).filter(level => Number.isFinite(level.elevation)).sort((a, b) => a.elevation - b.elevation);
    const gridCount = idsOf(api, id, library.IFCGRID).length;
    const analytical = {
      models: idsOf(api,id,library.IFCSTRUCTURALANALYSISMODEL).length,
      connections: ["IFCSTRUCTURALPOINTCONNECTION","IFCSTRUCTURALCURVECONNECTION","IFCSTRUCTURALSURFACECONNECTION"]
        .reduce((total,name)=>total+idsOf(api,id,library[name]).length,0),
      footing: ["IFCFOOTING","IFCPILE"].reduce((total,name)=>total+idsOf(api,id,library[name]).length,0),
    };
    const types = Object.fromEntries(typeNames.map(name => [library[name], name]));
    const counts = Object.fromEntries(typeNames.map(name => [name, idsOf(api, id, library[name]).length]));
    for (const [subtype, base] of Object.entries(columnAndBeamSubtypes)) {
      const type = library[subtype];
      types[type] = base;
      counts[base] += idsOf(api, id, type).length;
    }
    const skip = new Set(["IFCOPENINGELEMENT"]);
    status("Reading walls, slabs and architectural geometry.");
    const elements = [];
    let drawn = 0;
    api.StreamAllMeshesWithTypes(id, Object.keys(types).map(Number), mesh => {
      const key = mesh.expressID;
      const type = types[api.GetLineType(id, key)];
      const points = [];
      const bounds = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
      forEachPart(mesh.geometries, part => appendTriangles(api, id, part, points, bounds));
      if (!points.length) return;
      const line = counts[type] < 350 ? api.GetLine(id, key) : null;
      elements.push({
        key, type, points, bounds, visible: !skip.has(type),
        name: val(line?.Name), predefined: val(line?.PredefinedType),
      });
      if (++drawn % 160 === 0) status(drawn + " elements have geometry ready.");
    });
    const solid = elements.filter(element => element.visible);
    if (!solid.length) throw new Error("No displayable architectural geometry was found in this IFC file.");
    const bounds = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
    for (const element of solid) {
      for (let j = 0; j < 3; j++) {
        bounds[j] = Math.min(bounds[j], element.bounds[j]);
        bounds[j + 3] = Math.max(bounds[j + 3], element.bounds[j + 3]);
      }
    }
    const origin = [(bounds[0] + bounds[3]) / 2, 0, (bounds[2] + bounds[5]) / 2];
    for (const element of elements) {
      element.points = Float32Array.from(element.points, (value, i) => value - origin[i % 3]);
      element.bounds = element.bounds.map((value, i) => value - origin[i % 3]);
    }
    return { schema, levels, gridCount, counts, elements, analytical, bounds: bounds.map((value, i) => value - origin[i % 3]), origin };
  } finally {
    api.CloseModel(id);
  }
}

export function readIfcMassing(api, library, bytes) {
  const id = api.OpenModel(bytes, { COORDINATE_TO_ORIGIN: false });
  if (id < 0) throw new Error("Could not open the IFC file.");
  try {
    const proxyType = library.IFCBUILDINGELEMENTPROXY;
    const candidates = idsOf(api, id, proxyType);
    if (candidates.length !== 1) {
      throw new Error("Select a single Morph in Archicad and export it as IFC. Morph/Proxy elements found: " + candidates.length + ".");
    }
    const flat = [];
    const bounds = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
    api.StreamAllMeshesWithTypes(id, [proxyType], mesh => {
      forEachPart(mesh.geometries, part => appendTriangles(api, id, part, flat, bounds));
    });
    const points = [];
    for (let i = 0; i < flat.length; i += 3) points.push([flat[i], -flat[i + 2], flat[i + 1]]);
    return points;
  } finally {
    api.CloseModel(id);
  }
}
