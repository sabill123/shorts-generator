"""Video generation service using fal.ai (Kling 2.5, Wan 2.1, etc.) and Runway.

숏폼 영상 생성을 위한 AI 비디오 생성 서비스.
- fal.ai: Kling 2.5 (기본), Wan 2.1, MiniMax, Veo-3
- Runway: Gen-4 (백업)
"""

import asyncio
import os
from typing import Optional, Literal

import fal_client
import httpx

from core.config import settings
from core.logging import logger


# 사용 가능한 비디오 모델 (2025년 최신 엔드포인트)
VIDEO_MODELS = {
    "kling-2.6": {
        "endpoint": "fal-ai/kling-video/v2.6/pro/text-to-video",
        "name": "Kling 2.6 Pro",
        "description": "최신 Kling 모델. 향상된 시네마틱 품질과 모션.",
        "max_duration": 10,
        "supports_i2v": True,
    },
    "kling-2.5": {
        "endpoint": "fal-ai/kling-video/v2.5-turbo/pro/text-to-video",
        "name": "Kling 2.5 Turbo Pro",
        "description": "빠른 비디오 생성. 프로토타이핑에 적합.",
        "max_duration": 10,
        "supports_i2v": True,
    },
    "kling-2.1": {
        "endpoint": "fal-ai/kling-video/v2.1/pro/text-to-video",
        "name": "Kling 2.1 Pro",
        "description": "안정적인 비디오 생성.",
        "max_duration": 10,
        "supports_i2v": True,
    },
    "wan-2.6": {
        "endpoint": "fal-ai/wan/v2.6/t2v",
        "name": "Wan 2.6",
        "description": "Alibaba의 최신 비디오 생성 모델 (2.6버전).",
        "max_duration": 5,
        "supports_i2v": True,
    },
    "wan-2.1": {
        "endpoint": "fal-ai/wan-t2v",
        "name": "Wan 2.1",
        "description": "안정적인 비디오 생성 모델.",
        "max_duration": 5,
        "supports_i2v": True,
    },
    "minimax": {
        "endpoint": "fal-ai/minimax/video-01",
        "name": "MiniMax Video-01",
        "description": "MiniMax의 텍스트-투-비디오 모델.",
        "max_duration": 6,
        "supports_i2v": False,
    },
    "veo-3": {
        "endpoint": "fal-ai/veo3",
        "name": "Google Veo 3",
        "description": "Google의 비디오 생성 모델 (오디오 포함).",
        "max_duration": 8,
        "supports_i2v": True,
    },
    "veo-3.1": {
        "endpoint": "fal-ai/veo3.1",
        "name": "Google Veo 3.1",
        "description": "Google의 최신 비디오 생성 모델 (개선된 품질).",
        "max_duration": 8,
        "supports_i2v": True,
    },
    "veo-3.1-fast": {
        "endpoint": "fal-ai/veo3.1/fast",
        "name": "Google Veo 3.1 Fast",
        "description": "Veo 3.1 빠른 버전 (비용 효율적).",
        "max_duration": 8,
        "supports_i2v": True,
    },
}

# Image-to-Video 모델 엔드포인트
I2V_ENDPOINTS = {
    "kling-2.6": "fal-ai/kling-video/v2.6/pro/image-to-video",
    "kling-2.5": "fal-ai/kling-video/v2.5-turbo/pro/image-to-video",
    "kling-2.1": "fal-ai/kling-video/v2.1/pro/image-to-video",
    "wan-2.6": "fal-ai/wan/v2.6/i2v",
    "wan-2.1": "fal-ai/wan-i2v",
    "veo-3": "fal-ai/veo3/image-to-video",
    "veo-3.1": "fal-ai/veo3.1/image-to-video",
    "veo-3.1-fast": "fal-ai/veo3.1/fast/image-to-video",
}

# 기본 모델
DEFAULT_MODEL = "veo-3.1"


class VideoGenerationService:
    """Video generation service using fal.ai models."""

    def __init__(self):
        """Initialize video generation service."""
        # Set FAL_KEY environment variable for fal_client
        if settings.fal_key:
            os.environ["FAL_KEY"] = settings.fal_key
        fal_client.api_key = settings.fal_key

    def get_available_models(self) -> list[dict]:
        """사용 가능한 비디오 생성 모델 목록을 반환합니다."""
        return [
            {
                "id": model_id,
                "name": info["name"],
                "description": info["description"],
                "max_duration": info["max_duration"],
                "supports_i2v": info["supports_i2v"],
            }
            for model_id, info in VIDEO_MODELS.items()
        ]

    async def generate(
        self,
        prompt: str,
        model: str = DEFAULT_MODEL,
        duration: float = 5.0,
        aspect_ratio: str = "9:16",
        negative_prompt: Optional[str] = None,
        seed: Optional[int] = None,
        image_url: Optional[str] = None,
    ) -> dict:
        """
        비디오를 생성합니다.

        Args:
            prompt: 비디오 생성 프롬프트
            model: 사용할 모델 (kling-2.5, wan-2.5, etc.)
            duration: 비디오 길이 (초)
            aspect_ratio: 화면 비율 (9:16, 16:9, 1:1)
            negative_prompt: 피해야 할 요소
            seed: 랜덤 시드
            image_url: 이미지 URL (Image-to-Video용)

        Returns:
            Dict with video URL
        """
        # 기본 네거티브 프롬프트 설정 (텍스트/워터마크 방지)
        if not negative_prompt:
            negative_prompt = "text, subtitle, caption, watermark, logo, blurred, distorted, low quality, ugly, morphing"

        # 이미지가 제공되면 I2V 모드 사용
        if image_url:
            return await self.generate_from_image(
                prompt=prompt,
                image_url=image_url,
                model=model,
                duration=duration,
                aspect_ratio=aspect_ratio,
                negative_prompt=negative_prompt,
                seed=seed,
            )

        return await self.generate_fal(
            prompt=prompt,
            model=model,
            duration=duration,
            aspect_ratio=aspect_ratio,
            negative_prompt=negative_prompt,
            seed=seed,
        )

    async def generate_fal(
        self,
        prompt: str,
        model: str = DEFAULT_MODEL,
        duration: float = 5.0,
        aspect_ratio: str = "9:16",
        negative_prompt: Optional[str] = None,
        seed: Optional[int] = None,
        image_url: Optional[str] = None,
    ) -> dict:
        """
        Generate video using fal.ai.

        Args:
            prompt: Text prompt for video generation
            model: Model to use (kling-2.5, wan-2.5, etc.)
            duration: Video duration in seconds
            aspect_ratio: Aspect ratio (9:16, 16:9, 1:1)
            negative_prompt: Things to avoid
            seed: Random seed for reproducibility
            image_url: Optional image for image-to-video

        Returns:
            Dict with video URL
        """
        model_info = VIDEO_MODELS.get(model, VIDEO_MODELS[DEFAULT_MODEL])
        endpoint = model_info["endpoint"]

        logger.info(f"Generating video with fal.ai: model={model_info['name']}, endpoint={endpoint}")

        # 모델별 duration 형식이 다름
        if "kling" in model:
            # Kling은 duration을 "5" 또는 "10" 문자열로 받음
            duration_str = "10" if duration > 5 else "5"
            arguments = {
                "prompt": prompt,
                "duration": duration_str,
                "aspect_ratio": aspect_ratio,
            }
        elif "veo" in model:
            # Veo 3.x는 duration을 "4s", "6s", "8s" 형식으로 받음
            # 가장 가까운 허용 값으로 매핑
            if duration <= 5:
                duration_str = "4s"
            elif duration <= 7:
                duration_str = "6s"
            else:
                duration_str = "8s"

            # 프롬프트에 텍스트/자막 생성 방지 지시 추가
            enhanced_prompt = f"{prompt}. Do not include any text, subtitles, captions, titles, watermarks, or written words in the video. Pure visual content only."

            arguments = {
                "prompt": enhanced_prompt,
                "duration": duration_str,
                "aspect_ratio": aspect_ratio,
                "generate_audio": False,  # 오디오 생성 비활성화 (비용 절감)
            }
        else:
            # 다른 모델들
            arguments = {
                "prompt": prompt,
                "duration": str(int(duration)),
                "aspect_ratio": aspect_ratio,
            }

        if negative_prompt:
            arguments["negative_prompt"] = negative_prompt
        if seed is not None:
            arguments["seed"] = seed
        if image_url:
            arguments["image_url"] = image_url

        # Run generation
        loop = asyncio.get_event_loop()

        def _generate():
            result = fal_client.subscribe(
                endpoint,
                arguments=arguments,
                with_logs=True,
            )
            return result

        result = await loop.run_in_executor(None, _generate)

        # Extract video URL from response
        video_url = None
        if isinstance(result, dict):
            # Kling 응답 형식
            if "video" in result:
                video_obj = result["video"]
                if isinstance(video_obj, dict):
                    video_url = video_obj.get("url")
                elif isinstance(video_obj, str):
                    video_url = video_obj
            # 다른 모델 응답 형식
            if not video_url:
                video_url = result.get("video_url") or result.get("url")
        elif hasattr(result, "video"):
            video_url = result.video.url if hasattr(result.video, "url") else result.video

        if not video_url:
            logger.error(f"No video URL in response: {result}")
            raise ValueError("No video URL in response")

        logger.info(f"Video generated successfully: {video_url[:100]}...")

        return {
            "video_url": video_url,
            "model": model,
            "model_name": model_info["name"],
            "duration": duration,
            "aspect_ratio": aspect_ratio,
        }

    async def generate_from_image(
        self,
        prompt: str,
        image_url: str,
        model: str = DEFAULT_MODEL,
        duration: float = 5.0,
        aspect_ratio: str = "9:16",
        negative_prompt: Optional[str] = None,
        seed: Optional[int] = None,
    ) -> dict:
        """
        이미지에서 비디오를 생성합니다 (Image-to-Video).

        Args:
            prompt: 비디오 생성 프롬프트
            image_url: 입력 이미지 URL
            model: 사용할 모델
            duration: 비디오 길이 (초)
            aspect_ratio: 화면 비율
            negative_prompt: 피해야 할 요소
            seed: 랜덤 시드

        Returns:
            Dict with video URL
        """
        model_info = VIDEO_MODELS.get(model, VIDEO_MODELS[DEFAULT_MODEL])

        if not model_info.get("supports_i2v"):
            logger.warning(f"Model {model} does not support I2V, falling back to T2V")
            return await self.generate_fal(
                prompt=prompt,
                model=model,
                duration=duration,
                aspect_ratio=aspect_ratio,
                negative_prompt=negative_prompt,
                seed=seed,
            )

        # I2V 엔드포인트 사용
        endpoint = I2V_ENDPOINTS.get(model, I2V_ENDPOINTS[DEFAULT_MODEL])

        logger.info(f"Generating I2V video with fal.ai: model={model_info['name']}, endpoint={endpoint}")

        # 모델별 duration 형식이 다름
        if "kling" in model:
            duration_str = "10" if duration > 5 else "5"
            arguments = {
                "prompt": prompt,
                "image_url": image_url,
                "duration": duration_str,
                "aspect_ratio": aspect_ratio,
            }
        elif "veo" in model:
            # Veo 3.x는 duration을 "4s", "6s", "8s" 형식으로 받음
            if duration <= 5:
                duration_str = "4s"
            elif duration <= 7:
                duration_str = "6s"
            else:
                duration_str = "8s"
            # 프롬프트에 텍스트/자막 생성 방지 지시 추가 (I2V)
            enhanced_prompt = f"{prompt}. Do not include any text, subtitles, captions, titles, watermarks, or written words in the video. Pure visual content only."

            arguments = {
                "prompt": enhanced_prompt,
                "image_url": image_url,
                "duration": duration_str,
                "aspect_ratio": aspect_ratio,
                # Veo I2V에서도 오디오 끄기 (지원되는 경우)
            }
        else:
            arguments = {
                "prompt": prompt,
                "image_url": image_url,
                "duration": str(int(duration)),
                "aspect_ratio": aspect_ratio,
            }

        if negative_prompt:
            arguments["negative_prompt"] = negative_prompt
        if seed is not None:
            arguments["seed"] = seed

        # Run generation
        loop = asyncio.get_event_loop()

        def _generate():
            result = fal_client.subscribe(
                endpoint,
                arguments=arguments,
                with_logs=True,
            )
            return result

        result = await loop.run_in_executor(None, _generate)

        # Extract video URL
        video_url = None
        if isinstance(result, dict):
            if "video" in result:
                video_obj = result["video"]
                if isinstance(video_obj, dict):
                    video_url = video_obj.get("url")
                elif isinstance(video_obj, str):
                    video_url = video_obj
            if not video_url:
                video_url = result.get("video_url") or result.get("url")
        elif hasattr(result, "video"):
            video_url = result.video.url if hasattr(result.video, "url") else result.video

        if not video_url:
            logger.error(f"No video URL in I2V response: {result}")
            raise ValueError("No video URL in response")

        logger.info(f"I2V video generated successfully: {video_url[:100]}...")

        return {
            "video_url": video_url,
            "model": model,
            "model_name": model_info["name"],
            "duration": duration,
            "aspect_ratio": aspect_ratio,
            "mode": "image-to-video",
            "source_image": image_url,
        }

    async def generate_runway(
        self,
        prompt: str,
        duration: float = 5.0,
        aspect_ratio: str = "9:16",
        image_url: Optional[str] = None,
    ) -> dict:
        """
        Generate video using Runway Gen-4.

        Args:
            prompt: Text prompt for video generation
            duration: Video duration in seconds
            aspect_ratio: Aspect ratio
            image_url: Optional image for image-to-video

        Returns:
            Dict with video URL
        """
        logger.info("Generating video with Runway Gen-4")

        if not settings.runway_api_key:
            raise ValueError("Runway API key not configured")

        url = "https://api.runwayml.com/v1/video/generate"
        headers = {
            "Authorization": f"Bearer {settings.runway_api_key}",
            "Content-Type": "application/json",
        }

        # Convert aspect ratio to dimensions
        aspect_map = {
            "9:16": {"width": 720, "height": 1280},
            "16:9": {"width": 1280, "height": 720},
            "1:1": {"width": 1024, "height": 1024},
        }
        dimensions = aspect_map.get(aspect_ratio, aspect_map["9:16"])

        data = {
            "prompt": prompt,
            "duration": int(duration),
            "width": dimensions["width"],
            "height": dimensions["height"],
        }

        if image_url:
            data["image_url"] = image_url

        async with httpx.AsyncClient() as client:
            # Start generation
            response = await client.post(url, json=data, headers=headers, timeout=30)
            response.raise_for_status()
            task_data = response.json()
            task_id = task_data.get("id")

            # Poll for completion
            status_url = f"https://api.runwayml.com/v1/video/{task_id}"
            max_attempts = 120  # 10 minutes max
            for _ in range(max_attempts):
                await asyncio.sleep(5)
                status_response = await client.get(status_url, headers=headers, timeout=30)
                status_response.raise_for_status()
                status_data = status_response.json()

                if status_data.get("status") == "completed":
                    return {
                        "video_url": status_data.get("video_url"),
                        "model": "runway-gen4",
                        "model_name": "Runway Gen-4",
                        "duration": duration,
                        "aspect_ratio": aspect_ratio,
                    }
                elif status_data.get("status") == "failed":
                    raise ValueError(f"Runway generation failed: {status_data.get('error')}")

            raise TimeoutError("Runway generation timed out")


# Singleton instance
video_gen_service = VideoGenerationService()
