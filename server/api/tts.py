"""Text-to-Speech API using OpenAI and ElevenLabs."""

from pathlib import Path
from typing import Optional, Literal
from uuid import uuid4

from fastapi import APIRouter, HTTPException
from fastapi.responses import FileResponse
from pydantic import BaseModel

from core.config import settings
from core.logging import logger
from services.tts import TTSService

router = APIRouter()
tts_service = TTSService()


class TTSRequest(BaseModel):
    """TTS request."""

    text: str
    voice: str = "alloy"  # OpenAI voices: alloy, echo, fable, onyx, nova, shimmer
    provider: Literal["openai", "elevenlabs"] = "openai"
    speed: float = 1.0
    model: str = "tts-1"  # tts-1 or tts-1-hd


class TTSResponse(BaseModel):
    """TTS response."""

    id: str
    url: str
    duration: float


class VoiceInfo(BaseModel):
    """Voice information."""

    id: str
    name: str
    provider: str
    language: str
    preview_url: Optional[str] = None


@router.post("/generate", response_model=TTSResponse)
async def generate_speech(request: TTSRequest):
    """
    Generate speech from text.

    Supports both OpenAI TTS and ElevenLabs.
    """
    try:
        job_id = str(uuid4())
        output_path = settings.temp_dir / f"tts_{job_id}.mp3"

        if request.provider == "openai":
            result = await tts_service.generate_openai(
                text=request.text,
                voice=request.voice,
                model=request.model,
                speed=request.speed,
                output_path=output_path,
            )
        else:
            result = await tts_service.generate_elevenlabs(
                text=request.text,
                voice_id=request.voice,
                output_path=output_path,
            )

        return TTSResponse(
            id=job_id,
            url=f"/files/tts_{job_id}.mp3",
            duration=result.get("duration", 0),
        )

    except Exception as e:
        logger.error(f"TTS generation failed: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/voices", response_model=list[VoiceInfo])
async def list_voices(provider: Optional[str] = None):
    """List available TTS voices."""
    voices = []

    # OpenAI voices
    if not provider or provider == "openai":
        openai_voices = [
            VoiceInfo(id="alloy", name="Alloy", provider="openai", language="en"),
            VoiceInfo(id="echo", name="Echo", provider="openai", language="en"),
            VoiceInfo(id="fable", name="Fable", provider="openai", language="en"),
            VoiceInfo(id="onyx", name="Onyx", provider="openai", language="en"),
            VoiceInfo(id="nova", name="Nova", provider="openai", language="en"),
            VoiceInfo(id="shimmer", name="Shimmer", provider="openai", language="en"),
        ]
        voices.extend(openai_voices)

    # ElevenLabs voices (would be fetched from API in production)
    if not provider or provider == "elevenlabs":
        elevenlabs_voices = await tts_service.list_elevenlabs_voices()
        voices.extend(elevenlabs_voices)

    return voices


@router.get("/download/{file_id}")
async def download_audio(file_id: str):
    """Download generated audio file."""
    file_path = settings.temp_dir / f"tts_{file_id}.mp3"
    if not file_path.exists():
        raise HTTPException(status_code=404, detail="File not found")
    return FileResponse(
        file_path,
        media_type="audio/mpeg",
        filename=f"speech_{file_id}.mp3",
    )
