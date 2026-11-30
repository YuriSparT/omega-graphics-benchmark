export const PRESETS = Object.freeze({
  Low: 512,
  Medium: 2048,
  Ultra: 8192
});

export const RESOLUTIONS = Object.freeze({
  720: [1280, 720],
  1080: [1920, 1080],
  1440: [2560, 1440]
});

export function makeCube() {
  const faces = [
    [[0,0,-1], [-1,-1,-1], [1,-1,-1], [1,1,-1], [-1,1,-1]],
    [[0,0,1], [-1,-1,1], [1,-1,1], [1,1,1], [-1,1,1]],
    [[-1,0,0], [-1,-1,-1], [-1,-1,1], [-1,1,1], [-1,1,-1]],
    [[1,0,0], [1,-1,-1], [1,-1,1], [1,1,1], [1,1,-1]],
    [[0,-1,0], [-1,-1,-1], [1,-1,-1], [1,-1,1], [-1,-1,1]],
    [[0,1,0], [-1,1,-1], [1,1,-1], [1,1,1], [-1,1,1]]
  ];

  const data = [];

  for (const [normal, ...corners] of faces) {
    for (const index of [0,1,2,0,2,3]) {
      data.push(...corners[index], ...normal);
    }
  }

  return new Float32Array(data);
}

export function makeInstances(count) {
  let seed = 123456789;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  const data = new Float32Array(count * 8);

  for (let i = 0; i < count; i++) {
    data.set([
      (i % 20 - 9.5) * 2.1 + random() * 0.25,
      (Math.floor(i / 20) % 14 - 6.5) * 2.1,
      26 + Math.floor(i / 280) * 2.3,
      random() * Math.PI * 2,
      0.15 + random() * 0.75,
      0.15 + random() * 0.75,
      0.15 + random() * 0.75,
      0.45 + random() * 0.4
    ], i * 8);
  }

  return data;
}
