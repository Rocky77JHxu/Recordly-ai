import { describe, expect, it, vi } from "vitest";
import type { LlmConfig } from "./llmConfig";
import { createZoomJudgeClient } from "./zoomJudgeClient";

const config: LlmConfig = {
	baseUrl: "https://openrouter.example/api/v1",
	apiKey: "secret-key",
	model: "openai/example",
};

const candidates = [
	{
		id: "candidate-1",
		startMs: 100,
		endMs: 900,
		eventTimeMs: 400,
		focus: { cx: 0.5, cy: 0.5 },
		kind: "click-like" as const,
		interactionCount: 1,
		telemetry: [{ timeMs: 400, cx: 0.5, cy: 0.5, interactionType: "click" as const }],
	},
];

function response(body: unknown, status = 200): Response {
	return new Response(JSON.stringify(body), {
		status,
		headers: { "content-type": "application/json" },
	});
}

describe("createZoomJudgeClient", () => {
	it("sends a Responses API request with strict structured output and parses output_text", async () => {
		const fetchImpl = vi.fn().mockResolvedValue(
			response({
				output_text: JSON.stringify({
					decisions: [
						{
							candidateId: "candidate-1",
							shouldZoom: true,
							confidence: 0.9,
							rank: 1,
							reasonCode: "important-action",
						},
					],
				}),
			}),
		);
		const client = createZoomJudgeClient({ config, fetchImpl });

		const result = await client.judge(candidates);
		const [url, init] = fetchImpl.mock.calls[0] as [string, RequestInit];
		const payload = JSON.parse(String(init.body));

		expect(result).toEqual({
			ok: true,
			decisions: [expect.objectContaining({ candidateId: "candidate-1", shouldZoom: true })],
		});
		expect(url).toBe("https://openrouter.example/api/v1/responses");
		expect(init.method).toBe("POST");
		expect(init.headers).toMatchObject({
			Authorization: "Bearer secret-key",
			"Content-Type": "application/json",
			"X-Title": "Recordly-ai",
		});
		expect(payload).toMatchObject({
			model: "openai/example",
			store: false,
			provider: { require_parameters: true },
			text: {
				format: {
					type: "json_schema",
					name: "recordly_zoom_judge",
					strict: true,
				},
			},
		});
		expect(payload.input).toContain("candidate-1");
		expect(JSON.stringify(payload)).not.toContain("secret-key");
	});

	it("accepts a base URL that already ends at /responses and reads output items", async () => {
		const fetchImpl = vi.fn().mockResolvedValue(
			response({
				output: [
					{
						type: "message",
						content: [
							{
								type: "output_text",
								text: JSON.stringify({
									decisions: [
										{
											candidateId: "candidate-1",
											shouldZoom: false,
											confidence: 0.7,
											rank: 1,
											reasonCode: "routine-movement",
										},
									],
								}),
							},
						],
					},
				],
			}),
		);
		const client = createZoomJudgeClient({
			config: { ...config, baseUrl: "https://example.test/responses" },
			fetchImpl,
		});

		expect(await client.judge(candidates)).toMatchObject({ ok: true });
		expect(fetchImpl.mock.calls[0]?.[0]).toBe("https://example.test/responses");
	});

	it("returns a bounded error for HTTP failures and malformed model output", async () => {
		const failed = createZoomJudgeClient({
			config,
			fetchImpl: vi
				.fn()
				.mockResolvedValue(response({ error: { message: "bad request" } }, 400)),
		});
		expect(await failed.judge(candidates)).toEqual({
			ok: false,
			error: "AI request failed (400)",
		});

		const malformed = createZoomJudgeClient({
			config,
			fetchImpl: vi.fn().mockResolvedValue(response({ output_text: "not-json" })),
		});
		expect(await malformed.judge(candidates)).toEqual({
			ok: false,
			error: "AI zoom judge returned invalid JSON",
		});
	});
});
