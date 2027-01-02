import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

// A stray brace stops the shader compiling and the beam silently disappears.
it("beam shaders have balanced brackets", () => {
  const source = readFileSync("src/beamRenderer.ts", "utf8");
  const fragment = source.slice(source.indexOf("const FRAGMENT = `"), source.indexOf("}`;") + 1);
  for (const [open, close] of ["{}", "()"]) expect(fragment.split(open).length).toBe(fragment.split(close).length);
});
