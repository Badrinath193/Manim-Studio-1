import os
import sys
import asyncio
from pathlib import Path

from fastapi import FastAPI, WebSocket, WebSocketDisconnect, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from models import (
    RenderInput,
    ValidateInput,
    ValidationResult,
    JobLogs,
    RenderStats,
    JobStatus,
)
from job_store import list_jobs, get_job, delete_job, update_job_status
from render_manager import (
    create_and_queue_job,
    validate_code,
    get_log_path,
    read_log,
    get_video_output_path,
    _find_video,
    ensure_dirs,
)
from websocket_manager import ws_manager

app = FastAPI(title="Manim Studio API", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

ensure_dirs()


# ── Health ──────────────────────────────────────────────────────────────────

@app.get("/api/healthz")
async def health_check():
    return {"status": "ok"}


# ── Jobs ────────────────────────────────────────────────────────────────────

@app.get("/api/jobs")
async def list_all_jobs():
    return list_jobs()


@app.get("/api/jobs/{job_id}")
async def get_single_job(job_id: str):
    job = get_job(job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")
    return job


@app.delete("/api/jobs/{job_id}", status_code=204)
async def remove_job(job_id: str):
    if not delete_job(job_id):
        raise HTTPException(status_code=404, detail="Job not found")


@app.get("/api/jobs/{job_id}/logs")
async def get_logs(job_id: str):
    job = get_job(job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")
    logs = read_log(job_id)
    return JobLogs(jobId=job_id, logs=logs)


@app.post("/api/jobs/{job_id}/cancel")
async def cancel_job(job_id: str):
    job = get_job(job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")
    if job.status not in (JobStatus.queued, JobStatus.running):
        raise HTTPException(status_code=400, detail="Job cannot be cancelled")
    update_job_status(job_id, JobStatus.cancelled)
    await ws_manager.broadcast(job_id, {"type": "job_update", "jobId": job_id, "status": "cancelled"})
    return get_job(job_id)


@app.get("/api/jobs/{job_id}/video")
async def download_video(job_id: str):
    job = get_job(job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")
    if job.status != JobStatus.completed:
        raise HTTPException(status_code=404, detail="Video not ready")
    output_dir = get_video_output_path(job_id)
    video_path = _find_video(output_dir)
    if not video_path or not os.path.exists(video_path):
        raise HTTPException(status_code=404, detail="Video file not found")
    return FileResponse(
        video_path,
        media_type="video/mp4",
        headers={"Content-Disposition": f"inline; filename={job_id}.mp4"},
    )


@app.get("/api/jobs/{job_id}/download")
async def download_video_attachment(job_id: str):
    job = get_job(job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")
    if job.status != JobStatus.completed:
        raise HTTPException(status_code=404, detail="Video not ready")
    output_dir = get_video_output_path(job_id)
    video_path = _find_video(output_dir)
    if not video_path or not os.path.exists(video_path):
        raise HTTPException(status_code=404, detail="Video file not found")
    return FileResponse(
        video_path,
        media_type="video/mp4",
        filename=f"manim_{job_id}.mp4",
    )


# ── Render ──────────────────────────────────────────────────────────────────

@app.post("/api/render", status_code=201)
async def submit_render(render_input: RenderInput):
    if not render_input.code.strip():
        raise HTTPException(status_code=400, detail="Code cannot be empty")
    job = await create_and_queue_job(render_input)
    return job


# ── Validate ────────────────────────────────────────────────────────────────

@app.post("/api/validate")
async def validate(validate_input: ValidateInput):
    valid, scenes, errors, warnings = validate_code(validate_input.code)
    return ValidationResult(valid=valid, scenes=scenes, errors=errors, warnings=warnings)


# ── Stats ───────────────────────────────────────────────────────────────────

@app.get("/api/stats")
async def get_stats():
    jobs = list_jobs()
    counts = {s: 0 for s in JobStatus}
    for job in jobs:
        counts[job.status] = counts.get(job.status, 0) + 1
    return RenderStats(
        total=len(jobs),
        queued=counts.get(JobStatus.queued, 0),
        running=counts.get(JobStatus.running, 0),
        completed=counts.get(JobStatus.completed, 0),
        failed=counts.get(JobStatus.failed, 0),
        cancelled=counts.get(JobStatus.cancelled, 0),
    )


# ── WebSocket ───────────────────────────────────────────────────────────────

@app.websocket("/api/ws/jobs/{job_id}")
async def ws_job(websocket: WebSocket, job_id: str):
    await ws_manager.connect(job_id, websocket)
    job = get_job(job_id)
    if job:
        await websocket.send_json({"type": "job_update", "jobId": job_id, "status": job.status, "progress": job.progress})
    try:
        while True:
            await asyncio.sleep(30)
            await websocket.send_json({"type": "ping"})
    except WebSocketDisconnect:
        ws_manager.disconnect(job_id, websocket)
    except Exception:
        ws_manager.disconnect(job_id, websocket)
