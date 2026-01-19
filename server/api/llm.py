"""LLM API for script generation, subtitle correction, content analysis."""

from typing import Optional

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

from core.logging import logger
from services.llm import llm_service

router = APIRouter()


class ScriptRequest(BaseModel):
    """Script generation request."""

    topic: str
    duration: int = 60
    style: str = "engaging"  # engaging, educational, storytelling, humorous
    language: str = "ko"


class ScriptResponse(BaseModel):
    """Script generation response."""

    title: str
    hook: str
    script: str
    scenes: list
    hashtags: list
    estimated_duration: int


class SubtitleCorrectionRequest(BaseModel):
    """Subtitle correction request."""

    text: str
    context: Optional[str] = None


class ImagePromptRequest(BaseModel):
    """Image prompt generation request."""

    description: str
    style: str = "cinematic"


class ContentAnalysisRequest(BaseModel):
    """Content analysis request."""

    transcript: str


class TranslationRequest(BaseModel):
    """Translation request."""

    text: str
    target_language: str
    preserve_timing: bool = True


@router.post("/generate-script")
async def generate_script(request: ScriptRequest):
    """
    Generate video script from topic using GPT-5.2.

    Creates engaging short-form video scripts with:
    - Hook for first 3 seconds
    - Scene-by-scene breakdown
    - Visual suggestions
    - Hashtag recommendations
    """
    try:
        result = await llm_service.generate_script(
            topic=request.topic,
            duration=request.duration,
            style=request.style,
            language=request.language,
        )
        return result
    except Exception as e:
        logger.error(f"Script generation failed: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/correct-subtitles")
async def correct_subtitles(request: SubtitleCorrectionRequest):
    """
    Correct and improve transcribed subtitles.

    Fixes:
    - Transcription errors
    - Punctuation
    - Grammar issues
    """
    try:
        result = await llm_service.correct_subtitles(
            text=request.text,
            context=request.context,
        )
        return {"corrected_text": result}
    except Exception as e:
        logger.error(f"Subtitle correction failed: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/generate-image-prompt")
async def generate_image_prompt(request: ImagePromptRequest):
    """
    Generate optimized prompt for image generation.

    Creates detailed prompts for Flux/Imagen with:
    - Subject description
    - Composition
    - Lighting
    - Style details
    """
    try:
        result = await llm_service.generate_image_prompt(
            description=request.description,
            style=request.style,
        )
        return {"prompt": result}
    except Exception as e:
        logger.error(f"Image prompt generation failed: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/analyze-content")
async def analyze_content(request: ContentAnalysisRequest):
    """
    Analyze video content for highlights and key moments.

    Returns:
    - Summary
    - Highlight timestamps
    - Topic segments
    - Suggested clips
    """
    try:
        result = await llm_service.analyze_video_content(
            transcript=request.transcript,
        )
        return result
    except Exception as e:
        logger.error(f"Content analysis failed: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/translate")
async def translate_text(request: TranslationRequest):
    """
    Translate text while preserving timing markers.

    Supports subtitle translation with timestamp preservation.
    """
    try:
        result = await llm_service.translate_text(
            text=request.text,
            target_language=request.target_language,
            preserve_timing=request.preserve_timing,
        )
        return {"translated_text": result}
    except Exception as e:
        logger.error(f"Translation failed: {e}")
        raise HTTPException(status_code=500, detail=str(e))
