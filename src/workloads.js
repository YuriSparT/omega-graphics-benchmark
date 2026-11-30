import { makeCube } from "./scene.js";

export const VERSION = "procedural-3";

export const PROFILES = Object.freeze([
  "Low", "Medium", "High", "Ultra", "Extreme"
]);

export const SCENARIOS = Object.freeze([
  "Geometry", "Lighting", "Transparency", "Particles",
  "Instancing", "Textures", "Shader complexity"
]);

export const RESOLUTIONS = Object.freeze({
  720: [1280, 720],
  1080: [1920, 1080],
  1440: [2560, 1440],
  2160: [3840, 2160]
});

export const LIMITS = Object.freeze({
  maxInstances: 65536,
  maxTriangles: 2000000,
  maxIterations: 64,
  maxPixels: 3840 * 2160,
  maxJobs: 40,
  maxSeconds: 60,
  batchSize: 8,
  maxSamples: 120000
});

function cubeMesh() {
  const original = makeCube();
  const uv = [[0,0],[1,0],[1,1],[0,0],[1,1],[0,1]];
  const result = [];

  for (let i = 0; i < 36; i++) {
    result.push(
      ...original.slice(i * 6, i * 6 + 6),
      ...uv[i % 6]
    );
  }

  return new Float32Array(result);
}

function sphereMesh(detail) {
  const result = [];
  const longitude = detail * 2;

  function point(i, j) {
    const a = Math.PI * i / detail;
    const b = Math.PI * 2 * j / longitude;
    const p = [
      Math.sin(a) * Math.cos(b),
      Math.cos(a),
      Math.sin(a) * Math.sin(b)
    ];

    return [...p, ...p, j / longitude, i / detail];
  }

  for (let i = 0; i < detail; i++) {
    for (let j = 0; j < longitude; j++) {
      const a = point(i, j);
      const b = point(i + 1, j);
      const c = point(i + 1, j + 1);
      const d = point(i, j + 1);
      result.push(...a, ...b, ...c, ...a, ...c, ...d);
    }
  }

  return new Float32Array(result);
}

function quadMesh() {
  const result = [];

  for (const [x,y,u,v] of [
    [-1,-1,0,0], [1,-1,1,0], [1,1,1,1],
    [-1,-1,0,0], [1,1,1,1], [-1,1,0,1]
  ]) {
    result.push(x,y,0,0,0,-1,u,v);
  }

  return new Float32Array(result);
}

function instances(count, scenario) {
  let seed = 987654321;

  function random() {
    seed = (Math.imul(seed,1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }

  const data = new Float32Array(count * 8);
  const layerSize = Math.min(count, 576);
  const columns = Math.ceil(Math.sqrt(layerSize * 16 / 9));
  const rows = Math.ceil(layerSize / columns);
  const spacing = Math.min(28 / columns, 15 / rows);

  const overlap =
    scenario === "Transparency" || scenario === "Particles";

  for (let i = 0; i < count; i++) {
    const cell = i % layerSize;
    const layer = Math.floor(i / layerSize);

    data.set([
      (cell % columns - (columns - 1) / 2) * spacing,
      (Math.floor(cell / columns) - (rows - 1) / 2) * spacing,
      22 + layer * 0.7,
      random() * Math.PI * 2,
      0.15 + random() * 0.8,
      0.15 + random() * 0.8,
      0.15 + random() * 0.8,
      spacing * (overlap ? 0.72 : 0.38 + random() * 0.12)
    ], i * 8);
  }

  return data;
}

export function workload(scenario, profile) {
  const level = PROFILES.indexOf(profile);
  const id = SCENARIOS.indexOf(scenario);

  if (level < 0 || id < 0) {
    throw new Error("Unknown workload.");
  }

  let count = [128,256,512,2048,4096][level];
  let loops = 1;
  let mesh = cubeMesh();

  switch (scenario) {
    case "Geometry":
      count = [32,64,128,256,384][level];
      mesh = sphereMesh([8,12,16,24,32][level]);
      break;

    case "Lighting":
      loops = [2,4,8,16,64][level];
      break;

    case "Transparency":
      count = [512,2048,8192,32768,65536][level];
      break;

    case "Particles":
      mesh = quadMesh();
      count = [512,2048,8192,32768,65536][level];
      break;

    case "Instancing":
      count = [512,2048,8192,32768,65536][level];
      break;

    case "Textures":
      loops = [1,2,4,16,32][level];
      break;

    case "Shader complexity":
      mesh = quadMesh();
      count = 1;
      loops = [4,8,16,32,64][level];
      break;
  }

  const vertices = mesh.length / 8;
  const triangles = vertices / 3 * count;

  if (
    count > LIMITS.maxInstances ||
    triangles > LIMITS.maxTriangles ||
    loops > LIMITS.maxIterations
  ) {
    throw new Error("Workload exceeds safety limits.");
  }

  return {
    scenario,
    profile,
    id,
    count,
    loops,
    vertices,
    triangles,
    mesh,
    instances: instances(count, scenario),
    transparent: id === 2 || id === 3
  };
}

export function makeTexture() {
  const size = 256;
  const pixels = new Uint8Array(size * size * 4);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      const checker = ((x >> 4) ^ (y >> 4)) & 1;

      pixels[i] = checker ? 220 : 70;
      pixels[i + 1] = (x * 3 + y * 5) & 255;
      pixels[i + 2] = checker ? 90 : 190;
      pixels[i + 3] = 255;
    }
  }

  return { size, pixels };
}


// Fixed and reproducible batch policy shared by both APIs.
export function batchSizeFor(job) {
  const level = PROFILES.indexOf(job.preset);

  if (level < 0) throw new Error("Unknown profile");

  const pixels = job.width * job.height;

  if (!Number.isFinite(pixels) || pixels < 1 ||
      pixels > LIMITS.maxPixels) {
    throw new Error("Invalid resolution");
  }

  if (job.scenario === "Shader complexity") {
    const work = pixels * [4,8,16,32,64][level];

    if (work > 150000000) return 1;
    if (work > 50000000) return 2;
    return 4;
  }

  if (level === 4 && pixels >= 3840 * 2160) return 1;
  if (level >= 3) return 2;
  return LIMITS.batchSize;
}

export function validationPlan() {
  return SCENARIOS.flatMap(scenario =>
    PROFILES.map(preset => ({scenario,preset}))
  );
}
