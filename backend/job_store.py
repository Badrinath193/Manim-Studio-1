import json
import os
import threading
from datetime import datetime, timezone
from typing import Optional
from models import RenderJob, JobStatus

STORE_PATH = os.path.join(os.path.dirname(__file__), "data", "jobs.json")
_lock = threading.Lock()


def _ensure_dir():
    os.makedirs(os.path.dirname(STORE_PATH), exist_ok=True)


def _load() -> dict:
    _ensure_dir()
    if not os.path.exists(STORE_PATH):
        return {}
    try:
        with open(STORE_PATH, "r") as f:
            return json.load(f)
    except Exception:
        return {}


def _save(data: dict):
    _ensure_dir()
    with open(STORE_PATH, "w") as f:
        json.dump(data, f, indent=2, default=str)


def save_job(job: RenderJob):
    with _lock:
        data = _load()
        data[job.id] = job.model_dump()
        _save(data)


def get_job(job_id: str) -> Optional[RenderJob]:
    with _lock:
        data = _load()
        raw = data.get(job_id)
        if not raw:
            return None
        return RenderJob(**raw)


def list_jobs() -> list[RenderJob]:
    with _lock:
        data = _load()
        jobs = [RenderJob(**v) for v in data.values()]
        return sorted(jobs, key=lambda j: j.createdAt, reverse=True)


def delete_job(job_id: str) -> bool:
    with _lock:
        data = _load()
        if job_id not in data:
            return False
        del data[job_id]
        _save(data)
        return True


def update_job_status(
    job_id: str,
    status: JobStatus,
    progress: Optional[float] = None,
    error_message: Optional[str] = None,
    video_url: Optional[str] = None,
    thumbnail_url: Optional[str] = None,
    duration: Optional[float] = None,
):
    with _lock:
        data = _load()
        if job_id not in data:
            return
        job = data[job_id]
        job["status"] = status.value
        now = datetime.now(timezone.utc).isoformat()
        if status == JobStatus.running and not job.get("startedAt"):
            job["startedAt"] = now
        if status in (JobStatus.completed, JobStatus.failed, JobStatus.cancelled):
            job["completedAt"] = now
        if progress is not None:
            job["progress"] = progress
        if error_message is not None:
            job["errorMessage"] = error_message
        if video_url is not None:
            job["videoUrl"] = video_url
        if thumbnail_url is not None:
            job["thumbnailUrl"] = thumbnail_url
        if duration is not None:
            job["duration"] = duration
        _save(data)
