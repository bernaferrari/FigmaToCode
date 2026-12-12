import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Run with the matching Gradle version installed:
// node packages/backend/src/compose/updateGradleWrapper.mjs 9.9.3
const version = process.argv[2];
if (!/^\d+\.\d+\.\d+$/.test(version ?? "")) {
  throw new Error("Pass a Gradle release version, for example 9.9.3.");
}
const release = `https://services.gradle.org/distributions/gradle-${version}`;
const checksum = (file) => {
  const sha = execFileSync("curl", ["-fsSL", `${release}-${file}.sha256`], {
    encoding: "utf8",
  }).trim();
  if (!/^[a-f0-9]{64}$/.test(sha))
    throw new Error(`Invalid checksum for ${file}.`);
  return sha;
};
const directory = mkdtempSync(join(tmpdir(), "figma-gradle-wrapper-"));
try {
  writeFileSync(join(directory, "settings.gradle"), "");
  execFileSync(
    "gradle",
    [
      "wrapper",
      "--gradle-version",
      version,
      "--distribution-type",
      "bin",
      "--gradle-distribution-sha256-sum",
      checksum("bin.zip"),
    ],
    { cwd: directory, stdio: "inherit" },
  );
  const read = (path) => readFileSync(join(directory, path));
  const jar = read("gradle/wrapper/gradle-wrapper.jar");
  if (
    createHash("sha256").update(jar).digest("hex") !== checksum("wrapper.jar")
  ) {
    throw new Error(
      "The generated wrapper jar does not match the published checksum.",
    );
  }
  const wrapper = {
    shell: read("gradlew").toString("utf8"),
    batch: read("gradlew.bat").toString("utf8"),
    properties: read("gradle/wrapper/gradle-wrapper.properties").toString(
      "utf8",
    ),
    jarHex: jar.toString("hex"),
  };
  writeFileSync(
    new URL("./gradleWrapper.json", import.meta.url),
    JSON.stringify(wrapper, null, 2) + "\n",
  );
} finally {
  rmSync(directory, { recursive: true, force: true });
}
