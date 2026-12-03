/** 按语言索引 AI 提示词语料。角色名称与界面共用。 */
import type { Locale } from "@/i18n/locale";
import { enPrompt } from "./prompt-copy.en";
import { zhPrompt, type PromptCopy } from "./prompt-copy.zh";

export type { PromptCopy, SectionKey } from "./prompt-copy.zh";

export const PROMPT_COPY: Record<Locale, PromptCopy> = {
  zh: zhPrompt,
  en: enPrompt,
};
