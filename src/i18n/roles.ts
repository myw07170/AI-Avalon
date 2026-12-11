import enCopy from "@/data/avalon-prompt-copy.en.json";
import zhCopy from "@/data/avalon-prompt-copy.zh.json";
import type { Role } from "@/lib/game/types";
import type { Locale } from "./locale";

export interface RoleText {
  label: string;
  ability: string;
}

function roleTextOf(roles: Record<Role, RoleText>): Record<Role, RoleText> {
  return Object.fromEntries(
    Object.entries(roles).map(([role, { label, ability }]) => [role, { label, ability }]),
  ) as Record<Role, RoleText>;
}

/** Role cards and the prompt share the labels and abilities for each language. */
export const ROLE_TEXT: Record<Locale, Record<Role, RoleText>> = {
  zh: roleTextOf(zhCopy.roles),
  en: roleTextOf(enCopy.roles),
};
