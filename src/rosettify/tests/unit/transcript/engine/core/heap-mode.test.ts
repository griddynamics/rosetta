/** Engine memory mode: one V8 flag, set once per process at the first engine run. NFR-TRNS-0002. */
import { afterEach, describe, expect, it, vi } from "vitest";

const HEAP_MODE = "../../../../../src/commands/transcript/engine/heap-mode.js";

afterEach(() => {
  vi.doUnmock("node:v8");
  vi.resetModules();
});

describe("applyHeapMode (NFR-TRNS-0002)", () => {
  it("sets --optimize-for-size on the first call and does nothing on later calls", async () => {
    vi.resetModules();
    const { applyHeapMode, HEAP_FLAG } = await import(HEAP_MODE);
    const set = vi.fn();
    expect(HEAP_FLAG).toBe("--optimize-for-size");
    expect(applyHeapMode(set)).toBe(true);
    expect(applyHeapMode(set)).toBe(false);
    expect(applyHeapMode(set)).toBe(false);
    expect(set).toHaveBeenCalledTimes(1);
    expect(set).toHaveBeenCalledWith("--optimize-for-size");
  });

  it("the default setter is v8.setFlagsFromString", async () => {
    vi.resetModules();
    const setFlagsFromString = vi.fn();
    vi.doMock("node:v8", () => ({ setFlagsFromString, default: { setFlagsFromString } }));
    const { applyHeapMode } = await import(HEAP_MODE);
    expect(applyHeapMode()).toBe(true);
    expect(setFlagsFromString).toHaveBeenCalledExactlyOnceWith("--optimize-for-size");
  });

  it("runEngine applies it once per process, before reading, for every run", async () => {
    vi.resetModules();
    const setFlagsFromString = vi.fn();
    vi.doMock("node:v8", () => ({ setFlagsFromString, default: { setFlagsFromString } }));
    const { runFake, mainOnly } = await import("./helpers.js");
    await runFake(mainOnly([{ type: "meta" }]));
    await runFake(mainOnly([{ type: "meta" }]));
    expect(setFlagsFromString).toHaveBeenCalledExactlyOnceWith("--optimize-for-size");
  });
});
