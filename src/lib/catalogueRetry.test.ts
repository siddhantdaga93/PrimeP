import { describe, expect, it } from "vitest";
import { classifyCatalogueError, isTransient } from "./catalogueRetry";

describe("classifyCatalogueError", () => {
  it("treats a token dated ahead of the API server's clock as a wait-it-out", () => {
    expect(classifyCatalogueError("JWT issued at future")).toBe("clock");
    expect(classifyCatalogueError("PGRST303")).toBe("clock");
  });

  it("recognises an expired token so the session can be refreshed first", () => {
    expect(classifyCatalogueError("JWT expired")).toBe("expired");
  });

  it("recognises browser network failures", () => {
    expect(classifyCatalogueError("TypeError: Failed to fetch")).toBe("network");
    expect(classifyCatalogueError("Load failed")).toBe("network");
    expect(classifyCatalogueError("NetworkError when attempting to fetch resource.")).toBe("network");
  });

  it("does not retry errors that waiting can't fix", () => {
    const kind = classifyCatalogueError('permission denied for table products');
    expect(kind).toBe("other");
    expect(isTransient(kind)).toBe(false);
    expect(isTransient("clock")).toBe(true);
  });
});
