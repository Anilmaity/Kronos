// Pure helpers for the Archive screen, copied from kronos_frontend/app/(main)/archive/_components/main.tsx.
import { formatCapital } from "@/features/marketplace/format";

export type ArchivedStrategy = {
  id: string;
  name: string;
  brokerName: string | null;
  multiplyer: number;
  isActive: boolean;
  createdAt: string;
  totalProfitLoss: number | null;
  totalPositionCount: number | null;
  strategy: { id: string; name: string } | null;
};

/** The number the web colours by (plColor(Number(totalProfitLoss ?? 0))); feed it to signTone. */
export const archivedPnlValue = (r: Pick<ArchivedStrategy, "totalProfitLoss">): number => Number(r.totalProfitLoss ?? 0);

/** The web's P&L cell: formatCapital(Number(Number(totalProfitLoss ?? 0).toFixed(2))). */
export const fmtArchivedPnl = (r: Pick<ArchivedStrategy, "totalProfitLoss">): string =>
  formatCapital(Number(Number(r.totalProfitLoss ?? 0).toFixed(2)));

/** The web's date cell: the date part of createdAt (naive IST from the backend), "—" when missing. */
export const fmtArchivedDate = (createdAt: string | null | undefined): string => (createdAt ? createdAt.split("T")[0] : "—");
