import {
	buildZoomJudgeInstructions,
	buildZoomJudgeResponseSchema,
	parseZoomJudgeResponse,
	type ZoomJudgeCandidate,
	type ZoomJudgeDecision,
} from "../../src/ai/zoomJudge";
import type { LlmConfig } from "./llmConfig";

export type ZoomJudgeClientResult =
	| { ok: true; decisions: ZoomJudgeDecision[] }
	| { ok: false; error: string };

type FetchLike = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

interface CreateZoomJudgeClientOptions {
	config: LlmConfig;
	fetchImpl?: FetchLike;
	timeoutMs?: number;
}

function resolveResponsesUrl(baseUrl: string) {
	return /\/responses$/i.test(baseUrl) ? baseUrl : `${baseUrl}/responses`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function extractOutputText(value: unknown): string | null {
	if (!isRecord(value)) return null;
	if (typeof value.output_text === "string") return value.output_text;
	if (!Array.isArray(value.output)) return null;

	for (const item of value.output) {
		if (!isRecord(item) || !Array.isArray(item.content)) continue;
		for (const content of item.content) {
			if (
				isRecord(content) &&
				content.type === "output_text" &&
				typeof content.text === "string"
			) {
				return content.text;
			}
		}
	}
	return null;
}

export function createZoomJudgeClient({
	config,
	fetchImpl = fetch,
	timeoutMs = 30_000,
}: CreateZoomJudgeClientOptions) {
	return {
		async judge(candidates: readonly ZoomJudgeCandidate[]): Promise<ZoomJudgeClientResult> {
			if (candidates.length === 0) {
				return { ok: false, error: "No zoom candidates to judge" };
			}

			const controller = new AbortController();
			const timeout = setTimeout(() => controller.abort(), timeoutMs);
			try {
				const response = await fetchImpl(resolveResponsesUrl(config.baseUrl), {
					method: "POST",
					headers: {
						Authorization: `Bearer ${config.apiKey}`,
						"Content-Type": "application/json",
						"X-Title": "Recordly-ai",
					},
					signal: controller.signal,
					body: JSON.stringify({
						model: config.model,
						store: false,
						provider: { require_parameters: true },
						instructions: buildZoomJudgeInstructions(),
						input: JSON.stringify({ candidates }),
						text: {
							format: {
								type: "json_schema",
								name: "recordly_zoom_judge",
								strict: true,
								schema: buildZoomJudgeResponseSchema(),
							},
						},
					}),
				});

				if (!response.ok) {
					return { ok: false, error: `AI request failed (${response.status})` };
				}

				const rawBody: unknown = await response.json();
				const outputText = extractOutputText(rawBody);
				if (!outputText) {
					return { ok: false, error: "AI zoom judge returned no text output" };
				}

				let parsed: unknown;
				try {
					parsed = JSON.parse(outputText);
				} catch {
					return { ok: false, error: "AI zoom judge returned invalid JSON" };
				}

				return parseZoomJudgeResponse(
					parsed,
					candidates.map((candidate) => candidate.id),
				);
			} catch (error) {
				if (error instanceof DOMException && error.name === "AbortError") {
					return { ok: false, error: "AI request timed out" };
				}
				return { ok: false, error: "AI request could not be completed" };
			} finally {
				clearTimeout(timeout);
			}
		},
	};
}
