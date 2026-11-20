import { archivedPnlValue, fmtArchivedDate, fmtArchivedPnl } from "../format";

describe("archive formatters", () => {
  it("formats P&L like the web", () => {
    expect(fmtArchivedPnl({ totalProfitLoss: -38.456 })).toBe("$ -38.46");
    expect(fmtArchivedPnl({ totalProfitLoss: 1234.5 })).toBe("$ 1k");
    expect(fmtArchivedPnl({ totalProfitLoss: null })).toBe("$ 0");
    expect(archivedPnlValue({ totalProfitLoss: null })).toBe(0);
    expect(archivedPnlValue({ totalProfitLoss: -2 })).toBe(-2);
  });

  it("takes the date part of createdAt", () => {
    expect(fmtArchivedDate("2026-11-12T10:20:30.123456")).toBe("2026-11-12");
    expect(fmtArchivedDate("")).toBe("—");
    expect(fmtArchivedDate(null)).toBe("—");
  });
});
