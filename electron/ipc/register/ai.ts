import fs from "node:fs";
import path from "node:path";
import { ipcMain, type IpcMainInvokeEvent } from "electron";
import { normalizeZoomJudgeCandidates, type ZoomJudgeCandidate } from "../../../src/ai/zoomJudge";
import { isTrustedRenderer } from "../../trustedRenderer";
import { parseDotEnv, parseLlmConfig, type LlmConfig } from "../../ai/llmConfig";
import { createZoomJudgeClient, type ZoomJudgeClientResult } from "../../ai/zoomJudgeClient";

const CHANNEL = "ai:judge-zoom-candidates";
const STATUS_CHANNEL = "ai:zoom-judge-status";
const TEST_CHANNEL = "ai:test-zoom-judge";

const CONFIGURATION_CHECK_CANDIDATE: ZoomJudgeCandidate = {
	id: "ai-configuration-check",
	startMs: 100,
	endMs: 900,
	eventTimeMs: 400,
	focus: { cx: 0.5, cy: 0.5 },
	kind: "click-like",
	interactionCount: 1,
	telemetry: [{ timeMs: 400, cx: 0.5, cy: 0.5, interactionType: "click" }],
};

export interface AiZoomHandlerOptions {
	config?: LlmConfig | null;
	judge?: (candidates: readonly ZoomJudgeCandidate[]) => Promise<ZoomJudgeClientResult>;
}

function assertTrustedAiCaller(event: IpcMainInvokeEvent) {
	if (!isTrustedRenderer(event)) {
		throw new Error("Untrusted AI caller");
	}
}

function loadConfiguredLlm(): LlmConfig | null {
	const envFilePath = path.join(process.env.APP_ROOT ?? process.cwd(), ".env");
	let fileEnv: Record<string, string> = {};
	try {
		fileEnv = parseDotEnv(fs.readFileSync(envFilePath, "utf8"));
	} catch {
		// The process environment is still a valid configuration source.
	}
	return parseLlmConfig({ ...fileEnv, ...process.env });
}

function getProviderHost(config: LlmConfig) {
	try {
		return new URL(config.baseUrl).host || "configured-provider";
	} catch {
		return "configured-provider";
	}
}

export function registerAiHandlers(options: AiZoomHandlerOptions = {}) {
	const hasInjectedConfig = "config" in options;
	const config = hasInjectedConfig ? (options.config ?? null) : loadConfiguredLlm();
	const injectedJudge = options.judge;
	const judge = injectedJudge ?? (config ? createZoomJudgeClient({ config }).judge : null);

	ipcMain.handle(CHANNEL, async (event, rawCandidates: unknown) => {
		assertTrustedAiCaller(event);
		if (!Array.isArray(rawCandidates)) {
			return { success: false, error: "Invalid AI zoom candidates" };
		}

		const candidates = normalizeZoomJudgeCandidates(rawCandidates);
		if (!candidates) {
			return { success: false, error: "Invalid AI zoom candidates" };
		}
		if (!config || !judge) {
			return { success: false, error: "AI is not configured" };
		}

		const result = await judge(candidates);
		if (!result.ok) {
			return { success: false, error: result.error };
		}
		return { success: true, decisions: result.decisions };
	});

	ipcMain.handle(STATUS_CHANNEL, (event) => {
		assertTrustedAiCaller(event);
		if (!config) {
			return { success: true, configured: false, error: "AI is not configured" };
		}
		return {
			success: true,
			configured: true,
			model: config.model,
			providerHost: getProviderHost(config),
		};
	});

	ipcMain.handle(TEST_CHANNEL, async (event) => {
		assertTrustedAiCaller(event);
		if (!config || !judge) {
			return { success: false, error: "AI is not configured" };
		}
		try {
			const result = await judge([CONFIGURATION_CHECK_CANDIDATE]);
			if (!result.ok) return { success: false, error: result.error };
			if (
				result.decisions.length !== 1 ||
				result.decisions[0]?.candidateId !== CONFIGURATION_CHECK_CANDIDATE.id
			) {
				return { success: false, error: "AI check returned an invalid decision" };
			}
			return { success: true, model: config.model, decisionCount: result.decisions.length };
		} catch {
			return { success: false, error: "AI request could not be completed" };
		}
	});
}
