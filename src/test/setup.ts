import "@testing-library/jest-dom";

// Buracos do jsdom que o Radix/cmdk (popover de responsável, dropdowns) usa ao
// abrir. Sem eles o teste quebra DENTRO da biblioteca, antes de chegar à tela
// que se queria testar — e a mensagem não tem nada a ver com o que falhou.
if (!("ResizeObserver" in globalThis)) {
  (globalThis as { ResizeObserver?: unknown }).ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
}
if (typeof Element !== "undefined" && !Element.prototype.scrollIntoView) {
  Element.prototype.scrollIntoView = () => {};
}

if (typeof window !== "undefined") Object.defineProperty(window, "matchMedia", {
  writable: true,
  value: (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => {},
  }),
});
