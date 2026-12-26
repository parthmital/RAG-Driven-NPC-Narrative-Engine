import { useCallback, useEffect, useState } from "react";
import { apiClient, type SaveInfo } from "@/services/api";

/** Fetch the saved session list on every mount, and again on `retry`. */
export function useSavedSessions() {
	const [saves, setSaves] = useState<SaveInfo[]>([]);
	const [isLoading, setIsLoading] = useState(true);
	const [failed, setFailed] = useState(false);

	const retry = useCallback(() => {
		setIsLoading(true);
		setFailed(false);
		apiClient
			.listSessions()
			.then(setSaves)
			.catch((error) => {
				console.error("[useSavedSessions] Failed to list saves:", error);
				setFailed(true);
			})
			.finally(() => setIsLoading(false));
	}, []);

	useEffect(retry, [retry]);

	return { saves, isLoading, failed, retry };
}
