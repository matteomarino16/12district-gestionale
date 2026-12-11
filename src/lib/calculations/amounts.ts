import { Decimal } from "decimal.js";

/** Arrotondamento commerciale al centesimo (half-up). */
export function round2(value: Decimal.Value): Decimal {
  return new Decimal(value).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
}

export function percentOf(base: Decimal.Value, rate: Decimal.Value): Decimal {
  return round2(new Decimal(base).times(rate).div(100));
}
