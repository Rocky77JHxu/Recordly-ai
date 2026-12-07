import { useState } from "react";
import { Button } from "@/components/ui/button";
import { MagicWand } from "@/components/ui/icons";
import { SettingsRow } from "@/components/video-editor/SettingsRow";
import { useSettingsTranslations } from "./useSettingsTranslations";
import { checkAiZoomJudgeConnection } from "./aiZoomJudgeConnection";

type AiZoomJudgeViewState =
	| { kind: "idle" }
	| { kind: "checking" }
	| {
			kind: "ready";
			model: string;
			providerHost: string;
			decisionCount: number;
	  }
	| { kind: "error"; message: string };

export function AiZoomJudgeSettings() {
	const { tSettings } = useSettingsTranslations();
	const [state, setState] = useState<AiZoomJudgeViewState>({ kind: "idle" });
	const checkConnection = async () => {
		setState({ kind: "checking" });
		const result = await checkAiZoomJudgeConnection(
			typeof window === "undefined" ? undefined : window.electronAPI,
		);
		setState(
			result.ok ? { kind: "ready", ...result } : { kind: "error", message: result.error },
		);
	};
	const statusLabel =
		state.kind === "checking"
			? tSettings("aiZoom.checking", "Checking AI connection…")
			: state.kind === "ready"
				? tSettings("aiZoom.ready", "Connected to {{model}} via {{provider}}.", {
						model: state.model,
						provider: state.providerHost,
					})
				: state.kind === "error"
					? tSettings("aiZoom.failed", "AI connection failed: {{error}}", {
							error: state.message,
						})
					: tSettings("aiZoom.idle", "Not checked yet.");
	return (
		<section className="settings-group ai-zoom-settings">
			<SettingsRow
				title={
					<span className="flex items-center gap-2">
						<MagicWand className="size-4 text-accent" aria-hidden="true" />
						{tSettings("aiZoom.title", "AI-assisted zoom")}
					</span>
				}
				description={tSettings(
					"aiZoom.description",
					"Keep the most meaningful interaction-based zooms with a configured language model.",
				)}
				stacked
			>
				<div className="flex flex-col gap-2">
					<p
						role="status"
						aria-live="polite"
						className={
							state.kind === "error"
								? "text-xs text-danger"
								: "text-xs text-muted-foreground"
						}
					>
						{statusLabel}
					</p>
					<Button
						variant="secondary"
						size="sm"
						disabled={state.kind === "checking"}
						onPress={() => void checkConnection()}
					>
						{state.kind === "checking"
							? tSettings("aiZoom.checkingButton", "Checking…")
							: tSettings("aiZoom.check", "Check AI connection")}
					</Button>
					<p className="text-xs leading-relaxed text-muted-foreground">
						{tSettings(
							"aiZoom.privacy",
							"Only bounded cursor-interaction telemetry is sent for judging; video, audio, and per-frame camera control stay local.",
						)}
					</p>
				</div>
			</SettingsRow>
		</section>
	);
}
