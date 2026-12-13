import { describe, expect, it } from "vitest";
import { isLocalUrl, isPlaintextRemote } from "./config";

describe("isPlaintextRemote", () => {
  it("cảnh báo http:// tới máy khác", () => {
    expect(isPlaintextRemote("http://100.81.243.54:8080/v1")).toBe(true);
    expect(isPlaintextRemote("http://192.168.1.10:11434/v1")).toBe(true);
    expect(isPlaintextRemote("http://my-server.lan/v1")).toBe(true);
    expect(isPlaintextRemote("  http://example.com/v1  ")).toBe(true);
  });

  it("không cảnh báo https:// hay loopback", () => {
    expect(isPlaintextRemote("https://api.openai.com/v1")).toBe(false);
    expect(isPlaintextRemote("http://localhost:11434/v1")).toBe(false);
    expect(isPlaintextRemote("http://127.0.0.1:1234/v1")).toBe(false);
    expect(isPlaintextRemote("http://[::1]:8080/v1")).toBe(false);
  });

  it("URL rỗng hoặc sai không gây lỗi", () => {
    expect(isPlaintextRemote("")).toBe(false);
    expect(isPlaintextRemote("not a url")).toBe(false);
  });
});

describe("isLocalUrl", () => {
  it("nhận loopback, từ chối host khác", () => {
    expect(isLocalUrl("http://localhost:11434/v1")).toBe(true);
    expect(isLocalUrl("http://[::1]:8080")).toBe(true);
    expect(isLocalUrl("http://10.0.0.2/v1")).toBe(false);
  });
});
