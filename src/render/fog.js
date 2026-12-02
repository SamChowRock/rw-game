// Cache world-space sections; the mist changes density while the bank stays put.
const banks = new WeakMap();
const columns = 10, rows = 6;

function createBank(track, entry) {
  const sections = [];
  for (let row = 0; row <= rows; row++) {
    const section = [];
    for (let col = 0; col <= columns; col++) {
      const lateral = (col / columns - .5) * 2.9;
      const ripple = Math.sin(col * 1.4) * .0015;
      section.push({
        point: track.lanePosition(entry + row * .005 + ripple, lateral,.32),
        fraction:entry + row * .005 + ripple, lane:lateral,
        color: [.76, .87, .85, 0],
        edge: col === 0 || col === columns || row === 0 || row === rows,
        phase: row + col * .7
      });
    }
    sections.push(section);
  }
  const triangles = [];
  for (let row = 1; row <= rows; row++) {
    const a = sections[row - 1], b = sections[row];
    for (let i = 0; i < columns; i++) {
      triangles.push(a[i], b[i], b[i+1], a[i], b[i+1], a[i+1]);
    }
  }
  return { points: sections.flat(), triangles };
}

export function drawFog(mesh, track, entry, time, visible) {
  if (!banks.has(track)) banks.set(track, new Map());
  const chart = banks.get(track);
  if (!chart.has(entry)) chart.set(entry, createBank(track, entry));
  const bank = chart.get(entry);
  for (const p of bank.points) {
    p.color[3] = p.edge || !visible(p.fraction,p.lane) ? 0 : .54 + .16 * Math.sin(p.phase + time / 2400);
  }
  for (const p of bank.triangles) mesh.vertex(p.point, p.color);
}
