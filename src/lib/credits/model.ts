import { z } from "zod";

export const creditsSnapshotSchema = z.object({
  gamesRemaining: z.number().int().nonnegative(),
  watcha: z.discriminatedUnion("status", [
    z.object({ status: z.literal("available"), purchaseAvailable: z.boolean() }),
    z.object({ status: z.literal("unavailable") }),
  ]).optional(),
});

export type CreditsSnapshot = z.infer<typeof creditsSnapshotSchema>;

function allowedUrl(value: string, kind: "checkout" | "qr"): boolean {
  try {
    const url = new URL(value);
    if (url.username || url.password || !url.hostname) return false;
    if (url.protocol === "https:") return true;
    if (kind === "qr") return false;
    return url.protocol === "http:" || (
      url.protocol === "alipays:" && url.host === "platformapi" && url.pathname === "/startapp"
    );
  } catch {
    return false;
  }
}

export const purchaseLinkSchema = z.object({
  url: z.string().refine(value => allowedUrl(value, "checkout")),
  qrCodeUrl: z.string().refine(value => allowedUrl(value, "qr")).optional().catch(undefined),
});

export type PurchaseLink = z.infer<typeof purchaseLinkSchema>;
