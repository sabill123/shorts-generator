"""Main FastAPI server for make_short backend."""

from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from core.config import settings
from core.logging import logger
from core.middleware import APILoggingMiddleware, RequestContextMiddleware
from api import (
    export,
    shorts,
    media,
    workspace,
    auth,
    llm,
    image_generation,
    tts,
    transcription,
    video_analysis,
)


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Application lifespan handler."""
    # Startup
    logger.info("Starting make_short server...")

    # Create necessary directories
    settings.temp_dir.mkdir(parents=True, exist_ok=True)
    settings.output_dir.mkdir(parents=True, exist_ok=True)
    settings.cache_dir.mkdir(parents=True, exist_ok=True)

    # Initialize S3 bucket if enabled
    if settings.use_s3_storage:
        try:
            from services.s3_storage import s3_storage
            await s3_storage.ensure_bucket_exists()
            logger.info("S3 storage initialized")
        except Exception as e:
            logger.warning(f"S3 initialization failed, using local storage: {e}")
            settings.use_s3_storage = False

    yield

    # Shutdown
    logger.info("Shutting down make_short server...")


app = FastAPI(
    title="Make Short API",
    description="AI-powered shortform video generation backend",
    version="1.0.0",
    lifespan=lifespan,
)

# API Logging middleware
app.add_middleware(APILoggingMiddleware)
app.add_middleware(RequestContextMiddleware)

# CORS middleware
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Include routers
app.include_router(shorts.router, prefix="/api/shorts", tags=["Shorts Generation"])
app.include_router(export.router, prefix="/api/export", tags=["Export"])
app.include_router(workspace.router, prefix="/api/workspace", tags=["Workspace"])
app.include_router(media.router, prefix="/api/media", tags=["Media Upload"])
app.include_router(auth.router, prefix="/api/auth", tags=["Authentication"])
app.include_router(llm.router, prefix="/api/llm", tags=["LLM"])
app.include_router(image_generation.router, prefix="/api/image", tags=["Image Generation"])
app.include_router(tts.router, prefix="/api/tts", tags=["TTS"])
app.include_router(transcription.router, prefix="/api/transcription", tags=["Transcription"])
app.include_router(video_analysis.router, prefix="/api/video-analysis", tags=["Video Analysis"])

# Static files for temp/output
app.mount("/files", StaticFiles(directory=str(settings.temp_dir)), name="files")

# Static files for generated images
images_dir = settings.temp_dir / "images"
images_dir.mkdir(parents=True, exist_ok=True)
app.mount("/api/images", StaticFiles(directory=str(images_dir)), name="images")

# Static files for output folder
output_dir = settings.temp_dir.parent / "output"
output_dir.mkdir(parents=True, exist_ok=True)
app.mount("/api/output", StaticFiles(directory=str(output_dir)), name="output")

# Static files for frontend assets (logo, etc.)
public_dir = Path(__file__).parent.parent / "public"
public_dir.mkdir(parents=True, exist_ok=True)
app.mount("/api/static", StaticFiles(directory=str(public_dir)), name="static")


@app.get("/")
async def root():
    """Root endpoint."""
    return {
        "name": "Make Short API",
        "version": "1.0.0",
        "status": "running",
    }


@app.get("/health")
async def health_check():
    """Health check endpoint."""
    return {"status": "healthy"}


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(
        "main:app",
        host="0.0.0.0",
        port=9001,
        reload=True,
    )
