"""Image generation service using Gemini 3 Pro Image via Letsur Gateway."""

import asyncio
import base64
import os
import re
import uuid
from pathlib import Path
from typing import Optional

import httpx

from core.config import settings
from core.logging import logger


class ImageGenerationService:
    """Image generation service using Gemini 3 Pro Image."""

    def __init__(self):
        """Initialize image generation service."""
        self.letsur_api_key = settings.letsur_api_key
        self.letsur_base_url = settings.letsur_base_url
        self.stability_api_key = settings.stability_api_key

        # Ensure temp directory exists
        self.temp_dir = Path(settings.temp_dir) / "images"
        self.temp_dir.mkdir(parents=True, exist_ok=True)

    async def generate_gemini(
        self,
        prompt: str,
        width: int = 1080,
        height: int = 1920,
        num_images: int = 1,
    ) -> dict:
        """
        Generate image using Gemini 3 Pro Image via Letsur Gateway.

        Args:
            prompt: Text prompt for image generation
            width: Image width (for aspect ratio calculation)
            height: Image height (for aspect ratio calculation)
            num_images: Number of images to generate

        Returns:
            Dict with image URLs
        """
        logger.info(f"Generating image with Gemini 3 Pro Image: prompt={prompt[:50]}...")

        # Determine aspect ratio description for prompt
        if height > width:
            aspect_hint = "vertical portrait orientation (9:16 aspect ratio)"
        elif width > height:
            aspect_hint = "horizontal landscape orientation (16:9 aspect ratio)"
        else:
            aspect_hint = "square format (1:1 aspect ratio)"

        # Enhance prompt with aspect ratio hint
        enhanced_prompt = f"{prompt}. Generate in {aspect_hint}."

        url = f"{self.letsur_base_url}/chat/completions"
        headers = {
            "Authorization": f"Bearer {self.letsur_api_key}",
            "Content-Type": "application/json",
        }

        data = {
            "model": "gemini-3-pro-image-preview",
            "messages": [
                {
                    "role": "user",
                    "content": enhanced_prompt
                }
            ]
        }

        images = []

        async with httpx.AsyncClient(timeout=120) as client:
            for i in range(num_images):
                try:
                    response = await client.post(url, json=data, headers=headers)
                    response.raise_for_status()
                    result = response.json()

                    # Extract image from response
                    image_url = await self._extract_image_from_response(result)
                    if image_url:
                        images.append(image_url)
                        logger.info(f"Generated image {i+1}/{num_images}")
                    else:
                        logger.warning(f"No image in response {i+1}")

                except Exception as e:
                    logger.error(f"Failed to generate image {i+1}: {e}")
                    continue

        if not images:
            raise ValueError("Failed to generate any images")

        return {"images": images}

    async def _extract_image_from_response(self, result: dict) -> Optional[str]:
        """
        Extract image from Gemini response and save to file.

        Supports multiple response formats from Letsur Gateway:
        1. Gemini style: message.images[].image_url.url
        2. OpenAI style string: message.content = "data:image/..."
        3. OpenAI style array: message.content[].image_url.url

        Returns URL path to saved image.
        """
        try:
            # Debug: log full response structure
            logger.info(f"Gemini response keys: {result.keys()}")

            choices = result.get("choices", [])
            if not choices:
                logger.warning(f"No choices in response. Full response: {str(result)[:500]}")
                return None

            choice = choices[0]

            # Check for content_filter
            finish_reason = choice.get("finish_reason", "")
            if finish_reason == "content_filter":
                logger.warning("Image blocked by safety filter")
                return None

            message = choice.get("message", {})
            logger.info(f"Message keys: {message.keys()}")

            image_url: Optional[str] = None

            # 1차: Gemini 스타일 체크 (message.images)
            images = message.get("images", [])
            if images and len(images) > 0:
                img = images[0]
                if isinstance(img, dict) and "image_url" in img:
                    img_url_obj = img["image_url"]
                    if isinstance(img_url_obj, dict):
                        image_url = img_url_obj.get("url", "")
                    elif isinstance(img_url_obj, str):
                        image_url = img_url_obj
                logger.info(f"Found image via Gemini style (message.images): {bool(image_url)}")

            # 2차: OpenAI 스타일 체크 (message.content)
            if not image_url:
                content = message.get("content", None)

                if content is not None:
                    # 2-1: content가 직접 data:image 문자열인 경우
                    if isinstance(content, str):
                        if content.startswith("data:image"):
                            image_url = content
                            logger.info("Found image via OpenAI style (content as data:image string)")
                        else:
                            # content 내에 base64 이미지 패턴이 있는지 검색
                            base64_match = re.search(r'data:image/[^;]+;base64,[A-Za-z0-9+/=]+', content)
                            if base64_match:
                                image_url = base64_match.group(0)
                                logger.info("Found image via regex in content string")

                    # 2-2: content가 배열인 경우
                    elif isinstance(content, list):
                        for item in content:
                            if isinstance(item, dict):
                                # type: image_url 체크
                                if item.get("type") == "image_url" and "image_url" in item:
                                    url_obj = item["image_url"]
                                    if isinstance(url_obj, dict):
                                        image_url = url_obj.get("url", "")
                                    elif isinstance(url_obj, str):
                                        image_url = url_obj
                                    if image_url:
                                        logger.info("Found image via OpenAI style (content array with image_url)")
                                        break

                                # inline_data 체크 (Gemini native format)
                                if "inline_data" in item:
                                    inline_data = item["inline_data"]
                                    mime_type = inline_data.get("mime_type", "image/png")
                                    data = inline_data.get("data", "")
                                    if data:
                                        image_url = f"data:{mime_type};base64,{data}"
                                        logger.info("Found image via inline_data")
                                        break

            if not image_url:
                logger.warning(f"No image found in response. Message: {str(message)[:500]}")
                return None

            # 이미지 URL 저장 처리
            if image_url.startswith("data:image"):
                return await self._save_base64_image(image_url)
            elif image_url.startswith("http"):
                # 외부 URL인 경우 다운로드 후 저장
                return await self._download_and_save_image(image_url)
            else:
                logger.warning(f"Unknown image URL format: {image_url[:100]}")
                return None

        except Exception as e:
            logger.error(f"Failed to extract image: {e}")
            import traceback
            logger.error(traceback.format_exc())
            return None

    async def _download_and_save_image(self, url: str) -> str:
        """Download image from URL and save to local file."""
        try:
            async with httpx.AsyncClient(timeout=60) as client:
                response = await client.get(url)
                response.raise_for_status()

                # Determine file extension from content type
                content_type = response.headers.get("content-type", "image/png")
                ext = "png"
                if "jpeg" in content_type or "jpg" in content_type:
                    ext = "jpg"
                elif "webp" in content_type:
                    ext = "webp"

                filename = f"{uuid.uuid4()}.{ext}"
                filepath = self.temp_dir / filename

                filepath.write_bytes(response.content)
                logger.info(f"Downloaded and saved image to {filepath}")

                return f"/api/images/{filename}"

        except Exception as e:
            logger.error(f"Failed to download image: {e}")
            raise

    async def _save_base64_image(self, data_url: str) -> str:
        """
        Save base64 data URL to file and return file path.
        """
        try:
            # Parse data URL
            match = re.match(r'data:image/([^;]+);base64,(.+)', data_url)
            if not match:
                raise ValueError("Invalid data URL format")

            ext = match.group(1)
            if ext == "jpeg":
                ext = "jpg"
            base64_data = match.group(2)

            # Decode and save
            image_data = base64.b64decode(base64_data)
            filename = f"{uuid.uuid4()}.{ext}"
            filepath = self.temp_dir / filename

            filepath.write_bytes(image_data)
            logger.info(f"Saved image to {filepath}")

            # Return as file:// URL or relative path for API access
            return f"/api/images/{filename}"

        except Exception as e:
            logger.error(f"Failed to save base64 image: {e}")
            raise

    async def upscale_stability(
        self,
        image_url: str,
        prompt: str = "",
    ) -> dict:
        """
        Upscale image using Stability AI Conservative upscaler.

        Args:
            image_url: URL or local path of image to upscale
            prompt: Optional prompt to guide upscaling

        Returns:
            Dict with upscaled image URL
        """
        logger.info(f"Upscaling image with Stability AI Conservative")

        if not self.stability_api_key:
            raise ValueError("Stability API key not configured")

        # Download or read the image
        image_data = await self._get_image_data(image_url)

        # Call Stability AI Conservative upscaler
        url = "https://api.stability.ai/v2beta/stable-image/upscale/conservative"

        headers = {
            "Authorization": f"Bearer {self.stability_api_key}",
            "Accept": "image/*",
        }

        # Prepare form data
        files = {
            "image": ("image.png", image_data, "image/png"),
        }

        data = {}
        if prompt:
            data["prompt"] = prompt

        async with httpx.AsyncClient(timeout=120) as client:
            response = await client.post(
                url,
                headers=headers,
                files=files,
                data=data,
            )
            response.raise_for_status()

            # Response is the image bytes directly
            upscaled_data = response.content

            # Save upscaled image
            filename = f"upscaled_{uuid.uuid4()}.png"
            filepath = self.temp_dir / filename
            filepath.write_bytes(upscaled_data)

            logger.info(f"Saved upscaled image to {filepath}")
            return {"image_url": f"/api/images/{filename}"}

    async def _get_image_data(self, image_url: str) -> bytes:
        """
        Get image data from URL or local path.
        """
        # Check if it's a local API path
        if image_url.startswith("/api/images/"):
            filename = image_url.split("/")[-1]
            filepath = self.temp_dir / filename
            if filepath.exists():
                return filepath.read_bytes()
            raise FileNotFoundError(f"Image not found: {filepath}")

        # Check if it's a local file path
        if image_url.startswith("file://") or image_url.startswith("/"):
            path = image_url.replace("file://", "")
            if Path(path).exists():
                return Path(path).read_bytes()
            raise FileNotFoundError(f"Image not found: {path}")

        # Download from URL
        async with httpx.AsyncClient(timeout=60) as client:
            response = await client.get(image_url)
            response.raise_for_status()
            return response.content

    # Keep legacy methods for compatibility
    async def generate(
        self,
        prompt: str,
        width: int = 1080,
        height: int = 1920,
        num_images: int = 1,
        **kwargs
    ) -> dict:
        """
        Generate image (default method using Gemini).
        """
        return await self.generate_gemini(
            prompt=prompt,
            width=width,
            height=height,
            num_images=num_images,
        )

    async def upscale(
        self,
        image_url: str,
        prompt: str = "",
        **kwargs
    ) -> dict:
        """
        Upscale image (default method using Stability AI).
        """
        return await self.upscale_stability(
            image_url=image_url,
            prompt=prompt,
        )


# Singleton instance
image_gen_service = ImageGenerationService()
