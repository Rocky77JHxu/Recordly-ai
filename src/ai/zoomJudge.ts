import type { CursorTelemetryPoint, ZoomFocus } from "@/components/video-editor/types";

export type ZoomJudgeCandidateKind =
	| "dwell"
	| "click-like"
	| "double-click-like"
	| "text-focus-like"
	| "dropdown-open"
	| "text-selection"
	| "text-field-click";

export type ZoomJudgeReasonCode =
	| "important-action"
	| "text-entry"
	| "selection"
	| "navigation"
	| "routine-movement"
	| "unclear";

export type ZoomJudgeTelemetryPoint = Pick<
	CursorTelemetryPoint,
	"timeMs" | "cx" | "cy" | "interactionType" | "mouseButton" | "cursorType"
>;

export interface ZoomJudgeCandidate {
	id: string;
	startMs: number;
	endMs: number;
	eventTimeMs: number;
	focus: ZoomFocus;
	kind: ZoomJudgeCandidateKind;
	interactionCount: number;
	telemetry: ZoomJudgeTelemetryPoint[];
}

export interface ZoomJudgeDecision {
	candidateId: string;
	shouldZoom: boolean;
	confidence: number;
	rank: number;
	reasonCode: ZoomJudgeReasonCode;
}

export interface ZoomJudgeResponse {
	decisions: ZoomJudgeDecision[];
}

export type ZoomJudgeParseResult =
	| { ok: true; decisions: ZoomJudgeDecision[] }
	| { ok: false; error: string };

const CANDIDATE_KINDS = new Set<ZoomJudgeCandidateKind>([
	"dwell",
	"click-like",
	"double-click-like",
	"text-focus-like",
	"dropdown-open",
	"text-selection",
	"text-field-click",
]);
const REASON_CODES = [
	"important-action",
	"text-entry",
	"selection",
	"navigation",
	"routine-movement",
	"unclear",
] as const satisfies readonly ZoomJudgeReasonCode[];
const REASON_CODE_SET = new Set<ZoomJudgeReasonCode>(REASON_CODES);

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
	return typeof value === "number" && Number.isFinite(value);
}

function parseDecision(value: unknown): ZoomJudgeDecision | null {
	if (!isRecord(value)) return null;
	const { candidateId, shouldZoom, confidence, rank, reasonCode } = value;
	if (
		typeof candidateId !== "string" ||
		candidateId.length === 0 ||
		typeof shouldZoom !== "boolean" ||
		!isFiniteNumber(confidence) ||
		confidence < 0 ||
		confidence > 1 ||
		!Number.isInteger(rank) ||
		(rank as number) < 1 ||
		typeof reasonCode !== "string" ||
		!REASON_CODE_SET.has(reasonCode as ZoomJudgeReasonCode)
	) {
		return null;
	}

	return {
		candidateId,
		shouldZoom,
		confidence,
		rank: rank as number,
		reasonCode: reasonCode as ZoomJudgeReasonCode,
	};
}

export function parseZoomJudgeResponse(
	value: unknown,
	candidateIds: readonly string[],
): ZoomJudgeParseResult {
	if (!isRecord(value) || !Array.isArray(value.decisions)) {
		return { ok: false, error: "AI zoom judge response must contain a decisions array" };
	}

	const expectedIds = new Set(candidateIds);
	if (expectedIds.size === 0 || value.decisions.length !== expectedIds.size) {
		return { ok: false, error: "AI zoom judge must return exactly one decision per candidate" };
	}

	const decisions: ZoomJudgeDecision[] = [];
	const seenIds = new Set<string>();
	for (const rawDecision of value.decisions) {
		const decision = parseDecision(rawDecision);
		if (!decision) {
			return { ok: false, error: "AI zoom judge returned an invalid decision" };
		}
		if (!expectedIds.has(decision.candidateId) || seenIds.has(decision.candidateId)) {
			return { ok: false, error: "AI zoom judge returned an unknown or duplicate candidate" };
		}
		seenIds.add(decision.candidateId);
		decisions.push(decision);
	}

	if (seenIds.size !== expectedIds.size) {
		return { ok: false, error: "AI zoom judge omitted a candidate" };
	}

	return { ok: true, decisions };
}

export function applyZoomJudgeDecisions(
	candidates: readonly ZoomJudgeCandidate[],
	decisions: readonly ZoomJudgeDecision[],
	minimumConfidence = 0.6,
): ZoomJudgeCandidate[] {
	const byId = new Map(candidates.map((candidate) => [candidate.id, candidate]));
	return decisions
		.filter(
			(decision) =>
				decision.shouldZoom &&
				decision.confidence >= minimumConfidence &&
				byId.has(decision.candidateId),
		)
		.sort((a, b) => a.rank - b.rank)
		.map((decision) => byId.get(decision.candidateId)!)
		.sort((a, b) => a.startMs - b.startMs);
}

export function normalizeZoomJudgeCandidates(
	candidates: readonly unknown[],
): ZoomJudgeCandidate[] | null {
	if (candidates.length === 0 || candidates.length > 64) return null;
	const ids = new Set<string>();
	const normalized: ZoomJudgeCandidate[] = [];
	for (const rawCandidate of candidates) {
		if (!isRecord(rawCandidate)) return null;
		const focus = rawCandidate.focus;
		const telemetry = rawCandidate.telemetry;
		if (!isRecord(focus) || !Array.isArray(telemetry)) return null;
		if (
			typeof rawCandidate.id !== "string" ||
			rawCandidate.id.length === 0 ||
			rawCandidate.id.length > 80 ||
			ids.has(rawCandidate.id) ||
			!isFiniteNumber(rawCandidate.startMs) ||
			!isFiniteNumber(rawCandidate.endMs) ||
			rawCandidate.startMs < 0 ||
			rawCandidate.endMs <= rawCandidate.startMs ||
			rawCandidate.endMs - rawCandidate.startMs > 120_000 ||
			!isFiniteNumber(rawCandidate.eventTimeMs) ||
			rawCandidate.eventTimeMs < rawCandidate.startMs ||
			rawCandidate.eventTimeMs > rawCandidate.endMs ||
			!isFiniteNumber(focus.cx) ||
			!isFiniteNumber(focus.cy) ||
			focus.cx < 0 ||
			focus.cx > 1 ||
			focus.cy < 0 ||
			focus.cy > 1 ||
			typeof rawCandidate.kind !== "string" ||
			!CANDIDATE_KINDS.has(rawCandidate.kind as ZoomJudgeCandidateKind) ||
			typeof rawCandidate.interactionCount !== "number" ||
			!Number.isInteger(rawCandidate.interactionCount) ||
			rawCandidate.interactionCount < 0 ||
			rawCandidate.interactionCount > 1_000 ||
			telemetry.length > 120 ||
			telemetry.some((sample) => {
				if (!isRecord(sample)) return true;
				return (
					!isFiniteNumber(sample.timeMs) ||
					!isFiniteNumber(sample.cx) ||
					!isFiniteNumber(sample.cy) ||
					sample.cx < 0 ||
					sample.cx > 1 ||
					sample.cy < 0 ||
					sample.cy > 1
				);
			})
		) {
			return null;
		}
		ids.add(rawCandidate.id);
		normalized.push(rawCandidate as unknown as ZoomJudgeCandidate);
	}
	return normalized;
}

function candidateKindForInteraction(
	interactionType: CursorTelemetryPoint["interactionType"],
): ZoomJudgeCandidateKind {
	switch (interactionType) {
		case "double-click":
			return "double-click-like";
		case "right-click":
		case "middle-click":
		case "click":
			return "click-like";
		default:
			return "dwell";
	}
}

export function buildZoomJudgeCandidates(params: {
	suggestions: ReadonlyArray<{ start: number; end: number; focus: ZoomFocus }>;
	cursorTelemetry: readonly CursorTelemetryPoint[];
	totalMs: number;
}): ZoomJudgeCandidate[] {
	const totalMs = Math.max(0, Number.isFinite(params.totalMs) ? params.totalMs : 0);
	return params.suggestions.flatMap((suggestion, index) => {
		const startMs = Math.max(0, Math.min(suggestion.start, totalMs));
		const endMs = Math.max(startMs, Math.min(suggestion.end, totalMs));
		if (endMs <= startMs) return [];

		const windowStartMs = Math.max(0, startMs - 750);
		const windowEndMs = Math.min(totalMs, endMs + 750);
		const windowTelemetry = params.cursorTelemetry.filter(
			(sample) => sample.timeMs >= windowStartMs && sample.timeMs <= windowEndMs,
		);
		const semanticSamples = windowTelemetry.filter(
			(sample) => sample.interactionType && sample.interactionType !== "move",
		);
		const eventSample = semanticSamples.find(
			(sample) => sample.interactionType && sample.interactionType !== "mouseup",
		);
		const eventTimeMs = eventSample?.timeMs ?? Math.round((startMs + endMs) / 2);

		return [
			{
				id: `candidate-${index + 1}`,
				startMs,
				endMs,
				eventTimeMs: Math.max(startMs, Math.min(eventTimeMs, endMs)),
				focus: suggestion.focus,
				kind: candidateKindForInteraction(eventSample?.interactionType),
				interactionCount: semanticSamples.length,
				telemetry: summarizeZoomJudgeTelemetry(
					params.cursorTelemetry,
					windowStartMs,
					windowEndMs,
				),
			},
		];
	});
}

export function buildZoomJudgeResponseSchema() {
	return {
		type: "object",
		additionalProperties: false,
		properties: {
			decisions: {
				type: "array",
				items: {
					type: "object",
					additionalProperties: false,
					properties: {
						candidateId: { type: "string" },
						shouldZoom: { type: "boolean" },
						confidence: { type: "number", minimum: 0, maximum: 1 },
						rank: { type: "integer", minimum: 1 },
						reasonCode: { type: "string", enum: REASON_CODES },
					},
					required: ["candidateId", "shouldZoom", "confidence", "rank", "reasonCode"],
				},
			},
		},
		required: ["decisions"],
	} as const;
}

export function buildZoomJudgeInstructions() {
	return [
		"You judge deterministic screen-recording zoom candidates.",
		"Decide which existing candidates deserve a zoom; do not invent new candidates or change geometry.",
		"Prefer zooming on meaningful actions such as submitting, opening, selecting, or editing a visible control.",
		"Reject routine cursor movement, accidental clicks, and ambiguous low-signal interactions.",
		"Return exactly one decision for every candidate ID, with ranks starting at 1.",
		"Use routine-movement or unclear when evidence is insufficient; confidence must reflect uncertainty.",
	].join(" ");
}

export function summarizeZoomJudgeTelemetry(
	telemetry: readonly CursorTelemetryPoint[],
	startMs: number,
	endMs: number,
): ZoomJudgeTelemetryPoint[] {
	return telemetry
		.filter((sample) => sample.timeMs >= startMs && sample.timeMs <= endMs)
		.slice(0, 120)
		.map(({ timeMs, cx, cy, interactionType, mouseButton, cursorType }) => ({
			timeMs,
			cx,
			cy,
			...(interactionType ? { interactionType } : {}),
			...(mouseButton ? { mouseButton } : {}),
			...(cursorType ? { cursorType } : {}),
		}));
}
