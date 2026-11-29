import robot from "./robot.points";

export const particleStride = 5;
export const eyeHaloCount = 2;
const stride = 10;
const quantization = 22000;
const eyes = [-0.29, 0.25];
const tau = Math.PI * 2;
const bound = (value) => Math.max(0, Math.min(1, value));
let cloud;

function light(x, y, z, nx, ny, nz, reflectance) {
  const key = Math.max(0, -nx * .40 + ny * .47 + nz * .71);
  const fill = Math.max(0, nx * .59 + nz * .44);
  const edge = .16 * (1 - Math.abs(nz)) * (Math.abs(x) + .25);
  const seam = Math.abs(x) > .10 && Math.abs(x) < .15 && y > .26 ? .51 : 1;
  const front = bound(z + .39);
  const ridge = Math.abs(x) < .10 && y > .31 ? .12 * key : 0;
  const armor = nz > .39 && y > -.48 && y < -.16 ? .105 * fill : 0;
  return (.12 + .47 * key + .21 * fill + edge + ridge + armor) * seam *
    (.42 + .58 * front) * (.79 + .21 * reflectance);
}

export function hologramCloud() {
  if (cloud) return cloud;
  const data = new DataView(robot.buffer, robot.byteOffset, robot.byteLength);
  const points = [], sensors = [];
  for (let offset = 0; offset < data.byteLength; offset += stride) {
    const x = data.getInt16(offset, true) / quantization;
    const y = data.getInt16(offset + 2, true) / quantization;
    const z = data.getInt16(offset + 4, true) / quantization;
    const nx = data.getInt8(offset + 6) / 127;
    const ny = data.getInt8(offset + 7) / 127;
    const nz = data.getInt8(offset + 8) / 127;
    const reflectance = data.getUint8(offset + 9) / 255;
    // Render the head shell from the existing CC0 buffer. Keep the side
    // sensors and jaw, and leave the shoulders outside the composition.
    if (y < -.68 || (y < -.59 && (Math.abs(x) > .54 || z < .08))) continue;
    const depth = z * .54 + .14;
    const brightness = light(x, y, z, nx, ny, nz, reflectance);
    const active = reflectance === 1 && z > -.15;
    const point = [x * .94, (y + .025) * 1.12, depth, active ? .80 : brightness, active ? 1 : 0];
    points.push(point);
    if (active && z > .65 && Math.abs(x) < .56) sensors.push(point);
  }
  // Keep the sensor points interleaved at every adaptive density tier.
  const result = [];
  for (let i = 0; i < points.length; i++) {
    result.push(...points[i]);
    if (i % 71 === 0 && sensors.length) {
      const [x, y, z] = sensors[(i * 13) % sensors.length];
      result.push(x, y, z + .035, .87, 1);
    }
    if (i % 21 === 0) {
      const phase = ((i * .61803398875) % 1) * tau;
      const scatter = (i * .754877666) % 1;
      const height = (scatter - .49) * 1.88;
      const side = Math.sin(phase) < 0 ? -1 : 1;
      const reach = (.73 + .25 * Math.abs(Math.cos(phase))) * (1 - .25 * Math.abs(height));
      result.push(side * reach, height, .12 + .35 * Math.sin(phase * 3), .14 + .22 * Math.abs(Math.sin(phase * 7)), 2);
    }
  }
  for (const x of eyes) result.push(x, -.113, .62, 1, 3);
  cloud = new Float32Array(result);
  return cloud;
}
