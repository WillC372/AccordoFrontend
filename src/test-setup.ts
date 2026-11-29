import "@testing-library/jest-dom/vitest";
import { randomFillSync, randomUUID } from "node:crypto";

// jsdom no expone crypto.getRandomValues/randomUUID de forma completa.
Object.defineProperty(window, "crypto", {
  value: {
    getRandomValues: (buffer: Uint8Array) => randomFillSync(buffer),
    randomUUID,
  },
});

// jsdom no dibuja en canvas: la forma de onda se omite en las pruebas.
HTMLCanvasElement.prototype.getContext = (() => null) as typeof HTMLCanvasElement.prototype.getContext;

// jsdom no implementa PointerEvent: sin esto, clientX llega indefinido.
if (!("PointerEvent" in window)) {
  class PointerEventPolyfill extends MouseEvent {
    pointerId: number;
    constructor(type: string, init: PointerEventInit = {}) {
      super(type, init);
      this.pointerId = init.pointerId ?? 0;
    }
  }
  Object.defineProperty(window, "PointerEvent", { value: PointerEventPolyfill });
}
