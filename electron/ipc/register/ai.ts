import fs from "node:fs";
import path from "node:path";
import { ipcMain, type IpcMainInvokeEvent } from "electron";
import { normalizeZoomJudgeCandidates, type ZoomJudgeCandidate } from "../../../src/ai/zoomJudge";
import { isTrustedRenderer } from "../../trustedRenderer";
import { parseDotEnv, parseLlmConfig, type LlmConfig } from "../../ai/llmConfig";
import { createZoomJudgeClient, type ZoomJudgeClientResult } from "../../ai/zoomJudgeClient";

const CHANNEL = "ai:judge-zoom-candidates";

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
}
