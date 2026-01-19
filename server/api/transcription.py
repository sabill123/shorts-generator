"""Transcription API using OpenAI Whisper."""

import asyncio
from pathlib import Path
from typing import Optional
from uuid import uuid4

from fastapi import APIRouter, UploadFile, File, HTTPException, BackgroundTasks
from pydantic import BaseModel

from core.config import settings
from core.logging import logger
from services.whisper import WhisperService

router = APIRouter()
whisper_service = WhisperService()


class TranscriptionWord(BaseModel):
    """Single word with timing."""

    text: str
    start: float
    end: float
    confidence: float = 1.0


class TranscriptionSegment(BaseModel):
    """Transcription segment."""

    id: int
    text: str
    start: float
    end: float
    words: list[TranscriptionWord]


class TranscriptionResponse(BaseModel):
    """Transcription response."""

    id: str
    text: str
    language: str
    duration: float
    segments: list[TranscriptionSegment]
    words: list[TranscriptionWord] = []  # All words flattened for easier access


class TranscriptionStatusResponse(BaseModel):
    """Transcription job status."""

    id: str
    status: str  # pending, processing, completed, failed
    progress: float
    result: Optional[TranscriptionResponse] = None
    error: Optional[str] = None


# In-memory job storage (use Redis in production)
transcription_jobs: dict[str, TranscriptionStatusResponse] = {}


@router.post("/transcribe", response_model=TranscriptionStatusResponse)
async def transcribe_audio(
    background_tasks: BackgroundTasks,
    file: UploadFile = File(...),
    language: Optional[str] = None,
):
    """
    Transcribe audio/video file to text with word-level timestamps.

    This endpoint is async - it returns a job ID immediately and processes
    the transcription in the background.
    """
    # Validate file type
    allowed_types = [
        "audio/mpeg",
        "audio/wav",
        "audio/mp4",
        "audio/x-m4a",
        "video/mp4",
        "video/quicktime",
        "video/webm",
    ]
    if file.content_type not in allowed_types:
        raise HTTPException(status_code=400, detail=f"Unsupported file type: {file.content_type}")

    # Create job
    job_id = str(uuid4())
    transcription_jobs[job_id] = TranscriptionStatusResponse(
        id=job_id,
        status="pending",
        progress=0,
    )

    # Save uploaded file
    temp_path = settings.temp_dir / f"{job_id}_{file.filename}"
    with open(temp_path, "wb") as f:
        content = await file.read()
        f.write(content)

    # Start background task
    background_tasks.add_task(
        process_transcription,
        job_id,
        temp_path,
        language,
    )

    return transcription_jobs[job_id]


async def process_transcription(
    job_id: str,
    file_path: Path,
    language: Optional[str],
):
    """Process transcription in background."""
    try:
        transcription_jobs[job_id].status = "processing"
        transcription_jobs[job_id].progress = 0.1

        # Run transcription
        result = await whisper_service.transcribe(
            file_path,
            language=language,
            word_timestamps=True,
        )

        # Convert to response format
        segments = []
        for i, segment in enumerate(result.get("segments", [])):
            words = []
            for word in segment.get("words", []):
                words.append(
                    TranscriptionWord(
                        text=word["word"].strip(),
                        start=word["start"],
                        end=word["end"],
                        confidence=word.get("probability", 1.0),
                    )
                )
            segments.append(
                TranscriptionSegment(
                    id=i,
                    text=segment["text"].strip(),
                    start=segment["start"],
                    end=segment["end"],
                    words=words,
                )
            )

        transcription_jobs[job_id].status = "completed"
        transcription_jobs[job_id].progress = 1.0
        transcription_jobs[job_id].result = TranscriptionResponse(
            id=job_id,
            text=result.get("text", ""),
            language=result.get("language", language or "en"),
            duration=result.get("duration", 0),
            segments=segments,
        )

        logger.info(f"Transcription completed: {job_id}")

    except Exception as e:
        logger.error(f"Transcription failed: {e}")
        transcription_jobs[job_id].status = "failed"
        transcription_jobs[job_id].error = str(e)

    finally:
        # Clean up temp file
        if file_path.exists():
            file_path.unlink()


@router.get("/status/{job_id}", response_model=TranscriptionStatusResponse)
async def get_transcription_status(job_id: str):
    """Get transcription job status."""
    if job_id not in transcription_jobs:
        raise HTTPException(status_code=404, detail="Job not found")
    return transcription_jobs[job_id]


@router.post("/transcribe/sync", response_model=TranscriptionResponse)
async def transcribe_audio_sync(
    file: UploadFile = File(...),
    language: Optional[str] = None,
):
    """
    Transcribe audio/video file synchronously.

    Use this for smaller files that can be processed quickly.
    """
    # Save uploaded file
    job_id = str(uuid4())
    temp_path = settings.temp_dir / f"{job_id}_{file.filename}"

    try:
        with open(temp_path, "wb") as f:
            content = await file.read()
            f.write(content)

        # Run transcription
        result = await whisper_service.transcribe(
            temp_path,
            language=language,
            word_timestamps=True,
        )

        # Convert to response format
        segments = []
        for i, segment in enumerate(result.get("segments", [])):
            words = []
            for word in segment.get("words", []):
                words.append(
                    TranscriptionWord(
                        text=word["word"].strip(),
                        start=word["start"],
                        end=word["end"],
                        confidence=word.get("probability", 1.0),
                    )
                )
            segments.append(
                TranscriptionSegment(
                    id=i,
                    text=segment["text"].strip(),
                    start=segment["start"],
                    end=segment["end"],
                    words=words,
                )
            )

        # Flatten all words from segments for easier frontend access
        all_words = []
        for segment in segments:
            all_words.extend(segment.words)

        return TranscriptionResponse(
            id=job_id,
            text=result.get("text", ""),
            language=result.get("language", language or "en"),
            duration=result.get("duration", 0),
            segments=segments,
            words=all_words,
        )

    finally:
        if temp_path.exists():
            temp_path.unlink()
