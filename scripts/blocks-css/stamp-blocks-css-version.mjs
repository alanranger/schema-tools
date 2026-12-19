/**
 * Bake the SHA1 of styles/blocks.css into loaders/blocks-css.js FALLBACK.
 *   node scripts/blocks-css/stamp-blocks-css-version.mjs --dir <alanranger-schema>
 * Called from build-blocks-css.mjs after writing the CSS file.
 */
import fs from "fs";
import path from "path";
import crypto from "crypto";

export function stampBlocksCssVersion(dir) {
  const cssPath = path.join(dir, "styles", "blocks.css");
  const loaderPath = path.join(dir, "loaders", "blocks-css.js");
  const css = fs.readFileSync(cssPath);
  const hash = crypto.createHash("sha1").update(css).digest("hex").slice(0, 10);
  let loader = fs.readFileSync(loaderPath, "utf8");
  loader = loader.replace(/var FALLBACK = "[^"]+";/, `var FALLBACK = "${hash}";`);
  fs.writeFileSync(loaderPath, loader);
  return hash;
}

const arg = (name) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : undefined;
};
if (process.argv[1] && import.meta.url.endsWith(path.basename(process.argv[1]))) {
  const dir = arg("dir");
  if (!dir) {
    console.error("usage: --dir <alanranger-schema>");
    process.exit(2);
  }
  console.log(JSON.stringify({ fallback: stampBlocksCssVersion(dir) }));
}
