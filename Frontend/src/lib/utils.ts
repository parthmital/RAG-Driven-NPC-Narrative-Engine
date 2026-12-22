import { type ClassValue, clsx } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

// Without the type scale, "text-body" is taken for a colour and dropped
// whenever a real colour follows it.
const twMerge = extendTailwindMerge({
	extend: {
		classGroups: {
			"font-size": [
				{
					text: [
						"caption",
						"label",
						"body",
						"read",
						"title",
						"headline",
						"hero",
						"colossal",
					],
				},
			],
		},
	},
});

export function cn(...inputs: ClassValue[]) {
	return twMerge(clsx(inputs));
}
