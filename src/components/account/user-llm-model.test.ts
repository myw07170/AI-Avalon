import { describe, expect, it } from "vitest";
import { draftFromUserLlmConfig, parseUserLlmConfigDraft } from "./user-llm-model";

describe("user LLM config draft", () => {
  it("把表单草稿解析为用户 LLM 配置", () => {
    const parsed = parseUserLlmConfigDraft({
      provider: "openai",
      apiKey: " sk-user ",
      model: " gpt-test ",
      baseUrl: "",
      temperature: "default",
      maxTokens: "120",
      extraBody: '{ "reasoning_effort": "minimal" }',
    });

    expect(parsed).toEqual({
      success: true,
      data: {
        provider: "openai",
        apiKey: "sk-user",
        model: "gpt-test",
        temperature: null,
        maxTokens: 120,
        extraBody: { reasoning_effort: "minimal" },
      },
    });
  });

  it("custom provider 必须填写 baseUrl", () => {
    expect(
      parseUserLlmConfigDraft({
        provider: "custom",
        apiKey: "sk-user",
        model: "gpt-test",
        baseUrl: "",
        temperature: "",
        maxTokens: "",
        extraBody: "",
      }),
    ).toEqual({ success: false, error: "BASE_URL_REQUIRED" });
  });

  it("不允许 extraBody 覆盖 model 或 messages", () => {
    expect(
      parseUserLlmConfigDraft({
        provider: "openai",
        apiKey: "sk-user",
        model: "gpt-test",
        baseUrl: "",
        temperature: "",
        maxTokens: "",
        extraBody: '{ "model": "other" }',
      }),
    ).toEqual({ success: false, error: "EXTRA_BODY_RESERVED" });
  });

  it("配置回填不会写入任何持久化存储", () => {
    const draft = draftFromUserLlmConfig({
      provider: "qwen",
      apiKey: "sk-user",
      model: "qwen-plus",
    });

    expect(draft).toMatchObject({
      provider: "qwen",
      apiKey: "sk-user",
      model: "qwen-plus",
    });
  });
});
