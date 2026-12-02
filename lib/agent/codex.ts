import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { z } from "zod";
import { zodToJsonSchema } from "zod-to-json-schema";

const execute = promisify(execFile);
export const usesCodex = () => (process.env.LLM_PROVIDER ?? (process.env.KIMI_API_KEY ? "kimi" : "codex")) === "codex";

export function allowsCodexRequest(request: Request) {
  const url = new URL(request.url);
  const origin = request.headers.get("origin");
  return ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)
    && (!origin || origin === url.origin);
}

export async function checkCodexLogin() {
  try {
    const result = await execute(process.env.CODEX_BIN || "codex", ["login", "status"], { timeout: 10000 });
    if (!`${result.stdout}${result.stderr}`.includes("ChatGPT")) {
      throw new Error("Sign in with ChatGPT to use your Codex subscription. Run codex login on this computer.");
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      throw new Error("Install Codex CLI on this computer, then run codex login with your ChatGPT account.");
    }
    throw new Error("Sign in with ChatGPT to use your Codex subscription. Run codex login on this computer.");
  }
}

export async function runCodex<T extends z.ZodType>(schema: T, prompt: string, signal?: AbortSignal): Promise<z.infer<T>> {
  const directory = await mkdtemp(join(tmpdir(), "litmus-codex-"));
  const schemaPath = join(directory, "schema.json");
  const outputPath = join(directory, "result.json");
  try {
    // Codex strict output schemas omit URI formats. Zod validates URLs on the result.
    await writeFile(schemaPath, JSON.stringify(
      zodToJsonSchema(schema, { target: "openAi" }),
      (key, value) => key === "format" && value === "uri" ? undefined : value,
    ));
    const args = [
      "exec", "--ignore-user-config", "--ephemeral", "--skip-git-repo-check",
      "--sandbox", "read-only", "--cd", directory,
      "-c", 'forced_login_method="chatgpt"', "-c", 'web_search="disabled"',
      "-c", 'model_reasoning_effort="low"', "--disable", "apps", "--disable", "shell_tool",
      "--output-schema", schemaPath, "--output-last-message", outputPath,
      "--color", "never", "--json",
    ];
    if (process.env.CODEX_MODEL) args.push("--model", process.env.CODEX_MODEL);
    args.push(prompt);
    const env = { ...process.env };
    delete env.OPENAI_API_KEY;
    delete env.CODEX_API_KEY;
    let failureMessage = "";
    try {
      const task = execute(process.env.CODEX_BIN || "codex", args, {
        cwd: directory, env, signal, timeout: 300000, maxBuffer: 4 * 1024 * 1024,
      });
      task.child.stdin?.end();
      let buffer = "";
      task.child.stdout?.on("data", (chunk: Buffer) => {
        buffer += chunk.toString();
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          let event;
          try { event = JSON.parse(line); } catch { continue; }
          if (event.type === "error" && typeof event.message === "string") failureMessage = event.message;
        }
      });
      await task;
    } catch (error) {
      if (signal?.aborted) throw new Error("Research was cancelled.");
      if ((error as { killed?: boolean }).killed) throw new Error("Codex research timed out. Please try again.");
      console.error("[codex]", failureMessage || (error as { stderr?: string }).stderr || "Codex process failed.");
      throw new Error("Codex could not finish this request. Check codex login status and your subscription usage limits, then retry.");
    }
    return schema.parse(JSON.parse(await readFile(outputPath, "utf8")));
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

