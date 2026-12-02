import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const read = (rel: string) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), "utf8");

const css = read("./tokens.css");
const steering = read("../../../.kiro/steering/design-system.md");

const CORE = ["bg", "surface", "line", "bone", "muted", "volt", "stitch", "ether"] as const;

function steeringValue(token: string): string | undefined {
  return new RegExp("^\\|\\s*`--" + token + "`\\s*\\|\\s*`(#[0-9a-fA-F]{6})`", "m").exec(steering)?.[1]?.toLowerCase();
}
function cssValue(token: string): string | undefined {
  return new RegExp("--" + token + ":\\s*(#[0-9a-fA-F]{6})\\s*;").exec(css)?.[1]?.toLowerCase();
}

describe("design tokens", () => {
  it.each(CORE)("--%s matches design-system.md", (token) => {
    expect(steeringValue(token)).toBeDefined();
    expect(cssValue(token)).toBe(steeringValue(token));
  });

  it("uses no amber or orange anywhere in the tokens", () => {
    for (const hex of css.match(/#[0-9a-fA-F]{6}/g) ?? []) {
      const n = parseInt(hex.slice(1), 16);
      const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
      const orange = r > 200 && g > 90 && g < 200 && b < 90;
      expect(orange, hex).toBe(false);
    }
  });
});
