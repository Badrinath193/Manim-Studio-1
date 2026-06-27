import { Router, type IRouter } from "express";
import { execFile, spawn } from "child_process";
import { promisify } from "util";
import path from "path";
import fs from "fs";
import { randomUUID } from "crypto";
import {
  GetJobParams,
  GetJobResponse,
  DeleteJobParams,
  GetJobLogsParams,
  GetJobLogsResponse,
  CancelJobParams,
  CancelJobResponse,
  SubmitRenderBody,
  SubmitRenderResponse,
  ValidateCodeBody,
  ValidateCodeResponse,
  GetStatsResponse,
  ListJobsResponse,
} from "@workspace/api-zod";
import { logger } from "../lib/logger";

const router: IRouter = Router();

const workspaceRoot = process.cwd().endsWith(path.join("artifacts", "api-server"))
  ? path.resolve(process.cwd(), "../..")
  : process.cwd();

const DATA_DIR = path.resolve(workspaceRoot, "backend/data");
const LOGS_DIR = path.resolve(workspaceRoot, "backend/logs");
const OUTPUTS_DIR = path.resolve(workspaceRoot, "backend/outputs");
const JOBS_FILE = path.join(DATA_DIR, "jobs.json");

function ensureDirs() {
  [DATA_DIR, LOGS_DIR, OUTPUTS_DIR].forEach((d) => fs.mkdirSync(d, { recursive: true }));
}
ensureDirs();

type JobStatus = "queued" | "running" | "completed" | "failed" | "cancelled";

interface Job {
  id: string;
  sceneName: string | null;
  status: JobStatus;
  progress: number | null;
  createdAt: string;
  startedAt: string | null;
  completedAt: string | null;
  errorMessage: string | null;
  videoUrl: string | null;
  thumbnailUrl: string | null;
  duration: number | null;
  quality: string | null;
  code: string | null;
}

function loadJobs(): Record<string, Job> {
  if (!fs.existsSync(JOBS_FILE)) return {};
  try {
    return JSON.parse(fs.readFileSync(JOBS_FILE, "utf-8"));
  } catch {
    return {};
  }
}

function saveJobs(jobs: Record<string, Job>) {
  ensureDirs();
  fs.writeFileSync(JOBS_FILE, JSON.stringify(jobs, null, 2));
}

function getJob(id: string): Job | null {
  return loadJobs()[id] ?? null;
}

function updateJob(id: string, patch: Partial<Job>) {
  const jobs = loadJobs();
  if (!jobs[id]) return;
  jobs[id] = { ...jobs[id], ...patch };
  saveJobs(jobs);
}

function discoverScenes(code: string): string[] {
  const scenes: string[] = [];
  const classRegex = /^class\s+(\w+)\s*\(([^)]*)\)/gm;
  const maninBases = ["Scene", "MovingCameraScene", "ThreeDScene", "ZoomedScene", "VectorScene"];
  let match;
  while ((match = classRegex.exec(code)) !== null) {
    const [, name, bases] = match;
    if (maninBases.some((b) => bases.includes(b))) {
      scenes.push(name);
    }
  }
  return scenes;
}

function getLogPath(jobId: string) {
  return path.join(LOGS_DIR, `${jobId}.log`);
}

function appendLog(jobId: string, text: string) {
  fs.appendFileSync(getLogPath(jobId), text);
}

function findVideoFile(dir: string): string | null {
  if (!fs.existsSync(dir)) return null;
  for (const entry of fs.readdirSync(dir, { recursive: true }) as string[]) {
    if (entry.endsWith(".mp4")) {
      return path.join(dir, entry);
    }
  }
  return null;
}

const runningProcesses: Record<string, ReturnType<typeof spawn>> = {};

async function runRender(jobId: string, code: string, sceneName: string | null, quality: string) {
  const outputDir = path.join(OUTPUTS_DIR, jobId);
  fs.mkdirSync(outputDir, { recursive: true });

  updateJob(jobId, { status: "running", startedAt: new Date().toISOString(), progress: 0 });
  appendLog(jobId, `[${new Date().toISOString()}] Starting render job ${jobId}\n`);

  const qualityFlags: Record<string, string> = {
    low: "-ql",
    medium: "-qm",
    high: "-qh",
    production: "-qp",
  };
  const qFlag = qualityFlags[quality] ?? "-qm";

  const tmpDir = path.join(OUTPUTS_DIR, `tmp_${jobId}`);
  fs.mkdirSync(tmpDir, { recursive: true });
  const sceneFile = path.join(tmpDir, "scene.py");

  // Prepend pdflatex/tectonic config so MathTex/Tex work without a full LaTeX install.
  // We ship a pdflatex wrapper (backend/bin/pdflatex) that calls tectonic under the hood.
  const texHeader = `\
# --- Manim Studio: auto-configure LaTeX rendering via tectonic ---
import manim as _ms
_ms.config.tex_template = _ms.TexTemplate(tex_compiler="pdflatex", output_format=".pdf")
del _ms
# --- end auto-config ---

`;
  fs.writeFileSync(sceneFile, texHeader + code);

  if (!sceneName) {
    const scenes = discoverScenes(code);
    sceneName = scenes[0] ?? null;
  }

  if (!sceneName) {
    updateJob(jobId, { status: "failed", completedAt: new Date().toISOString(), errorMessage: "No scene class found" });
    return;
  }

  updateJob(jobId, { sceneName });
  appendLog(jobId, `[${new Date().toISOString()}] Rendering scene: ${sceneName}\n`);

  const pythonCmd = process.platform === "win32" ? "python" : "python3";
  const cmd = [
    "-m", "manim",
    qFlag,
    "--media_dir", outputDir,
    "--output_file", "output",
    "--disable_caching",
    sceneFile,
    sceneName,
  ];

  appendLog(jobId, `[${new Date().toISOString()}] Command: ${pythonCmd} ${cmd.join(" ")}\n`);
  const startTime = Date.now();

  const binDir = path.resolve(workspaceRoot, "backend/bin");
  const spawnEnv = {
    ...process.env,
    PATH: `${binDir}:${process.env.PATH ?? ""}`,
  };
  const proc = spawn(pythonCmd, cmd, { cwd: tmpDir, env: spawnEnv });
  runningProcesses[jobId] = proc;

  let progress = 10;

  proc.stdout?.on("data", (chunk: Buffer) => {
    const text = chunk.toString();
    appendLog(jobId, text);
    if (/Animation|animate/i.test(text)) {
      progress = Math.min(progress + 5, 85);
      updateJob(jobId, { progress });
    }
  });

  proc.stderr?.on("data", (chunk: Buffer) => {
    appendLog(jobId, chunk.toString());
  });

  // Allow up to 2 hours for long-form animations (e.g. 38-60 min lessons)
  const RENDER_TIMEOUT_MS = 2 * 60 * 60 * 1000;
  const timeout = setTimeout(() => {
    proc.kill("SIGKILL");
    updateJob(jobId, {
      status: "failed",
      completedAt: new Date().toISOString(),
      errorMessage: "Render timed out after 2 hours",
    });
    appendLog(jobId, `[${new Date().toISOString()}] TIMEOUT (exceeded 2h limit)\n`);
    delete runningProcesses[jobId];
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }, RENDER_TIMEOUT_MS);

  proc.on("close", (code) => {
    clearTimeout(timeout);
    delete runningProcesses[jobId];

    const elapsed = (Date.now() - startTime) / 1000;

    if (code !== 0) {
      updateJob(jobId, {
        status: "failed",
        completedAt: new Date().toISOString(),
        errorMessage: `Manim process exited with code ${code}`,
        progress: null,
      });
      appendLog(jobId, `[${new Date().toISOString()}] FAILED with exit code ${code}\n`);
      fs.rmSync(tmpDir, { recursive: true, force: true });
      return;
    }

    const videoPath = findVideoFile(outputDir);
    if (!videoPath) {
      updateJob(jobId, {
        status: "failed",
        completedAt: new Date().toISOString(),
        errorMessage: "Render completed but no output video found",
      });
      fs.rmSync(tmpDir, { recursive: true, force: true });
      return;
    }

    updateJob(jobId, {
      status: "completed",
      completedAt: new Date().toISOString(),
      progress: 100,
      videoUrl: `/api/jobs/${jobId}/video`,
      duration: elapsed,
    });
    appendLog(jobId, `[${new Date().toISOString()}] Completed in ${elapsed.toFixed(1)}s\n`);
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });
}

// ── Routes ───────────────────────────────────────────────────────────────────

router.get("/jobs", async (_req, res): Promise<void> => {
  const jobs = loadJobs();
  const sorted = Object.values(jobs).sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
  res.json(ListJobsResponse.parse(sorted));
});

router.get("/jobs/:jobId", async (req, res): Promise<void> => {
  const params = GetJobParams.safeParse(req.params);
  if (!params.success) { res.status(400).json({ error: params.error.message }); return; }
  const job = getJob(params.data.jobId);
  if (!job) { res.status(404).json({ error: "Job not found" }); return; }
  res.json(GetJobResponse.parse(job));
});

router.delete("/jobs/:jobId", async (req, res): Promise<void> => {
  const params = DeleteJobParams.safeParse(req.params);
  if (!params.success) { res.status(400).json({ error: params.error.message }); return; }
  const jobs = loadJobs();
  if (!jobs[params.data.jobId]) { res.status(404).json({ error: "Job not found" }); return; }
  delete jobs[params.data.jobId];
  saveJobs(jobs);
  res.sendStatus(204);
});

router.get("/jobs/:jobId/logs", async (req, res): Promise<void> => {
  const params = GetJobLogsParams.safeParse(req.params);
  if (!params.success) { res.status(400).json({ error: params.error.message }); return; }
  const job = getJob(params.data.jobId);
  if (!job) { res.status(404).json({ error: "Job not found" }); return; }
  const logPath = getLogPath(params.data.jobId);
  const logs = fs.existsSync(logPath) ? fs.readFileSync(logPath, "utf-8") : "";
  res.json(GetJobLogsResponse.parse({ jobId: params.data.jobId, logs }));
});

router.post("/jobs/:jobId/cancel", async (req, res): Promise<void> => {
  const params = CancelJobParams.safeParse(req.params);
  if (!params.success) { res.status(400).json({ error: params.error.message }); return; }
  const job = getJob(params.data.jobId);
  if (!job) { res.status(404).json({ error: "Job not found" }); return; }
  if (job.status !== "queued" && job.status !== "running") {
    res.status(400).json({ error: "Job cannot be cancelled" }); return;
  }
  const proc = runningProcesses[params.data.jobId];
  if (proc) proc.kill("SIGTERM");
  updateJob(params.data.jobId, { status: "cancelled", completedAt: new Date().toISOString() });
  res.json(CancelJobResponse.parse(getJob(params.data.jobId)));
});

router.get("/jobs/:jobId/video", async (req, res): Promise<void> => {
  const raw = Array.isArray(req.params.jobId) ? req.params.jobId[0] : req.params.jobId;
  const job = getJob(raw);
  if (!job) { res.status(404).json({ error: "Job not found" }); return; }
  if (job.status !== "completed") { res.status(404).json({ error: "Video not ready" }); return; }
  const outputDir = path.join(OUTPUTS_DIR, raw);
  const videoPath = findVideoFile(outputDir);
  if (!videoPath || !fs.existsSync(videoPath)) {
    res.status(404).json({ error: "Video file not found" }); return;
  }
  res.setHeader("Content-Type", "video/mp4");
  res.setHeader("Content-Disposition", `inline; filename=${raw}.mp4`);
  fs.createReadStream(videoPath).pipe(res);
});

router.get("/jobs/:jobId/download", async (req, res): Promise<void> => {
  const raw = Array.isArray(req.params.jobId) ? req.params.jobId[0] : req.params.jobId;
  const job = getJob(raw);
  if (!job) { res.status(404).json({ error: "Job not found" }); return; }
  if (job.status !== "completed") { res.status(404).json({ error: "Video not ready" }); return; }
  const outputDir = path.join(OUTPUTS_DIR, raw);
  const videoPath = findVideoFile(outputDir);
  if (!videoPath || !fs.existsSync(videoPath)) {
    res.status(404).json({ error: "Video file not found" }); return;
  }
  res.setHeader("Content-Type", "video/mp4");
  res.setHeader("Content-Disposition", `attachment; filename=manim_${raw}.mp4`);
  fs.createReadStream(videoPath).pipe(res);
});

router.post("/render", async (req, res): Promise<void> => {
  const parsed = SubmitRenderBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: parsed.error.message }); return; }
  if (!parsed.data.code?.trim()) { res.status(400).json({ error: "Code cannot be empty" }); return; }

  const id = randomUUID();
  const now = new Date().toISOString();
  const scenes = discoverScenes(parsed.data.code);
  const sceneName = parsed.data.sceneName ?? scenes[0] ?? null;

  const job: Job = {
    id,
    sceneName,
    status: "queued",
    progress: 0,
    createdAt: now,
    startedAt: null,
    completedAt: null,
    errorMessage: null,
    videoUrl: null,
    thumbnailUrl: null,
    duration: null,
    quality: parsed.data.quality ?? "medium",
    code: parsed.data.code,
  };

  const jobs = loadJobs();
  jobs[id] = job;
  saveJobs(jobs);

  runRender(id, parsed.data.code, sceneName, job.quality!).catch((err) => {
    logger.error({ err }, "Render error");
  });

  res.status(201).json(SubmitRenderResponse.parse(job));
});

router.post("/validate", async (req, res): Promise<void> => {
  const parsed = ValidateCodeBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: parsed.error.message }); return; }

  const code = parsed.data.code;
  const errors: string[] = [];
  const warnings: string[] = [];
  const scenes = discoverScenes(code);

  if (!code.trim()) { errors.push("Code is empty"); }
  if (!scenes.length) { warnings.push("No Scene subclass found. Add a class that extends Scene."); }
  if (!code.includes("from manim import") && !code.includes("import manim")) {
    warnings.push("No manim import found. Add 'from manim import *'");
  }

  res.json(ValidateCodeResponse.parse({ valid: errors.length === 0, scenes, errors, warnings }));
});

router.get("/stats", async (_req, res): Promise<void> => {
  const jobs = Object.values(loadJobs());
  const counts = { queued: 0, running: 0, completed: 0, failed: 0, cancelled: 0 };
  for (const j of jobs) {
    if (j.status in counts) counts[j.status as keyof typeof counts]++;
  }
  res.json(GetStatsResponse.parse({ total: jobs.length, ...counts }));
});

export default router;
