/**
 * Genera favicon, icone dell'app e logo completo dai file in assets/brand/.
 *
 *   node scripts/generate-icons.mjs
 *
 * - mark.svg            → marchio "12" vettoriale (ricostruito dal logo originale)
 * - logo-originale.webp → logo completo "12 District" per la pagina di accesso
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const markSvg = readFileSync(join(ROOT, "assets/brand/mark.svg"), "utf8");
const [vx, vy, vw, vh] = markSvg.match(/viewBox="([^"]+)"/)[1].split(" ").map(Number);
const shapes = markSvg.replace(/^[\s\S]*?<svg[^>]*>/, "").replace(/<\/svg>\s*$/, "");

/** Marchio centrato in un quadrato: `fill` = spazio occupato dal marchio (0–1). */
function squareSvg({ fill, background, radius = 0 }) {
  const side = Math.max(vw, vh) / fill;
  const x = vx - (side - vw) / 2;
  const y = vy - (side - vh) / 2;
  const bg = background
    ? `<rect x="${x}" y="${y}" width="${side}" height="${side}" rx="${side * radius}" fill="${background}"/>`
    : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x} ${y} ${side} ${side}">${bg}<g fill="#1f1f1d">${shapes}</g></svg>`;
}

async function png(svg, px, path) {
  const out = join(ROOT, path);
  mkdirSync(dirname(out), { recursive: true });
  await sharp(Buffer.from(svg), { density: 300 }).resize(px, px).png().toFile(out);
  console.log(path, `${px}x${px}`);
}

function write(path, text) {
  writeFileSync(join(ROOT, path), text);
  console.log(path);
}

// Favicon vettoriale: piastrella bianca arrotondata, si vede anche sulle schede scure.
write("src/app/icon.svg", squareSvg({ fill: 0.78, background: "#ffffff", radius: 0.22 }));
// iPhone: quadrata e opaca, gli angoli li arrotonda iOS.
await png(squareSvg({ fill: 0.7, background: "#ffffff" }), 180, "src/app/apple-icon.png");
await png(squareSvg({ fill: 0.7, background: "#ffffff" }), 192, "public/icons/icon-192.png");
await png(squareSvg({ fill: 0.7, background: "#ffffff" }), 512, "public/icons/icon-512.png");
// Maskable (Android): il marchio resta nella zona sicura centrale.
await png(squareSvg({ fill: 0.55, background: "#ffffff" }), 512, "public/icons/icon-maskable-512.png");

// Logo completo: nero su trasparente (alfa dalla luminosità), margini tolti.
const src = sharp(join(ROOT, "assets/brand/logo-originale.webp")).greyscale();
const { data, info } = await src.raw().toBuffer({ resolveWithObject: true });
const rgba = Buffer.alloc(info.width * info.height * 4);
for (let i = 0; i < info.width * info.height; i++) {
  rgba[i * 4] = 0x1f;
  rgba[i * 4 + 1] = 0x1f;
  rgba[i * 4 + 2] = 0x1d;
  rgba[i * 4 + 3] = 255 - data[i];
}
mkdirSync(join(ROOT, "public/brand"), { recursive: true });
await sharp(rgba, { raw: { width: info.width, height: info.height, channels: 4 } })
  .trim({ background: { r: 0, g: 0, b: 0, alpha: 0 }, threshold: 10 })
  .resize({ width: 640 })
  .png()
  .toFile(join(ROOT, "public/brand/logo-12district.png"));
console.log("public/brand/logo-12district.png");
