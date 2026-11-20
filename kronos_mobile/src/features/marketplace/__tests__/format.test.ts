import { accountLabel, activeStrategies, capitalLine, formatCapital, parseMultiplier, toAccounts } from "../format";

// Expected values from kronos_frontend/utils/FormatCapital.test.ts (the web's own tests).
describe("formatCapital", () => {
  it("matches the web", () => {
    expect(formatCapital(0)).toBe("$ 0");
    expect(formatCapital(999.5)).toBe("$ 999.5");
    expect(formatCapital(-500.25)).toBe("$ -500.25");
    expect(formatCapital(-1500)).toBe("$ -1k");
    expect(formatCapital(1999)).toBe("$ 1k");
    expect(formatCapital(99999)).toBe("$ 99k");
    expect(formatCapital(123456)).toBe("$ 1.23L");
    expect(formatCapital(9999999)).toBe("$ 100L");
    expect(formatCapital(-250000)).toBe("$ -2.5L");
    expect(formatCapital(12500000)).toBe("$ 1.25Cr");
    expect(formatCapital(1234567890)).toBe("$ 123.46Cr");
    expect(formatCapital(NaN)).toBe("$ 0");
    expect(formatCapital(-Infinity)).toBe("$ 0");
  });
});

describe("marketplace helpers", () => {
  it("keeps active strategies only", () => {
    const s = (id: string, isActive: boolean) => ({ id, name: id, description: "", capitalRequired: "1", symbol: "XAU", isActive });
    expect(activeStrategies([s("a", true), s("b", false)]).map((x) => x.id)).toEqual(["a"]);
    expect(activeStrategies(null)).toEqual([]);
  });

  it("maps brokers to accounts with deployed strategy ids", () => {
    expect(
      toAccounts([
        { id: "b1", label: "Demo", userstrategys: [{ strategy: { id: "s1" } }, { strategy: { id: "s2" } }] },
        { id: "b2", label: "", userstrategys: null },
      ]),
    ).toEqual([
      { id: "b1", label: "Demo", deployedStrategyIds: ["s1", "s2"] },
      { id: "b2", label: "", deployedStrategyIds: [] },
    ]);
  });

  it("formats the capital line with parseInt like the web", () => {
    expect(capitalLine({ symbol: "XAU_USD", capitalRequired: "100000.00" })).toBe("XAU_USD · Capital $ 1L");
    expect(capitalLine({ symbol: "XAU_USD", capitalRequired: "" })).toBe("XAU_USD · Capital $ 0");
  });

  it("labels unnamed accounts", () => {
    expect(accountLabel({ label: "" })).toBe("(no label)");
    expect(accountLabel({ label: "Winprofx" })).toBe("Winprofx");
  });

  it("clamps the multiplier to an integer >= 1", () => {
    expect(parseMultiplier("3")).toBe(3);
    expect(parseMultiplier("0")).toBe(1);
    expect(parseMultiplier("-4")).toBe(1);
    expect(parseMultiplier("")).toBe(1);
    expect(parseMultiplier("abc")).toBe(1);
    expect(parseMultiplier("2.7")).toBe(2);
  });
});
