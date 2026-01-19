"""Media upload and management API."""

import shutil
from pathlib import Path
from uuid import uuid4

from fastapi import APIRouter, UploadFile, File, HTTPException
from fastapi.responses import FileResponse
from pydantic import BaseModel

from core.config import settings
from core.logging import logger

router = APIRouter()

# Supported file types
SUPPORTED_VIDEO = {'.mp4', '.mov', '.avi', '.webm', '.mkv'}
SUPPORTED_AUDIO = {'.mp3', '.wav', '.aac', '.ogg', '.m4a', '.flac'}
SUPPORTED_IMAGE = {'.jpg', '.jpeg', '.png', '.gif', '.webp', '.bmp'}


class UploadResponse(BaseModel):
    """Upload response."""
    id: str
    filename: str
    url: str
    type: str  # video, audio, image
    size: int


@router.post("/upload", response_model=UploadResponse)
async def upload_media(file: UploadFile = File(...)):
    """
    Upload a media file to the server.

    Returns a server URL that can be used for export.
    """
    if not file.filename:
        raise HTTPException(status_code=400, detail="No filename provided")

    # Get file extension
    ext = Path(file.filename).suffix.lower()

    # Determine media type
    if ext in SUPPORTED_VIDEO:
        media_type = "video"
    elif ext in SUPPORTED_AUDIO:
        media_type = "audio"
    elif ext in SUPPORTED_IMAGE:
        media_type = "image"
    else:
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported file type: {ext}. Supported: {SUPPORTED_VIDEO | SUPPORTED_AUDIO | SUPPORTED_IMAGE}"
        )

    # Generate unique ID and save path
    file_id = str(uuid4())
    safe_filename = f"{file_id}{ext}"

    # Create uploads directory
    uploads_dir = settings.output_dir / "uploads"
    uploads_dir.mkdir(parents=True, exist_ok=True)

    save_path = uploads_dir / safe_filename

    try:
        # Save file
        with open(save_path, "wb") as buffer:
            shutil.copyfileobj(file.file, buffer)

        # Get file size
        file_size = save_path.stat().st_size

        logger.info(f"Uploaded media: {file.filename} -> {save_path} ({file_size} bytes)")

        return UploadResponse(
            id=file_id,
            filename=file.filename,
            url=f"/api/media/file/{safe_filename}",
            type=media_type,
            size=file_size,
        )

    except Exception as e:
        # Clean up on error
        if save_path.exists():
            save_path.unlink()
        logger.error(f"Upload failed: {e}")
        raise HTTPException(status_code=500, detail=f"Upload failed: {str(e)}")


@router.get("/file/{filename}")
async def get_media_file(filename: str):
    """Serve uploaded media file."""
    uploads_dir = settings.output_dir / "uploads"
    file_path = uploads_dir / filename

    if not file_path.exists():
        raise HTTPException(status_code=404, detail="File not found")

    # Determine content type
    ext = file_path.suffix.lower()
    if ext in SUPPORTED_VIDEO:
        media_type = "video/mp4"
    elif ext in SUPPORTED_AUDIO:
        if ext == '.mp3':
            media_type = "audio/mpeg"
        elif ext == '.wav':
            media_type = "audio/wav"
        else:
            media_type = "audio/mpeg"
    elif ext in SUPPORTED_IMAGE:
        if ext in {'.jpg', '.jpeg'}:
            media_type = "image/jpeg"
        elif ext == '.png':
            media_type = "image/png"
        elif ext == '.gif':
            media_type = "image/gif"
        elif ext == '.webp':
            media_type = "image/webp"
        else:
            media_type = "image/jpeg"
    else:
        media_type = "application/octet-stream"

    return FileResponse(file_path, media_type=media_type)


@router.delete("/file/{file_id}")
async def delete_media_file(file_id: str):
    """Delete uploaded media file."""
    uploads_dir = settings.output_dir / "uploads"

    # Find file with matching ID
    for file_path in uploads_dir.glob(f"{file_id}.*"):
        file_path.unlink()
        logger.info(f"Deleted media: {file_path}")
        return {"status": "deleted", "id": file_id}

    raise HTTPException(status_code=404, detail="File not found")
