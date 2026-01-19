"""Export API for final video rendering."""

from pathlib import Path
from typing import Optional
from uuid import uuid4

from fastapi import APIRouter, HTTPException, BackgroundTasks
from fastapi.responses import FileResponse
from pydantic import BaseModel

from core.config import settings
from core.logging import logger
from services.export import ExportService
from services.s3_storage import S3StorageService
from services.storage_utils import get_final_key

router = APIRouter()
export_service = ExportService()

# Initialize S3 storage if enabled
s3_storage: Optional[S3StorageService] = None
if settings.use_s3_storage:
    try:
        s3_storage = S3StorageService()
        logger.info("S3 storage initialized for export")
    except Exception as e:
        logger.warning(f"Failed to initialize S3 storage: {e}")


class ClipData(BaseModel):
    """Clip data for export."""

    id: str
    type: str  # video, audio, image, subtitle
    track_id: str
    start_time: float
    duration: float
    source_url: Optional[str] = None
    source_start: Optional[float] = None
    # For subtitles
    text: Optional[str] = None
    style: Optional[dict] = None
    words: Optional[list[dict]] = None
    # For effects (Ken Burns, transitions, etc.)
    effects: Optional[dict] = None  # Changed from list to dict to match frontend format
    # For transitions
    transition_in: Optional[dict] = None
    transition_out: Optional[dict] = None
    # For audio clips
    volume: Optional[float] = 1.0
    muted: Optional[bool] = False
    fade_in: Optional[float] = 0
    fade_out: Optional[float] = 0
    is_bgm: Optional[bool] = False
    # For video clips
    audio_muted: Optional[bool] = False
    # For opening/closing detection
    isOpening: Optional[bool] = False
    isClosing: Optional[bool] = False
    visual_style: Optional[str] = None
    scene_type: Optional[str] = None
    # For transform (position, scale, rotation, opacity from PreviewOverlay)
    transform: Optional[dict] = None


class TrackData(BaseModel):
    """Track data for export."""

    id: str
    type: str  # video, audio, subtitle, overlay
    name: str
    clips: list[ClipData]
    muted: bool = False
    visible: bool = True
    volume: float = 1.0


class ExportRequest(BaseModel):
    """Export request for Remotion rendering."""

    project_id: str
    project_name: str
    tracks: list[TrackData]
    duration: float
    fps: int = 30
    # Output settings
    width: int = 1080
    height: int = 1920
    format: str = "mp4"
    codec: str = "h264"
    burn_subtitles: bool = True


class ExportResponse(BaseModel):
    """Export job response."""

    id: str
    status: str
    progress: float
    current_step: Optional[str] = None
    output_url: Optional[str] = None
    error: Optional[str] = None


# Job storage
export_jobs: dict[str, ExportResponse] = {}


class FrontendExportRequest(BaseModel):
    """Export request from frontend (simplified format)."""
    project: dict
    settings: dict
    # Opening/Closing scene configuration
    opening: dict = None
    closing: dict = None


class FrontendExportResponse(BaseModel):
    """Export response for frontend."""
    task_id: str
    status: str


@router.post("/start", response_model=FrontendExportResponse)
async def start_export(
    request: FrontendExportRequest,
    background_tasks: BackgroundTasks,
):
    """
    Start export job (frontend-compatible endpoint).

    Converts frontend request format to internal ExportRequest format.
    """
    project = request.project
    settings = request.settings

    # Parse resolution
    resolution_map = {
        "720p": (1280, 720),
        "1080p": (1080, 1920),  # Default to vertical
        "4K": (2160, 3840),
    }
    width, height = resolution_map.get(settings.get("resolution", "1080p"), (1080, 1920))

    # Check aspect ratio from project
    aspect_ratio = project.get("aspectRatio", "9:16")
    if aspect_ratio == "16:9":
        width, height = height, width  # Swap for horizontal
    elif aspect_ratio == "1:1":
        width = height = min(width, height)

    # Debug: Log incoming project data
    logger.info(f"Export request received - project tracks: {len(project.get('tracks', []))}")
    for t_idx, track in enumerate(project.get("tracks", [])):
        clips = track.get("clips", [])
        if clips:
            logger.info(f"  Track {t_idx} ({track.get('type')}): {len(clips)} clips")
            for c_idx, clip in enumerate(clips[:3]):  # Log first 3 clips
                logger.info(f"    Clip {c_idx}: startTime={clip.get('startTime')}, duration={clip.get('duration')}, type={clip.get('type')}")

    # Build tracks data
    tracks_data = []
    for track in project.get("tracks", []):
        clips_data = []
        for clip in track.get("clips", []):
            clip_data = clip.get("data", {})
            clip_type = clip.get("type", "video")
            source_url = clip_data.get("src") or clip_data.get("url")

            # Debug: Log clip data extraction
            if clip_type in ("video", "image", "audio"):
                logger.info(f"[API Export] Clip type={clip_type}, src={source_url}, data keys={list(clip_data.keys())}")

            # Extract transform from clip_data (set by PreviewOverlay drag/resize)
            transform = clip_data.get("transform")
            if transform:
                logger.info(f"[API Export] Clip {clip.get('id')} has transform: {transform}")

            clips_data.append(ClipData(
                id=clip.get("id", str(uuid4())),
                type=clip_type,
                track_id=track.get("id", ""),
                start_time=clip.get("startTime", 0),
                duration=clip.get("duration", 0),
                source_url=source_url,
                source_start=clip.get("sourceStart", 0),
                text=clip_data.get("text"),
                style=clip_data.get("style"),
                words=clip_data.get("words"),
                # VFX effects (Ken Burns, scene transitions, etc.)
                effects=clip.get("effects"),
                transition_in=clip.get("transitionIn"),
                transition_out=clip.get("transitionOut"),
                # Audio properties
                volume=clip_data.get("volume", 1.0),
                muted=clip_data.get("muted", False),
                fade_in=clip_data.get("fadeIn", 0),
                fade_out=clip_data.get("fadeOut", 0),
                is_bgm=clip_data.get("isBGM", False),
                # Video properties
                audio_muted=clip_data.get("audioMuted", False),
                # Opening/Closing detection (from clip_data)
                isOpening=clip_data.get("isOpening", False),
                isClosing=clip_data.get("isClosing", False),
                visual_style=clip_data.get("visual_style"),
                scene_type=clip_data.get("scene_type"),
                # Transform (position, scale, rotation from PreviewOverlay)
                transform=transform,
            ))

        tracks_data.append(TrackData(
            id=track.get("id", str(uuid4())),
            type=track.get("type", "video"),
            name=track.get("name", "Track"),
            clips=clips_data,
        ))

    # Create internal request
    internal_request = ExportRequest(
        project_id=project.get("id", str(uuid4())),
        project_name=project.get("name", "export"),
        tracks=tracks_data,
        duration=project.get("duration", 60),
        fps=settings.get("fps", 30),
        width=width,
        height=height,
        format=settings.get("format", "mp4"),
        burn_subtitles=settings.get("burn_subtitles", True),
    )

    # Opening/Closing configuration (for Remotion export)
    # Priority: 1) request.opening/closing, 2) project.opening/closing, 3) default (disabled)
    # NOTE: logoSrc can be:
    #   - data:image/... (base64 from user upload)
    #   - http:// or https:// URL
    #   - empty string (will use default logo in remotion.py if enabled)
    project_opening = project.get("opening") or {}
    project_closing = project.get("closing") or {}

    opening_config = request.opening or {
        "enabled": project_opening.get("enabled", False),  # Default to FALSE
        "duration": project_opening.get("duration", 3),
        "title": project_opening.get("title") or project.get("name", ""),
        "logoSrc": project_opening.get("logoSrc", ""),  # Empty string if not set (remotion.py will handle default)
    }
    closing_config = request.closing or {
        "enabled": project_closing.get("enabled", False),  # Default to FALSE
        "duration": project_closing.get("duration", 2),
        "title": project_closing.get("title") or project.get("name", ""),
        "logoSrc": project_closing.get("logoSrc", ""),  # Empty string if not set (remotion.py will handle default)
    }

    logger.info(f"Opening config: {opening_config}")
    logger.info(f"Closing config: {closing_config}")

    job_id = str(uuid4())
    export_jobs[job_id] = ExportResponse(
        id=job_id,
        status="pending",
        progress=0,
    )

    # Use Remotion for high-quality export with opening/closing scenes
    background_tasks.add_task(
        process_export, job_id, internal_request,
        opening_config=opening_config,
        closing_config=closing_config,
    )

    return FrontendExportResponse(
        task_id=job_id,
        status="started",
    )


@router.post("/render", response_model=ExportResponse)
async def render_project(
    request: ExportRequest,
    background_tasks: BackgroundTasks,
):
    """
    Render the complete project to video file.

    This is the final export step that:
    1. Composes all video/image clips
    2. Adds subtitles with animation
    3. Mixes audio tracks
    4. Encodes to final format
    """
    job_id = str(uuid4())
    export_jobs[job_id] = ExportResponse(
        id=job_id,
        status="pending",
        progress=0,
    )

    background_tasks.add_task(process_export, job_id, request)
    return export_jobs[job_id]


async def process_export(
    job_id: str,
    request: ExportRequest,
    opening_config: dict = None,
    closing_config: dict = None,
):
    """Process export in background using Remotion.

    Args:
        job_id: Export job ID
        request: Export request data
        opening_config: Opening scene configuration
        closing_config: Closing scene configuration
    """
    try:
        export_jobs[job_id].status = "processing"
        export_jobs[job_id].progress = 0.05
        export_jobs[job_id].current_step = "Preparing assets..."

        output_path = settings.output_dir / f"{request.project_name}_{job_id}.mp4"

        # Export with progress updates
        async def update_progress(progress: float, step: str):
            export_jobs[job_id].progress = progress
            export_jobs[job_id].current_step = step

        # Remotion export: Preview와 동일한 고품질 렌더링 + Opening/Closing
        logger.info(f"Using Remotion export for job {job_id}")
        await export_service.render_project_remotion(
            tracks=request.tracks,
            duration=request.duration,
            output_path=output_path,
            width=request.width,
            height=request.height,
            fps=request.fps,
            codec=request.codec,
            progress_callback=update_progress,
            opening_config=opening_config,
            closing_config=closing_config,
        )

        # Upload to S3 if enabled
        s3_url = None
        if s3_storage and settings.use_s3_storage and output_path.exists():
            try:
                export_jobs[job_id].current_step = "Uploading to S3..."
                # Get S3 key for final video
                s3_key = get_final_key(request.project_id, "final_video.mp4")
                # Upload to S3
                s3_result = await s3_storage.upload_file(str(output_path), s3_key)
                # Extract URL from result dict
                s3_url = s3_result.get("url") if isinstance(s3_result, dict) else s3_result
                logger.info(f"Final video uploaded to S3: {s3_url}")
            except Exception as e:
                logger.warning(f"Failed to upload to S3: {e}")
                # Continue without S3 - local file is still available

        export_jobs[job_id].status = "completed"
        export_jobs[job_id].progress = 1.0
        export_jobs[job_id].current_step = "Complete!"
        # Use S3 URL if available, otherwise use local download endpoint
        export_jobs[job_id].output_url = s3_url or f"/api/export/download/{job_id}"

        logger.info(f"Export completed: {job_id}, output_url: {export_jobs[job_id].output_url}")

    except Exception as e:
        logger.error(f"Export failed: {e}")
        export_jobs[job_id].status = "failed"
        export_jobs[job_id].error = str(e)


@router.get("/status/{job_id}", response_model=ExportResponse)
async def get_export_status(job_id: str):
    """Get export job status."""
    if job_id not in export_jobs:
        raise HTTPException(status_code=404, detail="Job not found")
    return export_jobs[job_id]


@router.get("/download/{job_id}")
async def download_export(job_id: str):
    """Download exported video."""
    if job_id not in export_jobs:
        raise HTTPException(status_code=404, detail="Job not found")

    job = export_jobs[job_id]
    if job.status != "completed":
        raise HTTPException(status_code=400, detail="Export not complete")

    # Find the output file
    output_files = list(settings.output_dir.glob(f"*_{job_id}.mp4"))
    if not output_files:
        raise HTTPException(status_code=404, detail="Output file not found")

    return FileResponse(
        output_files[0],
        media_type="video/mp4",
        filename=output_files[0].name,
    )


@router.delete("/{job_id}")
async def delete_export(job_id: str):
    """Delete export job and associated files."""
    if job_id not in export_jobs:
        raise HTTPException(status_code=404, detail="Job not found")

    # Delete output file
    output_files = list(settings.output_dir.glob(f"*_{job_id}.mp4"))
    for f in output_files:
        f.unlink()

    del export_jobs[job_id]
    return {"status": "deleted"}
