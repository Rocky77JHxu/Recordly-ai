import { describe, expect, it } from "vitest";
import { parseLlmConfig, parseDotEnv } from "./llmConfig";

describe("parseDotEnv", () => {
	it("parses comments, export prefixes, and quoted values without normalizing content", () => {
		expect(
			parseDotEnv(`
# local configuration
export LLM_BASE_URL="https://example.test/api/v1"
LLM_API_KEY='secret-value'
LLM_MODEL_NAME=openai/example # inline comment
`),
		).toEqual({
			LLM_BASE_URL: "https://example.test/api/v1",
			LLM_API_KEY: "secret-value",
			LLM_MODEL_NAME: "openai/example",
		});
	});
});

describe("parseLlmConfig", () => {
	it("requires a valid HTTP(S) endpoint, key, and model", () => {
		expect(
			parseLlmConfig({
				LLM_BASE_URL: "https://example.test/api/v1",
				LLM_API_KEY: "secret-value",
				LLM_MODEL_NAME: "openai/example",
			}),
		).toEqual({
			baseUrl: "https://example.test/api/v1",
			apiKey: "secret-value",
			model: "openai/example",
		});
	});

	it.each([
		{ LLM_BASE_URL: "file:///tmp/model", LLM_API_KEY: "key", LLM_MODEL_NAME: "model" },
		{ LLM_BASE_URL: "https://example.test", LLM_API_KEY: "", LLM_MODEL_NAME: "model" },
		{ LLM_BASE_URL: "https://example.test", LLM_API_KEY: "key", LLM_MODEL_NAME: "" },
	])("rejects unsafe or incomplete configuration: %o", (env) => {
		expect(parseLlmConfig(env)).toBeNull();
	});
});
