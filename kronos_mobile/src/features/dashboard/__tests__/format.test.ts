import {
  dateFormatter,
  formatCapital,
  formatCapitalWithoutSymbol,
  formatLocalDate,
  formatTime12h,
  localDateKey,
  money,
  parseApiDate,
  rowPnl,
} from "../format";

// Expected values copied from kronos_frontend/utils/FormatCapital.test.ts.
describe("formatCapital (web FormatCapital.test.ts)", () => {
  test("zero and small values", () => {
    expect(formatCapital(0)).toBe("$ 0");
    expect(formatCapital(1)).toBe("$ 1");
    expect(formatCapital(999)).toBe("$ 999");
    expect(formatCapital(999.5)).toBe("$ 999.5");
  });
  test("negatives keep the minus after the symbol", () => {
    expect(formatCapital(-1)).toBe("$ -1");
    expect(formatCapital(-500.25)).toBe("$ -500.25");
    expect(formatCapital(-1500)).toBe("$ -1k");
    expect(formatCapital(-250000)).toBe("$ -2.5L");
    expect(formatCapital(-20000000)).toBe("$ -2Cr");
  });
  test("floors thousands, lakhs and crores with 2 dp trimmed", () => {
    expect(formatCapital(1000)).toBe("$ 1k");
    expect(formatCapital(1999)).toBe("$ 1k");
    expect(formatCapital(99999)).toBe("$ 99k");
    expect(formatCapital(100000)).toBe("$ 1L");
    expect(formatCapital(150000)).toBe("$ 1.5L");
    expect(formatCapital(123456)).toBe("$ 1.23L");
    expect(formatCapital(9999999)).toBe("$ 100L");
    expect(formatCapital(10000000)).toBe("$ 1Cr");
    expect(formatCapital(12500000)).toBe("$ 1.25Cr");
    expect(formatCapital(1234567890)).toBe("$ 123.46Cr");
  });
  test("non-finite renders as zero", () => {
    expect(formatCapital(NaN)).toBe("$ 0");
    expect(formatCapital(Infinity)).toBe("$ 0");
    expect(formatCapital(-Infinity)).toBe("$ 0");
  });
  test("without symbol", () => {
    for (const c of [0, 1, 999.5, -500.25, 1000, 1999, 99999, 100000, 150000, 9999999, 10000000, -1500, NaN]) {
      expect(`$ ${formatCapitalWithoutSymbol(c)}`).toBe(formatCapital(c));
    }
    expect(formatCapitalWithoutSymbol(55000)).toBe("55k");
    expect(formatCapitalWithoutSymbol(-42)).toBe("-42");
  });
});

test("row P&L = formatCapital(Number(v.toFixed(2))) and footer money = $ + toFixed(2)", () => {
  expect(rowPnl(12.345)).toBe("$ 12.35");
  expect(rowPnl(-38.2)).toBe("$ -38.2");
  expect(rowPnl(1999.999)).toBe("$ 2k");
  expect(money(-12.5)).toBe("$-12.50");
  expect(money(0)).toBe("$0.00");
});

test("localDateKey / formatLocalDate use local calendar fields (never UTC)", () => {
  const d = new Date(2026, 10, 7, 0, 30); // local 7 Nov 00:30 — UTC would be the 6th in IST
  expect(localDateKey(d)).toBe("2026-11-07");
  expect(formatLocalDate(d)).toBe("7/11/2026");
});

test("parseApiDate keeps milliseconds of a microsecond timestamp and reads no-offset as local", () => {
  const d = parseApiDate("2026-11-20T14:05:09.123456");
  expect([d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes(), d.getSeconds(), d.getMilliseconds()]).toEqual([
    2026, 10, 20, 14, 5, 9, 123,
  ]);
  expect(parseApiDate("2026-11-20T09:05:00.5+00:00").getTime()).toBe(Date.UTC(2026, 10, 20, 9, 5, 0, 500));
});

test("dateFormatter and formatTime12h match the web on the same input", () => {
  const iso = "2026-11-20T14:05:09.123456";
  const web = new Date("2026-11-20T14:05:09.123"); // what a browser parses
  expect(dateFormatter(iso)).toBe(`${web.getDate()}/${web.getMonth() + 1}/${web.getFullYear()}`);
  expect(dateFormatter(iso)).toBe("20/11/2026");
  expect(formatTime12h(iso)).toBe(web.toLocaleString("en-US", { hour: "numeric", minute: "numeric", second: "numeric", hour12: true }));
  expect(formatTime12h(iso)).toBe("2:05:09 PM");
});
