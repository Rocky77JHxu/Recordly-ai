import { describe, expect, it, vi } from "vitest";
import { checkAiZoomJudgeConnection } from "./aiZoomJudgeConnection";

function api() {
	return {
		getAiZoomJudgeStatus: vi.fn(),
		testAiZoomJudge: vi.fn(),
	};
}

describe("checkAiZoomJudgeConnection", () => {
	it("returns provider details after a successful synthetic check", async () => {
		const mocked = api();
		mocked.getAiZoomJudgeStatus.mockResolvedValue({
			success: true,
			configured: true,
			model: "openai/example",
			providerHost: "openrouter.ai",
		});
		mocked.testAiZoomJudge.mockResolvedValue({
			success: true,
			model: "openai/example",
			decisionCount: 1,
		});

		expect(await checkAiZoomJudgeConnection(mocked)).toEqual({
			ok: true,
			model: "openai/example",
			providerHost: "openrouter.ai",
			decisionCount: 1,
		});
		expect(mocked.testAiZoomJudge).toHaveBeenCalledOnce();
	});

	it("does not call the provider when local AI configuration is missing", async () => {
		const mocked = api();
		mocked.getAiZoomJudgeStatus.mockResolvedValue({
			success: true,
			configured: false,
			error: "AI is not configured",
		});

		expect(await checkAiZoomJudgeConnection(mocked)).toEqual({
			ok: false,
			error: "AI is not configured",
		});
		expect(mocked.testAiZoomJudge).not.toHaveBeenCalled();
	});

	it("returns a safe error when the synthetic check fails", async () => {
		const mocked = api();
		mocked.getAiZoomJudgeStatus.mockResolvedValue({
			success: true,
			configured: true,
			model: "model",
			providerHost: "example.test",
		});
		mocked.testAiZoomJudge.mockResolvedValue({
			success: false,
			error: "AI request timed out",
		});

		expect(await checkAiZoomJudgeConnection(mocked)).toEqual({
			ok: false,
			error: "AI request timed out",
		});
	});

	it("handles a renderer without the Electron bridge", async () => {
		expect(await checkAiZoomJudgeConnection(undefined)).toEqual({
			ok: false,
			error: "Restart Recordly to check the AI connection.",
		});
	});
});
