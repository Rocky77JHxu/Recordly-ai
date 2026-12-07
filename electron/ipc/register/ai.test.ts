import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
	handlers: new Map<string, (...args: unknown[]) => unknown>(),
	trusted: vi.fn(() => true),
}));

vi.mock("electron", () => ({
	ipcMain: {
		handle: (channel: string, handler: (...args: unknown[]) => unknown) => {
			mocks.handlers.set(channel, handler);
		},
	},
}));

vi.mock("../../trustedRenderer", () => ({
	isTrustedRenderer: mocks.trusted,
}));

import { registerAiHandlers } from "./ai";

const candidate = {
	id: "candidate-1",
	startMs: 100,
	endMs: 900,
	eventTimeMs: 400,
	focus: { cx: 0.5, cy: 0.5 },
	kind: "click-like" as const,
	interactionCount: 1,
	telemetry: [{ timeMs: 400, cx: 0.5, cy: 0.5, interactionType: "click" as const }],
};

const invoke = (channel: string, ...args: unknown[]) => mocks.handlers.get(channel)!(...args);

describe("AI zoom IPC", () => {
	beforeEach(() => {
		mocks.handlers.clear();
		mocks.trusted.mockReset();
		mocks.trusted.mockImplementation(() => true);
	});

	it("rejects untrusted renderer callers before invoking the model", async () => {
		const judge = vi.fn();
		registerAiHandlers({
			config: { baseUrl: "https://example.test", apiKey: "secret", model: "model" },
			judge,
		});
		mocks.trusted.mockReturnValue(false);

		await expect(invoke("ai:judge-zoom-candidates", { sender: {} }, [candidate])).rejects.toThrow(
			/Untrusted/,
		);
		expect(judge).not.toHaveBeenCalled();
	});

	it("rejects malformed candidates without making a network request", async () => {
		const judge = vi.fn();
		registerAiHandlers({
			config: { baseUrl: "https://example.test", apiKey: "secret", model: "model" },
			judge,
		});

		await expect(invoke("ai:judge-zoom-candidates", { sender: {} }, null)).resolves.toEqual({
			success: false,
			error: "Invalid AI zoom candidates",
		});
		await expect(
			invoke("ai:judge-zoom-candidates", { sender: {} }, [{ ...candidate, focus: { cx: 2, cy: 0.5 } }]),
		).resolves.toEqual({
			success: false,
			error: "Invalid AI zoom candidates",
		});
		expect(judge).not.toHaveBeenCalled();
	});

	it("returns validated model decisions without exposing configuration to the renderer", async () => {
		const decisions = [
			{
				candidateId: "candidate-1",
				shouldZoom: true,
				confidence: 0.9,
				rank: 1,
				reasonCode: "important-action" as const,
			},
		];
		const judge = vi.fn().mockResolvedValue({ ok: true, decisions });
		registerAiHandlers({
			config: { baseUrl: "https://example.test", apiKey: "secret", model: "model" },
			judge,
		});

		expect(await invoke("ai:judge-zoom-candidates", { sender: {} }, [candidate])).toEqual({
			success: true,
			decisions,
		});
		expect(judge).toHaveBeenCalledWith([candidate]);
	});

	it("returns a safe configuration error when local LLM settings are absent", async () => {
		registerAiHandlers({ config: null, judge: vi.fn() });

		expect(await invoke("ai:judge-zoom-candidates", { sender: {} }, [candidate])).toEqual({
			success: false,
			error: "AI is not configured",
		});
	});
});
