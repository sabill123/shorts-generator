"""Video Analysis API - Long video to shorts highlight extraction.

Uses Twelve Labs API to analyze videos and extract highlight clips
suitable for short-form content creation.
"""

from fastapi import APIRouter, HTTPException, UploadFile, File, Form, BackgroundTasks
from pydantic import BaseModel, Field
from typing import Optional
import uuid
import os
import aiofiles
from pathlib import Path

from core.config import settings
from core.logging import logger
from services.twelvelabs import twelvelabs_service
from services.s3_storage import s3_storage
from services.highlight_director import highlight_director

router = APIRouter()


# Request/Response Models
class VideoAnalysisRequest(BaseModel):
    """Request for video analysis."""
    video_url: Optional[str] = Field(None, description="URL of the video to analyze")
    num_shorts: int = Field(5, ge=1, le=10, description="Number of shorts to extract")
    max_duration: int = Field(120, ge=30, le=180, description="Max duration per short in seconds")
    min_duration: int = Field(30, ge=15, le=60, description="Min duration per short in seconds")
    target_duration: int = Field(60, ge=30, le=120, description="Target duration for shorts")
    style: str = Field("engaging", description="Content style: engaging, dramatic, humorous, educational")
    aspect_ratio: str = Field("9:16", description="Output aspect ratio: 9:16, 16:9, 1:1, 4:5")
    generate_production_plan: bool = Field(True, description="Generate full production plan with subtitles/effects")


class HighlightClip(BaseModel):
    """A single highlight clip."""
    start: float = Field(..., description="Start time in seconds")
    end: float = Field(..., description="End time in seconds")
    duration: float = Field(..., description="Duration in seconds")
    description: str = Field(..., description="Description of the highlight")


class ChapterInfo(BaseModel):
    """Video chapter information."""
    number: int
    start: float
    end: float
    title: str
    summary: str


class VideoAnalysisResponse(BaseModel):
    """Response from video analysis."""
    job_id: str
    video_id: str
    index_id: str
    summary: str
    highlights: list[HighlightClip]
    chapters: list[ChapterInfo]
    total_highlights_found: int
    video_url: Optional[str] = None  # URL to access the source video
    production_plan: Optional[dict] = None  # Full production plan from Highlight Director


class AnalysisStatusResponse(BaseModel):
    """Status of an ongoing analysis."""
    job_id: str
    status: str  # pending, processing, completed, failed
    progress: float
    result: Optional[VideoAnalysisResponse] = None
    error: Optional[str] = None


# In-memory job storage (use Redis in production)
_analysis_jobs: dict[str, dict] = {}


@router.post("/analyze/url", response_model=VideoAnalysisResponse)
async def analyze_video_from_url(request: VideoAnalysisRequest):
    """Analyze a video from URL and extract highlights for shorts.

    This endpoint:
    1. Uploads the video to Twelve Labs for indexing
    2. Analyzes the video content (visual + audio)
    3. Extracts highlight clips suitable for short-form content
    4. Runs Highlight Director to create production plan with subtitles/effects
    5. Returns timestamps, descriptions, and full production plan

    The analysis works even for videos without audio,
    using visual understanding to identify key moments.
    """
    if not request.video_url:
        raise HTTPException(status_code=400, detail="video_url is required")

    try:
        logger.info(f"Starting video analysis from URL: {request.video_url}")

        # Step 1: Twelve Labs analysis
        result = await twelvelabs_service.analyze_video_for_shorts(
            video_url=request.video_url,
            num_shorts=request.num_shorts,
            max_duration=request.max_duration,
        )

        production_plan = None

        # Step 2: Run Highlight Director if enabled
        if request.generate_production_plan:
            logger.info("[VideoAnalysis] Running Highlight Director for production plan")
            try:
                production_plan = await highlight_director.create_shorts_from_highlights(
                    video_url=request.video_url,
                    summary=result["summary"],
                    highlights=result["highlights"],
                    chapters=result["chapters"],
                    target_duration=request.target_duration,
                    min_duration=request.min_duration,
                    max_duration=request.max_duration,
                    style=request.style,
                    aspect_ratio=request.aspect_ratio,
                )
                logger.info(f"[VideoAnalysis] Production plan created with {len(production_plan.get('scenes', []))} scenes")
            except Exception as e:
                logger.error(f"[VideoAnalysis] Highlight Director failed: {e}")
                # Continue without production plan

        return VideoAnalysisResponse(
            job_id=str(uuid.uuid4()),
            video_id=result["video_id"],
            index_id=result["index_id"],
            summary=result["summary"],
            highlights=[HighlightClip(**h) for h in result["highlights"]],
            chapters=[ChapterInfo(**c) for c in result["chapters"]],
            total_highlights_found=result["total_highlights_found"],
            video_url=request.video_url,
            production_plan=production_plan,
        )

    except Exception as e:
        logger.error(f"Video analysis failed: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/analyze/upload", response_model=VideoAnalysisResponse)
async def analyze_uploaded_video(
    file: UploadFile = File(...),
    num_shorts: int = Form(5),
    max_duration: int = Form(120),
    min_duration: int = Form(30),
    target_duration: int = Form(60),
    style: str = Form("engaging"),
    aspect_ratio: str = Form("9:16"),
    generate_production_plan: bool = Form(True),
):
    """Analyze an uploaded video file and extract highlights.

    Upload a video file (mp4, mov, webm) to analyze and
    extract highlight clips for short-form content.
    Also generates a full production plan with subtitles and effects.
    """
    # Validate file type
    allowed_types = ["video/mp4", "video/quicktime", "video/webm", "video/x-matroska"]
    if file.content_type not in allowed_types:
        raise HTTPException(
            status_code=400,
            detail=f"Invalid file type. Allowed: mp4, mov, webm, mkv"
        )

    # Save uploaded file temporarily
    temp_dir = settings.temp_dir / "uploads"
    temp_dir.mkdir(parents=True, exist_ok=True)

    file_ext = Path(file.filename).suffix or ".mp4"
    file_id = str(uuid.uuid4())
    temp_path = temp_dir / f"{file_id}{file_ext}"

    try:
        async with aiofiles.open(temp_path, "wb") as f:
            content = await file.read()
            await f.write(content)

        logger.info(f"Saved uploaded video to: {temp_path}")

        # Upload to S3 for persistent storage
        s3_key = f"videos/highlights/{file_id}{file_ext}"
        upload_result = await s3_storage.upload_file(
            temp_path,
            s3_key,
            content_type=file.content_type or "video/mp4"
        )
        video_url = upload_result['url']
        logger.info(f"Uploaded video to S3: {video_url}")

        # Step 1: Twelve Labs analysis
        result = await twelvelabs_service.analyze_video_for_shorts(
            video_path=str(temp_path),
            num_shorts=num_shorts,
            max_duration=max_duration,
        )

        production_plan = None

        # Step 2: Run Highlight Director if enabled
        if generate_production_plan:
            logger.info("[VideoAnalysis] Running Highlight Director for uploaded video")
            try:
                production_plan = await highlight_director.create_shorts_from_highlights(
                    video_url=video_url,
                    summary=result["summary"],
                    highlights=result["highlights"],
                    chapters=result["chapters"],
                    target_duration=target_duration,
                    min_duration=min_duration,
                    max_duration=max_duration,
                    style=style,
                    aspect_ratio=aspect_ratio,
                )
                logger.info(f"[VideoAnalysis] Production plan created with {len(production_plan.get('scenes', []))} scenes")
            except Exception as e:
                logger.error(f"[VideoAnalysis] Highlight Director failed: {e}")

        return VideoAnalysisResponse(
            job_id=str(uuid.uuid4()),
            video_id=result["video_id"],
            index_id=result["index_id"],
            summary=result["summary"],
            highlights=[HighlightClip(**h) for h in result["highlights"]],
            chapters=[ChapterInfo(**c) for c in result["chapters"]],
            total_highlights_found=result["total_highlights_found"],
            video_url=video_url,
            production_plan=production_plan,
        )

    except Exception as e:
        logger.error(f"Video analysis failed: {e}")
        raise HTTPException(status_code=500, detail=str(e))

    finally:
        # Cleanup temp file (S3 copy is kept)
        if temp_path.exists():
            temp_path.unlink()


@router.post("/analyze/async")
async def analyze_video_async(
    request: VideoAnalysisRequest,
    background_tasks: BackgroundTasks,
):
    """Start async video analysis (for long videos).

    Returns a job_id immediately. Use /analyze/status/{job_id}
    to check progress and get results.
    """
    job_id = str(uuid.uuid4())

    _analysis_jobs[job_id] = {
        "status": "pending",
        "progress": 0,
        "result": None,
        "error": None,
    }

    async def run_analysis():
        try:
            _analysis_jobs[job_id]["status"] = "processing"
            _analysis_jobs[job_id]["progress"] = 0.1

            result = await twelvelabs_service.analyze_video_for_shorts(
                video_url=request.video_url,
                num_shorts=request.num_shorts,
                max_duration=request.max_duration,
            )

            _analysis_jobs[job_id]["status"] = "completed"
            _analysis_jobs[job_id]["progress"] = 1.0
            _analysis_jobs[job_id]["result"] = result

        except Exception as e:
            _analysis_jobs[job_id]["status"] = "failed"
            _analysis_jobs[job_id]["error"] = str(e)
            logger.error(f"Async analysis failed: {e}")

    background_tasks.add_task(run_analysis)

    return {"job_id": job_id, "status": "pending"}


@router.get("/analyze/status/{job_id}")
async def get_analysis_status(job_id: str):
    """Get the status of an async analysis job."""
    if job_id not in _analysis_jobs:
        raise HTTPException(status_code=404, detail="Job not found")

    job = _analysis_jobs[job_id]

    response = {
        "job_id": job_id,
        "status": job["status"],
        "progress": job["progress"],
    }

    if job["status"] == "completed" and job["result"]:
        result = job["result"]
        response["result"] = {
            "video_id": result["video_id"],
            "index_id": result["index_id"],
            "summary": result["summary"],
            "highlights": result["highlights"],
            "chapters": result["chapters"],
            "total_highlights_found": result["total_highlights_found"],
        }

    if job["error"]:
        response["error"] = job["error"]

    return response


@router.post("/highlights/{video_id}")
async def get_video_highlights(
    video_id: str,
    prompt: Optional[str] = None,
    max_duration: int = 90,
):
    """Get highlights for an already indexed video.

    Use this if you've already uploaded a video and want to
    regenerate highlights with different parameters.
    """
    try:
        highlights = await twelvelabs_service.generate_highlights(
            video_id=video_id,
            prompt=prompt,
            max_duration=max_duration,
        )

        return {
            "video_id": video_id,
            "highlights": highlights,
            "count": len(highlights),
        }

    except Exception as e:
        logger.error(f"Failed to get highlights: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/chapters/{video_id}")
async def get_video_chapters(
    video_id: str,
    prompt: Optional[str] = None,
):
    """Get chapters for an already indexed video."""
    try:
        chapters = await twelvelabs_service.generate_chapters(
            video_id=video_id,
            prompt=prompt,
        )

        return {
            "video_id": video_id,
            "chapters": chapters,
            "count": len(chapters),
        }

    except Exception as e:
        logger.error(f"Failed to get chapters: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/search")
async def search_video_moments(
    index_id: str,
    query: str,
    video_id: Optional[str] = None,
):
    """Search for specific moments in indexed videos.

    Natural language search across visual content, speech,
    and on-screen text.

    Example queries:
    - "person laughing"
    - "dramatic reveal"
    - "explaining the concept"
    """
    try:
        moments = await twelvelabs_service.search_moments(
            index_id=index_id,
            query=query,
            video_id=video_id,
        )

        return {
            "query": query,
            "moments": moments,
            "count": len(moments),
        }

    except Exception as e:
        logger.error(f"Search failed: {e}")
        raise HTTPException(status_code=500, detail=str(e))
