import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readTtsConfig } from "./dashscope";

describe("TTS provider configuration", () => {
  beforeEach(() => {
    vi.stubEnv("AVALON_TTS_API_KEY", "sk-ws-test-key");
    vi.stubEnv("AVALON_TTS_PROVIDER", undefined);
    vi.stubEnv("AVALON_TTS_REGION", undefined);
    vi.stubEnv("AVALON_TTS_WORKSPACE_ID", undefined);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("defaults QwenCloud to Singapore without a workspace ID", () => {
    vi.stubEnv("AVALON_TTS_PROVIDER", "qwencloud");
    expect(readTtsConfig()).toEqual({
      endpoint: "wss://ap-southeast-1.maas.qwencloudapi.com/api-ws/v1/inference",
      apiKey: "sk-ws-test-key",
    });
  });

  it("uses the selected QwenCloud region independently of the Model Studio workspace", () => {
    vi.stubEnv("AVALON_TTS_PROVIDER", "qwencloud");
    vi.stubEnv("AVALON_TTS_REGION", "cn-beijing");
    vi.stubEnv("AVALON_TTS_WORKSPACE_ID", "legacy-space");
    expect(readTtsConfig()?.endpoint).toBe("wss://cn-beijing.maas.qwencloudapi.com/api-ws/v1/inference");
  });

  it.each([undefined, "dashscope"])("defaults Model Studio to Beijing with provider %s", (provider) => {
    vi.stubEnv("AVALON_TTS_PROVIDER", provider);
    vi.stubEnv("AVALON_TTS_WORKSPACE_ID", "legacy-space");
    expect(readTtsConfig()?.endpoint).toBe("wss://legacy-space.cn-beijing.maas.aliyuncs.com/api-ws/v1/inference");
  });

  it("preserves the configured Model Studio region", () => {
    vi.stubEnv("AVALON_TTS_WORKSPACE_ID", "legacy-space");
    vi.stubEnv("AVALON_TTS_REGION", "ap-southeast-1");
    expect(readTtsConfig()?.endpoint).toBe("wss://legacy-space.ap-southeast-1.maas.aliyuncs.com/api-ws/v1/inference");
  });

  it("falls back when a Model Studio workspace is missing", () => {
    expect(readTtsConfig()).toBeNull();
  });

  it("falls back when the cloud key is blank", () => {
    vi.stubEnv("AVALON_TTS_PROVIDER", "qwencloud");
    vi.stubEnv("AVALON_TTS_API_KEY", " ");
    expect(readTtsConfig()).toBeNull();
  });

  it.each(["qwencloud", "dashscope"])("falls back and logs a safe warning for a Token Plan key with %s", (provider) => {
    const key = "sk-sp-test-key";
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.stubEnv("AVALON_TTS_PROVIDER", provider);
    vi.stubEnv("AVALON_TTS_WORKSPACE_ID", "legacy-space");
    vi.stubEnv("AVALON_TTS_API_KEY", key);
    expect(readTtsConfig()).toBeNull();
    expect(warn).toHaveBeenCalledExactlyOnceWith(expect.stringContaining("pay-as-you-go"));
    expect(warn.mock.calls[0]?.[0]).not.toContain(key);
  });
});
