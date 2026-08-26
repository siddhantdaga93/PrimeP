// The rule this pins: the password box is blank on open unless a rep explicitly
// asked for it to be remembered. Before this, the browser's own password manager
// filled it on every open, so anyone opening the link on an office machine was
// one click from being signed in without anybody having chosen that.
import { describe, it, expect, beforeEach } from "vitest";
import {
  loadRememberedLogin,
  saveRememberedLogin,
  clearRememberedLogin,
} from "./rememberedLogin";

// vitest runs in node here and jsdom isn't installed; the same tiny stub the
// draft tests use.
const store = new Map<string, string>();
(globalThis as unknown as { localStorage: Storage }).localStorage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, v),
  removeItem: (k: string) => void store.delete(k),
  clear: () => store.clear(),
  key: (i: number) => Array.from(store.keys())[i] ?? null,
  get length() {
    return store.size;
  },
} as Storage;

const KEY = "primepipesRememberedLoginV1";

beforeEach(() => store.clear());

describe("nothing remembered", () => {
  it("returns null on a fresh browser, so the box starts blank", () => {
    expect(loadRememberedLogin()).toBeNull();
  });

  it("returns null after clearing", () => {
    saveRememberedLogin({ email: "team@primepipes.com", password: "hunter2" });
    clearRememberedLogin();
    expect(loadRememberedLogin()).toBeNull();
  });
});

describe("remembering", () => {
  it("round-trips the email and password", () => {
    saveRememberedLogin({ email: "team@primepipes.com", password: "hunter2" });
    expect(loadRememberedLogin()).toEqual({
      email: "team@primepipes.com",
      password: "hunter2",
    });
  });
});

describe("refusing to trust junk", () => {
  it("ignores an entry with an empty password", () => {
    // Otherwise the tick would read "remembered" over an empty box.
    store.set(KEY, JSON.stringify({ email: "team@primepipes.com", password: "" }));
    expect(loadRememberedLogin()).toBeNull();
  });

  it("ignores a wrong-shaped or unparseable entry rather than throwing", () => {
    // A throw here would break the login screen itself and lock everyone out.
    store.set(KEY, "{not json");
    expect(loadRememberedLogin()).toBeNull();

    store.set(KEY, JSON.stringify({ email: "a@b.com" }));
    expect(loadRememberedLogin()).toBeNull();

    store.set(KEY, JSON.stringify({ email: 42, password: 7 }));
    expect(loadRememberedLogin()).toBeNull();

    store.set(KEY, JSON.stringify("a string"));
    expect(loadRememberedLogin()).toBeNull();
  });
});
