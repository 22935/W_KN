import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { extname, join } from "node:path";

// Assets are addressed by content-derived keys, so the same file never has two identities.
export const mimeTypes = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".avif": "image/avif",
  ".pdf": "application/pdf",
  ".md": "text/plain",
  ".markdown": "text/plain",
  ".drawio": "text/plain",
};

const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");

// Register a file that already lives in an asset directory; existing identities are reused.
export async function registerDiskAsset(platform, directory, key, origin) {
  const existing = platform.list("asset").find((asset) => asset.key === key);
  if (existing) return existing;
  const bytes = await readFile(join(directory, key.replace(/^public:/, "")));
  const filename = key.replace(/^public:/, "");
  return platform.save("asset", {
    name: filename,
    key,
    mime: mimeTypes[extname(filename)],
    size: bytes.length,
    origin,
    sha256: sha256(bytes),
  });
}

export const privateAssets = (root) => join(root, ".local/assets");
export const publicAssets = (root) => join(root, "src/assets/imported");
