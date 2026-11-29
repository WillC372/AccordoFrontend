import "@testing-library/jest-dom/vitest";
import { randomFillSync, randomUUID } from "node:crypto";

// jsdom no expone crypto.getRandomValues/randomUUID de forma completa.
Object.defineProperty(window, "crypto", {
  value: {
    getRandomValues: (buffer: Uint8Array) => randomFillSync(buffer),
    randomUUID,
  },
});
