/** A beat period, expressed in the clock's own units. */
export function tempoFromPeriod(period: number, unitsPerSecond: number) {
  return 60 * unitsPerSecond / period;
}
