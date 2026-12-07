import { describe, expect, it } from "vitest";
import { buildMacFfmpegConfigureArgs } from "../scripts/build-redistributable-ffmpeg.mjs";

describe("macOS FFmpeg configure flags", () => {
	it("passes the staged dependency include and library paths to FFmpeg", () => {
		const args = buildMacFfmpegConfigureArgs({
			arch: "arm64",
			sdk: "/Library/Developer/CommandLineTools/SDKs/MacOSX.sdk",
			prefix: "/tmp/recordly-prefix",
		});

		expect(args).toContain(
			"--extra-cflags=-arch arm64 -isysroot /Library/Developer/CommandLineTools/SDKs/MacOSX.sdk -mmacosx-version-min=11.0 -I/tmp/recordly-prefix/include",
		);
		expect(args).toContain(
			"--extra-ldflags=-arch arm64 -isysroot /Library/Developer/CommandLineTools/SDKs/MacOSX.sdk -mmacosx-version-min=11.0 -L/tmp/recordly-prefix/lib",
		);
	});
});
