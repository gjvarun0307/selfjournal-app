/** A number field's value as text: "62 h" with a unit, the bare number without. */
export function numberText(value: number, unit?: string): string {
  return unit ? `${value} ${unit}` : String(value);
}
