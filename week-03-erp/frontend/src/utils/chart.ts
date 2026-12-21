/** Smallest round, even number at or above `value`, so that the middle tick is a whole number. */
export function axisMaximum(value: number): number {
  if (value <= 2) return 2;
  const magnitude = 10 ** Math.floor(Math.log10(value));
  const steps = magnitude === 1 ? [4, 6, 8, 10] : [1, 2, 4, 6, 8, 10];
  const step = steps.find((candidate) => candidate * magnitude >= value) ?? 10;
  return step * magnitude;
}
