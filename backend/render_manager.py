import asyncio
import ast
import inspect
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Optional

from job_store import save_job, update_job_status, get_job
from models import JobStatus, RenderJob, RenderInput, RenderQuality
from websocket_manager import ws_manager

OUTPUTS_DIR = os.path.join(os.path.dirname(__file__), "outputs")
LOGS_DIR = os.path.join(os.path.dirname(__file__), "logs")
TIMEOUT = 300  # seconds

QUALITY_FLAGS = {
    RenderQuality.low: "-ql",
    RenderQuality.medium: "-qm",
    RenderQuality.high: "-qh",
    RenderQuality.production: "-qp",
}


def ensure_dirs():
    os.makedirs(OUTPUTS_DIR, exist_ok=True)
    os.makedirs(LOGS_DIR, exist_ok=True)


def discover_scenes(code: str) -> list[str]:
    """Extract scene class names from Python source code."""
    scenes = []
    try:
        tree = ast.parse(code)
        for node in ast.walk(tree):
            if isinstance(node, ast.ClassDef):
                for base in node.bases:
                    base_name = ""
                    if isinstance(base, ast.Name):
                        base_name = base.id
                    elif isinstance(base, ast.Attribute):
                        base_name = base.attr
                    if base_name in (
                        "Scene", "MovingCameraScene", "ThreeDScene",
                        "ZoomedScene", "VectorScene", "LinearTransformationScene",
                        "GraphScene", "NumberPlane",
                    ):
                        scenes.append(node.name)
    except SyntaxError:
        pass
    return scenes


def validate_code(code: str) -> tuple[bool, list[str], list[str], list[str]]:
    """Validate Python/Manim code. Returns (valid, scenes, errors, warnings)."""
    errors = []
    warnings = []
    scenes = []

    try:
        ast.parse(code)
    except SyntaxError as e:
        errors.append(f"Syntax error: {e}")
        return False, [], errors, warnings

    scenes = discover_scenes(code)
    if not scenes:
        warnings.append("No Scene subclass found. Add a class that extends Scene.")

    if "from manim import" not in code and "import manim" not in code:
        warnings.append("No manim import found. Add 'from manim import *'")

    return len(errors) == 0, scenes, errors, warnings


def get_log_path(job_id: str) -> str:
    ensure_dirs()
    return os.path.join(LOGS_DIR, f"{job_id}.log")


def get_video_output_path(job_id: str) -> str:
    ensure_dirs()
    return os.path.join(OUTPUTS_DIR, job_id)


def append_log(job_id: str, text: str):
    path = get_log_path(job_id)
    with open(path, "a") as f:
        f.write(text)


def read_log(job_id: str) -> str:
    path = get_log_path(job_id)
    if not os.path.exists(path):
        return ""
    with open(path, "r") as f:
        return f.read()


async def _notify(job_id: str, status: str, progress: Optional[float] = None, message: Optional[str] = None):
    payload = {"type": "job_update", "jobId": job_id, "status": status}
    if progress is not None:
        payload["progress"] = progress
    if message:
        payload["message"] = message
    await ws_manager.broadcast(job_id, payload)


async def run_render(job_id: str, code: str, scene_name: Optional[str], quality: RenderQuality):
    ensure_dirs()
    job_output_dir = get_video_output_path(job_id)
    os.makedirs(job_output_dir, exist_ok=True)

    update_job_status(job_id, JobStatus.running, progress=0)
    await _notify(job_id, "running", 0, "Starting render...")
    append_log(job_id, f"[{datetime.now().isoformat()}] Starting render job {job_id}\n")

    work_dir = tempfile.mkdtemp(prefix=f"manim_{job_id}_")
    try:
        # Write the scene file
        scene_file = os.path.join(work_dir, "scene.py")
        with open(scene_file, "w") as f:
            f.write(code)

        # Discover scene if not provided
        if not scene_name:
            scenes = discover_scenes(code)
            scene_name = scenes[0] if scenes else None

        if not scene_name:
            raise ValueError("No scene class found in code")

        append_log(job_id, f"[{datetime.now().isoformat()}] Rendering scene: {scene_name}\n")

        quality_flag = QUALITY_FLAGS.get(quality, "-qm")
        cmd = [
            sys.executable, "-m", "manim",
            quality_flag,
            "--media_dir", job_output_dir,
            "--output_file", "output",
            "--disable_caching",
            scene_file,
            scene_name,
        ]

        append_log(job_id, f"[{datetime.now().isoformat()}] Command: {' '.join(cmd)}\n")
        update_job_status(job_id, JobStatus.running, progress=10)
        await _notify(job_id, "running", 10, f"Running manim for scene: {scene_name}")

        start_time = time.time()
        process = await asyncio.create_subprocess_exec(
            *cmd,
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.STDOUT,
            cwd=work_dir,
        )

        # Stream output
        async def stream_output():
            progress_val = 10.0
            async for line in process.stdout:
                text = line.decode("utf-8", errors="replace")
                append_log(job_id, text)
                await ws_manager.broadcast(job_id, {
                    "type": "log",
                    "jobId": job_id,
                    "line": text,
                })
                # Estimate progress from animation output
                if "Animation" in text or "animate" in text.lower():
                    progress_val = min(progress_val + 5, 85)
                    update_job_status(job_id, JobStatus.running, progress=progress_val)
                    await _notify(job_id, "running", progress_val)

        try:
            await asyncio.wait_for(
                asyncio.gather(stream_output(), process.wait()),
                timeout=TIMEOUT,
            )
        except asyncio.TimeoutError:
            process.kill()
            await process.wait()
            raise TimeoutError(f"Render timed out after {TIMEOUT}s")

        elapsed = time.time() - start_time

        if process.returncode != 0:
            raise RuntimeError(f"Manim process exited with code {process.returncode}")

        # Find output video
        video_path = _find_video(job_output_dir)
        if not video_path:
            raise RuntimeError("Render completed but no output video found")

        rel_video = os.path.relpath(video_path, os.path.join(os.path.dirname(__file__)))
        video_url = f"/api/jobs/{job_id}/video"

        append_log(job_id, f"[{datetime.now().isoformat()}] Render complete in {elapsed:.1f}s\n")
        update_job_status(
            job_id,
            JobStatus.completed,
            progress=100,
            video_url=video_url,
            duration=elapsed,
        )
        await _notify(job_id, "completed", 100, "Render complete!")

    except Exception as e:
        err_msg = str(e)
        append_log(job_id, f"[{datetime.now().isoformat()}] ERROR: {err_msg}\n")
        update_job_status(job_id, JobStatus.failed, error_message=err_msg)
        await _notify(job_id, "failed", message=err_msg)
    finally:
        shutil.rmtree(work_dir, ignore_errors=True)


def _find_video(base_dir: str) -> Optional[str]:
    """Walk the output directory tree and find the first MP4 file."""
    for root, _, files in os.walk(base_dir):
        for f in files:
            if f.endswith(".mp4"):
                return os.path.join(root, f)
    return None


async def create_and_queue_job(render_input: RenderInput) -> RenderJob:
    job_id = str(uuid.uuid4())
    now = datetime.now(timezone.utc).isoformat()

    # Discover scene name
    scene_name = render_input.sceneName
    if not scene_name:
        scenes = discover_scenes(render_input.code)
        scene_name = scenes[0] if scenes else None

    job = RenderJob(
        id=job_id,
        sceneName=scene_name,
        status=JobStatus.queued,
        progress=0,
        createdAt=now,
        quality=render_input.quality.value if render_input.quality else "medium",
        code=render_input.code,
    )
    save_job(job)

    # Run in background
    asyncio.create_task(
        run_render(
            job_id,
            render_input.code,
            scene_name,
            render_input.quality or RenderQuality.medium,
        )
    )

    return job
