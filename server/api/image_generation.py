"""Image generation API using Gemini 3 Pro Image via Letsur Gateway."""

from typing import Optional, Literal
from uuid import uuid4

from fastapi import APIRouter, HTTPException, BackgroundTasks
from pydantic import BaseModel

from core.config import settings
from core.logging import logger
from services.image_gen import image_gen_service

router = APIRouter()


class ImageGenerationRequest(BaseModel):
    """Image generation request."""

    prompt: str
    provider: Literal["gemini", "fal", "google"] = "gemini"  # Default to Gemini
    model: str = "gemini-3-pro-image-preview"  # Default model
    width: int = 1080
    height: int = 1920
    negative_prompt: Optional[str] = None
    seed: Optional[int] = None
    num_images: int = 1


class ImageGenerationResponse(BaseModel):
    """Image generation response."""

    id: str
    status: str
    progress: float
    images: list[str] = []  # URLs
    error: Optional[str] = None


class UpscaleRequest(BaseModel):
    """Image upscale request."""

    image_url: str
    prompt: str = ""  # Optional prompt for upscaling
    provider: Literal["stability", "fal"] = "stability"  # Default to Stability AI


class UpscaleResponse(BaseModel):
    """Upscale response."""

    id: str
    image_url: str


# Job storage
image_gen_jobs: dict[str, ImageGenerationResponse] = {}


@router.post("/generate", response_model=ImageGenerationResponse)
async def generate_image(
    request: ImageGenerationRequest,
    background_tasks: BackgroundTasks,
):
    """
    Generate image from text prompt.

    Supports multiple providers:
    - gemini: Gemini 3 Pro Image Preview (default)
    - fal: Flux models (legacy)
    - google: Google Imagen (legacy)
    """
    job_id = str(uuid4())
    image_gen_jobs[job_id] = ImageGenerationResponse(
        id=job_id,
        status="pending",
        progress=0,
    )

    background_tasks.add_task(
        process_image_generation,
        job_id,
        request,
    )

    return image_gen_jobs[job_id]


async def process_image_generation(
    job_id: str,
    request: ImageGenerationRequest,
):
    """Process image generation in background."""
    try:
        image_gen_jobs[job_id].status = "processing"
        image_gen_jobs[job_id].progress = 0.1

        # Use Gemini by default
        result = await image_gen_service.generate(
            prompt=request.prompt,
            width=request.width,
            height=request.height,
            num_images=request.num_images,
        )

        image_gen_jobs[job_id].status = "completed"
        image_gen_jobs[job_id].progress = 1.0
        image_gen_jobs[job_id].images = result["images"]

        logger.info(f"Image generation completed: {job_id}")

    except Exception as e:
        logger.error(f"Image generation failed: {e}")
        image_gen_jobs[job_id].status = "failed"
        image_gen_jobs[job_id].error = str(e)


@router.get("/status/{job_id}", response_model=ImageGenerationResponse)
async def get_image_status(job_id: str):
    """Get image generation job status."""
    if job_id not in image_gen_jobs:
        raise HTTPException(status_code=404, detail="Job not found")
    return image_gen_jobs[job_id]


@router.post("/upscale", response_model=UpscaleResponse)
async def upscale_image(request: UpscaleRequest):
    """
    Upscale an image.

    Uses Stability AI Conservative upscaler (default).
    """
    try:
        job_id = str(uuid4())

        result = await image_gen_service.upscale(
            image_url=request.image_url,
            prompt=request.prompt,
        )

        return UpscaleResponse(
            id=job_id,
            image_url=result["image_url"],
        )

    except Exception as e:
        logger.error(f"Upscale failed: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/models")
async def list_models():
    """List available image generation models."""
    return {
        "models": [
            {
                "id": "gemini-3-pro-image-preview",
                "name": "Gemini 3 Pro Image",
                "provider": "gemini",
                "description": "Google's latest multimodal image generation via Letsur Gateway",
                "default": True,
            },
            {
                "id": "flux-1.1-ultra",
                "name": "Flux 1.1 Ultra",
                "provider": "fal",
                "description": "High quality, fast generation (legacy)",
            },
            {
                "id": "imagen-4",
                "name": "Imagen 4",
                "provider": "google",
                "description": "Google's Imagen 4 (legacy)",
            },
        ],
        "upscalers": [
            {
                "id": "stability-conservative",
                "name": "Stability AI Conservative",
                "provider": "stability",
                "description": "High quality upscaling with minimal artifacts",
                "default": True,
            },
        ]
    }
