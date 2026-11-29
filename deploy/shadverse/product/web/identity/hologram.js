import robot from "./robot.points";

export const particleStride = 5;
export const eyeHaloCount = 2;
const stride = 10;
const quantization = 22000;
const eyes = [-0.29, 0.25];
const tau = Math.PI * 2;
const bound = (value) => Math.max(0, Math.min(1, value));
let cloud;

function light(x, y, z, nx, ny, nz) {
  const ax = Math.abs(x);
  const key = Math.max(0, -nx * .42 + ny * .55 + nz * .51);
  const rim = .19 * (1 - Math.abs(nz)) * (.7 + ax);
  const front = bound((z - .07) * 1.37);
  const socket = Math.exp(-(((ax - .28) / .20) ** 2 + ((y + .14) / .13) ** 2));
  const brow = Math.exp(-Math.abs(y - (.012 + .38 * Math.max(0, .24 - Math.abs(ax - .30)))) * 39) *
    bound(1.13 - Math.abs(ax - .29) * 3.4);
  const nose = Math.exp(-ax * 10) * Math.exp(-(((y + .24) / .24) ** 2));
  const bridge = Math.exp(-Math.abs(ax - (.065 + Math.max(0, -y - .12) * .24)) * 39) *
    Math.exp(-(((y + .22) / .21) ** 2));
  const cheek = Math.exp(-Math.abs(y - (-.35 + (ax - .19) * .40)) * 45) * bound((ax - .12) * 4.8);
  const mouth = Math.exp(-Math.abs(y - (-.48 + ax * .16)) * 57) * bound(1.12 - ax * 4.6);
  const jaw = Math.exp(-Math.abs(y - (-.635 + ax * .32)) * 35) * bound(1.15 - ax * 1.8);
  const temple = Math.exp(-Math.abs(ax - (.42 - y * .10)) * 51) * bound((y + .10) * 3);
  const illuminated = .37 * brow + .22 * nose + .35 * bridge + .39 * cheek + .30 * mouth + .34 * jaw + .31 * temple;
  const shell = (.09 + .44 * key + rim) * (1 - .69 * socket);
  return bound((.21 + .79 * front) * (shell + illuminated * front));
}

function panelPoint(index) {
  const t = (index * .61803398875) % 1;
  const seed = (index * .754877666) % 1;
  const side = seed < .5 ? -1 : 1;
  const scatter = ((index * .4142135624) % 1) - .5;
  let x, y, depth;
  // Short bright traces sit just above the geometric surface, following the visor's panels.
  switch (index % 6) {
    case 0:
      x = side * (.12 + .39 * t);
      y = -.022 + .082 * Math.sin(t * Math.PI) - t * .031;
      depth = .62 - t * .12;
      break;
    case 1:
      x = side * (.042 + .070 * t ** 1.6);
      y = .012 - .35 * t;
      depth = .65 + .063 * Math.sin(t * Math.PI);
      break;
    case 2:
      x = side * (.14 + .39 * t);
      y = -.391 + .18 * t - .026 * Math.sin(t * Math.PI);
      depth = .61 - t * .13;
      break;
    case 3:
      x = side * (.06 + .46 * t);
      y = -.642 + .27 * t ** 1.7;
      depth = .587 - t * .14;
      break;
    case 4:
      x = side * (.23 + .28 * t);
      y = .46 - .31 * t;
      depth = .533 - t * .08;
      break;
    default:
      x = side * (.014 + .20 * t);
      y = -.47 + .035 * t + .013 * Math.sin(t * Math.PI);
      depth = .634 - .045 * t;
  }
  return [x + scatter * .02, y + scatter * .038, depth + scatter * .032,
    .34 + Math.abs(scatter) * .57 + seed * .18, 0];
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
    // Render the head shell from the existing CC0 buffer. Keep the side
    // sensors and jaw, and leave the shoulders outside the composition.
    if (y < -.68 || (y < -.59 && (Math.abs(x) > .54 || z < .08))) continue;
    const front = bound((z - .21) * 1.6);
    const projection = Math.exp(-((x / .17) ** 2) - ((y + .29) / .21) ** 2) * .13;
    const depth = z * .54 + .14 + projection * front;
    const brightness = light(x, y, z, nx, ny, nz);
    const eye = ((Math.abs(x) - .295) / .12) ** 2 + ((y + .123) / .046) ** 2 < 1;
    const sensor = Math.abs(x) > .70 && y > -.26 && y < .05 && z > -.11;
    const active = (eye && z > .58) || sensor;
    const point = [x * .91, (y + .025) * 1.14, depth, active ? .80 : brightness, active ? 1 : 0];
    points.push(point);
    if (active && z > .65 && Math.abs(x) < .56) sensors.push(point);
  }
  // Keep the sensor points interleaved at every adaptive density tier.
  const result = [];
  for (let i = 0; i < points.length; i++) {
    result.push(...points[i]);
    if (i % 28 === 0) result.push(...panelPoint(i / 28));
    if (i % 71 === 0 && sensors.length) {
      const [x, y, z] = sensors[(i * 13) % sensors.length];
      result.push(x, y, z + .035, .87, 1);
    }
    if (i % 31 === 0) {
      const phase = ((i * .61803398875) % 1) * tau;
      const scatter = (i * .754877666) % 1;
      const height = (scatter - .49) * 1.88;
      const side = Math.sin(phase) < 0 ? -1 : 1;
      const reach = (.71 + .24 * Math.abs(Math.cos(phase))) * (1 - .25 * Math.abs(height));
      result.push(side * reach, height, .12 + .35 * Math.sin(phase * 3), .14 + .22 * Math.abs(Math.sin(phase * 7)), 2);
    }
  }
  for (const x of eyes) result.push(x, -.113, .62, 1, 3);
  cloud = new Float32Array(result);
  return cloud;
}
