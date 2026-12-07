import { describe, expect, it } from "vitest";
import {
	applyZoomJudgeDecisions,
	buildZoomJudgeCandidates,
	normalizeZoomJudgeCandidates,
	parseZoomJudgeResponse,
	type ZoomJudgeCandidate,
} from "./zoomJudge";

const candidates: ZoomJudgeCandidate[] = [
	{
		id: "candidate-1",
		startMs: 900,
		endMs: 2600,
		eventTimeMs: 1800,
		focus: { cx: 0.32, cy: 0.44 },
		kind: "click-like",
		interactionCount: 1,
		telemetry: [{ timeMs: 1700, cx: 0.32, cy: 0.44, interactionType: "click" }],
	},
	{
		id: "candidate-2",
		startMs: 4200,
		endMs: 5800,
		eventTimeMs: 5000,
		focus: { cx: 0.78, cy: 0.2 },
		kind: "text-focus-like",
		interactionCount: 2,
		telemetry: [{ timeMs: 5000, cx: 0.78, cy: 0.2, interactionType: "click" }],
	},
];

describe("zoom judge response validation", () => {
	it("accepts one bounded decision for every deterministic candidate", () => {
		const result = parseZoomJudgeResponse(
			{
				decisions: [
					{
						candidateId: "candidate-1",
						shouldZoom: true,
						confidence: 0.91,
						rank: 1,
						reasonCode: "important-action",
					},
					{
						candidateId: "candidate-2",
						shouldZoom: false,
						confidence: 0.8,
						rank: 2,
						reasonCode: "routine-movement",
					},
				],
			},
			["candidate-1", "candidate-2"],
		);

		expect(result).toEqual({
			ok: true,
			decisions: [
				expect.objectContaining({ candidateId: "candidate-1", shouldZoom: true }),
				expect.objectContaining({ candidateId: "candidate-2", shouldZoom: false }),
			],
		});
	});

	it.each([
		{
			name: "missing candidate",
			value: { decisions: [] },
		},
		{
			name: "unknown candidate",
			value: {
				decisions: [
					{
						candidateId: "other",
						shouldZoom: true,
						confidence: 0.9,
						rank: 1,
						reasonCode: "important-action",
					},
				],
			},
		},
		{
			name: "out of range confidence",
			value: {
				decisions: [
					{
						candidateId: "candidate-1",
						shouldZoom: true,
						confidence: 1.5,
						rank: 1,
						reasonCode: "important-action",
					},
					{
						candidateId: "candidate-2",
						shouldZoom: false,
						confidence: 0.8,
						rank: 2,
						reasonCode: "routine-movement",
					},
				],
			},
		},
		{
			name: "unsupported reason",
			value: {
				decisions: [
					{
						candidateId: "candidate-1",
						shouldZoom: true,
						confidence: 0.9,
						rank: 1,
						reasonCode: "made-up",
					},
					{
						candidateId: "candidate-2",
						shouldZoom: false,
						confidence: 0.8,
						rank: 2,
						reasonCode: "routine-movement",
					},
				],
			},
		},
	])("rejects $name and leaves no partial result", ({ value }) => {
		const result = parseZoomJudgeResponse(value, ["candidate-1", "candidate-2"]);

		expect(result.ok).toBe(false);
		if (!result.ok) expect(result.decisions).toBeUndefined();
	});
});

describe("buildZoomJudgeCandidates", () => {
	it("turns deterministic regions into bounded semantic windows without changing focus", () => {
		const result = buildZoomJudgeCandidates({
			suggestions: [
				{ start: 900, end: 2600, focus: { cx: 0.32, cy: 0.44 } },
				{ start: 4200, end: 5800, focus: { cx: 0.78, cy: 0.2 } },
			],
			cursorTelemetry: [
				{ timeMs: 1000, cx: 0.3, cy: 0.4, interactionType: "click" },
				{ timeMs: 1250, cx: 0.35, cy: 0.44, interactionType: "mouseup" },
				{ timeMs: 5000, cx: 0.78, cy: 0.2, interactionType: "double-click" },
			],
			totalMs: 6000,
		});

		expect(result).toMatchObject([
			{
				id: "candidate-1",
				eventTimeMs: 1000,
				focus: { cx: 0.32, cy: 0.44 },
				kind: "click-like",
				interactionCount: 2,
			},
			{
				id: "candidate-2",
				eventTimeMs: 5000,
				kind: "double-click-like",
			},
		]);
		expect(
			result[0].telemetry.every((sample) => sample.timeMs >= 0 && sample.timeMs <= 6000),
		).toBe(true);
	});
});

describe("normalizeZoomJudgeCandidates", () => {
	it("bounds candidate payload size and rejects malformed geometry", () => {
		const valid = {
			...candidates[0],
			startMs: 0,
			endMs: 1000,
			eventTimeMs: 500,
		};
		expect(normalizeZoomJudgeCandidates([valid])).toEqual([valid]);
		expect(normalizeZoomJudgeCandidates([{ ...valid, focus: { cx: 2, cy: 0.5 } }])).toBeNull();
	});
});

describe("zoom judge application", () => {
	it("keeps only confident accepted candidates and preserves deterministic geometry", () => {
		const result = parseZoomJudgeResponse(
			{
				decisions: [
					{
						candidateId: "candidate-1",
						shouldZoom: true,
						confidence: 0.91,
						rank: 2,
						reasonCode: "important-action",
					},
					{
						candidateId: "candidate-2",
						shouldZoom: true,
						confidence: 0.55,
						rank: 1,
						reasonCode: "routine-movement",
					},
				],
			},
			["candidate-1", "candidate-2"],
		);

		if (!result.ok) throw new Error(result.error);
		const selected = applyZoomJudgeDecisions(candidates, result.decisions, 0.6);

		expect(selected).toEqual([candidates[0]]);
	});
});
