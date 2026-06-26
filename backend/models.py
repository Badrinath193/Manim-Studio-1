from pydantic import BaseModel
from typing import Optional
from enum import Enum


class JobStatus(str, Enum):
    queued = "queued"
    running = "running"
    completed = "completed"
    failed = "failed"
    cancelled = "cancelled"


class RenderQuality(str, Enum):
    low = "low"
    medium = "medium"
    high = "high"
    production = "production"


class RenderJob(BaseModel):
    id: str
    sceneName: Optional[str] = None
    status: JobStatus
    progress: Optional[float] = None
    createdAt: str
    startedAt: Optional[str] = None
    completedAt: Optional[str] = None
    errorMessage: Optional[str] = None
    videoUrl: Optional[str] = None
    thumbnailUrl: Optional[str] = None
    duration: Optional[float] = None
    quality: Optional[str] = None
    code: Optional[str] = None


class RenderInput(BaseModel):
    code: str
    sceneName: Optional[str] = None
    quality: Optional[RenderQuality] = RenderQuality.medium


class ValidateInput(BaseModel):
    code: str


class ValidationResult(BaseModel):
    valid: bool
    scenes: list[str] = []
    errors: list[str] = []
    warnings: list[str] = []


class JobLogs(BaseModel):
    jobId: str
    logs: str


class RenderStats(BaseModel):
    total: int
    queued: int
    running: int
    completed: int
    failed: int
    cancelled: int
