"""Shorts Generation API - AI-powered short-form video creation.

This API provides endpoints for the complete AI shorts production pipeline:
1. Create production plan (기획안/작업지시서)
2. Execute plan (리소스 생성 - 이미지, 나레이션)
3. Stream generation with progress
"""

import asyncio
from typing import Optional

from fastapi import APIRouter, HTTPException
from fastapi.responses import StreamingResponse, FileResponse, RedirectResponse
from pydantic import BaseModel
from pathlib import Path
import json

from core.logging import logger
from core.config import settings
from services.shorts_director import shorts_director
from services.shorts_orchestrator import shorts_orchestrator

router = APIRouter()


@router.get("/projects")
async def list_projects_redirect():
    """Redirect legacy projects endpoint."""
    return RedirectResponse(url="/api/workspace/projects")


class ProductionPlanRequest(BaseModel):
    """Request for creating a production plan."""

    topic: str  # e.g., "블랙홀", "피라미드", "DNA"
    duration: int = 60  # Target duration in seconds
    style: str = "educational"  # educational, engaging, dramatic, humorous
    aspect_ratio: str = "9:16"  # 9:16, 16:9, 1:1
    template: Optional[str] = None  # Template type: "doopedia", "blank", or None (web search)
    # Legacy parameter - deprecated, use template instead
    skip_doopedia: Optional[bool] = None  # [Deprecated] Use template="doopedia" instead


class ExecutePlanRequest(BaseModel):
    """Request for executing a production plan."""

    plan: dict  # Production plan from director
    generate_narration: bool = True
    voice: str = "nova"  # OpenAI TTS voice


class GenerateShortsRequest(BaseModel):
    """Request for full shorts generation (plan + execute)."""

    topic: str
    duration: int = 60
    style: str = "educational"
    aspect_ratio: str = "9:16"
    template: Optional[str] = None  # Template type: "doopedia", "blank", or None (web search)
    generate_narration: bool = True
    voice: str = "nova"
    max_videos: int = 2
    # Legacy parameter - deprecated, use template instead
    skip_doopedia: Optional[bool] = None  # [Deprecated] Use template="doopedia" instead


@router.post("/plan")
async def create_production_plan(request: ProductionPlanRequest):
    """
    Create a production plan (기획안/작업지시서) from a topic.

    Step 1 of the shorts generation process:
    1. Fetches information (source depends on template)
       - template="doopedia": Fetches from Doopedia (두산백과)
       - template=None/other: Uses GPT-5.2 web search
    2. Generates a comprehensive production plan using GPT-5.2
    3. Returns the plan with detailed specifications for:
       - Story arc and hook strategy
       - Scene-by-scene visual prompts
       - Subtitle styling and animations
       - Audio design (narration, BGM, SFX)
       - Visual effects and transitions

    The returned plan can be reviewed/edited before execution.
    """
    try:
        logger.info(f"Creating production plan for topic: {request.topic}, template: {request.template}")

        plan = await shorts_director.create_production_plan(
            topic=request.topic,
            duration=request.duration,
            style=request.style,
            aspect_ratio=request.aspect_ratio,
            template=request.template,
            skip_doopedia=request.skip_doopedia,  # Legacy support
        )

        return {
            "success": True,
            "plan": plan
        }

    except Exception as e:
        logger.error(f"Failed to create production plan: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/execute")
async def execute_production_plan(request: ExecutePlanRequest):
    """
    Execute a production plan to generate all resources.

    Step 2 of the shorts generation process:
    1. Generates images for each scene using Gemini 3 Pro Image
    2. Generates TTS narration (optional)
    3. Builds timeline data with effects and styling

    This is a long-running operation (can take several minutes).
    """
    try:
        logger.info("Executing production plan")

        result = await shorts_orchestrator.execute_plan(
            plan=request.plan,
            generate_narration=request.generate_narration,
            voice=request.voice,
        )

        return {
            "success": True,
            **result
        }

    except Exception as e:
        logger.error(f"Failed to execute shorts plan: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/generate")
async def generate_shorts(request: GenerateShortsRequest):
    """
    Generate shorts in one step (plan + execute).

    Combines planning and execution into a single API call.
    Useful when you don't need to review/edit the plan.

    This is a long-running operation.
    """
    try:
        logger.info(f"Generating shorts for topic: {request.topic}, template: {request.template}")

        # Step 1: Create plan
        plan = await shorts_director.create_production_plan(
            topic=request.topic,
            duration=request.duration,
            style=request.style,
            aspect_ratio=request.aspect_ratio,
            template=request.template,
            skip_doopedia=request.skip_doopedia,  # Legacy support
        )

        # Step 2: Execute plan
        result = await shorts_orchestrator.execute_plan(
            plan=plan,
            generate_narration=request.generate_narration,
            voice=request.voice,
        )

        return {
            "success": True,
            "plan": plan,
            **result
        }

    except Exception as e:
        logger.error(f"Failed to generate shorts: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/generate/stream")
async def generate_shorts_stream(request: GenerateShortsRequest):
    """
    Generate shorts with streaming progress updates.

    Returns a stream of JSON events showing progress.
    Each event has a 'type' field indicating the event type:
    - planning: Creating production plan
    - plan_complete: Plan created
    - start: Generation started
    - progress: Progress update
    - image_complete: Image for a scene completed
    - narration_complete: Narration for a scene completed
    - complete: All done
    - error: An error occurred
    """
    async def generate():
        try:
            # Step 1: Create plan
            # 정보 수집 메시지 (템플릿에 따라 다르게)
            if request.template == "doopedia":
                info_message = "두산백과에서 정보 수집 중..."
            else:
                info_message = "웹에서 정보 수집 중..."

            yield json.dumps({
                "type": "planning",
                "message": info_message
            }) + "\n"

            plan = await shorts_director.create_production_plan(
                topic=request.topic,
                duration=request.duration,
                style=request.style,
                aspect_ratio=request.aspect_ratio,
                template=request.template,
                skip_doopedia=request.skip_doopedia,  # Legacy support
            )

            yield json.dumps({
                "type": "plan_complete",
                "plan": plan,
                "message": f"기획안 완성: {plan.get('metadata', {}).get('title', request.topic)}"
            }) + "\n"

            # Step 2: Execute plan with streaming
            async for update in shorts_orchestrator.execute_plan_streaming(
                plan=plan,
                generate_narration=request.generate_narration,
                voice=request.voice,
            ):
                yield json.dumps(update) + "\n"

        except Exception as e:
            logger.error(f"Streaming generation failed: {e}")
            yield json.dumps({
                "type": "error",
                "error": str(e)
            }) + "\n"

    return StreamingResponse(
        generate(),
        media_type="application/x-ndjson"
    )


@router.get("/status/{job_id}")
async def get_job_status(job_id: str):
    """Get the status of a shorts generation job."""
    job = shorts_orchestrator.get_job_status(job_id)

    if not job:
        raise HTTPException(status_code=404, detail="Job not found")

    return {
        "job_id": job["id"],
        "status": job["status"],
        "progress": job["progress"],
        "current_step": job["current_step"],
        "errors": job["errors"] if job["errors"] else None
    }


@router.get("/audio/{filename}")
async def get_audio_file(filename: str):
    """Serve generated audio files (legacy path)."""
    audio_path = Path(settings.temp_dir) / "shorts" / filename

    if not audio_path.exists():
        raise HTTPException(status_code=404, detail="Audio file not found")

    return FileResponse(
        audio_path,
        media_type="audio/mpeg",
        filename=filename
    )


@router.get("/video/{filename}")
async def get_video_file(filename: str):
    """Serve generated video files (legacy path)."""
    video_path = Path(settings.temp_dir) / "shorts" / filename

    if not video_path.exists():
        raise HTTPException(status_code=404, detail="Video file not found")

    return FileResponse(
        video_path,
        media_type="video/mp4",
        filename=filename
    )


# === Output 폴더 서빙 (새로운 구조) ===

@router.get("/output/{job_id}/images/{filename}")
async def get_output_image(job_id: str, filename: str):
    """Serve image files from job output folder."""
    output_dir = Path(settings.temp_dir).parent / "output" / job_id / "images"
    file_path = output_dir / filename

    if not file_path.exists():
        raise HTTPException(status_code=404, detail="Image file not found")

    # 확장자에 따른 미디어 타입
    media_type = "image/jpeg"
    if filename.endswith(".png"):
        media_type = "image/png"
    elif filename.endswith(".webp"):
        media_type = "image/webp"

    return FileResponse(file_path, media_type=media_type, filename=filename)


@router.get("/output/{job_id}/audio/{filename}")
async def get_output_audio(job_id: str, filename: str):
    """Serve audio files from job output folder."""
    output_dir = Path(settings.temp_dir).parent / "output" / job_id / "audio"
    file_path = output_dir / filename

    if not file_path.exists():
        raise HTTPException(status_code=404, detail="Audio file not found")

    return FileResponse(file_path, media_type="audio/mpeg", filename=filename)


@router.get("/output/{job_id}/video/{filename}")
async def get_output_video(job_id: str, filename: str):
    """Serve video files from job output folder."""
    output_dir = Path(settings.temp_dir).parent / "output" / job_id / "video"
    file_path = output_dir / filename

    if not file_path.exists():
        raise HTTPException(status_code=404, detail="Video file not found")

    return FileResponse(file_path, media_type="video/mp4", filename=filename)


@router.get("/output/{job_id}/{filename}")
async def get_output_file(job_id: str, filename: str):
    """Serve files from job output root folder (e.g., final_video.mp4, plan.json)."""
    output_dir = Path(settings.temp_dir).parent / "output" / job_id
    file_path = output_dir / filename

    if not file_path.exists():
        raise HTTPException(status_code=404, detail="File not found")

    # 확장자에 따른 미디어 타입
    if filename.endswith(".mp4"):
        media_type = "video/mp4"
    elif filename.endswith(".json"):
        media_type = "application/json"
    elif filename.endswith(".mp3"):
        media_type = "audio/mpeg"
    else:
        media_type = "application/octet-stream"

    return FileResponse(file_path, media_type=media_type, filename=filename)


@router.get("/output/{job_id}")
async def get_job_output_info(job_id: str):
    """Get information about a job's output folder."""
    output_dir = Path(settings.temp_dir).parent / "output" / job_id

    if not output_dir.exists():
        raise HTTPException(status_code=404, detail="Job output not found")

    # 폴더 내용 조회
    result = {
        "job_id": job_id,
        "path": str(output_dir),
        "files": {}
    }

    # plan.json 확인
    plan_path = output_dir / "plan.json"
    if plan_path.exists():
        result["files"]["plan"] = f"/api/shorts/output/{job_id}/plan.json"

    # final_video.mp4 확인
    video_path = output_dir / "final_video.mp4"
    if video_path.exists():
        result["files"]["final_video"] = f"/api/shorts/output/{job_id}/final_video.mp4"
        result["files"]["final_video_size"] = video_path.stat().st_size

    # 이미지 목록
    images_dir = output_dir / "images"
    if images_dir.exists():
        images = list(images_dir.glob("*.*"))
        result["files"]["images"] = [
            f"/api/shorts/output/{job_id}/images/{img.name}"
            for img in sorted(images)
        ]

    # 오디오 목록
    audio_dir = output_dir / "audio"
    if audio_dir.exists():
        audios = list(audio_dir.glob("*.mp3"))
        result["files"]["audio"] = [
            f"/api/shorts/output/{job_id}/audio/{a.name}"
            for a in sorted(audios)
        ]

    # 비디오 클립 목록
    video_dir = output_dir / "video"
    if video_dir.exists():
        videos = list(video_dir.glob("*.mp4"))
        result["files"]["video_clips"] = [
            f"/api/shorts/output/{job_id}/video/{v.name}"
            for v in sorted(videos)
        ]

    return result


@router.get("/styles")
async def get_available_styles():
    """Get available video styles and options."""
    return {
        "styles": [
            {
                "id": "educational",
                "name": "교육적",
                "description": "정보 전달에 초점을 맞춘 스타일"
            },
            {
                "id": "engaging",
                "name": "몰입형",
                "description": "시청자의 관심을 끄는 역동적인 스타일"
            },
            {
                "id": "dramatic",
                "name": "드라마틱",
                "description": "극적인 연출과 감정적 호소"
            },
            {
                "id": "humorous",
                "name": "유머러스",
                "description": "재미있고 가벼운 톤"
            }
        ],
        "voices": [
            {"id": "alloy", "name": "Alloy", "description": "중성적인 목소리"},
            {"id": "echo", "name": "Echo", "description": "남성적인 목소리"},
            {"id": "fable", "name": "Fable", "description": "영국식 억양"},
            {"id": "onyx", "name": "Onyx", "description": "깊은 남성 목소리"},
            {"id": "nova", "name": "Nova", "description": "여성적인 목소리"},
            {"id": "shimmer", "name": "Shimmer", "description": "부드러운 여성 목소리"}
        ],
        "aspect_ratios": [
            {"id": "9:16", "name": "세로 (9:16)", "description": "TikTok, Reels, Shorts"},
            {"id": "16:9", "name": "가로 (16:9)", "description": "YouTube, 일반 영상"},
            {"id": "1:1", "name": "정사각형 (1:1)", "description": "Instagram 피드"}
        ],
        "subtitle_presets": [
            {"id": "bold", "name": "Bold", "description": "두꺼운 흰색 자막"},
            {"id": "minimal", "name": "Minimal", "description": "깔끔한 미니멀 스타일"},
            {"id": "mrbeast", "name": "MrBeast", "description": "유튜브 스타일 강조 자막"},
            {"id": "neon", "name": "Neon", "description": "네온 글로우 효과"},
        ],
        "animations": [
            {"id": "word-highlight", "name": "단어 하이라이트", "description": "말하는 단어 강조"},
            {"id": "fade", "name": "페이드", "description": "부드러운 페이드 효과"},
            {"id": "bounce", "name": "바운스", "description": "팝업 바운스 효과"},
            {"id": "typewriter", "name": "타자기", "description": "타이핑 효과"},
        ],
        "transitions": [
            {"id": "fade", "name": "페이드", "description": "부드러운 전환"},
            {"id": "zoom_blur", "name": "줌 블러", "description": "줌인하며 블러"},
            {"id": "dissolve", "name": "디졸브", "description": "녹아드는 전환"},
            {"id": "slide", "name": "슬라이드", "description": "밀어내는 전환"},
        ]
    }
