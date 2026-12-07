export interface LlmConfig {
	baseUrl: string;
	apiKey: string;
	model: string;
}

function stripInlineComment(value: string) {
	let quote: '"' | "'" | null = null;
	for (let index = 0; index < value.length; index += 1) {
		const character = value[index];
		if ((character === '"' || character === "'") && (!quote || quote === character)) {
			quote = quote ? null : character;
			continue;
		}
		if (character === "#" && !quote && (index === 0 || /\s/.test(value[index - 1]))) {
			return value.slice(0, index).trimEnd();
		}
	}
	return value.trim();
}

function unquote(value: string) {
	if (
		value.length >= 2 &&
		((value.startsWith('"') && value.endsWith('"')) ||
			(value.startsWith("'") && value.endsWith("'")))
	) {
		return value.slice(1, -1);
	}
	return value;
}

export function parseDotEnv(contents: string): Record<string, string> {
	const values: Record<string, string> = {};
	for (const rawLine of contents.split(/\r?\n/)) {
		const line = rawLine.trim();
		if (!line || line.startsWith("#")) continue;
		const assignment = line.startsWith("export ") ? line.slice("export ".length).trim() : line;
		const separator = assignment.indexOf("=");
		if (separator <= 0) continue;
		const key = assignment.slice(0, separator).trim();
		if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) continue;
		const value = unquote(stripInlineComment(assignment.slice(separator + 1).trim()));
		values[key] = value;
	}
	return values;
}

export function parseLlmConfig(env: Record<string, string | undefined>): LlmConfig | null {
	const baseUrl = env.LLM_BASE_URL?.trim();
	const apiKey = env.LLM_API_KEY?.trim();
	const model = env.LLM_MODEL_NAME?.trim();
	if (!baseUrl || !apiKey || !model) return null;

	try {
		const parsed = new URL(baseUrl);
		if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
	} catch {
		return null;
	}

	return { baseUrl: baseUrl.replace(/\/+$/, ""), apiKey, model };
}
