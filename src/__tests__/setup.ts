import "@testing-library/jest-dom/vitest";

// jsdom lacks layout/scroll APIs the canvas uses; make them harmless no-ops in component tests.
if (typeof Element !== "undefined") {
  Element.prototype.scrollTo ||= function () {} as typeof Element.prototype.scrollTo;
  Element.prototype.scrollIntoView ||= function () {};
}
