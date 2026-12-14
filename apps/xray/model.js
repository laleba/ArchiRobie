export const storyHeight = 3.6;
export const levels = [
  { id: 0, name: "Ground", elevation: 0 },
  { id: 1, name: "Level 1", elevation: 3.6 },
  { id: 2, name: "Level 2", elevation: 7.2 },
];

export const layerDefs = {
  architecture: { name: "Architectural envelope", color: "#9eb5c3" },
  column: { name: "Column", plural: "Columns", color: "#ffac72" },
  beam: { name: "Beam", plural: "Beams", color: "#e18554" },
  wall: { name: "Shear wall", plural: "Shear walls", color: "#63c5bb" },
  slab: { name: "Slab", plural: "Slabs", color: "#9aaec6" },
  brace: { name: "Brace", plural: "Braces", color: "#77d4c8" },
};

export const structuralTypes = ["column", "beam", "wall", "slab", "brace"];

export const schemes = {
  concrete: {
    name: "Reinforced concrete", short: "Frame + shear wall", icon: "frame",
    lateral: "Reinforced concrete core walls",
    description: "Reinforced concrete columns and beams, slab and shear-wall core.",
    sections: {
      column: { label: "40 × 40 cm", size: [0.40, 0.40], material: "Reinforced concrete", note: "Rectangular section" },
      beam: { label: "30 × 55 cm", size: [0.30, 0.55], material: "Reinforced concrete", note: "Width × depth" },
      wall: { label: "25 cm", size: [0.25], material: "Reinforced concrete", note: "Wall thickness" },
      slab: { label: "18 cm", size: [0.18], material: "Reinforced concrete", note: "Slab thickness" },
    },
  },
  steel: {
    name: "Steel", short: "Frame + bracing", icon: "steel",
    lateral: "Steel braces on facade grids",
    description: "Steel columns and beams, composite slab and braced frames.",
    sections: {
      column: { label: "HEB 260", size: [0.26, 0.26], material: "Steel", note: "H section" },
      beam: { label: "IPE 360", size: [0.17, 0.36], material: "Steel", note: "I section" },
      slab: { label: "14 cm", size: [0.14], material: "Concrete + profiled steel deck", note: "Illustrative composite slab thickness" },
      brace: { label: "CHS 168.3 × 8 mm", size: [0.1683], material: "Steel", note: "Outside diameter × wall thickness" },
    },
  },
  hybrid: {
    name: "Hybrid", short: "Concrete + steel", icon: "hybrid",
    lateral: "Reinforced concrete core walls",
    description: "Reinforced concrete columns and walls, steel beams and composite slab.",
    sections: {
      column: { label: "40 × 40 cm", size: [0.40, 0.40], material: "Reinforced concrete", note: "Rectangular section" },
      beam: { label: "IPE 360", size: [0.17, 0.36], material: "Steel", note: "I section" },
      wall: { label: "25 cm", size: [0.25], material: "Reinforced concrete", note: "Wall thickness" },
      slab: { label: "16 cm", size: [0.16], material: "Concrete + profiled steel deck", note: "Illustrative composite slab thickness" },
    },
  },
};

export function isReference(spanX, spanY) {
  return spanX === 6 && spanY === 6;
}

export function fmt(value, decimals = 0) {
  return new Intl.NumberFormat("en-GB", {
    maximumFractionDigits: decimals,
    minimumFractionDigits: decimals,
  }).format(value);
}

function box(x, y, z, width, length, height) {
  return { x, y, z, width, length, height };
}

export function makeModel(schemeId, spanX, spanY) {
  const scheme = schemes[schemeId];
  const width = 3 * spanX;
  const length = 2 * spanY;
  const marksX = Array.from({ length: 4 }, (_, i) => i * spanX);
  const marksY = Array.from({ length: 3 }, (_, i) => i * spanY);
  const letters = ["A", "B", "C", "D"];
  const elements = [];
  const resolveAxis = (i, j) => letters[i] + (j + 1);

  for (const level of levels) {
    const bottom = level.elevation;
    const top = bottom + storyHeight;
    const deckBottom = top - scheme.sections.slab.size[0];
    function add(type, code, location, geometry, facts = []) {
      elements.push({
        id: code + "-" + (level.id + 1), type, level: level.id, location, geometry, facts,
        section: scheme.sections[type],
      });
    }

    const [columnX, columnY] = scheme.sections.column.size;
    for (const [i, x] of marksX.entries()) {
      for (const [j, y] of marksY.entries()) {
        const axis = resolveAxis(i, j);
        add("column", "K-" + axis, axis, box(x - columnX / 2, y - columnY / 2, bottom, columnX, columnY, deckBottom - bottom),
          [["Floor height", fmt(storyHeight, 2) + " m"]]);
      }
    }

    const [beamWidth, beamDepth] = scheme.sections.beam.size;
    for (const [j, y] of marksY.entries()) {
      marksX.slice(0, -1).forEach((x, i) => {
        const axis = resolveAxis(i, j) + "–" + resolveAxis(i + 1, j);
        add("beam", "B-" + resolveAxis(i, j) + "X", axis, box(x, y - beamWidth / 2, deckBottom - beamDepth, spanX, beamWidth, beamDepth),
          [["Grid span", fmt(spanX, 2) + " m"]]);
      });
    }
    for (const [i, x] of marksX.entries()) {
      marksY.slice(0, -1).forEach((y, j) => {
        const axis = resolveAxis(i, j) + "–" + resolveAxis(i, j + 1);
        add("beam", "B-" + resolveAxis(i, j) + "Y", axis, box(x - beamWidth / 2, y, deckBottom - beamDepth, beamWidth, spanY, beamDepth),
          [["Grid span", fmt(spanY, 2) + " m"]]);
      });
    }

    if (scheme.sections.wall) {
      const t = scheme.sections.wall.size[0];
      const walls = [
        { name: "West", x: spanX - t / 2, y: spanY, w: t, d: spanY / 2 },
        { name: "North", x: spanX, y: 1.5 * spanY - t / 2, w: spanX, d: t },
        { name: "East", x: 2 * spanX - t / 2, y: spanY, w: t, d: spanY / 2 },
      ];
      walls.forEach((wall, i) => {
        add("wall", "P-" + (i + 1), "Core · " + wall.name,
          box(wall.x, wall.y, bottom, wall.w, wall.d, deckBottom - bottom),
          [["Wall length", fmt(Math.max(wall.w, wall.d), 2) + " m"]]);
      });
    }

    marksX.slice(0, -1).forEach((x, i) => {
      marksY.slice(0, -1).forEach((y, j) => {
        const axis = resolveAxis(i, j) + "–" + resolveAxis(i + 1, j + 1);
        add("slab", "D-" + resolveAxis(i, j), axis,
          box(x, y, deckBottom, spanX, spanY, top - deckBottom),
          [["Panel", fmt(spanX, 2) + " × " + fmt(spanY, 2) + " m"]]);
      });
    });

    if (scheme.sections.brace) {
      const bracePlanes = [
        { label: "A1–B1", first: [0, 0], second: [spanX, 0] },
        { label: "D2–D3", first: [width, spanY], second: [width, length] },
      ];
      for (const [i, plane] of bracePlanes.entries()) {
        const diagonals = [[plane.first, plane.second], [plane.second, plane.first]];
        diagonals.forEach(([from, to], j) => {
          const start = [...from, bottom + 0.13];
          const end = [...to, deckBottom - beamDepth];
          const braceLength = Math.hypot(...start.map((axis, k) => end[k] - axis));
          add("brace", "X-" + (i + 1) + (j ? "B" : "A"), "Facade · " + plane.label,
            { start, end, diameter: scheme.sections.brace.size[0] }, [["Illustrative length", fmt(braceLength, 2) + " m"]]);
        });
      }
    }
  }
  return { scheme, elements, width, length, spanX, spanY, marksX, marksY, totalHeight: levels.length * storyHeight };
}

export function eligibleElements(model, level, visibility) {
  return model.elements.filter(element => (level === "all" || element.level === level) && visibility[element.type]);
}

export function representative(elements, type, level) {
  const list = elements.filter(element => element.type === type && (level === "all" || level === element.level));
  if (type === "column") return list.find(element => element.id.startsWith("K-B2-")) ?? list[0];
  if (type === "beam") return list.find(element => element.id.startsWith("B-B2X-")) ?? list[0];
  if (type === "wall") return list.find(element => element.id.startsWith("P-2-")) ?? list[0];
  if (type === "slab") return list.find(element => element.id.startsWith("D-B2-")) ?? list[0];
  return list[0];
}
