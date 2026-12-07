import type { ReactNode } from "react";
import { AppHeader } from "@/components/AppHeader";
import { AccountButton } from "@/components/account/AccountButton";
import { AuthGate } from "@/components/account/AuthGate";
import { LocaleGate } from "@/i18n/LocaleGate";

export default function ReviewsLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <LocaleGate />
      <AuthGate>
        <AppHeader account={<AccountButton />} />
        {children}
      </AuthGate>
    </>
  );
}
