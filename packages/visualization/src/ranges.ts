/** Defines numeric domains and directed position ranges. */

/** A coordinate extent with increasing numerical endpoints. */
export interface NumericRange {
  readonly min: number;
  readonly max: number;
}

/** An output interval whose direction may be increasing or decreasing. */
export interface PositionRange {
  readonly start: number;
  readonly end: number;
}
