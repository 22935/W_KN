import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(
  new URL("../packages/ui/tokens.css", import.meta.url),
  "utf8",
);
const tokens = (text) =>
  Object.fromEntries(
    [...text.matchAll(/--([a-z-]+):\s*(#[a-f\d]{6})\b/gi)].map((match) => [
      match[1],
      match[2],
    ]),
  );
const light = tokens(source.match(/:root\s*\{([^}]+)\}/)[1]);
const dark = {
  ...light,
  ...tokens(source.match(/:root\[data-theme="dark"\]\s*\{([^}]+)\}/)[1]),
};
const luminance = (hex) => {
  const rgb = hex
    .slice(1)
    .match(/../g)
    .map((value) => parseInt(value, 16) / 255)
    .map((value) =>
      value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4,
    );
  return rgb[0] * 0.2126 + rgb[1] * 0.7152 + rgb[2] * 0.0722;
};
const contrast = (foreground, background) => {
  const a = luminance(foreground),
    b = luminance(background);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
};

for (const [name, palette] of Object.entries({ light, dark })) {
  test(
    name +
      ": text, actions and essential control outlines meet contrast targets",
    () => {
      for (const background of ["paper", "surface", "surface-raised"]) {
        for (const foreground of ["ink", "muted", "accent"]) {
          const ratio = contrast(palette[foreground], palette[background]);
          assert.ok(
            ratio >= 4.5,
            foreground +
              "/" +
              background +
              " requires 4.5:1, got " +
              ratio.toFixed(2),
          );
        }
      }
      assert.ok(
        contrast(palette["on-action"], palette.action) >= 4.5,
        "Primary button text",
      );
      assert.ok(
        contrast(palette["sidebar-text"], palette.sidebar) >= 4.5,
        "Sidebar navigation",
      );
      assert.ok(
        contrast(palette["control-line"], palette["surface-raised"]) >= 3,
        "Essential input boundary",
      );
    },
  );
}
