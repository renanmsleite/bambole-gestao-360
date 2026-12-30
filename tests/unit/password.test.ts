import { describe, it, expect } from "vitest";
import { temporaryPassword } from "@/lib/password";

describe("senha provisória", () => {
  it("três blocos, sem caracteres que se confundem e sem repetir", () => {
    const all = Array.from({ length: 200 }, temporaryPassword);
    for (const p of all) {
      expect(p).toMatch(/^[a-zA-Z2-9]{4}(-[a-zA-Z2-9]{4}){2}$/);
      expect(p).toMatch(/[a-z]/); expect(p).toMatch(/[A-Z]/); expect(p).toMatch(/\d/);
      expect(p).not.toMatch(/[0O1lI]/);
    }
    expect(new Set(all).size).toBe(200);
  });
});
