type AiZoomJudgeApi = Pick<Window["electronAPI"], "getAiZoomJudgeStatus" | "testAiZoomJudge">;

export type AiZoomJudgeConnectionResult =
	| {
			ok: true;
			model: string;
			providerHost: string;
			decisionCount: number;
	  }
	| { ok: false; error: string };

export async function checkAiZoomJudgeConnection(
	api: AiZoomJudgeApi | undefined,
): Promise<AiZoomJudgeConnectionResult> {
	if (
		!api ||
		typeof api.getAiZoomJudgeStatus !== "function" ||
		typeof api.testAiZoomJudge !== "function"
	) {
		return { ok: false, error: "Restart Recordly to check the AI connection." };
	}

	try {
		const status = await api.getAiZoomJudgeStatus();
		if (!status.success || !status.configured) {
			return { ok: false, error: status.error || "AI is not configured" };
		}

		const check = await api.testAiZoomJudge();
		if (!check.success) {
			return { ok: false, error: check.error || "AI request could not be completed" };
		}

		return {
			ok: true,
			model: check.model || status.model || "configured model",
			providerHost: status.providerHost || "configured provider",
			decisionCount: check.decisionCount || 0,
		};
	} catch (error) {
		return {
			ok: false,
			error: error instanceof Error ? error.message : "AI request could not be completed",
		};
	}
}
