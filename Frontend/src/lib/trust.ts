/** A signed number with a real minus sign. */
export const signed = (value: number) =>
	`${value > 0 ? "+" : ""}${value}`.replace("-", "\u2212");
