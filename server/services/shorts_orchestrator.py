"""Shorts Orchestrator - Executes production plans and assembles final video.

This module takes the production plan from Director Agent and:
1. Generates all visual resources (images only, no video generation)
2. Generates TTS narration
3. Extracts word-level timestamps using Whisper
4. Assembles timeline data with effects, transitions, subtitles
5. Renders final MP4 video automatically
"""

import asyncio
import json
import re
import shutil
import subprocess
import uuid
import httpx
from pathlib import Path
from typing import Optional, AsyncGenerator
from datetime import datetime

from openai import OpenAI

from core.config import settings
from core.logging import logger
from services.image_gen import image_gen_service
from services.video_gen import video_gen_service
from services.tts import TTSService, ELEVENLABS_VOICES
# from services.bgm import bgm_service  # Suno API BGM 생성 (주석처리 - 이제 사전 생성된 BGM 사용)
from services.bgm_selector import bgm_selector  # 사전 생성된 BGM 선택
from services.export import ExportService
from services.storage_utils import TempWorkspace, get_asset_key, get_final_key, get_s3_url, save_to_s3


# ElevenLabs voice name to ID mapping (for frontend voice selection)
ELEVENLABS_VOICE_NAME_MAP = {
    "teen_female_bright": "B8gJV1IhpuegLxdpXFOE",
    "elder_male_serious": "NOpBlnGInO9m6vDvFkFC",
    "adult_female_announcer": "uyVNoMrnUku1dZyVEXwD",
}


class ShortsOrchestrator:
    """
    Orchestrates the execution of a shorts production plan.

    Takes a comprehensive production plan from ShortsDirectorAgent and:
    1. Generates images for each scene using Gemini 3 Pro Image
    2. Generates TTS narration for each scene
    3. Builds timeline data with all clips, effects, and styling
    4. Returns data ready for timeline/export
    """

    def __init__(self):
        """Initialize the orchestrator."""
        self.image_service = image_gen_service
        self.video_service = video_gen_service
        self.tts_service = TTSService()
        self.openai_client = OpenAI(api_key=settings.openai_api_key)
        self.export_service = ExportService()

        # 기본 output 디렉토리 (작업별 하위 폴더 생성)
        self.base_output_dir = Path(settings.temp_dir).parent / "output"
        self.base_output_dir.mkdir(parents=True, exist_ok=True)

        # 현재 작업의 output 디렉토리 (작업 시작 시 설정)
        self.output_dir = self.base_output_dir

        # Job tracking
        self.jobs: dict[str, dict] = {}

    async def _create_job(self, plan: dict) -> str:
        """Create a new job for tracking progress (S3-First)."""
        from services.storage_utils import save_to_s3
        
        # 타임스탬프 (YYMMDDHHMMSS)
        timestamp = datetime.now().strftime("%y%m%d%H%M%S")

        metadata = plan.get("metadata", {})
        keyword = metadata.get("topic") or metadata.get("title") or "unknown"
        keyword_clean = re.sub(r'[^\w가-힣]', '', keyword)[:20]

        base_id = f"{timestamp}-{keyword_clean}"
        existing_count = sum(1 for jid in self.jobs.keys() if jid.startswith(base_id))
        job_number = str(existing_count + 1).zfill(3)

        job_id = f"{base_id}-{job_number}"

        # 하위 호환성을 위해 self.output_dir 설정 (임시 경로) 및 생성
        self.output_dir = Path(settings.temp_dir) / job_id
        self.output_dir.mkdir(parents=True, exist_ok=True)
        job_dir = self.output_dir
        
        # S3에 기획안 저장
        s3_key = f"projects/{job_id}/project.json"
        try:
            plan_content = json.dumps(plan, ensure_ascii=False, indent=2).encode('utf-8')
            await save_to_s3(plan_content, s3_key, "application/json")
            logger.info(f"[Job {job_id}] Project plan saved to S3: {s3_key}")
        except Exception as e:
            logger.error(f"[Job {job_id}] Failed to save plan to S3: {e}")

        self.jobs[job_id] = {
            "id": job_id,
            "status": "pending",
            "plan": plan,
            "job_dir": str(job_dir),
            "progress": 0,
            "current_step": "initializing",
            "steps_completed": [],
            "resources": {
                "visuals": [],
                "narrations": [],
                "subtitles": [],
                "bgm": None,  # Suno AI BGM
            },
            "errors": [],
            "created_at": datetime.now().isoformat(),
            "completed_at": None
        }
        return job_id

    def get_job_status(self, job_id: str) -> Optional[dict]:
        """Get the status of a job."""
        return self.jobs.get(job_id)

    async def generate_scene_visual(
        self,
        scene: dict,
        aspect_ratio: str = "9:16",
        job_id: str = None,
        scene_index: int = 0,
        video_count: int = 0,
        max_videos: int = 2,
    ) -> dict:
        """
        Generate visual (image or video) for a scene.

        Director can request video for dynamic scenes (up to max_videos).
        Falls back to image if video generation fails or max_videos reached.

        Args:
            scene: Scene data from production plan
            aspect_ratio: Video aspect ratio
            job_id: Job ID for tracking
            scene_index: Scene index for logging
            video_count: Current number of videos generated
            max_videos: Maximum videos allowed (default 2)

        Returns:
            Dict with visual URL and metadata
        """
        visual = scene.get("visual", {})
        visual_type = visual.get("type", "image")
        prompt = visual.get("prompt", "")
        style = visual.get("style", "photo_stock")
        color_tone = visual.get("color_tone", "neutral")
        negative_prompt = visual.get("prompt_negative", "")
        motion = visual.get("motion", "")  # For video: camera/object motion description

        # Check if video is requested and allowed
        should_generate_video = visual_type == "video" and video_count < max_videos

        if should_generate_video:
            # Generate video
            return await self._generate_scene_video(
                scene=scene,
                aspect_ratio=aspect_ratio,
                job_id=job_id,
                scene_index=scene_index,
                prompt=prompt,
                style=style,
                motion=motion,
                negative_prompt=negative_prompt,
            )
        else:
            # Generate image
            return await self._generate_scene_image(
                scene=scene,
                aspect_ratio=aspect_ratio,
                job_id=job_id,
                scene_index=scene_index,
                prompt=prompt,
                style=style,
                color_tone=color_tone,
                negative_prompt=negative_prompt,
            )

    async def _generate_scene_video(
        self,
        scene: dict,
        aspect_ratio: str,
        job_id: str,
        scene_index: int,
        prompt: str,
        style: str,
        motion: str,
        negative_prompt: str,
    ) -> dict:
        """Generate video for a scene using fal.ai."""
        scene_number = scene.get("scene_number", scene_index + 1)

        # Enhance prompt for video generation
        video_prompt = prompt
        if motion:
            video_prompt = f"{prompt}. Camera/motion: {motion}"

        # Add style enhancement
        style_keywords = {
            "photo_stock": "cinematic, professional quality, smooth motion",
            "photo_scene": "documentary style, atmospheric, natural movement",
            "dramatic": "dramatic lighting, slow motion, cinematic",
        }
        enhancement = style_keywords.get(style, "professional quality, smooth motion")
        # 자료영상용 비디오: 텍스트/자막 없는 B-roll footage
        full_prompt = f"{video_prompt}, {enhancement}, stock footage, b-roll, no text overlay, no captions, no titles"

        # 텍스트/자막 제외를 위한 네거티브 프롬프트 강화
        video_negative = "text, captions, subtitles, titles, watermark, logo, words, letters, numbers on screen, overlay text"
        if negative_prompt:
            negative_prompt = f"{negative_prompt}, {video_negative}"
        else:
            negative_prompt = video_negative

        logger.info(f"[Job {job_id}] Generating VIDEO for scene {scene_number} (motion: {motion}) - B-roll footage without text")

        try:
            result = await self.video_service.generate(
                prompt=full_prompt,
                model="veo-3.1",  # Google Veo 3.1 - Best quality model
                duration=min(scene.get("duration", 5), 8),  # Max 8 seconds for Veo
                aspect_ratio=aspect_ratio,
                negative_prompt=negative_prompt or "blurry, low quality, distorted",
            )

            video_url = result.get("video_url")
            if not video_url:
                raise ValueError("No video URL returned")

            # Download and save video to job's video folder
            video_info = await self._download_and_save_video(
                video_url=video_url,
                job_id=job_id,
                scene_number=scene_number,
            )

            return {
                "type": "video",
                "url": video_info["url"],  # Local URL for serving
                "path": video_info["path"],  # Local file path
                "external_url": video_url,  # Original fal.ai URL
                "duration": scene.get("duration", 5),
                "scene_number": scene_number,
                "prompt": full_prompt,
                "effects": scene.get("effects", {}),
                "visual_style": style,
                "motion": motion,
            }

        except Exception as e:
            logger.error(f"[Job {job_id}] Video generation failed for scene {scene_number}: {e}")
            logger.info(f"[Job {job_id}] Falling back to image generation for scene {scene_number}")
            # Fall back to image generation
            return await self._generate_scene_image(
                scene=scene,
                aspect_ratio=aspect_ratio,
                job_id=job_id,
                scene_index=scene_index,
                prompt=prompt,
                style=style,
                color_tone=scene.get("visual", {}).get("color_tone", "neutral"),
                negative_prompt=negative_prompt,
            )

    async def _download_and_save_video(
        self,
        video_url: str,
        job_id: str,
        scene_number: int,
    ) -> dict:
        """Download video from external URL and save to job's video folder.

        Re-encodes with FFmpeg to ensure browser compatibility (Remotion/Chrome).
        fal.ai generated videos sometimes have codec issues with Chrome headless.
        """
        import httpx
        import asyncio
        import subprocess

        # Use actual scene_number for consistent file naming with plan.json
        output_filename = f"scene_{scene_number}_video.mp4"
        output_path = self.output_dir / "video" / output_filename
        temp_path = self.output_dir / "video" / f"scene_{scene_number}_video_temp.mp4"

        # Download video to temp file
        async with httpx.AsyncClient(timeout=120) as client:
            response = await client.get(video_url)
            response.raise_for_status()
            with open(temp_path, "wb") as f:
                f.write(response.content)

        logger.info(f"[Job {job_id}] Video downloaded to temp: {temp_path}")

        # Re-encode with FFmpeg for browser compatibility
        # Using libx264 (H.264) which is universally supported by browsers
        ffmpeg_cmd = [
            "ffmpeg", "-y",
            "-i", str(temp_path),
            "-c:v", "libx264",
            "-preset", "fast",
            "-crf", "23",
            "-pix_fmt", "yuv420p",  # Ensure Chrome-compatible pixel format
            "-c:a", "aac",
            "-b:a", "128k",
            "-movflags", "+faststart",  # Enable progressive loading
            str(output_path),
        ]

        try:
            process = await asyncio.create_subprocess_exec(
                *ffmpeg_cmd,
                stdout=asyncio.subprocess.PIPE,
                stderr=asyncio.subprocess.PIPE,
            )
            stdout, stderr = await process.communicate()

            if process.returncode != 0:
                logger.error(f"[Job {job_id}] FFmpeg re-encode failed: {stderr.decode()}")
                # Fallback: use original file if re-encoding fails
                import shutil
                shutil.move(str(temp_path), str(output_path))
                logger.warning(f"[Job {job_id}] Using original video without re-encoding")
            else:
                # Remove temp file after successful re-encoding
                temp_path.unlink(missing_ok=True)
                logger.info(f"[Job {job_id}] Video re-encoded for browser compatibility: {output_path}")

        except Exception as e:
            logger.error(f"[Job {job_id}] FFmpeg process error: {e}")
            # Fallback: use original file
            import shutil
            if temp_path.exists():
                shutil.move(str(temp_path), str(output_path))
            logger.warning(f"[Job {job_id}] Using original video without re-encoding")

        return {
            "url": await save_and_get_url(output_path, f"{self.output_dir.name}/video/{output_filename}"),
            "path": str(output_path),
        }

    async def _generate_scene_image(
        self,
        scene: dict,
        aspect_ratio: str,
        job_id: str,
        scene_index: int,
        prompt: str,
        style: str,
        color_tone: str,
        negative_prompt: str,
    ) -> dict:
        """Generate image for a scene (분석 인사이트 기반 프롬프트 최적화)."""
        # 스타일별 프롬프트 강화 (레퍼런스 분석 기반 세분화)
        style_enhancements = {
            # 실사 계열
            "photo_human": "authentic stock photography of person, natural pose, candid moment, soft natural lighting, genuine expression, NOT AI generated, real photograph",
            "photo_object": "high quality product photography, clean background, professional studio lighting, sharp focus, authentic texture, NOT AI generated",
            "photo_macro": "macro photography, extreme close-up, sharp focus, detailed texture, shallow depth of field, studio quality, NOT AI generated",
            "photo_scene": "editorial photography, environmental shot, atmospheric lighting, cinematic composition, documentary style, NOT AI generated",
            # 교육/정보 계열
            "diagram_medical": "medical illustration, anatomical diagram, educational infographic, clean vector style, scientific accuracy, labeled diagram",
            "diagram_process": "infographic flowchart, step by step diagram, clean modern design, professional data visualization, flat design",
            "diagram_comparison": "comparison chart, before and after visualization, data graphics, clean infographic style",
            # 기타
            "model_3d": "educational model photography, plastic demonstration model, teaching prop, clean studio background, sharp focus",
            "historical": "archival photograph, vintage documentary image, historical archive quality, authentic period photograph",
            # 기존 호환성
            "photo_stock": "high quality stock photography, natural lighting, professional composition, authentic, documentary style, NOT AI generated, real photograph",
            "infographic": "clean infographic design, data visualization, professional diagram, flat design, modern graphic style",
            "illustration": "professional illustration, educational diagram, clean vector style, informative graphic",
        }

        # 색상 톤 강화
        tone_enhancements = {
            "warm": "warm color palette, golden hour lighting, cozy atmosphere",
            "cool": "cool blue tones, professional lighting, clean aesthetic",
            "neutral": "balanced colors, natural daylight, clean professional look",
        }

        # 기본 네거티브 프롬프트 (AI 생성 느낌 제거 + 자료영상용 텍스트 제외)
        default_negative = "ugly, blurry, watermark, AI generated, artificial, plastic, CGI, 3D render, cartoon, anime, oversaturated, unrealistic, text, captions, subtitles, titles, words, letters, numbers on image, overlay text, logo"

        # 프롬프트 조합
        enhancement = style_enhancements.get(style, style_enhancements["photo_stock"])
        tone = tone_enhancements.get(color_tone, tone_enhancements["neutral"])
        full_prompt = f"{prompt}, {enhancement}, {tone}"
        full_negative = f"{negative_prompt}, {default_negative}" if negative_prompt else default_negative

        scene_number = scene.get("scene_number", scene_index + 1)
        logger.info(f"[Job {job_id}] Generating IMAGE for scene {scene_number} (style: {style})")

        # Parse aspect ratio for dimensions
        if aspect_ratio == "9:16":
            width, height = 1080, 1920
        elif aspect_ratio == "16:9":
            width, height = 1920, 1080
        else:
            width, height = 1080, 1080

        # 재시도 로직 (최대 3회)
        max_retries = 3
        last_error = None

        for attempt in range(max_retries):
            try:
                result = await self.image_service.generate(
                    prompt=full_prompt,
                    negative_prompt=full_negative,
                    width=width,
                    height=height,
                )

                images = result.get("images", [])
                original_url = images[0] if images else None

                if not original_url:
                    raise ValueError("No image URL returned from generation service")

                # 이미지를 S3로 업로드
                image_url = original_url
                s3_key = None

                if original_url.startswith("/api/images/"):
                    # 원본 파일 경로
                    filename = original_url.replace("/api/images/", "")
                    src_path = Path(settings.temp_dir) / "images" / filename

                    if src_path.exists():
                        # S3 업로드
                        ext = src_path.suffix
                        new_filename = f"scene_{scene_number}_image{ext}"
                        s3_key = get_asset_key(job_id, "images", new_filename)

                        # 파일 읽어서 직접 업로드 (TempWorkspace 불필요)
                        file_content = src_path.read_bytes()
                        content_type = "image/png" if ext.lower() == ".png" else "image/jpeg"
                        image_url = await save_to_s3(file_content, s3_key, content_type)

                        logger.info(f"[Job {job_id}] Image uploaded to S3: {image_url}")
                    else:
                        raise FileNotFoundError(f"Generated image file not found: {src_path}")

                return {
                    "type": "image",
                    "url": image_url,
                    "path": s3_key,  # S3 Key 저장
                    "duration": scene.get("duration", 5),
                    "scene_number": scene_number,
                    "prompt": full_prompt,
                    "effects": scene.get("effects", {}),
                    "visual_style": style,
                    "color_tone": color_tone,
                }

            except Exception as e:
                last_error = e
                logger.warning(f"[Job {job_id}] Image generation attempt {attempt + 1}/{max_retries} failed for scene {scene_number}: {e}")
                if attempt < max_retries - 1:
                    await asyncio.sleep(2)  # 재시도 전 대기
                continue

        # 모든 재시도 실패
        logger.error(f"[Job {job_id}] All {max_retries} attempts failed for scene {scene_number}: {last_error}")
        return {
            "type": "image",
            "url": None,
            "error": str(last_error),
            "duration": scene.get("duration", 5),
            "scene_number": scene_number,
            "prompt": prompt
        }

    # Keep old method name for backwards compatibility
    async def generate_scene_image(
        self,
        scene: dict,
        aspect_ratio: str = "9:16",
        job_id: str = None,
        scene_index: int = 0,
    ) -> dict:
        """Backwards-compatible method - calls generate_scene_visual."""
        return await self.generate_scene_visual(
            scene=scene,
            aspect_ratio=aspect_ratio,
            job_id=job_id,
            scene_index=scene_index,
        )

    async def generate_scene_narration(
        self,
        scene: dict,
        job_id: str = None,
        scene_index: int = 0,
        voice: str = "nova",
    ) -> dict:
        """
        Generate TTS narration for a scene using natural-sounding TTS.

        Args:
            scene: Scene data from production plan
            job_id: Job ID for tracking
            scene_index: Scene index
            voice: TTS voice to use - can be:
                   - ElevenLabs voice name: teen_female_bright, adult_female_announcer, elder_male_serious
                   - OpenAI voice: nova, alloy, echo, onyx, fable, shimmer

        Returns:
            Dict with audio path and metadata
        """
        # 시나리오에서 narration이 문자열일 수도 있고, dict일 수도 있음
        narration_raw = scene.get("narration", {})
        if isinstance(narration_raw, str):
            narration_text = narration_raw
            narration = {"text": narration_raw}  # dict로 변환 (하위 호환)
        elif isinstance(narration_raw, dict):
            narration_text = narration_raw.get("text", "")
            narration = narration_raw
        else:
            narration_text = ""
            narration = {}

        if not narration_text:
            return {
                "path": None,
                "url": None,
                "duration": 0,
                "scene_number": scene.get("scene_number", scene_index + 1),
                "scene_type": scene.get("scene_type"),  # opening/closing 필터링용
                "text": ""
            }

        # TTS용 텍스트: 특수기호 제거 (TTS 모델이 읽기 쉽게)
        # 자막용 텍스트(narration_text)는 원본 유지
        tts_text = self._clean_text_for_tts(narration_text)

        logger.info(f"[Job {job_id}] Generating narration for scene {scene_index + 1}, voice={voice}")
        logger.info(f"[Job {job_id}] TTS text (cleaned): {tts_text[:100]}...")

        try:
            # Workspace 사용 (자동 정리)
            async with TempWorkspace(job_id) as ws:
                # Use actual scene_number from plan for consistent file naming
                actual_scene_number = scene.get("scene_number", scene_index + 1)
                output_filename = f"scene_{actual_scene_number}_narration.mp3"
                local_path = ws.get_path(output_filename)

                # 나레이션 스타일 결정 (씬에서 지정하거나 기본값 사용)
                narration_style = narration.get("style", "casual")

                # Check if voice is an ElevenLabs voice name
                is_elevenlabs_voice = voice in ELEVENLABS_VOICE_NAME_MAP
                elevenlabs_voice_id = ELEVENLABS_VOICE_NAME_MAP.get(voice)

                # Check if ElevenLabs API key is actually set (not empty)
                elevenlabs_available = bool(self.tts_service.elevenlabs_key and self.tts_service.elevenlabs_key.strip())
                
                result = {}

                if is_elevenlabs_voice and elevenlabs_available:
                    # Use ElevenLabs directly with the specified voice
                    logger.info(f"[Job {job_id}] Using ElevenLabs TTS with voice: {voice} ({elevenlabs_voice_id})")
                    result = await self.tts_service.generate_elevenlabs(
                        text=tts_text,  # TTS용 특수기호 제거된 텍스트
                        voice_id=elevenlabs_voice_id,
                        output_path=local_path,
                        style=narration_style,
                    )
                elif is_elevenlabs_voice and not elevenlabs_available:
                    # ElevenLabs voice selected but API key not available - fall back to OpenAI
                    logger.warning(f"[Job {job_id}] ElevenLabs voice selected but API key not set, falling back to OpenAI nova")
                    result = await self.tts_service.generate_openai(
                        text=tts_text,  # TTS용 특수기호 제거된 텍스트
                        voice="nova",
                        model="tts-1-hd",
                        output_path=local_path,
                    )
                else:
                    # OpenAI voice selected
                    logger.info(f"[Job {job_id}] Using OpenAI TTS with voice: {voice}")
                    result = await self.tts_service.generate_openai(
                        text=tts_text,  # TTS용 특수기호 제거된 텍스트
                        voice=voice if voice in ['alloy', 'echo', 'fable', 'onyx', 'nova', 'shimmer'] else 'nova',
                        model="tts-1-hd",
                        output_path=local_path,
                    )

                # Get actual audio duration using ffprobe for accuracy
                actual_duration = await self._get_audio_duration(local_path)
                if actual_duration <= 0:
                    actual_duration = result.get("duration", 0)  # Fallback to estimated

                # 오디오 끝 버퍼 추가 (0.5초) - 재생 시 끊김 방지
                AUDIO_END_BUFFER = 0.5
                buffered_duration = actual_duration + AUDIO_END_BUFFER

                # S3 업로드
                s3_key = get_asset_key(job_id, "audio", output_filename)
                url = await ws.upload_to_s3(local_path, s3_key, "audio/mpeg")
                
                logger.info(f"[Job {job_id}] Narration uploaded to S3: {url}")

                return {
                    "path": s3_key, # Store S3 key instead of local path
                    "url": url,
                    "duration": buffered_duration,  # 버퍼 포함된 duration
                    "actual_audio_duration": actual_duration,  # 실제 오디오 길이 (자막 동기화용)
                    "scene_number": scene.get("scene_number", scene_index + 1),
                    "text": narration_text,
                    "style": narration_style,
                    "provider": result.get("provider", "openai"),
                    "voice": voice,
                    "emotion": narration.get("emotion", "neutral"),
                    "pace": narration.get("pace", "medium")
                }

        except Exception as e:
            logger.error(f"[Job {job_id}] Failed to generate narration for scene {scene_index + 1}: {e}")
            return {
                "path": None,
                "url": None,
                "error": str(e),
                "duration": 0,
                "scene_number": scene.get("scene_number", scene_index + 1),
                "text": narration_text
            }

    async def _get_audio_duration(self, audio_path: Path) -> float:
        """Get actual audio duration using ffprobe."""
        try:
            cmd = [
                "ffprobe",
                "-v", "error",
                "-show_entries", "format=duration",
                "-of", "default=noprint_wrappers=1:nokey=1",
                str(audio_path),
            ]

            loop = asyncio.get_event_loop()
            result = await loop.run_in_executor(
                None,
                lambda: subprocess.run(cmd, capture_output=True, text=True)
            )

            if result.returncode == 0 and result.stdout.strip():
                return float(result.stdout.strip())
        except Exception as e:
            logger.warning(f"Failed to get audio duration: {e}")

        return 0

    def _clean_text_for_tts(self, text: str) -> str:
        """
        TTS 모델이 읽기 쉽도록 텍스트에서 특수기호 제거.

        - 따옴표 ('', "", '', "") → 제거
        - 특수 화살표 (→, ←, ↑, ↓) → 텍스트로 변환
        - 중점 (·, •) → 쉼표로 변환
        - 기타 특수기호 → 제거 또는 공백으로 변환

        자막용 원본 텍스트는 별도로 유지됨.
        """
        import re

        if not text:
            return ""

        cleaned = text

        # 따옴표 제거 (다양한 유형)
        cleaned = re.sub(r"['''\"""「」『』〈〉《》【】]", "", cleaned)

        # 화살표 → 텍스트 변환
        cleaned = cleaned.replace("→", ", ")
        cleaned = cleaned.replace("←", ", ")
        cleaned = cleaned.replace("↑", " ")
        cleaned = cleaned.replace("↓", " ")
        cleaned = cleaned.replace("⇒", ", ")
        cleaned = cleaned.replace("⇔", ", ")

        # 중점 → 쉼표
        cleaned = cleaned.replace("·", ", ")
        cleaned = cleaned.replace("•", ", ")
        cleaned = cleaned.replace("…", ", ")

        # 슬래시 → 또는
        cleaned = re.sub(r"\s*/\s*", " 또는 ", cleaned)

        # 하이픈으로 연결된 단어 → 공백
        cleaned = re.sub(r"(\w)-(\w)", r"\1 \2", cleaned)

        # 괄호 안 내용은 유지하되 괄호만 제거
        cleaned = re.sub(r"[()]", " ", cleaned)
        cleaned = re.sub(r"[\[\]]", " ", cleaned)

        # 연속 공백 정리
        cleaned = re.sub(r"\s+", " ", cleaned)

        # 연속 쉼표 정리
        cleaned = re.sub(r",\s*,", ",", cleaned)

        # 앞뒤 공백 제거
        cleaned = cleaned.strip()

        return cleaned

    async def execute_plan(
        self,
        plan: dict,
        generate_narration: bool = True,
        voice: str = "nova",
    ) -> dict:
        """
        Execute the full production plan.

        Args:
            plan: Production plan from Director Agent
            generate_narration: Whether to generate TTS narration
            voice: TTS voice to use

        Returns:
            Dict with all generated resources and timeline data
        """
        job_id = await self._create_job(plan)
        job = self.jobs[job_id]

        try:
            job["status"] = "processing"
            job["current_step"] = "generating_visuals"

            metadata = plan.get("metadata", {})
            scenes = plan.get("scenes", [])
            aspect_ratio = metadata.get("aspect_ratio", "9:16")
            total_steps = len(scenes) * (2 if generate_narration else 1)
            completed_steps = 0

            # Generate visuals (images/videos) for all scenes
            # Sequential to track video count (max 2 videos allowed)
            # 오프닝/클로징 씬은 첫 번째/마지막 콘텐츠 씬 이미지 재사용
            logger.info(f"[Job {job_id}] Generating visuals for {len(scenes)} scenes")

            video_count = 0
            max_videos = 2  # Maximum videos allowed per short

            # 콘텐츠 씬만 분리 (오프닝/클로징 제외)
            content_scenes = [s for s in scenes if s.get("scene_type") not in ["opening", "closing"]]
            opening_scene = next((s for s in scenes if s.get("scene_type") == "opening"), None)
            closing_scene = next((s for s in scenes if s.get("scene_type") == "closing"), None)

            # 먼저 콘텐츠 씬들의 이미지 생성
            content_visuals = []
            for i, scene in enumerate(content_scenes):
                try:
                    visual = await self.generate_scene_visual(
                        scene=scene,
                        aspect_ratio=aspect_ratio,
                        job_id=job_id,
                        scene_index=i,
                        video_count=video_count,
                        max_videos=max_videos,
                    )
                    content_visuals.append(visual)

                    # Track video count
                    if visual.get("type") == "video":
                        video_count += 1
                        logger.info(f"[Job {job_id}] Video count: {video_count}/{max_videos}")

                except Exception as e:
                    logger.error(f"[Job {job_id}] Content scene {i + 1} visual generation failed: {e}")
                    job["errors"].append(f"Content scene {i + 1} visual: {str(e)}")
                    content_visuals.append({
                        "type": "image",
                        "url": None,
                        "error": str(e),
                        "scene_number": i + 1
                    })

                completed_steps += 1
                job["progress"] = int((completed_steps / total_steps) * 100)
                job["steps_completed"].append(f"visual_content_scene_{i + 1}")

            # 오프닝 씬 비주얼 - 첫 번째 콘텐츠 씬 이미지 재사용
            if opening_scene and content_visuals:
                first_content_visual = content_visuals[0]
                opening_visual = {
                    **first_content_visual,
                    "scene_type": "opening",
                    "scene_number": 0,
                    "reused_from": "first_content_scene",
                    "opening_config": opening_scene.get("opening_config", {}),
                }
                logger.info(f"[Job {job_id}] Opening scene uses first content scene visual")

            # 클로징 씬 비주얼 - 마지막 콘텐츠 씬 이미지 재사용
            if closing_scene and content_visuals:
                last_content_visual = content_visuals[-1]
                closing_visual = {
                    **last_content_visual,
                    "scene_type": "closing",
                    "scene_number": len(scenes) - 1,
                    "reused_from": "last_content_scene",
                    "closing_config": closing_scene.get("closing_config", {}),
                }
                logger.info(f"[Job {job_id}] Closing scene uses last content scene visual")

            # 씬 순서대로 visuals 배열 구성 (opening -> content -> closing)
            all_visuals = []
            if opening_scene:
                all_visuals.append(opening_visual)
            all_visuals.extend(content_visuals)
            if closing_scene:
                all_visuals.append(closing_visual)

            job["resources"]["visuals"] = all_visuals

            # Generate narrations if requested (오프닝/클로징 제외)
            if generate_narration:
                job["current_step"] = "generating_narrations"
                # 콘텐츠 씬만 나레이션 생성 (오프닝/클로징 제외)
                logger.info(f"[Job {job_id}] Generating narrations for {len(content_scenes)} content scenes")

                narration_tasks = [
                    self.generate_scene_narration(scene, job_id, i, voice)
                    for i, scene in enumerate(content_scenes)
                ]

                content_narrations = await asyncio.gather(*narration_tasks, return_exceptions=True)

                # 오프닝 나레이션 (없음)
                if opening_scene:
                    job["resources"]["narrations"].append({
                        "path": None,
                        "scene_type": "opening",
                        "scene_number": 0,
                        "text": "",
                        "duration": opening_scene.get("duration", 3),
                    })

                # 콘텐츠 씬 나레이션
                for i, narration in enumerate(content_narrations):
                    if isinstance(narration, Exception):
                        job["errors"].append(f"Content scene {i + 1} narration: {str(narration)}")
                        job["resources"]["narrations"].append({
                            "path": None,
                            "error": str(narration),
                            "scene_number": i + 1
                        })
                    else:
                        job["resources"]["narrations"].append(narration)

                    completed_steps += 1
                    job["progress"] = int((completed_steps / total_steps) * 100)
                    job["steps_completed"].append(f"narration_content_scene_{i + 1}")

                # 클로징 나레이션 (없음)
                if closing_scene:
                    job["resources"]["narrations"].append({
                        "path": None,
                        "scene_type": "closing",
                        "scene_number": len(scenes) - 1,
                        "text": "",
                        "duration": closing_scene.get("duration", 3),
                    })

            # Build subtitle data from scenes (with word timestamps from narrations via Whisper)
            job["current_step"] = "extracting_timestamps"
            logger.info(f"[Job {job_id}] Extracting word timestamps with Whisper...")
            # Opening duration 가져오기 (자막은 Opening 이후에 시작해야 함)
            opening_duration = opening_scene.get("duration", 3.0) if opening_scene else 3.0
            subtitles = await self._build_subtitles(
                scenes,
                plan.get("subtitle_design", {}),
                job["resources"]["narrations"],  # 나레이션 정보 전달
                opening_duration=opening_duration  # Opening 이후부터 자막 시작
            )
            job["resources"]["subtitles"] = subtitles

            # Complete the job
            job["status"] = "completed"
            job["progress"] = 100
            job["current_step"] = "completed"
            job["completed_at"] = datetime.now().isoformat()

            logger.info(f"[Job {job_id}] Shorts generation completed")

            return {
                "job_id": job_id,
                "status": "completed",
                "plan_summary": {
                    "title": metadata.get("title"),
                    "topic": metadata.get("topic"),
                    "synopsis": plan.get("story_arc", {}).get("synopsis", ""),
                    "total_duration": metadata.get("total_duration"),
                    "aspect_ratio": aspect_ratio,
                    "hashtags": plan.get("hashtags", []),
                    "hook": plan.get("hook_strategy", {}).get("opening_hook", ""),
                },
                "resources": job["resources"],
                "timeline_data": self._build_timeline_data(plan, job["resources"]),
                "errors": job["errors"] if job["errors"] else None
            }

        except Exception as e:
            logger.error(f"[Job {job_id}] Shorts generation failed: {e}")
            job["status"] = "failed"
            job["current_step"] = "error"
            job["errors"].append(str(e))
            raise

    async def _extract_word_timestamps_whisper(self, audio_path: Path, text: str) -> list:
        """
        Whisper API를 사용하여 오디오에서 단어별 실제 타임스탬프 추출.

        Args:
            audio_path: TTS 오디오 파일 경로
            text: 원본 텍스트 (참조용)

        Returns:
            단어별 타임스탬프 배열 [{text, startTime, endTime}, ...]
        """
        temp_audio_path = None
        should_cleanup = False

        # S3 Key 처리: 로컬 경로가 아니고 절대경로가 아니면 S3 다운로드 시도
        audio_path_str = str(audio_path)
        if not Path(audio_path_str).exists() and not audio_path_str.startswith("/"):
            from services.s3_storage import s3_storage
            key = audio_path_str
            suffix = Path(key).suffix or ".mp3"
            temp_filename = f"temp_whisper_{uuid.uuid4()}{suffix}"
            temp_audio_path = settings.temp_dir / temp_filename
            
            try:
                await s3_storage.download_file(key, temp_audio_path)
                should_cleanup = True
                audio_path = temp_audio_path
                logger.info(f"Downloaded audio from S3 for whisper: {key} -> {temp_audio_path}")
            except Exception as e:
                logger.warning(f"Failed to download audio from S3 for whisper: {e}")
                return []

        if not audio_path or not Path(audio_path).exists():
            logger.warning(f"Audio file not found for timestamp extraction: {audio_path}")
            return []

        try:
            logger.info(f"Extracting word timestamps with Whisper: {audio_path}")

            loop = asyncio.get_event_loop()

            def _transcribe():
                with open(audio_path, "rb") as audio_file:
                    # verbose_json 형식으로 단어별 타임스탬프 얻기
                    response = self.openai_client.audio.transcriptions.create(
                        model="whisper-1",
                        file=audio_file,
                        response_format="verbose_json",
                        timestamp_granularities=["word"],
                        language="ko",  # 한국어 명시
                    )
                    return response

            response = await loop.run_in_executor(None, _transcribe)

            # Whisper 응답에서 단어별 타임스탬프 추출
            word_timestamps = []
            if hasattr(response, "words") and response.words:
                for word_data in response.words:
                    word_timestamps.append({
                        "text": word_data.word.strip(),
                        "startTime": round(word_data.start, 3),
                        "endTime": round(word_data.end, 3),
                    })
                logger.info(f"Extracted {len(word_timestamps)} word timestamps from Whisper")
            else:
                logger.warning("Whisper response has no word-level timestamps")

            return word_timestamps

        except Exception as e:
            logger.error(f"Whisper timestamp extraction failed: {e}")
            return []
        finally:
            if should_cleanup and temp_audio_path and temp_audio_path.exists():
                try:
                    temp_audio_path.unlink()
                except Exception:
                    pass

    def _generate_word_timestamps_fallback(self, text: str, duration: float) -> list:
        """
        Whisper 실패 시 폴백: 텍스트 기반 타임스탬프 추정.

        Args:
            text: 자막 텍스트
            duration: 전체 자막 표시 시간

        Returns:
            단어별 타임스탬프 배열 [{text, startTime, endTime}, ...]
        """
        if not text or not text.strip():
            return []

        words = text.strip().split()
        if not words:
            return [{"text": text, "startTime": 0, "endTime": duration}]

        # 단어별 가중치 계산 (한글은 영어보다 발음 시간이 더 김)
        word_weights = []
        for word in words:
            weight = len(word)
            korean_chars = sum(1 for c in word if '\uac00' <= c <= '\ud7a3')
            weight += korean_chars * 0.5
            word_weights.append(max(1, weight))

        total_weight = sum(word_weights)
        padding = min(0.1, duration * 0.05)
        available_duration = duration - (padding * 2)

        word_timestamps = []
        current_time = padding

        for i, word in enumerate(words):
            word_duration = (word_weights[i] / total_weight) * available_duration
            word_timestamps.append({
                "text": word,
                "startTime": round(current_time, 3),
                "endTime": round(current_time + word_duration, 3)
            })
            current_time += word_duration

        return word_timestamps

    def _split_words_into_sentences(self, words: list, max_words_per_line: int = 7) -> list:
        """
        Whisper 단어 타임스탬프를 문장 단위로 분리.

        ~다, ~요, ~죠, . ! ? 등으로 문장 끝 판단.
        한글 종결어미 패턴을 인식하여 분리.

        추가: 문장이 max_words_per_line을 초과하면 중간에 분리하여
        화면에 2줄로 잘 표시되도록 함.
        """
        import re

        # 한글 문장 종결 패턴 (다, 요, 죠, 습니다, 입니다, 네요, 군요 등)
        sentence_end_patterns = [
            r'다[\.!?]?$',     # ~다, ~다., ~다!
            r'요[\.!?]?$',     # ~요, ~요., ~요!
            r'죠[\.!?]?$',     # ~죠
            r'네[\.!?]?$',     # ~네
            r'군[\.!?]?$',     # ~군
            r'니다[\.!?]?$',   # ~니다 (습니다, 입니다)
            r'세요[\.!?]?$',   # ~세요
            r'어요[\.!?]?$',   # ~어요
            r'아요[\.!?]?$',   # ~아요
            r'래요[\.!?]?$',   # ~래요
            r'데요[\.!?]?$',   # ~데요
            r'거든[\.!?]?$',   # ~거든
            r'까[\.!?]?$',     # ~까 (의문)
            r'지[\.!?]?$',     # ~지 (의문/확인)
            r'[\.!?]$',        # 마침표, 느낌표, 물음표
        ]

        # 중간 분리를 위한 연결어미/접속 패턴
        mid_break_patterns = [
            r'면$',        # ~하면
            r'고$',        # ~하고
            r'서$',        # ~해서
            r'니까$',      # ~하니까
            r'지만$',      # ~하지만
            r'는데$',      # ~하는데
            r'으면$',      # ~으면
            r'라면$',      # ~라면
        ]

        sentences = []
        current_sentence = []

        for word in words:
            word_text = word.get("text", "").strip()
            current_sentence.append(word)

            # 문장 끝 패턴 확인
            is_sentence_end = False
            for pattern in sentence_end_patterns:
                if re.search(pattern, word_text):
                    is_sentence_end = True
                    break

            # 문장이 너무 길면 중간 분리 패턴에서 끊기
            if not is_sentence_end and len(current_sentence) >= max_words_per_line:
                for pattern in mid_break_patterns:
                    if re.search(pattern, word_text):
                        is_sentence_end = True
                        break

            if is_sentence_end and current_sentence:
                sentences.append(current_sentence)
                current_sentence = []

        # 마지막 남은 단어들도 문장으로
        if current_sentence:
            sentences.append(current_sentence)

        # 여전히 너무 긴 문장은 강제로 분리 (max_words_per_line * 2 초과 시)
        final_sentences = []
        for sentence in sentences:
            if len(sentence) > max_words_per_line * 2:
                # 중간에서 분리
                mid = len(sentence) // 2
                final_sentences.append(sentence[:mid])
                final_sentences.append(sentence[mid:])
            else:
                final_sentences.append(sentence)

        return final_sentences

    async def _build_subtitles(self, scenes: list, subtitle_design: dict, narrations: list = None, opening_duration: float = 3.0) -> list:
        """
        Build subtitle data from scenes with word timestamps.

        Whisper를 사용하여 TTS 오디오에서 실제 단어별 타임스탬프 추출.
        - narration 타입 자막: Whisper로 실제 타임스탬프 추출
        - 기타 타입: 추정 타임스탬프 사용

        중요: 자막의 start_time/end_time은 나레이션 오디오의 실제 duration과 1:1로 동기화됨
        IMPORTANT: opening_duration 이후부터 자막 시작 (Opening Scene 이후)
        """
        subtitles = []
        # 자막은 Opening Scene 이후에 시작 (content_scenes만 처리하므로)
        current_time = opening_duration

        global_style = subtitle_design.get("global_style", {})

        # Filter content scenes (exclude opening/closing) - subtitles are for content only
        content_scenes = [s for s in scenes if s.get("scene_type") not in ["opening", "closing"]]
        # Also filter content narrations (narrations list may include opening/closing placeholders)
        content_narrations = [n for n in (narrations or []) if n and n.get("scene_type") not in ["opening", "closing"]]

        for i, scene in enumerate(content_scenes):
            scene_duration = scene.get("duration", 5)
            narration = content_narrations[i] if content_narrations and i < len(content_narrations) else None

            # 나레이션의 실제 오디오 duration을 우선 사용 (버퍼 제외)
            # 자막은 실제 오디오 길이에 맞춰야 함
            if narration:
                # actual_audio_duration: 실제 오디오 길이 (자막 동기화용)
                # duration: 버퍼 포함 길이 (씬 타이밍용)
                actual_audio_duration = narration.get("actual_audio_duration") or narration.get("duration", scene_duration)
                scene_buffered_duration = narration.get("duration", scene_duration)
            else:
                actual_audio_duration = scene_duration
                scene_buffered_duration = scene_duration

            # 자막 타이밍은 실제 오디오 길이 기준
            duration = actual_audio_duration

            # 나레이션 오디오에서 Whisper 타임스탬프 추출 (한 번만)
            whisper_timestamps = []
            if narration and narration.get("path"):
                audio_path = Path(narration["path"])
                narration_text = narration.get("text", "")
                whisper_timestamps = await self._extract_word_timestamps_whisper(audio_path, narration_text)

                # Whisper 성공 시 실제 오디오 길이로 duration 재확인
                if whisper_timestamps:
                    whisper_end = whisper_timestamps[-1].get("endTime", duration)
                    duration = max(duration, whisper_end + 0.1)  # 약간의 여유

            # 새로운 형식: subtitles 배열
            scene_subtitles = scene.get("subtitles", [])

            # 기존 형식 하위 호환: subtitle 단일 객체
            if not scene_subtitles:
                subtitle_config = scene.get("subtitle", {})
                if subtitle_config:
                    scene_subtitles = [subtitle_config]

            # 자막이 없으면 나레이션 텍스트로 기본 자막 생성
            if not scene_subtitles and narration and narration.get("text"):
                scene_subtitles = [{
                    "type": "narration",
                    "text": narration.get("text", ""),
                }]

            # 포인트 자막이 없으면 나레이션의 키워드로 자동 생성
            has_point_subtitle = any(
                sub.get("type") in ["point", "keyword", "emphasis", "question", "number", "fact", "comparison", "reaction"]
                for sub in scene_subtitles
            )

            if not has_point_subtitle:
                # 씬의 keywords 추출 (scene.keywords 우선)
                # 시나리오에서 keywords는 scene 레벨에 있음 (scene.narration.keywords가 아님)
                keywords = scene.get("keywords", [])

                # Debug: 키워드 추출 로깅
                logger.info(f"[Scene {i+1}] Checking for point subtitle keywords: {keywords}")

                if keywords and len(keywords) > 0:
                    # 첫 번째 키워드로 포인트 자막 생성
                    keyword_text = keywords[0] if isinstance(keywords[0], str) else str(keywords[0])
                    scene_subtitles.append({
                        "type": "keyword",
                        "text": keyword_text,
                        "point_type": "keyword",
                        "start_offset": 0.5,  # 나레이션 시작 0.5초 후
                        "duration": min(3.0, duration - 1.0),  # 최대 3초
                        "animation": "pop",
                    })
                    logger.info(f"[Scene {i+1}] Auto-generated point subtitle: {keyword_text}")

            # 중복 방지: 씬당 나레이션 자막 1개, 포인트 자막 1개만
            point_subtitle_added = False
            narration_subtitle_added = False

            for sub in scene_subtitles:
                sub_type = sub.get("type", "narration")
                sub_text = sub.get("text", "")

                if not sub_text:
                    continue

                # 포인트 자막 유형 확인 (type이 "point"인 경우 point_type 사용)
                is_point_subtitle = sub_type in ["point", "keyword", "emphasis", "question", "number", "fact", "comparison", "reaction"]
                point_type = sub.get("point_type", sub_type) if is_point_subtitle else None

                # 나레이션 자막: 씬당 1개만 (문장 분리는 허용)
                if sub_type == "narration":
                    if narration_subtitle_added:
                        continue  # 이미 나레이션 자막이 추가되었으면 스킵
                    narration_subtitle_added = True
                else:
                    # 포인트 자막 (point, keyword, emphasis, reaction 등)은 씬당 1개만
                    if point_subtitle_added:
                        continue  # 이미 포인트 자막이 추가되었으면 스킵
                    point_subtitle_added = True

                # 자막 유형별 기본 스타일 설정 (세로 숏폼에 맞게)
                # point 타입인 경우 point_type으로 스타일 가져오기
                style_type = point_type if sub_type == "point" and point_type else sub_type
                type_styles = self._get_subtitle_type_style(style_type)

                # 자막별 시작 오프셋 및 지속 시간
                start_offset = sub.get("start_offset", 0)
                sub_duration = sub.get("duration", duration - start_offset)

                # 나레이션 자막: 문장 단위로 분리
                # 중요: 시나리오 원본 텍스트 사용 (Whisper STT 오타 방지)
                # TTS 오디오 duration 기반으로 글자 수 비율 분배 (Whisper 문장 분리 의존 제거)
                if sub_type == "narration" and whisper_timestamps:
                    # 시나리오 원본 텍스트 우선 사용
                    # scene.narration이 문자열이면 직접 사용, dict면 .text 사용
                    scene_narration_raw = scene.get("narration", "")
                    if isinstance(scene_narration_raw, str) and scene_narration_raw:
                        original_text = scene_narration_raw
                    elif isinstance(scene_narration_raw, dict):
                        original_text = scene_narration_raw.get("text", "") or sub_text
                    else:
                        original_text = sub_text

                    # 폴백: 원본 텍스트가 없으면 sub_text 사용
                    if not original_text:
                        original_text = sub_text

                    # 원본 텍스트를 문장으로 분리 (마침표, 물음표, 느낌표 기준)
                    import re
                    original_sentences = re.split(r'(?<=[.?!])\s+', original_text.strip())
                    original_sentences = [s.strip() for s in original_sentences if s.strip()]

                    # 문장이 없으면 전체를 하나의 문장으로
                    if not original_sentences:
                        original_sentences = [original_text.strip()]

                    # TTS 오디오 total duration 가져오기
                    # 우선순위: actual_audio_duration > Whisper endTime > duration
                    # Whisper endTime은 마지막 말이 끝난 시점이므로 오디오 끝과 다를 수 있음
                    if actual_audio_duration and actual_audio_duration > 0:
                        audio_total_duration = actual_audio_duration
                    elif whisper_timestamps:
                        audio_total_duration = whisper_timestamps[-1].get("endTime", duration)
                    else:
                        audio_total_duration = duration

                    # 각 문장의 글자 수(공백 제외) 계산
                    sentence_char_counts = [len(s.replace(" ", "")) for s in original_sentences]
                    total_chars = sum(sentence_char_counts)

                    # 글자 수 비율로 각 문장의 시간 분배
                    # 마지막 문장에 0.3초 버퍼 추가하여 마지막 단어 하이라이트가 끊기지 않도록
                    SUBTITLE_END_BUFFER = 0.3
                    sentence_timings = []
                    cumulative_time = 0.0
                    num_sentences = len(sentence_char_counts)
                    for sent_idx, char_count in enumerate(sentence_char_counts):
                        ratio = char_count / total_chars if total_chars > 0 else 1.0 / num_sentences
                        sentence_duration_calc = audio_total_duration * ratio
                        # 마지막 문장에 버퍼 추가
                        if sent_idx == num_sentences - 1:
                            sentence_duration_calc += SUBTITLE_END_BUFFER
                        sentence_timings.append({
                            "start": cumulative_time,
                            "end": cumulative_time + sentence_duration_calc,
                            "duration": sentence_duration_calc
                        })
                        cumulative_time += sentence_duration_calc

                    # 각 문장에 대해 자막 생성
                    for sent_idx, original_sentence in enumerate(original_sentences):
                        timing = sentence_timings[sent_idx]
                        sentence_start = timing["start"]
                        sentence_end = timing["end"]
                        sentence_duration = timing["duration"]

                        # 원본 문장의 단어로 타임스탬프 생성 (균등 분배)
                        original_words = original_sentence.split()
                        relative_words = []
                        if original_words:
                            word_duration = sentence_duration / len(original_words)
                            for w_idx, word in enumerate(original_words):
                                relative_words.append({
                                    "text": word,
                                    "startTime": round(w_idx * word_duration, 3),
                                    "endTime": round((w_idx + 1) * word_duration, 3),
                                })

                        subtitles.append({
                            "scene_number": i + 1,
                            "type": sub_type,
                            "text": original_sentence,  # 시나리오 원본 텍스트 사용!
                            "words": relative_words,
                            "start_time": current_time + sentence_start,
                            "end_time": current_time + sentence_end,
                            "duration": sentence_duration,
                            "start_offset": sentence_start,
                            "style": {
                                "preset": sub.get("style_preset", type_styles.get("preset", "bold")),
                                "animation": sub.get("animation", type_styles.get("animation", "none")),
                                "position": type_styles.get("position", "bottom"),
                                "emphasis_words": sub.get("emphasis_words", []),
                                "font_size": type_styles.get("font_size", 42),  # 나레이션 폰트 크기 (20% 축소)
                                "color": sub.get("color", type_styles.get("color", "#FFFFFF")),
                                "outline_color": sub.get("outline_color", global_style.get("outline_color", "#000000")),
                                "outline_width": sub.get("outline_width", global_style.get("outline_width", 4)),
                                "highlight_color": sub.get("highlight_color", subtitle_design.get("highlight_color", "#FFD700")),
                                "background_color": type_styles.get("background_color"),
                                "yPercent": type_styles.get("yPercent", 65),  # 나레이션 위치 (화면 중앙-하단 중간 65%)
                            }
                        })
                else:
                    # 비-나레이션 자막 (포인트 자막 등)
                    words = []
                    if sub_type in ["narration", "question"]:
                        # 폴백: 추정 타임스탬프
                        words = self._generate_word_timestamps_fallback(sub_text, sub_duration)

                    # 포인트 자막 애니메이션 기본값 (유형별)
                    default_animation = type_styles.get("animation", "pop")
                    if point_type == "emphasis":
                        default_animation = "glow"
                    elif point_type == "question":
                        default_animation = "bounce"
                    elif point_type == "number":
                        default_animation = "scale_up"
                    elif point_type == "fact":
                        default_animation = "fade_pop"

                    # 포인트 자막 유형별 색상 매핑
                    point_colors = {
                        "keyword": "#FFD700",      # 골드
                        "emphasis": "#FF6B6B",     # 코랄 레드
                        "question": "#00FFFF",     # 시안
                        "number": "#00FF88",       # 민트 그린
                        "fact": "#FF88FF",         # 핑크
                        "comparison": "#88CCFF",   # 스카이블루
                    }
                    point_color = point_colors.get(point_type, "#FFD700")

                    subtitles.append({
                        "scene_number": i + 1,
                        "type": sub_type,
                        "point_type": point_type,  # 포인트 자막 유형 추가
                        "text": sub_text,
                        "words": words,
                        "start_time": current_time + start_offset,
                        "end_time": current_time + start_offset + sub_duration,
                        "duration": sub_duration,
                        "animation": sub.get("animation", default_animation),  # 애니메이션 필드 추가
                        "style": {
                            "preset": sub.get("style_preset", type_styles.get("preset", "bold")),
                            "animation": sub.get("animation", default_animation),
                            "position": sub.get("position", type_styles.get("position", "center")),
                            "emphasis_words": sub.get("emphasis_words", []),
                            "font_size": type_styles.get("font_size", 80),  # 포인트 자막 크게
                            "color": sub.get("color", type_styles.get("color", "#FFFFFF")),
                            "outline_color": sub.get("outline_color", global_style.get("outline_color", "#000000")),
                            "outline_width": sub.get("outline_width", type_styles.get("outline_width", 6)),
                            "highlight_color": sub.get("highlight_color", point_color),
                            "background_color": None,  # 포인트 자막은 배경 없음
                            "glowColor": sub.get("glow_color", point_color),  # 포인트 타입별 글로우 색상
                            "glowIntensity": sub.get("glow_intensity", 1.5),  # 글로우 강도
                            "pointType": point_type,  # export.py에서 사용
                            "yPercent": 40,  # 포인트 자막 위치 (화면 상단-중앙 40%, 화면 밖 안 나가도록)
                        }
                    })

            # 타임라인 진행은 버퍼 포함 duration 사용 (비디오/오디오와 동기화)
            current_time += scene_buffered_duration

        return subtitles

    def _get_subtitle_type_style(self, sub_type: str, topic_category: str = "general") -> dict:
        """
        자막 유형별 기본 스타일 반환 (분석 인사이트 기반).

        세로 숏폼 (9:16, 1080x1920) 최적화:
        - 나레이션 자막: 화면 최하단, 반투명 배경, 48px
        - 키워드 자막: 나레이션 위, 색상 박스 배경, 72px
        - 주제별 색상 팔레트 적용
        """
        # 주제별 색상 팔레트 (분석 결과 기반)
        category_colors = {
            "기술": "#8B5CF6",  # 보라색
            "과학": "#8B5CF6",
            "자연": "#22C55E",  # 녹색
            "동물": "#22C55E",
            "의학": "#3B82F6",  # 파랑
            "건강": "#3B82F6",
            "역사": "#F59E0B",  # 주황
            "문화": "#F59E0B",
            "환경": "#14B8A6",  # 청록
            "에너지": "#14B8A6",
            "일반": "#6366F1",  # 인디고
        }
        keyword_bg = category_colors.get(topic_category, "#6366F1")

        # 세로형 숏폼(1080x1920) 폰트 크기 - 레퍼런스 기준
        # Canvas 렌더링: 나레이션 52px, 포인트 72-88px
        type_styles = {
            "keyword": {
                "preset": "impact",
                "position": "center",  # 화면 중앙
                "animation": "pop",
                "font_size": 80,  # 포인트 자막 크게
                "color": "#FFFFFF",
                "background_color": None,
                "outline_width": 6,
                "outline_color": "#000000",
            },
            "narration": {
                "preset": "bold",
                "position": "bottom",
                "animation": "word-highlight",
                "font_size": 42,  # 나레이션 크기 (20% 축소: 52 -> 42)
                "color": "#FFFFFF",
                "background_color": "rgba(0, 0, 0, 0.7)",
                "outline_width": 3,
                "yPercent": 65,  # 화면 중앙-하단 중간 (65% 위치)
            },
            "question": {
                "preset": "bold",
                "position": "center",
                "animation": "bounce",
                "font_size": 72,
                "color": "#FFFFFF",
                "background_color": None,
                "outline_width": 6,
                "outline_color": "#000000",
            },
            "reaction": {
                "preset": "impact",
                "position": "center",
                "animation": "shake",
                "font_size": 80,
                "color": "#FFFFFF",
                "background_color": None,
                "outline_width": 6,
                "outline_color": "#000000",
            },
            "emphasis": {
                "preset": "impact",
                "position": "center",
                "animation": "glow",
                "font_size": 88,  # 강조 자막 가장 크게
                "color": "#FFFFFF",
                "background_color": None,
                "outline_width": 6,
                "outline_color": "#000000",
            },
            "number": {
                "preset": "impact",
                "position": "center",
                "animation": "scale_up",
                "font_size": 80,
                "color": "#FFFFFF",
                "background_color": None,
                "outline_width": 6,
                "outline_color": "#000000",
            },
            "fact": {
                "preset": "impact",
                "position": "center",
                "animation": "fade_pop",
                "font_size": 76,
                "color": "#FFFFFF",
                "background_color": None,
                "outline_width": 6,
                "outline_color": "#000000",
            },
            "comparison": {
                "preset": "impact",
                "position": "center",
                "animation": "pop",
                "font_size": 76,
                "color": "#FFFFFF",
                "background_color": None,
                "outline_width": 6,
                "outline_color": "#000000",
            },
        }
        return type_styles.get(sub_type, type_styles["narration"])

    def _parse_font_size(self, size: str) -> int:
        """폰트 크기 문자열을 픽셀 값으로 변환."""
        size_map = {
            "small": 36,
            "medium": 48,
            "large": 60,
            "xlarge": 72,
            "xxlarge": 96,
        }
        if isinstance(size, int):
            return size
        return size_map.get(size, 48)

    def _build_timeline_data(self, plan: dict, resources: dict) -> dict:
        """
        Build comprehensive timeline data for frontend.

        Includes all clips with effects, transitions, and styling.

        타임라인 구조:
        - video 트랙: 이미지/비디오 클립 (맨 뒤)
        - audio 트랙: 나레이션 오디오
        - subtitle-narration 트랙: 나레이션 자막 (하단)
        - subtitle-point 트랙: 키워드/포인트 자막 (중앙, 효과 적용)

        레이어 순서 (위에서 아래로): subtitle-point > subtitle-narration > audio > video
        """
        metadata = plan.get("metadata", {})
        scenes = plan.get("scenes", [])
        visuals = resources.get("visuals", [])
        narrations = resources.get("narrations", [])
        subtitles = resources.get("subtitles", [])
        subtitle_design = plan.get("subtitle_design", {})

        timeline_clips = []
        current_time = 0

        # 이전 비주얼 클립 추적 (빈 공간 방지용)
        last_visual_clip = None

        # 오프닝/클로징 씬 찾기 (AI Director가 생성한 것)
        opening_scene = next((s for s in scenes if s.get("scene_type") == "opening"), None)
        closing_scene = next((s for s in scenes if s.get("scene_type") == "closing"), None)
        content_scenes = [s for s in scenes if s.get("scene_type") not in ["opening", "closing"]]

        # 오프닝 클립 추가 (AI Director가 생성한 설정 사용)
        opening_duration = opening_scene.get("duration", 3.0) if opening_scene else 3.0

        # 오프닝 비주얼 찾기 (scene_type이 opening인 것 또는 첫 번째 유효한 비주얼)
        opening_visual = next((v for v in visuals if v.get("scene_type") == "opening"), None)
        if not opening_visual:
            opening_visual = next((v for v in visuals if v and v.get("url")), None)

        if opening_visual and opening_visual.get("url"):
            # AI Director가 생성한 opening_config 활용
            opening_config = opening_scene.get("opening_config", {}) if opening_scene else {}
            opening_effects = opening_scene.get("effects", {}) if opening_scene else {}

            opening_clip = {
                "type": opening_visual.get("type", "image"),
                "track": "video",
                "startTime": 0,
                "duration": opening_duration,
                "src": opening_visual.get("url"),
                "name": "Opening",
                "scene": 0,  # 오프닝은 scene 0
                "scene_type": "opening",
                "effects": {
                    "transition_in": opening_effects.get("transition_in", "fade"),
                    "transition_out": opening_effects.get("transition_out", "dissolve"),
                    "ken_burns": opening_effects.get("ken_burns", {"enabled": True, "direction": "zoom_in", "intensity": 1.15}),
                },
                "visual_style": "opening",
                "isOpening": True,
                # AI Director가 생성한 오프닝 설정
                "opening_config": {
                    "logo_src": opening_config.get("logo_src", "/api/static/doopedia_logo.png"),
                    "main_keyword": opening_config.get("main_keyword", metadata.get("topic", "")),
                    "subtitle": opening_config.get("subtitle", ""),
                    "effects": opening_config.get("effects", {
                        "grayscale_to_color": True,
                        "ken_burns_zoom_in": True,
                        "blur_fade_in": True,
                    }),
                },
            }
            timeline_clips.append(opening_clip)
            last_visual_clip = opening_clip
            logger.info(f"Opening clip created with visual: {opening_visual.get('url', 'N/A')[:80]}")
            logger.info(f"Opening config: keyword={opening_config.get('main_keyword', 'N/A')}")
        else:
            # 유효한 비주얼이 없어도 오프닝 시간은 확보 (OpeningScene이 검은 배경으로 렌더링)
            logger.warning("No valid visual found for opening clip - using black background")

        # 오프닝 후 콘텐츠 시작 시간
        current_time = opening_duration

        # 자막을 씬 번호별로 그룹화 (새 형식에서는 씬당 여러 자막 가능)
        subtitles_by_scene = {}
        for sub in subtitles:
            scene_num = sub.get("scene_number", 1)
            if scene_num not in subtitles_by_scene:
                subtitles_by_scene[scene_num] = []
            subtitles_by_scene[scene_num].append(sub)

        # 콘텐츠 씬만 처리 (오프닝/클로징 제외)
        # visuals와 narrations는 오프닝/콘텐츠/클로징 순서로 정렬되어 있음
        content_visual_start_idx = 1 if opening_scene else 0  # 오프닝이 있으면 1부터 시작
        content_narration_start_idx = 1 if opening_scene else 0

        for content_idx, scene in enumerate(content_scenes):
            # TTS duration 우선 사용 (actual_duration은 execute_plan에서 설정)
            scene_duration = scene.get("actual_duration") or scene.get("duration", 5)
            effects = scene.get("effects", {})
            scene_number = content_idx + 1  # 콘텐츠 씬 번호 (1부터 시작)

            # visuals/narrations에서 해당 인덱스 계산
            visual_idx = content_visual_start_idx + content_idx
            narration_idx = content_narration_start_idx + content_idx

            # Get narration to determine actual scene duration (TTS duration takes priority)
            # duration: 버퍼 포함 (씬 타이밍용)
            # actual_audio_duration: 실제 오디오 길이 (자막 동기화용, 버퍼 미포함)
            narration = narrations[narration_idx] if narration_idx < len(narrations) else None
            actual_duration = scene_duration  # 버퍼 포함 duration (비디오/오디오 클립용)
            actual_audio_duration = scene_duration  # 실제 오디오 길이 (자막용)
            if narration and narration.get("duration"):
                actual_duration = narration["duration"]  # 이미 0.5초 버퍼 포함됨
                actual_audio_duration = narration.get("actual_audio_duration") or actual_duration

            # Visual clip (image or video) - must match narration duration exactly
            visual = visuals[visual_idx] if visual_idx < len(visuals) else None
            if visual and visual.get("url"):
                visual_type = visual.get("type", "image")
                clip_data = {
                    "type": visual_type,
                    "track": "video",
                    "startTime": current_time,
                    "duration": actual_duration,  # Match narration duration
                    "src": visual.get("url"),
                    "name": f"Scene {scene_number}",
                    "scene": scene_number,  # Add scene number for media library
                    "effects": {
                        "transition_in": effects.get("transition_in", "fade"),
                        "transition_out": effects.get("transition_out", "fade"),
                        "ken_burns": effects.get("ken_burns", {"enabled": True, "direction": "zoom_in", "intensity": 1.1}),
                        "overlay": effects.get("overlay"),
                    },
                    "visual_style": visual.get("visual_style", ""),
                }
                timeline_clips.append(clip_data)
                last_visual_clip = clip_data
            else:
                # 비주얼이 없는 경우: 이전 비주얼의 duration을 연장하여 빈 공간 방지
                if last_visual_clip:
                    # 이전 클립의 duration 연장
                    last_visual_clip["duration"] += actual_duration
                    logger.warning(f"Scene {scene_number} has no visual, extending previous clip duration to {last_visual_clip['duration']}")
                else:
                    # 첫 씬에 비주얼이 없는 경우 placeholder 클립 추가 (검은 화면보다 낫다)
                    logger.warning(f"Scene {scene_number} has no visual and no previous clip to extend")

            # Audio clip (narration) - this sets the actual duration
            if narration and narration.get("url"):
                audio_config = scene.get("audio", {})
                timeline_clips.append({
                    "type": "audio",
                    "track": "audio",
                    "startTime": current_time,
                    "duration": actual_duration,  # Use same duration as visual
                    "src": narration.get("url"),
                    "name": f"Narration {scene_number}",
                    "scene": scene_number,  # Add scene number for media library
                    "volume": audio_config.get("narration_volume", 1.0),
                    "fadeIn": 0.1,
                    "fadeOut": 0.1,
                    "provider": narration.get("provider", "openai"),
                    "style": narration.get("style", "casual"),
                })

            # Subtitle clips - 레이어 분리 (narration vs point)
            # narration 자막: subtitle-narration 트랙 (하단)
            # keyword/emphasis 자막: subtitle-point 트랙 (중앙)
            #
            # 중요: _build_subtitles에서 이미 start_time/end_time/duration이 절대 시간으로 계산됨
            # 여기서는 해당 값을 그대로 사용 (이중 계산 방지)
            scene_subtitles = subtitles_by_scene.get(scene_number, [])
            global_style = subtitle_design.get("global_style", {})

            for sub_idx, subtitle in enumerate(scene_subtitles):
                if not subtitle.get("text"):
                    continue

                sub_type = subtitle.get("type", "narration")
                sub_style = subtitle.get("style", {})

                # 레이어 분리: narration vs point (keyword, emphasis, reaction)
                if sub_type == "narration":
                    track_name = "subtitle-narration"
                else:
                    track_name = "subtitle-point"

                # 자막 시작 시간: _build_subtitles에서 이미 계산된 절대 시간 사용
                # start_time이 있으면 그대로 사용, 없으면 current_time 기준으로 계산
                if subtitle.get("start_time") is not None:
                    # _build_subtitles에서 계산된 절대 시간 사용 (싱크 정확도 향상)
                    sub_start = subtitle.get("start_time")
                    sub_duration = subtitle.get("duration", actual_audio_duration)
                elif sub_type == "narration":
                    sub_start = current_time
                    sub_duration = actual_audio_duration
                else:
                    # 포인트 자막: start_offset이 있으면 적용
                    start_offset = subtitle.get("start_offset", 0)
                    sub_start = current_time + start_offset
                    sub_duration = subtitle.get("duration", min(3.0, actual_audio_duration - start_offset))

                # 첫 번째 씬의 포인트 자막이 오프닝 기간과 겹치지 않도록 스킵
                if sub_type != "narration" and scene_number == 1 and sub_start < opening_duration:
                    logger.info(f"Skipping first scene point subtitle (overlaps with opening): {subtitle.get('text')}")
                    continue

                # 포인트 자막 유형 매핑 (subtitle.type 또는 subtitle.point_type에서 가져옴)
                point_type = subtitle.get("point_type", sub_type)
                # sub_type이 keyword, emphasis, question, number, fact, comparison이면 그대로 사용
                if sub_type in ["keyword", "emphasis", "question", "number", "fact", "comparison"]:
                    point_type = sub_type
                elif sub_type == "point":
                    # type이 point인 경우 point_type 필드 사용
                    point_type = subtitle.get("point_type", "keyword")

                # 애니메이션 기본값 설정 (포인트 자막 유형에 따라)
                default_animation = "pop"
                if point_type == "emphasis":
                    default_animation = "glow"
                elif point_type == "question":
                    default_animation = "bounce"
                elif point_type == "number":
                    default_animation = "scale_up"
                elif point_type == "fact":
                    default_animation = "fade_pop"

                # 포인트 자막 스타일 개선 (2025 숏폼 트렌드: 미니멀 + 임팩트)
                if track_name == "subtitle-point":
                    # 폰트 크기 (글자수에 따라 동적 조정) - 더 크고 bold하게
                    text_len = len(subtitle.get("text", ""))
                    if text_len <= 4:
                        point_font_size = 100  # 짧은 텍스트: 매우 크게
                    elif text_len <= 8:
                        point_font_size = 84   # 중간 텍스트: 크게
                    elif text_len <= 12:
                        point_font_size = 68   # 긴 텍스트: 중간
                    else:
                        point_font_size = 56   # 아주 긴 텍스트

                    # 트렌디한 포인트 자막 색상 팔레트 (2025 숏폼 트렌드)
                    # 흰색 텍스트 + 컬러 그림자/글로우 조합
                    point_styles = {
                        "keyword": {
                            "color": "#FFFFFF",
                            "glowColor": "#FF6B35",      # 오렌지 글로우
                            "shadowColor": "rgba(255, 107, 53, 0.6)",
                        },
                        "emphasis": {
                            "color": "#FFFFFF",
                            "glowColor": "#FF3366",      # 핫핑크 글로우
                            "shadowColor": "rgba(255, 51, 102, 0.6)",
                        },
                        "question": {
                            "color": "#FFFFFF",
                            "glowColor": "#00D4FF",      # 시안 글로우
                            "shadowColor": "rgba(0, 212, 255, 0.6)",
                        },
                        "number": {
                            "color": "#FFFFFF",
                            "glowColor": "#7B68EE",      # 미디엄 슬레이트 블루
                            "shadowColor": "rgba(123, 104, 238, 0.6)",
                        },
                        "fact": {
                            "color": "#FFFFFF",
                            "glowColor": "#00E676",      # 네온 그린
                            "shadowColor": "rgba(0, 230, 118, 0.6)",
                        },
                        "comparison": {
                            "color": "#FFFFFF",
                            "glowColor": "#FFD93D",      # 골드 옐로우
                            "shadowColor": "rgba(255, 217, 61, 0.6)",
                        },
                    }
                    point_style = point_styles.get(point_type, point_styles["keyword"])

                    timeline_clips.append({
                        "type": "subtitle",
                        "subtype": sub_type,
                        "track": track_name,
                        "startTime": sub_start,
                        "duration": sub_duration,
                        "text": subtitle.get("text"),
                        "words": subtitle.get("words", []),
                        "style": {
                            "preset": "trendy",
                            "animation": subtitle.get("animation", sub_style.get("animation", default_animation)),
                            "position": "center",
                            "fontFamily": "Pretendard, Noto Sans KR, -apple-system, sans-serif",
                            "fontSize": sub_style.get("font_size", point_font_size),
                            "fontWeight": 900,
                            "color": point_style["color"],
                            "backgroundColor": "transparent",
                            "outlineColor": "rgba(0, 0, 0, 0.8)",
                            "outlineWidth": 4,  # 얇은 외곽선
                            "highlightColor": point_style["glowColor"],
                            "glowColor": point_style["glowColor"],
                            "glowIntensity": 2.0,  # 강한 글로우
                            "shadowColor": point_style["shadowColor"],
                            "shadowBlur": 20,
                            "emphasisWords": sub_style.get("emphasis_words", []),
                            "pointType": point_type,
                            "yPercent": sub_style.get("yPercent", 40),  # 포인트 자막 위치 (화면 상단-중앙 40%, sub_style 우선)
                        }
                    })
                else:
                    # 나레이션 자막
                    timeline_clips.append({
                        "type": "subtitle",
                        "subtype": sub_type,
                        "track": track_name,
                        "startTime": sub_start,
                        "duration": sub_duration,
                        "text": subtitle.get("text"),
                        "words": subtitle.get("words", []),
                        "style": {
                            "preset": sub_style.get("preset", "bold"),
                            "animation": subtitle.get("animation", sub_style.get("animation", "word-highlight")),
                            "position": "bottom",
                            "fontFamily": "Pretendard, Noto Sans KR, -apple-system, sans-serif",
                            "fontSize": sub_style.get("font_size", 42),  # 나레이션 폰트 크기 (20% 축소)
                            "fontWeight": 600,
                            "color": sub_style.get("color", "#FFFFFF"),
                            "backgroundColor": sub_style.get("background_color", "rgba(0, 0, 0, 0.75)"),
                            "outlineColor": sub_style.get("outline_color", "#000000"),
                            "outlineWidth": sub_style.get("outline_width", 3),
                            "highlightColor": sub_style.get("highlight_color", "#FFD700"),
                            "emphasisWords": sub_style.get("emphasis_words", []),
                            "pointType": None,
                            "yPercent": sub_style.get("yPercent", 65),  # 화면 중앙-하단 중간 65% 위치
                        }
                    })

            current_time += actual_duration  # Use actual duration for timeline progression

        # ========== 자막 중복 제거 ==========
        # 같은 트랙에서 시간이 겹치는 자막이 있으면, 더 짧은(문장 분리된) 자막을 우선
        subtitle_clips = [c for c in timeline_clips if c.get("type") == "subtitle"]
        other_clips = [c for c in timeline_clips if c.get("type") != "subtitle"]

        # 트랙별로 자막 그룹화
        from collections import defaultdict
        subtitles_by_track = defaultdict(list)
        for sub in subtitle_clips:
            subtitles_by_track[sub.get("track", "subtitle")].append(sub)

        # 각 트랙에서 겹치는 자막 제거
        deduplicated_subtitles = []
        for track_name, track_subtitles in subtitles_by_track.items():
            # startTime으로 정렬
            track_subtitles.sort(key=lambda x: (x.get("startTime", 0), x.get("duration", 0)))

            kept_subtitles = []
            for sub in track_subtitles:
                sub_start = sub.get("startTime", 0)
                sub_end = sub_start + sub.get("duration", 0)

                # 이미 추가된 자막과 겹치는지 확인
                is_overlapping = False
                overlapping_idx = -1
                for idx, kept in enumerate(kept_subtitles):
                    kept_start = kept.get("startTime", 0)
                    kept_end = kept_start + kept.get("duration", 0)

                    # 시간 겹침 체크 (0.1초 이상 겹침)
                    overlap = min(sub_end, kept_end) - max(sub_start, kept_start)
                    if overlap > 0.1:
                        is_overlapping = True
                        overlapping_idx = idx
                        break

                if is_overlapping:
                    # 겹치는 경우: 더 짧은 duration의 자막을 우선 (문장 분리된 자막)
                    existing = kept_subtitles[overlapping_idx]
                    if sub.get("duration", 0) < existing.get("duration", 0):
                        # 현재 자막이 더 짧으면 교체
                        kept_subtitles[overlapping_idx] = sub
                        logger.info(f"Replaced overlapping subtitle: '{existing.get('text', '')[:30]}...' with shorter '{sub.get('text', '')[:30]}...'")
                    else:
                        logger.info(f"Skipped overlapping subtitle: '{sub.get('text', '')[:30]}...' (kept shorter)")
                else:
                    kept_subtitles.append(sub)

            deduplicated_subtitles.extend(kept_subtitles)

        # 클립 리스트 재구성
        timeline_clips = other_clips + deduplicated_subtitles

        # ========== 클로징 클립 추가 (AI Director가 생성한 설정 사용) ==========
        if closing_scene:
            closing_duration = closing_scene.get("duration", 3.0)
            closing_config = closing_scene.get("closing_config", {})
            closing_effects = closing_scene.get("effects", {})

            # 클로징 비주얼 찾기 (scene_type이 closing인 것 또는 마지막 유효한 비주얼)
            closing_visual = next((v for v in visuals if v.get("scene_type") == "closing"), None)
            if not closing_visual and visuals:
                # 마지막 유효한 비주얼 사용
                for v in reversed(visuals):
                    if v and v.get("url") and v.get("scene_type") != "opening":
                        closing_visual = v
                        break

            if closing_visual and closing_visual.get("url"):
                closing_clip = {
                    "type": closing_visual.get("type", "image"),
                    "track": "video",
                    "startTime": current_time,
                    "duration": closing_duration,
                    "src": closing_visual.get("url"),
                    "name": "Closing",
                    "scene": len(scenes),  # 마지막 씬 번호
                    "scene_type": "closing",
                    "effects": {
                        "transition_in": closing_effects.get("transition_in", "fade"),
                        "transition_out": closing_effects.get("transition_out", "fade"),
                        "ken_burns": closing_effects.get("ken_burns", {"enabled": False}),
                    },
                    "visual_style": "closing",
                    "isClosing": True,
                    # AI Director가 생성한 클로징 설정
                    "closing_config": {
                        "logo_src": closing_config.get("logo_src", "/api/static/doopedia_logo.png"),
                        "cta_text": closing_config.get("cta_text", "다음 영상을 기대해주세요"),
                        "channel_name": closing_config.get("channel_name", metadata.get("title", "")),
                        "effects": closing_config.get("effects", {
                            "dark_overlay": True,
                            "logo_fade_in": True,
                        }),
                    },
                }
                timeline_clips.append(closing_clip)
                current_time += closing_duration
                logger.info(f"Closing clip created with visual: {closing_visual.get('url', 'N/A')[:80]}")
                logger.info(f"Closing config: cta={closing_config.get('cta_text', 'N/A')}")
            else:
                logger.warning("No valid visual found for closing clip")

        # ========== 갭 방지: 비디오 트랙 클립 정리 ==========
        # 비디오 클립만 추출하여 갭 검사 및 수정
        video_clips = [c for c in timeline_clips if c.get("track") == "video"]
        other_clips = [c for c in timeline_clips if c.get("track") != "video"]

        if video_clips:
            # 시작 시간으로 정렬
            video_clips.sort(key=lambda x: x.get("startTime", 0))

            # 갭 검사 및 수정
            fixed_video_clips = []
            for i, clip in enumerate(video_clips):
                if i == 0:
                    # 첫 클립이 0초에서 시작하지 않으면 시작 시간을 0으로 조정
                    if clip.get("startTime", 0) > 0:
                        logger.warning(f"First video clip starts at {clip['startTime']}, adjusting to 0")
                        clip["startTime"] = 0
                    fixed_video_clips.append(clip)
                else:
                    prev_clip = fixed_video_clips[-1]
                    prev_end = prev_clip.get("startTime", 0) + prev_clip.get("duration", 0)
                    current_start = clip.get("startTime", 0)

                    if current_start > prev_end + 0.01:  # 0.01초 이상 갭이 있으면
                        gap_size = current_start - prev_end
                        logger.warning(f"Gap detected between clips: {gap_size:.2f}s at {prev_end:.2f}s")

                        # 이전 클립의 duration 연장으로 갭 채우기
                        prev_clip["duration"] += gap_size
                        logger.info(f"Extended previous clip duration to {prev_clip['duration']:.2f}s to fill gap")

                    # 현재 클립 시작 시간을 이전 클립 끝과 맞추기
                    new_prev_end = fixed_video_clips[-1].get("startTime", 0) + fixed_video_clips[-1].get("duration", 0)
                    if abs(clip.get("startTime", 0) - new_prev_end) > 0.01:
                        clip["startTime"] = new_prev_end

                    fixed_video_clips.append(clip)

            # 마지막 클립이 total_duration까지 채우는지 확인
            if fixed_video_clips:
                last_clip = fixed_video_clips[-1]
                last_end = last_clip.get("startTime", 0) + last_clip.get("duration", 0)
                if last_end < current_time - 0.01:
                    gap_size = current_time - last_end
                    logger.warning(f"Gap at end: {gap_size:.2f}s, extending last clip")
                    last_clip["duration"] += gap_size

            # 수정된 클립으로 교체
            timeline_clips = fixed_video_clips + other_clips

        # ========== BGM 트랙 추가 ==========
        # BGM은 영상 전체에 걸쳐 재생되는 배경음악
        bgm_info = resources.get("bgm")
        if bgm_info and bgm_info.get("url"):
            bgm_clip = {
                "type": "audio",
                "subtype": "bgm",
                "track": "bgm",
                "startTime": 0,
                "duration": current_time,  # 전체 영상 길이
                "src": bgm_info.get("url"),
                "name": "Background Music",
                "volume": 0.08,  # BGM 볼륨 (나레이션보다 훨씬 작게: 8%)
                "fadeIn": 1.0,  # 1초 페이드인
                "fadeOut": 2.0,  # 2초 페이드아웃
                "loop": True,  # 필요시 루프
                "bgmInfo": {
                    "title": bgm_info.get("title", ""),
                    "duration": bgm_info.get("duration", 0),
                    "path": bgm_info.get("path", ""),
                },
            }
            timeline_clips.append(bgm_clip)

        # 트랙 목록 (레이어 순서: 아래에서 위로)
        # video < bgm < audio < subtitle-narration < subtitle-point
        tracks = ["video", "bgm", "audio", "subtitle-narration", "subtitle-point"]

        return {
            "total_duration": current_time,
            "clips": timeline_clips,
            "tracks": tracks,
            "metadata": {
                "title": metadata.get("title", ""),
                "aspect_ratio": metadata.get("aspect_ratio", "9:16"),
                "hashtags": plan.get("hashtags", []),
            },
            "audio_design": plan.get("audio_design", {}),
            "visual_consistency": plan.get("visual_consistency", {}),
            "bgm": bgm_info,  # BGM 정보 추가
        }

    async def execute_plan_streaming(
        self,
        plan: dict,
        generate_narration: bool = True,
        voice: str = "nova",
    ) -> AsyncGenerator[dict, None]:
        """
        Execute the plan with streaming progress updates.

        생성 순서 (Audio-first 방식):
        1. 나레이션(TTS) 생성 - 오디오 duration이 기준이 됨
        2. 자막 생성 (Whisper 타임스탬프) - 오디오 기반 정확한 동기화
        3. 이미지/비디오 생성 - 오디오 duration에 맞춰 배치
        4. 최종 렌더링

        이 순서는 TTS duration을 pivot으로 사용하여 모든 요소가
        빈 공간 없이 정확하게 배치되도록 합니다.
        """
        job_id = await self._create_job(plan)
        job = self.jobs[job_id]

        try:
            job["status"] = "processing"

            metadata = plan.get("metadata", {})
            scenes = plan.get("scenes", [])
            aspect_ratio = metadata.get("aspect_ratio", "9:16")

            # 시나리오 정보가 있으면 scenario 폴더에 저장
            scenario = plan.get("scenario")
            if scenario:
                scenario_dir = self.output_dir / "scenario"
                scenario_dir.mkdir(parents=True, exist_ok=True)

                # 시나리오 저장
                scenario_file = scenario_dir / "scenario.json"
                with open(scenario_file, "w", encoding="utf-8") as f:
                    json.dump(scenario, f, ensure_ascii=False, indent=2)

                logger.info(f"[Job {job_id}] Scenario saved to: {scenario_file}")

            yield {
                "type": "start",
                "job_id": job_id,
                "total_scenes": len(scenes),
                "plan_title": metadata.get("title", ""),
            }

            # ========== STEP 1: 나레이션(TTS) 먼저 생성 (Audio-first) ==========
            # TTS duration이 모든 타이밍의 기준이 됨
            if generate_narration:
                yield {
                    "type": "progress",
                    "step": "narration",
                    "scene": 0,
                    "total": len(scenes),
                    "message": "나레이션 생성 시작 (Audio-first 방식)..."
                }

                for i, scene in enumerate(scenes):
                    job["current_step"] = f"generating_narration_scene_{i + 1}"
                    yield {
                        "type": "progress",
                        "step": "narration",
                        "scene": i + 1,
                        "total": len(scenes),
                        "message": f"씬 {i + 1} 나레이션 생성 중..."
                    }

                    narration = await self.generate_scene_narration(scene, job_id, i, voice)
                    job["resources"]["narrations"].append(narration)

                    # TTS duration으로 씬 duration 업데이트 (pivot)
                    if narration.get("duration"):
                        scenes[i]["actual_duration"] = narration["duration"]
                        logger.info(f"[Job {job_id}] Scene {i+1} TTS duration: {narration['duration']:.2f}s")

                    yield {
                        "type": "narration_complete",
                        "scene": i + 1,
                        "narration": narration
                    }

            # ========== STEP 2: 자막 생성 (Whisper 타임스탬프) ==========
            # TTS 오디오 기반으로 정확한 단어별 타임스탬프 추출
            yield {
                "type": "progress",
                "step": "timestamps",
                "message": "Whisper로 단어별 타임스탬프 추출 중..."
            }
            # Opening scene 찾아서 duration 가져오기 (자막은 Opening 이후에 시작해야 함)
            opening_scene = next((s for s in scenes if s.get("scene_type") == "opening"), None)
            opening_duration = opening_scene.get("duration", 3.0) if opening_scene else 3.0
            subtitles = await self._build_subtitles(
                scenes,
                plan.get("subtitle_design", {}),
                job["resources"]["narrations"],
                opening_duration=opening_duration  # Opening 이후부터 자막 시작
            )
            job["resources"]["subtitles"] = subtitles

            # ========== STEP 3: 이미지/비디오 병렬 생성 (성능 최적화) ==========
            # 이미지 생성은 빠르므로 병렬로 처리, 비디오는 순차 처리 (API 제한)
            max_videos = 2
            video_count = 0

            yield {
                "type": "progress",
                "step": "visual",
                "scene": 0,
                "total": len(scenes),
                "message": "이미지/비디오 생성 시작..."
            }

            # 씬을 이미지와 비디오로 분류
            image_scenes = []
            video_scenes = []
            for i, scene in enumerate(scenes):
                visual_type = scene.get("visual", {}).get("type", "image")
                if visual_type == "video" and video_count < max_videos:
                    video_scenes.append((i, scene))
                    video_count += 1
                else:
                    image_scenes.append((i, scene))

            # 이미지 병렬 생성 (최대 4개씩 배치, asyncio.gather 사용)
            visuals_dict = {}
            batch_size = 4

            for batch_start in range(0, len(image_scenes), batch_size):
                batch = image_scenes[batch_start:batch_start + batch_size]

                # 배치 내 모든 이미지 생성 태스크를 동시에 실행
                async def generate_image(idx: int, scn: dict):
                    return idx, await self.generate_scene_visual(
                        scene=scn,
                        aspect_ratio=aspect_ratio,
                        job_id=job_id,
                        scene_index=idx,
                        video_count=0,
                        max_videos=0,
                    )

                # 병렬 실행
                results = await asyncio.gather(*[
                    generate_image(i, scene) for i, scene in batch
                ])

                # 결과 처리 및 진행 상황 보고
                for i, visual in results:
                    if scenes[i].get("actual_duration"):
                        visual["duration"] = scenes[i]["actual_duration"]
                    visuals_dict[i] = visual

                    yield {
                        "type": "visual_complete",
                        "scene": i + 1,
                        "visual": visual
                    }

            # 비디오 순차 생성 (API 제한)
            for i, scene in video_scenes:
                job["current_step"] = f"generating_video_scene_{i + 1}"
                yield {
                    "type": "progress",
                    "step": "visual",
                    "scene": i + 1,
                    "total": len(scenes),
                    "message": f"씬 {i + 1} 비디오 생성 중..."
                }

                visual = await self.generate_scene_visual(
                    scene=scene,
                    aspect_ratio=aspect_ratio,
                    job_id=job_id,
                    scene_index=i,
                    video_count=1,  # 비디오 모드
                    max_videos=max_videos,
                )

                if scenes[i].get("actual_duration"):
                    visual["duration"] = scenes[i]["actual_duration"]
                visuals_dict[i] = visual

                yield {
                    "type": "visual_complete",
                    "scene": i + 1,
                    "visual": visual
                }

            # 순서대로 정렬하여 resources에 추가 (모든 씬에 대해 비주얼 보장)
            for i in range(len(scenes)):
                if i in visuals_dict:
                    job["resources"]["visuals"].append(visuals_dict[i])
                else:
                    # 비주얼 생성 실패한 씬의 경우 placeholder 추가 (빈 공간 방지)
                    logger.warning(f"[Job {job_id}] Scene {i+1} visual missing, using placeholder")
                    job["resources"]["visuals"].append({
                        "type": "image",
                        "url": None,
                        "error": "Visual generation failed",
                        "duration": scenes[i].get("actual_duration", 5),
                        "scene_number": i + 1,
                    })

            # ========== STEP 3.5: BGM 선택 (사전 생성된 BGM 라이브러리) ==========
            # 주제와 키워드에 맞는 적절한 BGM을 S3에서 선택
            # (Suno API 실시간 생성 대신 사전 생성된 BGM 사용)
            topic = metadata.get("topic", metadata.get("title", ""))
            topic_category = metadata.get("topic_category", "일반")

            yield {
                "type": "progress",
                "step": "bgm",
                "message": f"배경음악(BGM) 선택 중..."
            }

            try:
                # 키워드 추출 (BGM 선택용)
                keywords = []
                for scene in scenes:
                    # 포인트 자막을 키워드로 추가
                    point = scene.get("point_subtitle", {})
                    if isinstance(point, dict):
                        point_text = point.get("text", "")
                    else:
                        point_text = str(point) if point else ""
                    if point_text and len(point_text) < 30:
                        keywords.append(point_text)

                # 중복 키워드 제거
                keywords = list(dict.fromkeys(keywords))[:10] if keywords else None

                # BGM 선택 (사전 생성된 BGM 라이브러리에서)
                bgm_result = await bgm_selector.get_bgm(
                    topic=topic,
                    topic_category=topic_category,
                    keywords=keywords,
                    job_id=job_id,
                )

                if bgm_result.get("status") == "complete":
                    job["resources"]["bgm"] = bgm_result
                    logger.info(f"[Job {job_id}] BGM selected: {bgm_result.get('filename')} (category={bgm_result.get('category')})")
                    yield {
                        "type": "bgm_complete",
                        "bgm": bgm_result
                    }
                else:
                    logger.warning(f"[Job {job_id}] BGM selection failed")
                    job["resources"]["bgm"] = None
            except Exception as e:
                logger.error(f"[Job {job_id}] BGM selection error: {e}")
                job["resources"]["bgm"] = None

            # ========== STEP 3.6: 업데이트된 Plan을 S3에 저장 ==========
            # TTS 생성 후 actual_duration이 업데이트된 plan을 다시 저장
            # 이렇게 해야 workspace.py에서 실제 오디오 길이를 사용할 수 있음
            try:
                updated_plan = plan.copy()
                updated_plan["scenes"] = scenes  # actual_duration이 포함된 씬 정보
                s3_key = f"projects/{job_id}/project.json"
                plan_content = json.dumps(updated_plan, ensure_ascii=False, indent=2).encode('utf-8')
                await save_to_s3(plan_content, s3_key, "application/json")
                logger.info(f"[Job {job_id}] Updated plan saved to S3 with actual_duration values")
            except Exception as e:
                logger.error(f"[Job {job_id}] Failed to save updated plan to S3: {e}")

            # ========== STEP 4: 최종 렌더링 ==========
            yield {
                "type": "progress",
                "step": "rendering",
                "message": "최종 비디오 렌더링 중..."
            }

            render_result = await self.render_final_video(
                job_id=job_id,
                resources=job["resources"],
                metadata=metadata,
                scenes=scenes,  # 업데이트된 씬 정보 (actual_duration 포함)
            )

            # Complete
            job["status"] = "completed"
            job["completed_at"] = datetime.now().isoformat()

            timeline_data = self._build_timeline_data(updated_plan, job["resources"])

            # 렌더링 결과 포함
            if render_result.get("success"):
                timeline_data["rendered_video"] = {
                    "url": render_result.get("video_url"),
                    "path": render_result.get("video_path"),
                    "file_size": render_result.get("file_size"),
                    "duration": render_result.get("duration"),
                    "resolution": render_result.get("resolution"),
                }

            yield {
                "type": "complete",
                "job_id": job_id,
                "resources": job["resources"],
                "timeline_data": timeline_data,
                "render_result": render_result,
            }

        except Exception as e:
            job["status"] = "failed"
            job["errors"].append(str(e))
            yield {
                "type": "error",
                "job_id": job_id,
                "error": str(e)
            }


    def _generate_ass_subtitles(
        self,
        subtitles: list,
        width: int,
        height: int,
        output_path: Path,
        topic_category: str = "일반",
    ) -> Path:
        """
        ASS 자막 파일 생성 (분석 인사이트 기반 세로 숏폼 최적화).

        Args:
            subtitles: 자막 데이터 배열
            width: 비디오 너비 (1080)
            height: 비디오 높이 (1920)
            output_path: ASS 파일 출력 경로
            topic_category: 주제 카테고리 (색상 결정용)

        Returns:
            생성된 ASS 파일 경로

        분석 결과 기반 스타일:
        - Narration: 최하단 (MarginV=100), 48px, 반투명 배경 박스
        - Keyword: 나레이션 위 (MarginV=300), 72px, 색상 박스 배경
        - 모든 자막 하단 중앙 정렬 (Alignment=2)
        """
        # 주제별 색상 (ASS BGR 형식)
        category_colors_bgr = {
            "기술": "&H00F65C8B",  # #8B5CF6 보라
            "과학": "&H00F65C8B",
            "자연": "&H005EC522",  # #22C55E 녹색
            "동물": "&H005EC522",
            "의학": "&H00F6823B",  # #3B82F6 파랑
            "건강": "&H00F6823B",
            "역사": "&H000B9EF5",  # #F59E0B 주황
            "문화": "&H000B9EF5",
            "환경": "&H00A6B814",  # #14B8A6 청록
            "에너지": "&H00A6B814",
            "일반": "&H00F16663",  # #6366F1 인디고
        }
        keyword_color = category_colors_bgr.get(topic_category, "&H00F16663")

        # ASS 파일 헤더 - 레퍼런스 분석 기반 최적화 v7
        #
        # 레퍼런스 영상 정밀 분석 결과 반영:
        #
        # [메인 자막 (검정 라운드 박스)]
        # - 폰트: Pretendard/Noto Sans KR Bold
        # - 크기: 화면 높이 3.6% (약 70px)
        # - 위치: 하단에서 20% 위 (MarginV=385)
        # - 박스: #000000, 불투명도 60%, 라운드 28px, 패딩 40/18
        # - 2줄은 줄마다 박스 분리
        #
        # [섹션 타이틀 (포인트 자막)]
        # - 크기: 화면 높이 6.2% (약 120px)
        # - 위치: 중앙 (Alignment=5)
        # - 노이즈 질감 + RGB split 글리치 (등장 시)
        #
        # [애니메이션]
        # - 등장: 0.25초 (Scale 97→100, Opacity 0→100)
        # - 퇴장: 0.2초 (Opacity 100→0)
        #
        # ===== ASS 자막 설정 (v13 - 2024.01.10 확정) =====
        # ASS 색상 형식: &HAABBGGRR (Alpha, Blue, Green, Red)
        #
        # 나레이션 (Narration):
        #   - 폰트: 72px (1920p 기준)
        #   - 배경: 회색 65% 불투명 (&HA6404040)
        #   - 위치: 하단 (MarginV=230, Alignment=2)
        #   - 효과: word-highlight (단어별 노란색 하이라이트)
        #
        # 포인트 자막 (Point):
        #   - 폰트: 140-150px (1920p 기준)
        #   - 배경: 없음 (투명)
        #   - 위치: 중앙 (MarginV=960, Alignment=5)
        #   - 효과: pop (blur+scale 애니메이션)
        #   - 외곽선: 8px, 그림자: 6px
        #
        # 폰트: AppleSDGothicNeo (Mac), Noto Sans KR (fallback)
        # ================================================
        # v17 2-Layer 카라오케 스타일 (export.py와 동일)
        narration_margin_v = 230
        point_margin_v = int(height * 0.50)
        narration_font_size = 72
        point_font_size = 140
        point_large_font_size = 150
        point_question_font_size = 140
        title_font_size = 150

        ass_header = f"""[Script Info]
Title: AI Shorts Subtitles (v17 - 2Layer Karaoke)
ScriptType: v4.00+
WrapStyle: 0
ScaledBorderAndShadow: yes
YCbCr Matrix: TV.709
PlayResX: {width}
PlayResY: {height}

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: NarrationBG,AppleSDGothicNeo,{narration_font_size},&H00FFFFFF,&H00FFFFFF,&H00000000,&HA6404040,-1,0,0,0,100,100,0,0,3,3,0,2,60,60,{narration_margin_v},1
Style: Narration,AppleSDGothicNeo,{narration_font_size},&H00FFFFFF,&H0000D4FF,&H00000000,&H00000000,-1,0,0,0,100,100,0,0,1,0,0,2,60,60,{narration_margin_v},1
Style: NarrationHL,AppleSDGothicNeo,{narration_font_size},&H0000D4FF,&H000000FF,&H00000000,&H00000000,-1,0,0,0,100,100,0,0,1,0,0,2,60,60,{narration_margin_v},1
Style: PointKeyword,AppleSDGothicNeo,{point_font_size},&H00FFFFFF,&H000000FF,&H00000000,&H00000000,-1,0,0,0,100,100,0,0,1,8,6,5,80,80,{point_margin_v},1
Style: PointQuestion,AppleSDGothicNeo,{point_question_font_size},&H00FFFFFF,&H000000FF,&H00000000,&H00000000,-1,0,0,0,100,100,0,0,1,8,6,5,60,60,{point_margin_v},1
Style: PointEmphasis,AppleSDGothicNeo,{point_large_font_size},&H00FFFFFF,&H000000FF,&H00000000,&H00000000,-1,0,0,0,100,100,0,0,1,10,8,5,80,80,{point_margin_v},1
Style: PointNumber,AppleSDGothicNeo,{point_font_size},&H00FFFFFF,&H000000FF,&H00000000,&H00000000,-1,0,0,0,100,100,0,0,1,8,6,5,80,80,{point_margin_v},1
Style: PointFact,AppleSDGothicNeo,{point_font_size},&H00FFFFFF,&H000000FF,&H00000000,&H00000000,-1,0,0,0,100,100,0,0,1,8,6,5,80,80,{point_margin_v},1
Style: PointComparison,AppleSDGothicNeo,{point_font_size},&H00FFFFFF,&H000000FF,&H00000000,&H00000000,-1,0,0,0,100,100,0,0,1,8,6,5,80,80,{point_margin_v},1
Style: PointReaction,AppleSDGothicNeo,{point_font_size},&H00FFFFFF,&H000000FF,&H00000000,&H00000000,-1,0,0,0,100,100,0,0,1,8,6,5,80,80,{point_margin_v},1
Style: OpeningTitle,AppleSDGothicNeo,{title_font_size},&H00FFFFFF,&H000000FF,&H00000000,&HA6404040,-1,0,0,0,100,100,0,0,3,5,3,5,50,50,{point_margin_v},1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
"""

        events = []

        # 오프닝 시간 오프셋 (3초)
        # 오프닝 자막은 FFmpeg drawtext로 이미 표시되므로 ASS에서는 생략
        opening_offset = 3.0

        # 화면 여백 (좌우 합계)
        margin_total = 200  # MarginL + MarginR
        max_text_width = width - margin_total  # 실제 사용 가능한 폭 (880px)

        for subtitle in subtitles:
            text = subtitle.get("text", "")
            words = subtitle.get("words", [])
            # 오프닝 3초를 오프셋으로 추가
            original_start = subtitle.get("start_time", 0)
            original_end = subtitle.get("end_time", original_start + subtitle.get("duration", 5))
            start_time = original_start + opening_offset
            end_time = original_end + opening_offset
            style = subtitle.get("style", {})
            sub_type = subtitle.get("type", "narration")
            point_type = subtitle.get("point_type")  # 포인트 자막 세부 유형
            animation = style.get("animation", "word-highlight")

            if not text:
                continue

            # 자막 유형에 따른 ASS 스타일 매핑
            ass_style = self._get_ass_style_name(sub_type, point_type)

            # 동적 폰트 크기 계산 (텍스트 길이에 따라 조절)
            font_scale = self._calculate_font_scale(text, max_text_width, sub_type)

            # 시간 포맷 변환
            start_ass = self._seconds_to_ass_time(start_time)
            end_ass = self._seconds_to_ass_time(end_time)

            # 자막 유형별 애니메이션 처리
            # 레퍼런스: 등장 0.25초 (Scale 97→100, Opacity 0→100), 퇴장 0.2초 (Opacity 100→0)
            # font_scale: 텍스트 길이에 따른 동적 폰트 스케일 (100 = 기본, 50~100 범위)

            # 폰트 스케일 태그 (100이 아닐 때만 적용)
            scale_tag = f"\\fscx{font_scale}\\fscy{font_scale}" if font_scale < 100 else ""

            if sub_type in ("keyword", "point"):
                # 섹션 타이틀(포인트 자막): RGB split 글리치 + 팝업 효과
                # 등장: 0.15초 글리치 + 0.25초 스케일 애니메이션
                start_scale = int(font_scale * 0.97)  # 97% of target scale
                effect_text = (
                    f"{{\\alpha&HFF&\\fscx{start_scale}\\fscy{start_scale}"
                    f"\\t(0,250,\\alpha&H00&\\fscx{font_scale}\\fscy{font_scale})}}"
                ) + text
                events.append(
                    f"Dialogue: 2,{start_ass},{end_ass},{ass_style},,0,0,0,,{effect_text}"
                )

            elif sub_type == "reaction":
                # 리액션: 흔들림 효과 + 동적 스케일
                shake_text = f"{{\\shad0{scale_tag}\\t(0,50,\\frz3)\\t(50,100,\\frz-3)\\t(100,150,\\frz2)\\t(150,200,\\frz0)}}" + text
                events.append(
                    f"Dialogue: 2,{start_ass},{end_ass},{ass_style},,0,0,0,,{shake_text}"
                )

            elif sub_type == "emphasis":
                # 강조: 줌인 효과 + 동적 스케일
                start_scale = int(font_scale * 0.8)
                end_scale = int(font_scale * 1.05)
                zoom_text = f"{{\\fscx{start_scale}\\fscy{start_scale}\\t(0,200,\\fscx{end_scale}\\fscy{end_scale})\\t(200,400,\\fscx{font_scale}\\fscy{font_scale})}}" + text
                events.append(
                    f"Dialogue: 2,{start_ass},{end_ass},{ass_style},,0,0,0,,{zoom_text}"
                )

            elif sub_type == "question":
                # 질문: 타이프라이터 효과 (글자 하나씩) + 동적 스케일
                scale_prefix = f"{{{{\\fscx{font_scale}\\fscy{font_scale}}}}}" if font_scale < 100 else ""
                if animation == "typewriter":
                    chars = list(text)
                    char_duration = (end_time - start_time) / max(len(chars), 1)
                    for ci, char in enumerate(chars):
                        char_start = start_time + ci * char_duration * 0.3
                        events.append(
                            f"Dialogue: 1,{self._seconds_to_ass_time(char_start)},{end_ass},{ass_style},,0,0,0,,{scale_prefix}{text[:ci+1]}"
                        )
                else:
                    events.append(
                        f"Dialogue: 1,{start_ass},{end_ass},{ass_style},,0,0,0,,{scale_prefix}{text}"
                    )

            elif animation == "word-highlight" and words:
                # v17 - 2레이어 카라오케 스타일 (export.py와 동일)
                # Layer 0 (NarrationBG): 전체 문장 배경 박스 (흰색 텍스트)
                # Layer 1 (Narration): 카라오케 텍스트 (색상 태그, 배경 없음)
                #
                # 레퍼런스 스타일:
                # - 63% 불투명 배경 박스 (하나의 통합된 박스)
                # - 지나간 단어 + 현재 단어: 노란색
                # - 아직 안 나온 단어: 투명 (배경의 흰색 텍스트가 보임)

                # 단어들을 2줄 청크로 그룹화
                two_line_chunks = self._group_words_into_two_lines(words, max_chars_per_line=12)

                for chunk in two_line_chunks:
                    chunk_start = start_time + chunk["start_time"]
                    chunk_end = start_time + chunk["end_time"]
                    chunk_words = chunk.get("words", [])

                    if not chunk_words:
                        # 단어 정보가 없으면 기본 텍스트 (NarrationBG만)
                        chunk_text = chunk.get("text", "")
                        events.append(
                            f"Dialogue: 0,{self._seconds_to_ass_time(chunk_start)},{self._seconds_to_ass_time(chunk_end)},NarrationBG,,0,0,0,,{chunk_text}"
                        )
                        continue

                    # 전체 청크 텍스트 (배경 박스용)
                    full_text = " ".join(w.get("text", "") for w in chunk_words)

                    # Layer 0: 배경 박스 (전체 청크 시간 동안 표시, 흰색 텍스트)
                    events.append(
                        f"Dialogue: 0,{self._seconds_to_ass_time(chunk_start)},{self._seconds_to_ass_time(chunk_end)},NarrationBG,,0,0,0,,{full_text}"
                    )

                    # Layer 1: 각 단어 시간마다 카라오케 텍스트 (배경 없음)
                    for word_idx, word_info in enumerate(chunk_words):
                        word_start_rel = word_info.get("startTime", word_info.get("start", 0))
                        word_end_rel = word_info.get("endTime", word_info.get("end", word_start_rel + 0.3))

                        # 이 Dialogue의 시작/끝 시간
                        line_start = start_time + word_start_rel
                        # 다음 단어 시작까지, 또는 청크 끝까지
                        if word_idx + 1 < len(chunk_words):
                            next_word_start = chunk_words[word_idx + 1].get("startTime", chunk_words[word_idx + 1].get("start", word_end_rel))
                            line_end = start_time + next_word_start
                        else:
                            line_end = chunk_end

                        # 텍스트 구성:
                        # - 지나간 단어 + 현재 단어: 노란색
                        # - 아직 안 나온 단어: 투명 (배경 레이어의 흰색이 보임)
                        text_parts = []
                        for i, w in enumerate(chunk_words):
                            w_text = w.get("text", "")
                            if i <= word_idx:
                                # 지나간 단어 + 현재 단어: 노란색 (&H00D4FF = #FFD700)
                                text_parts.append(f"{{\\c&H00D4FF&}}{w_text}")
                            else:
                                # 아직 안 나온 단어: 완전 투명 (배경의 흰색 텍스트가 보임)
                                text_parts.append(f"{{\\alpha&HFF&}}{w_text}")

                        highlighted_text = " ".join(text_parts)

                        events.append(
                            f"Dialogue: 1,{self._seconds_to_ass_time(line_start)},{self._seconds_to_ass_time(line_end)},Narration,,0,0,0,,{highlighted_text}"
                        )

            elif animation == "word-by-word" and words:
                # 단어가 하나씩 나타나는 애니메이션 + 동적 스케일
                accumulated_text = ""
                scale_prefix = f"{{\\fscx{font_scale}\\fscy{font_scale}}}" if font_scale < 100 else ""
                for i, word in enumerate(words):
                    word_start = start_time + word.get("startTime", 0)
                    next_start = start_time + words[i + 1].get("startTime", end_time - start_time) if i + 1 < len(words) else end_time
                    accumulated_text += word.get("text", "") + " "

                    events.append(
                        f"Dialogue: 0,{self._seconds_to_ass_time(word_start)},{self._seconds_to_ass_time(next_start)},{ass_style},,0,0,0,,{scale_prefix}{accumulated_text.strip()}"
                    )
            else:
                # 기본: 단순 자막 + 동적 스케일
                scale_prefix = f"{{\\fscx{font_scale}\\fscy{font_scale}}}" if font_scale < 100 else ""
                events.append(
                    f"Dialogue: 0,{start_ass},{end_ass},{ass_style},,0,0,0,,{scale_prefix}{text}"
                )

        # ASS 파일 작성
        with open(output_path, "w", encoding="utf-8") as f:
            f.write(ass_header)
            f.write("\n".join(events))

        logger.info(f"Generated ASS subtitle file: {output_path}")
        return output_path

    def _calculate_font_scale(self, text: str, max_width: int, sub_type: str) -> int:
        """
        텍스트 길이에 따라 동적 폰트 스케일 계산.

        화면 폭(1080px)에서 여백(200px)을 제외한 880px 내에
        텍스트가 들어가도록 폰트 크기를 조절합니다.

        Args:
            text: 자막 텍스트
            max_width: 최대 텍스트 폭 (픽셀)
            sub_type: 자막 유형

        Returns:
            폰트 스케일 (퍼센트, 기본 100)
        """
        if not text:
            return 100

        # 자막 유형별 기본 폰트 크기 (ASS 스타일에 정의된 값) - 30% 축소
        base_font_sizes = {
            "narration": 20,
            "keyword": 26,
            "question": 20,
            "reaction": 22,
            "emphasis": 28,
        }
        base_size = base_font_sizes.get(sub_type, 20)

        # 한글/영문 글자당 예상 폭 계산
        # 한글: 폰트 크기의 약 1.0배, 영문/숫자: 약 0.6배
        estimated_width = 0
        for char in text:
            if '\uac00' <= char <= '\ud7a3':  # 한글
                estimated_width += base_size * 1.0
            elif char.isspace():
                estimated_width += base_size * 0.3
            else:  # 영문, 숫자, 특수문자
                estimated_width += base_size * 0.6

        # 2줄까지 허용 (\\N으로 줄바꿈된 경우)
        line_count = text.count('\\N') + 1 if '\\N' in text else 1
        if line_count > 1:
            # 여러 줄인 경우 가장 긴 줄 기준
            lines = text.split('\\N')
            max_line_width = 0
            for line in lines:
                line_width = 0
                for char in line:
                    if '\uac00' <= char <= '\ud7a3':
                        line_width += base_size * 1.0
                    elif char.isspace():
                        line_width += base_size * 0.3
                    else:
                        line_width += base_size * 0.6
                max_line_width = max(max_line_width, line_width)
            estimated_width = max_line_width

        # 폰트 스케일 계산
        if estimated_width <= max_width:
            return 100  # 기본 크기로 충분
        else:
            # 화면에 맞게 축소 (최소 50%까지)
            scale = int((max_width / estimated_width) * 100)
            return max(50, min(100, scale))

    def _get_ass_style_name(self, sub_type: str, point_type: str = None) -> str:
        """자막 유형을 ASS 스타일 이름으로 변환.

        Args:
            sub_type: 자막 유형 (point, narration, keyword 등)
            point_type: 포인트 자막의 세부 유형 (keyword, question, emphasis 등)

        Returns:
            ASS 스타일 이름 (v13 기준):
            - Narration: 나레이션 자막 (하단, 회색 배경)
            - NarrationHL: 하이라이트된 나레이션 (노란색)
            - PointKeyword: 키워드 포인트 자막 (중앙, 큰 폰트)
            - PointQuestion: 질문 포인트 자막
            - PointEmphasis: 강조 포인트 자막
            - PointReaction: 리액션 포인트 자막
            - OpeningTitle: 오프닝 타이틀
        """
        # point 타입인 경우 point_type에 따라 스타일 결정
        if sub_type == "point" and point_type:
            point_style_map = {
                "keyword": "PointKeyword",
                "question": "PointQuestion",
                "emphasis": "PointEmphasis",
                "reaction": "PointReaction",
                "fact": "PointKeyword",
                "comparison": "PointKeyword",
                "number": "PointEmphasis",
                "title": "OpeningTitle",
            }
            return point_style_map.get(point_type, "PointKeyword")

        style_map = {
            "keyword": "PointKeyword",
            "point": "PointKeyword",  # point 기본값
            "narration": "Narration",
            "question": "PointQuestion",
            "reaction": "PointReaction",
            "emphasis": "PointEmphasis",
        }
        return style_map.get(sub_type, "Narration")

    def _seconds_to_ass_time(self, seconds: float) -> str:
        """초를 ASS 시간 포맷으로 변환 (H:MM:SS.CC)."""
        hours = int(seconds // 3600)
        minutes = int((seconds % 3600) // 60)
        secs = int(seconds % 60)
        centis = int((seconds % 1) * 100)
        return f"{hours}:{minutes:02d}:{secs:02d}.{centis:02d}"

    def _group_words_into_chunks(
        self,
        words: list,
        min_chars: int = 6,
        max_chars: int = 18,
    ) -> list:
        """
        단어들을 자연스러운 청크로 그룹화 (자막 표시용).

        레퍼런스 분석 결과:
        - 한 줄에 8-15자 정도가 가독성 최적
        - 의미 단위로 끊어서 표시 (조사/어미 고려)
        - 너무 짧으면 눈이 피로, 너무 길면 읽기 어려움

        Args:
            words: Whisper 단어 타임스탬프 배열 [{text, startTime, endTime}, ...]
            min_chars: 청크 최소 글자수 (기본 6자)
            max_chars: 청크 최대 글자수 (기본 18자)

        Returns:
            청크 배열 [{words: [...], start_time, end_time, text}, ...]
        """
        if not words:
            return []

        chunks = []
        current_chunk_words = []
        current_chunk_chars = 0

        # 한국어 조사/어미 패턴 (청크 끝에 오면 자연스러움)
        natural_break_suffixes = [
            "은", "는", "이", "가", "을", "를", "에", "의", "로", "와", "과",
            "도", "만", "까지", "부터", "에서", "으로", "라고", "이라", "하면",
            "하고", "해서", "되어", "인데", "지만", "니다", "어요", "아요",
            "습니다", "입니다", "이다", "한다", "된다",
        ]

        for i, word in enumerate(words):
            word_text = word.get("text", "")
            word_len = len(word_text)

            # 현재 청크에 단어 추가
            current_chunk_words.append(word)
            current_chunk_chars += word_len

            # 청크 분리 조건 확인
            should_break = False

            # 1. 최대 글자수 초과
            if current_chunk_chars >= max_chars:
                should_break = True

            # 2. 최소 글자수 이상이고 자연스러운 끊김점
            elif current_chunk_chars >= min_chars:
                # 현재 단어가 자연스러운 끊김점인지 확인
                for suffix in natural_break_suffixes:
                    if word_text.endswith(suffix):
                        should_break = True
                        break

                # 다음 단어가 없으면 끊기
                if i == len(words) - 1:
                    should_break = True

            # 3. 마지막 단어
            if i == len(words) - 1:
                should_break = True

            # 청크 분리
            if should_break and current_chunk_words:
                chunk_text = " ".join([w.get("text", "") for w in current_chunk_words])
                chunks.append({
                    "words": current_chunk_words,
                    "text": chunk_text,
                    "start_time": current_chunk_words[0].get("startTime", 0),
                    "end_time": current_chunk_words[-1].get("endTime", 0),
                })
                current_chunk_words = []
                current_chunk_chars = 0

        return chunks

    def _group_words_into_two_lines(
        self,
        words: list,
        max_chars_per_line: int = 14,
    ) -> list:
        """
        단어들을 2줄 구조로 그룹화 (레퍼런스 스타일).

        레퍼런스(250908000021657.mp4) 분석 결과:
        - 2줄 구조로 자막 표시
        - 각 줄은 8-14자 정도
        - 의미 단위로 자연스럽게 끊음
        - ASS 줄바꿈: \\N

        Args:
            words: Whisper 단어 타임스탬프 배열 [{text, startTime, endTime}, ...]
            max_chars_per_line: 줄당 최대 글자수

        Returns:
            2줄 청크 배열 [{text: "line1\\Nline2", start_time, end_time}, ...]
        """
        if not words:
            return []

        # 한국어 자연스러운 끊김점
        natural_break_suffixes = [
            "은", "는", "이", "가", "을", "를", "에", "의", "로", "와", "과",
            "도", "만", "까지", "부터", "에서", "으로", "라고", "이라", "하면",
            "하고", "해서", "되어", "인데", "지만", "니다", "어요", "아요",
        ]

        two_line_chunks = []
        current_words = []
        line1_words = []
        line2_words = []
        line1_chars = 0
        line2_chars = 0
        filling_line2 = False

        for i, word in enumerate(words):
            word_text = word.get("text", "")
            word_len = len(word_text)

            if not filling_line2:
                # 첫 번째 줄 채우기
                line1_words.append(word)
                line1_chars += word_len

                # 첫 번째 줄이 충분히 찼는지 확인
                should_switch_to_line2 = False
                if line1_chars >= max_chars_per_line:
                    should_switch_to_line2 = True
                elif line1_chars >= max_chars_per_line * 0.6:
                    # 자연스러운 끊김점이면 두 번째 줄로
                    for suffix in natural_break_suffixes:
                        if word_text.endswith(suffix):
                            should_switch_to_line2 = True
                            break

                if should_switch_to_line2:
                    filling_line2 = True
            else:
                # 두 번째 줄 채우기
                line2_words.append(word)
                line2_chars += word_len

                # 두 번째 줄이 충분히 찼는지 또는 자연스러운 끊김점인지
                should_flush = False
                if line2_chars >= max_chars_per_line:
                    should_flush = True
                elif line2_chars >= max_chars_per_line * 0.5:
                    for suffix in natural_break_suffixes:
                        if word_text.endswith(suffix):
                            should_flush = True
                            break

                if should_flush or i == len(words) - 1:
                    # 2줄 청크 생성
                    line1_text = " ".join([w.get("text", "") for w in line1_words])
                    line2_text = " ".join([w.get("text", "") for w in line2_words])

                    all_words = line1_words + line2_words
                    two_line_chunks.append({
                        "text": f"{line1_text}\\N{line2_text}" if line2_text else line1_text,
                        "start_time": all_words[0].get("startTime", 0),
                        "end_time": all_words[-1].get("endTime", 0),
                        "words": all_words,
                    })

                    # 리셋
                    line1_words = []
                    line2_words = []
                    line1_chars = 0
                    line2_chars = 0
                    filling_line2 = False

        # 남은 단어들 처리
        if line1_words or line2_words:
            line1_text = " ".join([w.get("text", "") for w in line1_words])
            line2_text = " ".join([w.get("text", "") for w in line2_words])
            all_words = line1_words + line2_words
            if all_words:
                two_line_chunks.append({
                    "text": f"{line1_text}\\N{line2_text}" if line2_text else line1_text,
                    "start_time": all_words[0].get("startTime", 0),
                    "end_time": all_words[-1].get("endTime", 0),
                    "words": all_words,
                })

        return two_line_chunks

    async def render_final_video(
        self,
        job_id: str,
        resources: dict,
        metadata: dict,
        scenes: list = None,
        output_filename: str = None,
    ) -> dict:
        """
        Remotion을 사용하여 최종 MP4 비디오 렌더링 (TempWorkspace + S3).
        """
        from services.storage_utils import TempWorkspace, get_final_key

        scenes = scenes or []
        logger.info(f"[Job {job_id}] Starting Remotion-based final video render (S3 Mode)...")

        # Opening scene duration (content starts after this)
        OPENING_DURATION = 3.0

        try:
            # 1. Tracks 변환
            visuals = resources.get("visuals", [])
            narrations = resources.get("narrations", [])
            subtitles = resources.get("subtitles", [])
            bgm_info = resources.get("bgm")

            tracks = self._convert_resources_to_tracks(visuals, narrations, subtitles, scenes, bgm_info, opening_duration=OPENING_DURATION)
            
            # 해상도 설정
            aspect_ratio = metadata.get("aspect_ratio", "9:16")
            if aspect_ratio == "9:16":
                width, height = 1080, 1920
            elif aspect_ratio == "16:9":
                width, height = 1920, 1080
            else:
                width, height = 1080, 1080

            # Config
            title = metadata.get("title", f"Short - {job_id}")
            content_duration = metadata.get("total_duration", 60)
            
            opening_config = {
                "enabled": True, "duration": 3, "title": title, "logoSrc": "/doopedia_logo.png",
            }
            closing_config = {
                "enabled": True, "duration": 3, "title": title, "logoSrc": "/doopedia_logo.png",
            }

            if not output_filename:
                output_filename = f"{job_id}_final.mp4"

            # 2. Rendering in TempWorkspace
            async with TempWorkspace(job_id) as ws:
                output_path = ws.get_path(output_filename)
                
                logger.info(f"[Job {job_id}] Remotion rendering to temp: {output_path}")

                async def progress_callback(progress: float, step: str):
                    logger.info(f"[Job {job_id}] Remotion: {step} ({progress*100:.1f}%)")

                await self.export_service.render_project_remotion(
                    tracks=tracks,
                    duration=content_duration,
                    output_path=output_path,
                    width=width,
                    height=height,
                    fps=30,
                    codec="h264",
                    crf=18,
                    progress_callback=progress_callback,
                    opening_config=opening_config,
                    closing_config=closing_config,
                )

                # 3. BGM Mixing
                if bgm_info and bgm_info.get("url"):
                    logger.info(f"[Job {job_id}] Downloading BGM...")
                    bgm_path = None
                    try:
                        # BGM 다운로드 (httpx 직접 사용)
                        bgm_url = bgm_info["url"]
                        bgm_path = ws.work_dir / f"bgm_{job_id}.mp3"
                        async with httpx.AsyncClient() as client:
                            response = await client.get(bgm_url, timeout=120)
                            response.raise_for_status()
                            with open(bgm_path, "wb") as f:
                                f.write(response.content)
                        logger.info(f"[Job {job_id}] BGM downloaded: {bgm_path}")
                    except Exception as e:
                        logger.warning(f"Failed to download BGM: {e}")
                        bgm_path = None

                    if bgm_path and bgm_path.exists():
                        video_duration = await self._get_video_duration(output_path)
                        fade_start = max(0, video_duration - 2.0)
                        
                        mixed_output = ws.get_path(f"mixed_{output_filename}")
                        
                        bgm_mix_cmd = [
                            "ffmpeg", "-y",
                            "-i", str(output_path),
                            "-stream_loop", "-1",
                            "-i", str(bgm_path),
                            "-filter_complex",
                            f"[1:a]volume=0.08,afade=t=out:st={fade_start}:d=2.0[bgm];"
                            f"[0:a][bgm]amix=inputs=2:duration=first:dropout_transition=2[aout]",
                            "-map", "0:v",
                            "-map", "[aout]",
                            "-c:v", "copy",
                            "-c:a", "aac",
                            "-b:a", "192k",
                            "-shortest",
                            "-movflags", "+faststart",
                            str(mixed_output),
                        ]
                        await self._run_ffmpeg(bgm_mix_cmd)

                        if mixed_output.exists():
                            output_path = mixed_output
                            logger.info(f"[Job {job_id}] BGM mixed successfully")

                # 4. S3 Upload
                if output_path.exists():
                    file_size = output_path.stat().st_size
                    actual_duration = await self._get_video_duration(output_path)
                    
                    s3_key = get_final_key(job_id, output_filename)
                    video_url = await ws.upload_to_s3(output_path, s3_key, "video/mp4")
                    
                    logger.info(f"[Job {job_id}] Final video uploaded to S3: {video_url}")

                    return {
                        "success": True,
                        "video_path": s3_key,
                        "video_url": video_url,
                        "file_size": file_size,
                        "duration": actual_duration,
                        "target_duration": content_duration,
                        "resolution": f"{width}x{height}",
                    }
                else:
                    raise ValueError("Output video not created")

        except Exception as e:
            logger.error(f"[Job {job_id}] Video render failed: {e}")
            import traceback
            logger.error(traceback.format_exc())
            return {
                "success": False,
                "error": str(e),
            }
        """
        Remotion을 사용하여 최종 MP4 비디오 렌더링 (TempWorkspace + S3).
        """
        from services.storage_utils import TempWorkspace, get_final_key

        scenes = scenes or []
        logger.info(f"[Job {job_id}] Starting Remotion-based final video render (S3 Mode)...")

        # Opening scene duration (content starts after this)
        OPENING_DURATION = 3.0

        try:
            # 1. Tracks 변환
            visuals = resources.get("visuals", [])
            narrations = resources.get("narrations", [])
            subtitles = resources.get("subtitles", [])
            bgm_info = resources.get("bgm")

            tracks = self._convert_resources_to_tracks(visuals, narrations, subtitles, scenes, bgm_info, opening_duration=OPENING_DURATION)

            # 해상도 설정
            aspect_ratio = metadata.get("aspect_ratio", "9:16")
            if aspect_ratio == "9:16":
                width, height = 1080, 1920
            elif aspect_ratio == "16:9":
                width, height = 1920, 1080
            else:
                width, height = 1080, 1080

            # Config
            title = metadata.get("title", f"Short - {job_id}")
            content_duration = metadata.get("total_duration", 60)
            
            opening_config = {
                "enabled": True, "duration": 3, "title": title, "logoSrc": "/doopedia_logo.png",
            }
            closing_config = {
                "enabled": True, "duration": 3, "title": title, "logoSrc": "/doopedia_logo.png",
            }

            if not output_filename:
                output_filename = f"{job_id}_final.mp4"

            # 2. Rendering in TempWorkspace
            async with TempWorkspace(job_id) as ws:
                output_path = ws.get_path(output_filename)
                
                logger.info(f"[Job {job_id}] Remotion rendering to temp: {output_path}")

                async def progress_callback(progress: float, step: str):
                    logger.info(f"[Job {job_id}] Remotion: {step} ({progress*100:.1f}%)")

                await self.export_service.render_project_remotion(
                    tracks=tracks,
                    duration=content_duration,
                    output_path=output_path,
                    width=width,
                    height=height,
                    fps=30,
                    codec="h264",
                    crf=18,
                    progress_callback=progress_callback,
                    opening_config=opening_config,
                    closing_config=closing_config,
                )

                # 3. BGM Mixing
                if bgm_info and bgm_info.get("url"):
                    logger.info(f"[Job {job_id}] Downloading BGM...")
                    bgm_path = None
                    try:
                        # BGM 다운로드 (httpx 직접 사용)
                        bgm_url = bgm_info["url"]
                        bgm_path = ws.work_dir / f"bgm_{job_id}.mp3"
                        async with httpx.AsyncClient() as client:
                            response = await client.get(bgm_url, timeout=120)
                            response.raise_for_status()
                            with open(bgm_path, "wb") as f:
                                f.write(response.content)
                        logger.info(f"[Job {job_id}] BGM downloaded: {bgm_path}")
                    except Exception as e:
                        logger.warning(f"Failed to download BGM: {e}")
                        bgm_path = None

                    if bgm_path and bgm_path.exists():
                        video_duration = await self._get_video_duration(output_path)
                        fade_start = max(0, video_duration - 2.0)
                        
                        mixed_output = ws.get_path(f"mixed_{output_filename}")
                        
                        bgm_mix_cmd = [
                            "ffmpeg", "-y",
                            "-i", str(output_path),
                            "-stream_loop", "-1",
                            "-i", str(bgm_path),
                            "-filter_complex",
                            f"[1:a]volume=0.08,afade=t=out:st={fade_start}:d=2.0[bgm];"
                            f"[0:a][bgm]amix=inputs=2:duration=first:dropout_transition=2[aout]",
                            "-map", "0:v",
                            "-map", "[aout]",
                            "-c:v", "copy",
                            "-c:a", "aac",
                            "-b:a", "192k",
                            "-shortest",
                            "-movflags", "+faststart",
                            str(mixed_output),
                        ]
                        await self._run_ffmpeg(bgm_mix_cmd)

                        if mixed_output.exists():
                            output_path = mixed_output
                            logger.info(f"[Job {job_id}] BGM mixed successfully")

                # 4. S3 Upload
                if output_path.exists():
                    file_size = output_path.stat().st_size
                    actual_duration = await self._get_video_duration(output_path)
                    
                    s3_key = get_final_key(job_id, output_filename)
                    video_url = await ws.upload_to_s3(output_path, s3_key, "video/mp4")
                    
                    logger.info(f"[Job {job_id}] Final video uploaded to S3: {video_url}")

                    return {
                        "success": True,
                        "video_path": s3_key,
                        "video_url": video_url,
                        "file_size": file_size,
                        "duration": actual_duration,
                        "target_duration": content_duration,
                        "resolution": f"{width}x{height}",
                    }
                else:
                    raise ValueError("Output video not created")

        except Exception as e:
            logger.error(f"[Job {job_id}] Video render failed: {e}")
            import traceback
            logger.error(traceback.format_exc())
            return {
                "success": False,
                "error": str(e),
            }
        """
        Remotion을 사용하여 최종 MP4 비디오 렌더링 (TempWorkspace + S3).
        """
        from services.storage_utils import TempWorkspace, get_final_key

        scenes = scenes or []
        logger.info(f"[Job {job_id}] Starting Remotion-based final video render (S3 Mode)...")

        # Opening scene duration (content starts after this)
        OPENING_DURATION = 3.0

        try:
            # 1. Tracks 변환
            visuals = resources.get("visuals", [])
            narrations = resources.get("narrations", [])
            subtitles = resources.get("subtitles", [])
            bgm_info = resources.get("bgm")

            tracks = self._convert_resources_to_tracks(visuals, narrations, subtitles, scenes, bgm_info, opening_duration=OPENING_DURATION)

            # 해상도 설정
            aspect_ratio = metadata.get("aspect_ratio", "9:16")
            if aspect_ratio == "9:16":
                width, height = 1080, 1920
            elif aspect_ratio == "16:9":
                width, height = 1920, 1080
            else:
                width, height = 1080, 1080

            # Config
            title = metadata.get("title", f"Short - {job_id}")
            content_duration = metadata.get("total_duration", 60)
            
            opening_config = {
                "enabled": True, "duration": 3, "title": title, "logoSrc": "/doopedia_logo.png",
            }
            closing_config = {
                "enabled": True, "duration": 3, "title": title, "logoSrc": "/doopedia_logo.png",
            }

            if not output_filename:
                output_filename = f"{job_id}_final.mp4"

            # 2. Rendering in TempWorkspace
            async with TempWorkspace(job_id) as ws:
                output_path = ws.get_path(output_filename)
                
                logger.info(f"[Job {job_id}] Remotion rendering to temp: {output_path}")

                async def progress_callback(progress: float, step: str):
                    logger.info(f"[Job {job_id}] Remotion: {step} ({progress*100:.1f}%)")

                await self.export_service.render_project_remotion(
                    tracks=tracks,
                    duration=content_duration,
                    output_path=output_path,
                    width=width,
                    height=height,
                    fps=30,
                    codec="h264",
                    crf=18,
                    progress_callback=progress_callback,
                    opening_config=opening_config,
                    closing_config=closing_config,
                )

                # 3. BGM Mixing
                if bgm_info and bgm_info.get("url"):
                    logger.info(f"[Job {job_id}] Mixing BGM...")
                    bgm_path = None
                    try:
                        # BGM 다운로드 (httpx 직접 사용)
                        bgm_url = bgm_info["url"]
                        bgm_path = ws.work_dir / f"bgm_{job_id}.mp3"
                        async with httpx.AsyncClient() as client:
                            response = await client.get(bgm_url, timeout=120)
                            response.raise_for_status()
                            with open(bgm_path, "wb") as f:
                                f.write(response.content)
                        logger.info(f"[Job {job_id}] BGM downloaded: {bgm_path}")
                    except Exception as e:
                        logger.warning(f"Failed to download BGM: {e}")
                        bgm_path = None

                    if bgm_path and bgm_path.exists():
                        video_duration = await self._get_video_duration(output_path)
                        fade_start = max(0, video_duration - 2.0)
                        
                        mixed_output = ws.get_path(f"mixed_{output_filename}")
                        
                        bgm_mix_cmd = [
                            "ffmpeg", "-y",
                            "-i", str(output_path),
                            "-stream_loop", "-1",
                            "-i", str(bgm_path),
                            "-filter_complex",
                            f"[1:a]volume=0.08,afade=t=out:st={fade_start}:d=2.0[bgm];"
                            f"[0:a][bgm]amix=inputs=2:duration=first:dropout_transition=2[aout]",
                            "-map", "0:v",
                            "-map", "[aout]",
                            "-c:v", "copy",
                            "-c:a", "aac",
                            "-b:a", "192k",
                            "-shortest",
                            "-movflags", "+faststart",
                            str(mixed_output),
                        ]
                        await self._run_ffmpeg(bgm_mix_cmd)

                        if mixed_output.exists():
                            output_path = mixed_output
                            logger.info(f"[Job {job_id}] BGM mixed successfully")

                # 4. S3 Upload
                if output_path.exists():
                    file_size = output_path.stat().st_size
                    actual_duration = await self._get_video_duration(output_path)
                    
                    s3_key = get_final_key(job_id, output_filename)
                    video_url = await ws.upload_to_s3(output_path, s3_key, "video/mp4")
                    
                    logger.info(f"[Job {job_id}] Final video uploaded to S3: {video_url}")

                    return {
                        "success": True,
                        "video_path": s3_key,
                        "video_url": video_url,
                        "file_size": file_size,
                        "duration": actual_duration,
                        "target_duration": content_duration,
                        "resolution": f"{width}x{height}",
                    }
                else:
                    raise ValueError("Output video not created")

        except Exception as e:
            logger.error(f"[Job {job_id}] Video render failed: {e}")
            import traceback
            logger.error(traceback.format_exc())
            return {
                "success": False,
                "error": str(e),
            }
        """
        Remotion을 사용하여 최종 MP4 비디오 렌더링.

        Preview와 동일한 품질로 렌더링합니다:
        - Ken Burns 효과
        - 씬 전환 효과
        - 자막 애니메이션 (word-highlight, pop, glow 등)
        - 오프닝/클로징 씬

        Args:
            job_id: 작업 ID
            resources: 생성된 리소스 (visuals, narrations, subtitles)
            metadata: 메타데이터 (aspect_ratio, title 등)
            scenes: 씬 정보 (effects, timing 포함)
            output_filename: 출력 파일명 (없으면 자동 생성)

        Returns:
            렌더링 결과 정보
        """
        scenes = scenes or []
        logger.info(f"[Job {job_id}] Starting Remotion-based final video render...")

        try:
            # 최종 출력 파일 경로 (job 폴더 루트에 저장)
            if not output_filename:
                output_filename = "final_video.mp4"
            output_path = self.output_dir / output_filename

            # 화면 비율에 따른 해상도
            aspect_ratio = metadata.get("aspect_ratio", "9:16")
            if aspect_ratio == "9:16":
                width, height = 1080, 1920
            elif aspect_ratio == "16:9":
                width, height = 1920, 1080
            else:
                width, height = 1080, 1080

            visuals = resources.get("visuals", [])
            narrations = resources.get("narrations", [])
            subtitles = resources.get("subtitles", [])
            bgm_info = resources.get("bgm")

            if not visuals:
                raise ValueError("No visuals to render")

            title = metadata.get("title", "")

            # ============================================================
            # Step 1: resources + scenes → Remotion tracks/clips 변환
            # ============================================================
            logger.info(f"[Job {job_id}] Converting resources to Remotion timeline format...")

            # Opening scene duration from plan (content starts after this)
            # ALWAYS use 3.0 seconds - this is enforced by Director._add_opening_scene
            opening_scene = next((s for s in scenes if s.get("scene_type") == "opening"), None)
            OPENING_DURATION = 3.0  # Always 3 seconds (enforced by director)

            # Log warning if plan has different opening duration (indicates Director fix not applied)
            if opening_scene and opening_scene.get("duration") != 3:
                logger.warning(f"[Job {job_id}] Opening scene duration is {opening_scene.get('duration')}s, expected 3s. Using 3s.")

            tracks = self._convert_resources_to_tracks(
                visuals=visuals,
                narrations=narrations,
                subtitles=subtitles,
                scenes=scenes,
                bgm_info=bgm_info,
                opening_duration=OPENING_DURATION,  # Content starts after opening scene
            )

            # 총 콘텐츠 길이 계산 (opening/closing 제외)
            # 나레이션 duration 우선 사용 (비주얼-오디오 동기화)
            if narrations:
                content_duration = sum(n.get("duration", 5) for n in narrations if n)
            elif scenes:
                content_duration = sum(s.get("actual_duration", s.get("duration", 5)) for s in scenes)
            else:
                content_duration = sum(v.get("duration", 5) for v in visuals)

            logger.info(f"[Job {job_id}] Timeline created: {len(tracks)} tracks, content_duration={content_duration}s")

            # ============================================================
            # Step 2: Opening/Closing 설정
            # ============================================================
            # 첫 번째 비주얼 URL (오프닝 배경용)
            first_visual_url = visuals[0].get("url", "") if visuals else ""

            opening_config = {
                "enabled": True,
                "duration": 3,
                "title": title,
                "logoSrc": "/doopedia_logo.png",
            }

            closing_config = {
                "enabled": True,
                "duration": 3,  # 오프닝과 동일
                "title": title,
                "logoSrc": "/doopedia_logo.png",
            }

            # ============================================================
            # Step 3: Remotion으로 렌더링
            # ============================================================
            logger.info(f"[Job {job_id}] Starting Remotion render...")

            async def progress_callback(progress: float, step: str):
                logger.info(f"[Job {job_id}] Remotion: {step} ({progress*100:.1f}%)")

            await self.export_service.render_project_remotion(
                tracks=tracks,
                duration=content_duration,
                output_path=output_path,
                width=width,
                height=height,
                fps=30,
                codec="h264",
                crf=18,
                progress_callback=progress_callback,
                opening_config=opening_config,
                closing_config=closing_config,
            )

            # ============================================================
            # Step 4: BGM 믹싱 (Remotion 렌더 후 FFmpeg로 추가)
            # ============================================================
            if bgm_info and bgm_info.get("path"):
                bgm_path = Path(bgm_info["path"])
                if bgm_path.exists():
                    logger.info(f"[Job {job_id}] Mixing BGM: {bgm_path}")

                    # 렌더된 비디오 길이 확인
                    video_duration = await self._get_video_duration(output_path)
                    fade_start = max(0, video_duration - 2.0)

                    # 임시 파일로 BGM 믹싱
                    temp_output = output_path.parent / f"temp_{output_path.name}"

                    bgm_mix_cmd = [
                        "ffmpeg", "-y",
                        "-i", str(output_path),
                        "-stream_loop", "-1",
                        "-i", str(bgm_path),
                        "-filter_complex",
                        f"[1:a]volume=0.08,afade=t=out:st={fade_start}:d=2.0[bgm];"
                        f"[0:a][bgm]amix=inputs=2:duration=first:dropout_transition=2[aout]",
                        "-map", "0:v",
                        "-map", "[aout]",
                        "-c:v", "copy",
                        "-c:a", "aac",
                        "-b:a", "192k",
                        "-shortest",
                        "-movflags", "+faststart",
                        str(temp_output),
                    ]
                    await self._run_ffmpeg(bgm_mix_cmd)

                    # 원본을 BGM 믹싱된 파일로 교체
                    if temp_output.exists():
                        output_path.unlink()
                        temp_output.rename(output_path)
                        logger.info(f"[Job {job_id}] BGM mixed successfully")
                else:
                    logger.warning(f"[Job {job_id}] BGM file not found: {bgm_info.get('path')}")

            # ============================================================
            # Step 5: 결과 반환
            # ============================================================
            if output_path.exists():
                file_size = output_path.stat().st_size
                actual_duration = await self._get_video_duration(output_path)
                target_duration = metadata.get("total_duration", 60)

                logger.info(f"[Job {job_id}] Final video rendered: {output_path} ({file_size / 1024 / 1024:.1f} MB)")
                logger.info(f"[Job {job_id}] Duration: actual={actual_duration:.1f}s, target={target_duration}s")

                return {
                    "success": True,
                    "video_path": str(output_path),
                    "video_url": await save_and_get_url(output_path, f"{self.output_dir.name}/{output_filename}"),
                    "file_size": file_size,
                    "duration": actual_duration,
                    "target_duration": target_duration,
                    "resolution": f"{width}x{height}",
                }
            else:
                raise ValueError("Output video not created")

        except Exception as e:
            logger.error(f"[Job {job_id}] Video render failed: {e}")
            import traceback
            logger.error(traceback.format_exc())
            return {
                "success": False,
                "error": str(e),
            }




    def _convert_resources_to_tracks(
        self,
        visuals: list,
        narrations: list,
        subtitles: list,
        scenes: list,
        bgm_info: dict = None,
        opening_duration: float = 3.0,  # Opening scene duration (content starts after this)
    ) -> list:
        """
        resources (visuals, narrations, subtitles) + scenes → Remotion tracks 변환.

        비주얼-오디오-자막이 씬별로 정확히 싱크되도록 timing 정보를 scene.timing에서 가져옴.
        effects (Ken Burns, transition, subtitle animation)도 그대로 전달.

        IMPORTANT: opening_duration만큼 오프셋을 적용하여 Opening Scene 이후에 콘텐츠가 시작되도록 함.
        """
        from dataclasses import dataclass, field
        from typing import Any

        @dataclass
        class MockClip:
            """ExportService._tracks_to_clips가 기대하는 형식의 Mock 클립."""
            id: str
            type: str
            start_time: float
            duration: float
            source_start: float = 0
            source_url: str = None
            text: str = None
            words: list = field(default_factory=list)
            style: dict = field(default_factory=dict)
            effects: dict = field(default_factory=dict)
            volume: float = 1.0
            fade_in: float = 0
            fade_out: float = 0
            is_bgm: bool = False  # BGM 여부 (오디오 클립 전용)
            # Opening/Closing 플래그 (FE에서 씬 감지용)
            isOpening: bool = False
            isClosing: bool = False
            visual_style: str = None
            scene_type: str = None

        @dataclass
        class MockTrack:
            """ExportService._tracks_to_clips가 기대하는 형식의 Mock 트랙."""
            id: str
            type: str
            clips: list = field(default_factory=list)

        tracks = []

        # ============================================================
        # Filter content scenes and narrations (exclude opening/closing)
        # visuals are already content-only, but narrations may include placeholders
        # ============================================================
        content_scenes = [s for s in scenes if s.get("scene_type") not in ["opening", "closing"]]
        content_narrations = [n for n in narrations if n and n.get("scene_type") not in ["opening", "closing"]]

        # ============================================================
        # 먼저 각 씬의 타이밍 계산 (비주얼-나레이션 동기화)
        # 나레이션 duration을 기준으로 모든 클립이 같은 타이밍 사용
        # IMPORTANT: Opening Scene 이후에 콘텐츠가 시작되도록 opening_duration부터 시작
        # ============================================================
        scene_timings = []  # [(start_time, duration), ...]
        current_time = opening_duration  # Content starts AFTER opening scene

        logger.info(f"Content starting at {opening_duration}s (after opening scene), content_scenes={len(content_scenes)}, content_narrations={len(content_narrations)}")

        for i in range(max(len(visuals), len(content_narrations))):
            narration = content_narrations[i] if i < len(content_narrations) else None
            scene = content_scenes[i] if i < len(content_scenes) else {}
            visual = visuals[i] if i < len(visuals) else {}

            # Duration: 나레이션 duration 우선 사용
            if narration and narration.get("duration"):
                duration = narration["duration"]
            else:
                duration = scene.get("actual_duration", scene.get("duration", visual.get("duration", 5)))

            scene_timings.append((current_time, duration))
            current_time += duration

        logger.info(f"Scene timings calculated: {len(scene_timings)} scenes, total duration: {current_time}s")

        # ============================================================
        # Track 1: Video/Image (비주얼)
        # ============================================================
        video_track = MockTrack(id="video-main", type="video", clips=[])

        for i, visual in enumerate(visuals):
            if i >= len(scene_timings):
                break

            start_time, duration = scene_timings[i]
            scene = content_scenes[i] if i < len(content_scenes) else {}

            # Effects: scene.effects에서 가져옴
            scene_effects = scene.get("effects", {})
            ken_burns = scene_effects.get("ken_burns", {"enabled": True, "direction": "zoom_in", "intensity": 1.2})
            transition_in = scene_effects.get("transition_in", "fade")

            clip = MockClip(
                id=f"visual-{i+1}",
                type=visual.get("type", "image"),
                start_time=start_time,
                duration=duration,
                source_url=visual.get("url", ""),
                effects={
                    "kenBurns": {
                        "enabled": ken_burns.get("enabled", True),
                        "direction": ken_burns.get("direction", "zoom_in"),
                        "intensity": ken_burns.get("intensity", 1.2),
                    },
                    "sceneTransition": transition_in,
                },
            )
            video_track.clips.append(clip)

        tracks.append(video_track)

        # ============================================================
        # Track 2: Audio (나레이션)
        # ============================================================
        audio_track = MockTrack(id="audio-narration", type="audio", clips=[])

        for i, narration in enumerate(content_narrations):
            if not narration or not narration.get("path"):
                continue
            if i >= len(scene_timings):
                break

            start_time, duration = scene_timings[i]

            clip = MockClip(
                id=f"narration-{i+1}",
                type="audio",
                start_time=start_time,
                duration=duration,
                source_url=narration.get("url") or get_file_url(f"{self.output_dir.name}/audio/{Path(narration['path']).name}"),
                volume=1.0,
                fade_in=0,
                fade_out=0,
            )
            audio_track.clips.append(clip)

        if audio_track.clips:
            tracks.append(audio_track)

        # ============================================================
        # Track 3: Subtitle - Narration (나레이션 자막)
        # ============================================================
        subtitle_narration_track = MockTrack(id="subtitle-narration", type="subtitle", clips=[])

        for subtitle in subtitles:
            if subtitle.get("type") != "narration":
                continue

            # 자막의 timing 정보 (_build_subtitles에서 start_time/duration 직접 설정)
            # IMPORTANT: opening_duration 오프셋 적용 (Opening Scene 이후에 자막 시작)
            original_start = subtitle.get("start_time", 0)
            start_time = original_start + opening_duration
            duration = subtitle.get("duration", 5)

            # words 배열 (word-highlight 애니메이션용)
            words = subtitle.get("words", [])
            if not words and subtitle.get("text"):
                # words가 없으면 텍스트에서 생성
                words = self._generate_word_timestamps_fallback(subtitle["text"], duration)

            # 스타일 정보
            style = subtitle.get("style", {})
            animation = style.get("animation", subtitle.get("animation", "word-highlight"))

            clip = MockClip(
                id=f"subtitle-narration-{len(subtitle_narration_track.clips)+1}",
                type="subtitle",
                start_time=start_time,
                duration=duration,
                text=subtitle.get("text", ""),
                words=words,
                style={
                    "fontFamily": style.get("fontFamily", "Pretendard, Noto Sans KR, -apple-system, sans-serif"),
                    "fontSize": style.get("fontSize", 40),  # 숏폼에 맞게 조금 더 크게
                    "fontWeight": style.get("fontWeight", 600),  # 더 굵게
                    "color": style.get("color", "#FFFFFF"),
                    "backgroundColor": style.get("backgroundColor", "rgba(0, 0, 0, 0.75)"),
                    "outlineColor": style.get("outlineColor", "#000000"),
                    "outlineWidth": style.get("outlineWidth", 3),
                    "highlightColor": style.get("highlightColor", "#FFD700"),  # 하이라이트 골드
                    "yPercent": style.get("yPercent", 70),  # 중단~하단 기준 30% 위치 (50% + 30% of 50% = 65~70%)
                    "alignment": style.get("alignment", "center"),
                    "animation": animation,
                },
            )
            subtitle_narration_track.clips.append(clip)

        if subtitle_narration_track.clips:
            tracks.append(subtitle_narration_track)

        # ============================================================
        # Track 4: Subtitle - Point (포인트 자막)
        # ============================================================
        subtitle_point_track = MockTrack(id="subtitle-point", type="subtitle", clips=[])

        for subtitle in subtitles:
            # 포인트 자막 유형 확인 (point, keyword, emphasis, question 등)
            sub_type = subtitle.get("type", "")
            if sub_type == "narration":
                continue  # 나레이션 자막은 이미 처리됨

            # 자막의 timing 정보 (_build_subtitles에서 start_time/duration 직접 설정)
            # IMPORTANT: opening_duration 오프셋 적용 (Opening Scene 이후에 자막 시작)
            original_start = subtitle.get("start_time", 0)
            start_time = original_start + opening_duration
            duration = subtitle.get("duration", 3)

            style = subtitle.get("style", {})
            animation = style.get("animation", subtitle.get("animation", "pop"))

            # 포인트 자막 유형별 색상 및 스타일
            point_type = subtitle.get("point_type", sub_type)
            point_colors = {
                "keyword": "#FFD700",      # 골드
                "emphasis": "#FF6B6B",     # 코랄 레드
                "question": "#00FFFF",     # 시안
                "number": "#00FF88",       # 그린
                "fact": "#FF88FF",         # 핑크
                "comparison": "#88CCFF",   # 스카이블루
            }
            point_color = point_colors.get(point_type, "#FFD700")

            # 글자수에 따른 동적 폰트 크기
            text_len = len(subtitle.get("text", ""))
            if text_len <= 4:
                point_font_size = 96
            elif text_len <= 8:
                point_font_size = 80
            elif text_len <= 12:
                point_font_size = 64
            else:
                point_font_size = 56

            clip = MockClip(
                id=f"subtitle-point-{len(subtitle_point_track.clips)+1}",
                type="subtitle",
                start_time=start_time,
                duration=duration,
                text=subtitle.get("text", ""),
                words=[{"text": subtitle.get("text", ""), "startTime": 0, "endTime": duration}],
                style={
                    "fontFamily": style.get("fontFamily", "Pretendard, Noto Sans KR, -apple-system, sans-serif"),
                    "fontSize": style.get("fontSize", point_font_size),
                    "fontWeight": style.get("fontWeight", 900),
                    "color": style.get("color", "#FFFFFF"),
                    "backgroundColor": style.get("backgroundColor", "transparent"),
                    "outlineColor": style.get("outlineColor", "#000000"),
                    "outlineWidth": style.get("outlineWidth", 6),
                    "highlightColor": style.get("highlightColor", point_color),
                    "glowColor": style.get("glowColor", point_color),
                    "glowIntensity": style.get("glowIntensity", 1.5),
                    "pointType": point_type,
                    "yPercent": style.get("yPercent", 45),
                    "alignment": style.get("alignment", "center"),
                    "animation": animation,
                },
            )
            subtitle_point_track.clips.append(clip)

        if subtitle_point_track.clips:
            tracks.append(subtitle_point_track)

        # ============================================================
        # Track 5: BGM (배경음악) - 전체 길이에 걸쳐 재생
        # ============================================================
        if bgm_info and bgm_info.get("path"):
            bgm_track = MockTrack(id="audio-bgm", type="audio", clips=[])

            total_duration = sum(s.get("duration", 5) for s in scenes) if scenes else sum(v.get("duration", 5) for v in visuals)

            clip = MockClip(
                id="bgm-1",
                type="audio",
                start_time=0,
                duration=total_duration + 5,  # Opening + Content + Closing
                source_url=bgm_info.get("url") or f"/api/output/{self.output_dir.name}/audio/{Path(bgm_info['path']).name}",
                volume=0.08,  # 나레이션보다 훨씬 작게
                fade_in=1.0,
                fade_out=2.0,
                is_bgm=True,  # BGM임을 명시적으로 표시
            )
            bgm_track.clips.append(clip)
            tracks.append(bgm_track)

        logger.info(f"Converted to {len(tracks)} tracks: {[t.type for t in tracks]}")
        return tracks

    async def _create_scene_clip(
        self,
        image_path: Path,
        audio_path: Optional[Path],
        output_path: Path,
        duration: float,
        width: int,
        height: int,
        effects: dict,
    ):
        """개별 씬 클립 생성 (비주얼 전용 + Ken Burns 효과).

        비디오 트랙에는 비주얼만 포함하고, 오디오는 별도 트랙으로 관리합니다.
        xfade 전환을 위해 무음 오디오 트랙을 포함합니다.

        Ken Burns 효과: 이미지에 부드러운 줌인/줌아웃 + 패닝을 적용하여
        정적인 이미지를 역동적으로 보이게 함.
        """

        # Ken Burns 효과 설정
        ken_burns = effects.get("ken_burns", {})
        kb_enabled = ken_burns.get("enabled", True)
        kb_direction = ken_burns.get("direction", "zoom_in")
        kb_intensity = ken_burns.get("intensity", 1.2)  # 20% 줌 효과

        fps = 25
        total_frames = int(duration * fps)

        # 기본 비디오 필터: 이미지를 영상 크기에 맞추고 Ken Burns 적용
        if kb_enabled and total_frames > 0:
            # Ken Burns: 줌인/줌아웃 + 패닝 효과
            # 이미지를 더 크게 스케일링 (여유 공간 확보)
            scale_factor = max(kb_intensity, 1.2)
            scaled_w = int(width * scale_factor)
            scaled_h = int(height * scale_factor)

            if kb_direction == "zoom_in":
                # 줌인: 1.0 → intensity (화면이 점점 가까워짐)
                z_expr = f"1.0+(({kb_intensity}-1.0)*on/{total_frames})"
            elif kb_direction == "zoom_out":
                # 줌아웃: intensity → 1.0 (화면이 점점 멀어짐)
                z_expr = f"{kb_intensity}-(({kb_intensity}-1.0)*on/{total_frames})"
            elif kb_direction == "pan_left":
                # 왼쪽으로 패닝 (줌 고정)
                z_expr = "1.05"
            elif kb_direction == "pan_right":
                # 오른쪽으로 패닝 (줌 고정)
                z_expr = "1.05"
            else:
                z_expr = f"1.0+((1.1-1.0)*on/{total_frames})"  # 기본 약한 줌인

            # 패닝 방향에 따른 x, y 위치 계산
            if kb_direction == "pan_left":
                # 오른쪽에서 시작 → 왼쪽으로 이동
                x_expr = f"(iw-iw/zoom)*(1-on/{total_frames})"
                y_expr = "(ih-ih/zoom)/2"
            elif kb_direction == "pan_right":
                # 왼쪽에서 시작 → 오른쪽으로 이동
                x_expr = f"(iw-iw/zoom)*on/{total_frames}"
                y_expr = "(ih-ih/zoom)/2"
            else:
                # 중앙 유지 (줌 효과만)
                x_expr = "(iw-iw/zoom)/2"
                y_expr = "(ih-ih/zoom)/2"

            # zoompan 필터: 부드러운 Ken Burns 효과
            vf = (
                f"scale={scaled_w}:{scaled_h}:flags=lanczos,"
                f"zoompan=z='{z_expr}':"
                f"x='{x_expr}':"
                f"y='{y_expr}':"
                f"d={total_frames}:"
                f"s={width}x{height}:"
                f"fps={fps}"
            )
        else:
            # 단순 스케일링 (Ken Burns 비활성화)
            vf = f"scale={width}:{height}:force_original_aspect_ratio=decrease,pad={width}:{height}:(ow-iw)/2:(oh-ih)/2:black"

        # 비주얼 전용 씬 클립 생성 (무음 오디오 트랙 포함 - xfade 호환성)
        # audio_path가 있어도 비주얼 클립에는 포함하지 않음
        # 나레이션 오디오는 별도로 믹싱됨
        cmd = [
            "ffmpeg", "-y",
            "-loop", "1",
            "-i", str(image_path),
            "-f", "lavfi",
            "-i", "anullsrc=r=44100:cl=stereo",
            "-vf", vf,
            "-c:v", "libx264",
            "-tune", "stillimage",
            "-c:a", "aac",
            "-pix_fmt", "yuv420p",
            "-t", str(duration),
            str(output_path),
            ]

        await self._run_ffmpeg(cmd)

    async def _create_video_scene_clip(
        self,
        video_path: Path,
        audio_path: Optional[Path],
        output_path: Path,
        duration: float,
        width: int,
        height: int,
    ):
        """개별 씬 클립 생성 (비주얼 전용).

        비디오 트랙에는 비주얼만 포함하고, 오디오는 별도로 믹싱됩니다.
        xfade 전환을 위해 무음 오디오 트랙을 포함합니다.
        비디오가 짧으면 마지막 프레임으로 확장합니다.
        """
        # 비디오를 영상 크기에 맞춤 + 길이 조정
        vf = f"scale={width}:{height}:force_original_aspect_ratio=decrease,pad={width}:{height}:(ow-iw)/2:(oh-ih)/2:black"

        # 원본 비디오 길이 확인
        video_duration = await self._get_video_duration(video_path)

        # 비디오가 목표 duration보다 짧으면 마지막 프레임으로 확장
        if video_duration < duration:
            extra_time = duration - video_duration
            vf = f"scale={width}:{height}:force_original_aspect_ratio=decrease,pad={width}:{height}:(ow-iw)/2:(oh-ih)/2:black,tpad=stop_mode=clone:stop_duration={extra_time}"

        # 비주얼 전용 클립 (무음 오디오 포함 - xfade 호환성)
        # audio_path가 있어도 비주얼 클립에는 포함하지 않음
        # 나레이션 오디오는 별도로 믹싱됨
        cmd = [
            "ffmpeg", "-y",
            "-i", str(video_path),
            "-f", "lavfi",
            "-i", "anullsrc=r=44100:cl=stereo",
            "-vf", vf,
            "-map", "0:v",
            "-map", "1:a",
            "-c:v", "libx264",
            "-c:a", "aac",
            "-pix_fmt", "yuv420p",
            "-t", str(duration),
            "-shortest",
            str(output_path),
        ]

        await self._run_ffmpeg(cmd)

    async def _create_opening_clip(
        self,
        media_path: Path,
        output_path: Path,
        duration: float,
        width: int,
        height: int,
        title: str = "",
        topic: str = "",
        media_type: str = "image",  # "image" or "video"
    ):
        """
        오프닝 클립 생성 (0-3초) - doopedia 레퍼런스 스타일 v2.

        레퍼런스 분석 결과 (tests/refdata_video 기반):
        - doopedia 로고 (상단 중앙, 컬러 유지)
        - 컬러 도트 3개씩 (로고 양쪽: 파랑/청록/초록)
        - 둥근 모서리 **파란색** 테두리 프레임
        - 재생 버튼 (▶) 반투명 원형 배경
        - 서브 텍스트 (작은 흰색, 키워드 위)
        - 메인 키워드 (**올리브/머스타드색** 배경 + 굵은 흰색 폰트)
        - 0-2.5초: 흑백 + 블러 + 모든 UI 요소
        - 2.5-3초: 흑백→컬러 전환, UI 페이드아웃

        Args:
            media_path: 입력 미디어 경로 (이미지 또는 비디오)
            output_path: 출력 파일 경로
            duration: 클립 길이 (초)
            width: 출력 너비
            height: 출력 높이
            title: 제목 텍스트 (부제목으로 사용)
            topic: 주제 텍스트 (메인 키워드)
            media_type: "image" 또는 "video"
        """
        fps = 25
        frame_count = int(duration * fps)

        # 단계별 프레임 계산
        text_anim_start = int(0.15 * fps)  # 0.15초: 텍스트 애니메이션 시작
        phase3_end = int(2.5 * fps)        # 2.5초: 컬러 전환 시작
        fade_start = int(2.3 * fps)        # 2.3초: UI 페이드아웃 시작

        # 텍스트 준비 (topic = 메인 키워드, title = 부제목)
        main_keyword = topic if topic else (title if title else "")
        subtitle_text = title if (title and topic and title != topic) else ""

        # 메인 키워드를 2줄로 분리 (5자 이상이면)
        if len(main_keyword) > 5:
            # 공백 기준으로 분할, 없으면 중간에서 분할
            space_pos = main_keyword.find(' ')
            if space_pos > 0 and space_pos < len(main_keyword) - 1:
                keyword_line1 = main_keyword[:space_pos].strip()
                keyword_line2 = main_keyword[space_pos:].strip()
            else:
                mid = len(main_keyword) * 2 // 5  # 윗줄 더 짧게 (40%)
                keyword_line1 = main_keyword[:mid].strip()
                keyword_line2 = main_keyword[mid:].strip()
        else:
            keyword_line1 = main_keyword
            keyword_line2 = ""

        # 폰트 경로 (macOS 시스템 폰트)
        font_path = "/System/Library/Fonts/AppleSDGothicNeo.ttc"

        # ===== 레이아웃 계산 (레퍼런스 기반) =====
        # 프레임: 파란색, 얇은 테두리
        frame_x = int(width * 0.06)
        frame_y = int(height * 0.12)
        frame_w = int(width * 0.88)
        frame_h = int(height * 0.60)
        frame_thickness = 2

        # 재생 버튼: 프레임 내 상단 중앙
        play_x = width // 2
        play_y = int(height * 0.26)
        play_circle_r = int(height * 0.035)

        # 서브 텍스트 위치 (키워드 위)
        subtitle_y = int(height * 0.38)
        sub_font_size = int(height * 0.028)  # 작은 폰트

        # 메인 키워드 위치 (화면 중앙)
        keyword_y = int(height * 0.44)
        main_font_size = int(height * 0.075)  # 레퍼런스처럼 크게

        # ===== 필터 체인 구성 =====
        vf_parts = []

        # 1. 기본 스케일링 + 줌인 효과
        if media_type == "video":
            vf_parts.append(
                f"scale={width}:{height}:force_original_aspect_ratio=decrease,"
                f"pad={width}:{height}:(ow-iw)/2:(oh-ih)/2:black"
            )
        else:
            # 이미지: zoompan으로 Ken Burns 효과
            vf_parts.append(
                f"scale={int(width * 1.15)}:{int(height * 1.15)},"
                f"zoompan=z='1.0+0.05*on/{frame_count}':d={frame_count}:"
                f"x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':s={width}x{height}:fps={fps}"
            )

        # 2. 흑백 → 컬러 전환 (부드러운 전환)
        # FFmpeg filter_complex 내 표현식에서 쉼표는 \,로 이스케이프
        vf_parts.append(
            f"hue=s=if(lt(n\\,{phase3_end})\\,0\\,min(1\\,(n-{phase3_end})/15))"
        )

        # 3. 살짝 블러 효과 (오프닝 동안만)
        vf_parts.append(
            f"gblur=sigma=if(lt(n\\,{phase3_end})\\,1.5\\,max(0\\,1.5-(n-{phase3_end})*0.15))"
        )

        # 4. 둥근 프레임 (파란색 테두리) - 레퍼런스와 동일
        frame_color = "0x5B8BD9"  # 파란색 (레퍼런스)
        # 상단
        vf_parts.append(
            f"drawbox=x={frame_x}:y={frame_y}:"
            f"w={frame_w}:h={frame_thickness}:"
            f"color={frame_color}@0.8:t=fill:enable=lt(n\\,{fade_start})"
        )
        # 하단
        vf_parts.append(
            f"drawbox=x={frame_x}:y={frame_y + frame_h}:"
            f"w={frame_w}:h={frame_thickness}:"
            f"color={frame_color}@0.8:t=fill:enable=lt(n\\,{fade_start})"
        )
        # 좌측
        vf_parts.append(
            f"drawbox=x={frame_x}:y={frame_y}:"
            f"w={frame_thickness}:h={frame_h}:"
            f"color={frame_color}@0.8:t=fill:enable=lt(n\\,{fade_start})"
        )
        # 우측
        vf_parts.append(
            f"drawbox=x={frame_x + frame_w}:y={frame_y}:"
            f"w={frame_thickness}:h={frame_h}:"
            f"color={frame_color}@0.8:t=fill:enable=lt(n\\,{fade_start})"
        )

        # 5. 재생 버튼 (원형 배경 + ▶)
        # 반투명 원형 배경
        vf_parts.append(
            f"drawbox=x={play_x - play_circle_r}:y={play_y - play_circle_r}:"
            f"w={play_circle_r * 2}:h={play_circle_r * 2}:"
            f"color=0x808080@0.5:t=fill:enable=lt(n\\,{fade_start})"
        )
        vf_parts.append(
            f"drawtext=text='▶':fontsize={int(height * 0.035)}:"
            f"fontcolor=white@0.9:"
            f"x={play_x - int(height * 0.012)}:y={play_y - int(height * 0.018)}:"
            f"enable=lt(n\\,{fade_start})"
        )

        # 6. 컬러 도트 (로고 양쪽 장식) - 레퍼런스와 동일한 색상
        dot_y = int(height * 0.055)
        dot_size = int(width * 0.022)  # 약간 더 큼
        dot_spacing = int(width * 0.032)
        # 파랑 → 청록 → 초록 순서
        dot_colors = ["0x4285F4", "0x00BFA5", "0x34A853"]
        for i, color in enumerate(dot_colors):
            # 왼쪽 도트
            left_x = int(width * 0.065) + i * dot_spacing
            vf_parts.append(
                f"drawbox=x={left_x}:y={dot_y}:w={dot_size}:h={dot_size}:"
                f"color={color}@0.95:t=fill:enable=lt(n\\,{fade_start})"
            )
            # 오른쪽 도트
            right_x = int(width * 0.935) - (2 - i) * dot_spacing - dot_size
            vf_parts.append(
                f"drawbox=x={right_x}:y={dot_y}:w={dot_size}:h={dot_size}:"
                f"color={color}@0.95:t=fill:enable=lt(n\\,{fade_start})"
            )

        # 7. 서브 텍스트 (키워드 위, 작은 흰색 텍스트)
        if subtitle_text:
            escaped_subtitle = subtitle_text.replace("'", "\\'").replace(":", "\\:")
            vf_parts.append(
                f"drawtext=text='{escaped_subtitle}':"
                f"fontfile={font_path}:fontsize={sub_font_size}:"
                f"fontcolor=white:"
                f"x=(w-text_w)/2:y={subtitle_y}:"
                f"shadowcolor=black@0.5:shadowx=2:shadowy=2:"
                f"enable=gte(n\\,{text_anim_start})*lt(n\\,{phase3_end})"
            )

        # 8. 메인 키워드 (올리브/머스타드색 배경 + 굵은 흰색 폰트)
        # 레퍼런스 색상: 올리브/머스타드 (#8B7355 또는 #7D6B4F)
        keyword_bg_color = "0x4F6B7D"  # BGR: 올리브/머스타드 계열
        if keyword_line1:
            box_padding_x = int(width * 0.04)
            box_padding_y = int(height * 0.008)
            char_width = int(main_font_size * 0.85)

            # 첫째 줄 배경 박스
            box1_w = min(len(keyword_line1) * char_width + box_padding_x * 2, width - 100)
            box1_h = int(main_font_size * 1.25)
            box1_x = (width - box1_w) // 2
            box1_y = keyword_y - box_padding_y

            vf_parts.append(
                f"drawbox=x={box1_x}:y={box1_y}:"
                f"w={box1_w}:h={box1_h}:"
                f"color={keyword_bg_color}@0.95:t=fill:"
                f"enable=gte(n\\,{text_anim_start})*lt(n\\,{phase3_end})"
            )

            escaped_keyword1 = keyword_line1.replace("'", "\\'").replace(":", "\\:")
            vf_parts.append(
                f"drawtext=text='{escaped_keyword1}':"
                f"fontfile={font_path}:fontsize={main_font_size}:"
                f"fontcolor=white:"
                f"x=(w-text_w)/2:y={keyword_y}:"
                f"shadowcolor=black@0.4:shadowx=3:shadowy=3:"
                f"enable=gte(n\\,{text_anim_start})*lt(n\\,{phase3_end})"
            )

            # 둘째 줄 (있는 경우)
            if keyword_line2:
                keyword2_y = keyword_y + box1_h + int(height * 0.008)
                box2_w = min(len(keyword_line2) * char_width + box_padding_x * 2, width - 100)
                box2_h = box1_h
                box2_x = (width - box2_w) // 2
                box2_y = keyword2_y - box_padding_y

                vf_parts.append(
                    f"drawbox=x={box2_x}:y={box2_y}:"
                    f"w={box2_w}:h={box2_h}:"
                    f"color={keyword_bg_color}@0.95:t=fill:"
                    f"enable=gte(n\\,{text_anim_start + 3})*lt(n\\,{phase3_end})"
                )

                escaped_keyword2 = keyword_line2.replace("'", "\\'").replace(":", "\\:")
                vf_parts.append(
                    f"drawtext=text='{escaped_keyword2}':"
                    f"fontfile={font_path}:fontsize={main_font_size}:"
                    f"fontcolor=white:"
                    f"x=(w-text_w)/2:y={keyword2_y}:"
                    f"shadowcolor=black@0.4:shadowx=3:shadowy=3:"
                    f"enable=gte(n\\,{text_anim_start + 3})*lt(n\\,{phase3_end})"
                )

        # 필터 체인 조합
        vf = ",".join(vf_parts)

        # 로고 이미지 경로
        logo_path = Path(__file__).parent.parent.parent / "doopedia_logo.png"

        # 로고 존재 확인 및 로깅
        logger.info(f"Opening clip: logo_path={logo_path}, exists={logo_path.exists()}")
        if not logo_path.exists():
            logger.warning(f"Doopedia logo not found at {logo_path}")

        # 로고 크기 및 위치 계산 (상단 중앙)
        logo_width = int(width * 0.22)  # 화면 너비의 22%
        logo_x = f"(main_w-overlay_w)/2"  # 중앙 정렬
        logo_y = int(height * 0.025)  # 상단에서 약간 아래

        # 이미지와 비디오에 따라 다른 FFmpeg 명령 구성
        if media_type == "video":
            # 비디오 입력 + 로고 오버레이
            if logo_path.exists():
                filter_complex = (
                    f"[0:v]{vf}[main];"
                    f"[1:v]scale={logo_width}:-1[logo];"
                    f"[main][logo]overlay={logo_x}:{logo_y}:enable='lt(t,{duration - 0.3})'[outv]"
                )
                cmd = [
                    "ffmpeg", "-y",
                    "-i", str(media_path),
                    "-i", str(logo_path),
                    "-f", "lavfi",
                    "-i", "anullsrc=r=44100:cl=stereo",
                    "-filter_complex", filter_complex,
                    "-map", "[outv]",
                    "-map", "2:a",
                    "-c:v", "libx264",
                    "-crf", "23",
                    "-c:a", "aac",
                    "-pix_fmt", "yuv420p",
                    "-t", str(duration),
                    "-shortest",
                    str(output_path),
                ]
            else:
                # 로고 없이 기존 방식
                cmd = [
                    "ffmpeg", "-y",
                    "-i", str(media_path),
                    "-f", "lavfi",
                    "-i", "anullsrc=r=44100:cl=stereo",
                    "-vf", vf,
                    "-c:v", "libx264",
                    "-crf", "23",
                    "-c:a", "aac",
                    "-pix_fmt", "yuv420p",
                    "-t", str(duration),
                    "-shortest",
                    str(output_path),
                ]
        else:
            # 이미지 입력 + 로고 오버레이
            if logo_path.exists():
                filter_complex = (
                    f"[0:v]{vf}[main];"
                    f"[1:v]scale={logo_width}:-1[logo];"
                    f"[main][logo]overlay={logo_x}:{logo_y}:enable='lt(t,{duration - 0.3})'[outv]"
                )
                cmd = [
                    "ffmpeg", "-y",
                    "-loop", "1",
                    "-i", str(media_path),
                    "-i", str(logo_path),
                    "-f", "lavfi",
                    "-i", "anullsrc=r=44100:cl=stereo",
                    "-filter_complex", filter_complex,
                    "-map", "[outv]",
                    "-map", "2:a",
                    "-c:v", "libx264",
                    "-crf", "23",
                    "-tune", "stillimage",
                    "-c:a", "aac",
                    "-pix_fmt", "yuv420p",
                    "-t", str(duration),
                    str(output_path),
                ]
            else:
                # 로고 없이 기존 방식
                cmd = [
                    "ffmpeg", "-y",
                    "-loop", "1",
                    "-i", str(media_path),
                    "-f", "lavfi",
                    "-i", "anullsrc=r=44100:cl=stereo",
                    "-vf", vf,
                    "-c:v", "libx264",
                    "-crf", "23",
                    "-tune", "stillimage",
                    "-c:a", "aac",
                    "-pix_fmt", "yuv420p",
                    "-t", str(duration),
                    str(output_path),
                ]

        await self._run_ffmpeg(cmd)

    async def _create_closing_clip(
        self,
        media_path: Path,
        output_path: Path,
        duration: float,
        width: int,
        height: int,
        title: str = "",
        media_type: str = "image",
    ):
        """
        클로징 클립 생성 (마지막 2-3초).

        레퍼런스 분석 결과:
        - 로고 + 다음 영상 안내 텍스트
        - 배경 어두워지며 로고 강조

        Args:
            media_path: 입력 미디어 경로 (이미지 또는 비디오)
            output_path: 출력 파일 경로
            duration: 클립 길이 (초)
            width: 출력 너비
            height: 출력 높이
            title: 제목 텍스트
            media_type: "image" 또는 "video"
        """
        fps = 25
        frame_count = int(duration * fps)

        # 폰트 경로 (macOS 시스템 폰트)
        font_path = "/System/Library/Fonts/AppleSDGothicNeo.ttc"

        # 필터 체인 구성
        vf_parts = []

        # 1. 기본 스케일링
        if media_type == "video":
            vf_parts.append(
                f"scale={width}:{height}:force_original_aspect_ratio=decrease,"
                f"pad={width}:{height}:(ow-iw)/2:(oh-ih)/2:black"
            )
        else:
            vf_parts.append(
                f"scale={int(width * 1.1)}:{int(height * 1.1)},"
                f"zoompan=z='1.0':d={frame_count}:"
                f"x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':s={width}x{height}:fps={fps}"
            )

        # 2. 어두운 오버레이 (고정 값 - FFmpeg 7.1+에서 동적 alpha 미지원)
        vf_parts.append(
            f"drawbox=x=0:y=0:w={width}:h={height}:"
            f"color=black@0.5:t=fill"
        )

        # 3. 다음 영상 안내 텍스트 (Export 해상도 기준 폰트 크기)
        closing_font_size = int(height * 0.028)  # 1920 기준 ~54px
        closing_y = int(height * 0.75)
        vf_parts.append(
            f"drawtext=text='다음 영상을 기대해주세요':"
            f"fontfile={font_path}:fontsize={closing_font_size}:"
            f"fontcolor=white:"
            f"x='(w-text_w)/2':y={closing_y}:"
            f"shadowcolor=black@0.5:shadowx=2:shadowy=2"
        )

        # 4. 채널명 또는 제목 (Export 해상도 기준 폰트 크기)
        if title:
            title_font_size = int(height * 0.02)  # 1920 기준 ~38px
            escaped_title = title.replace("'", "\\'").replace(":", "\\:")
            vf_parts.append(
                f"drawtext=text='{escaped_title}':"
                f"fontfile={font_path}:fontsize={title_font_size}:"
                f"fontcolor=white@0.8:"
                f"x='(w-text_w)/2':y={closing_y + int(height * 0.04)}:"
                f"shadowcolor=black@0.3:shadowx=1:shadowy=1"
            )

        vf = ",".join(vf_parts)

        # 로고 이미지 경로
        logo_path = Path(__file__).parent.parent.parent / "doopedia_logo.png"

        # 로고 크기 및 위치 (클로징에서는 더 크게)
        logo_width = int(width * 0.35)  # 화면 너비의 35%
        logo_x = "(main_w-overlay_w)/2"
        logo_y = int(height * 0.35)  # 화면 중앙 상단

        if media_type == "video":
            if logo_path.exists():
                filter_complex = (
                    f"[0:v]{vf}[main];"
                    f"[1:v]scale={logo_width}:-1[logo];"
                    f"[main][logo]overlay={logo_x}:{logo_y}[outv]"
                )
                cmd = [
                    "ffmpeg", "-y",
                    "-i", str(media_path),
                    "-i", str(logo_path),
                    "-f", "lavfi",
                    "-i", "anullsrc=r=44100:cl=stereo",
                    "-filter_complex", filter_complex,
                    "-map", "[outv]",
                    "-map", "2:a",
                    "-c:v", "libx264",
                    "-c:a", "aac",
                    "-pix_fmt", "yuv420p",
                    "-t", str(duration),
                    "-shortest",
                    str(output_path),
                ]
            else:
                cmd = [
                    "ffmpeg", "-y",
                    "-i", str(media_path),
                    "-f", "lavfi",
                    "-i", "anullsrc=r=44100:cl=stereo",
                    "-vf", vf,
                    "-c:v", "libx264",
                    "-c:a", "aac",
                    "-pix_fmt", "yuv420p",
                    "-t", str(duration),
                    "-shortest",
                    str(output_path),
                ]
        else:
            if logo_path.exists():
                filter_complex = (
                    f"[0:v]{vf}[main];"
                    f"[1:v]scale={logo_width}:-1[logo];"
                    f"[main][logo]overlay={logo_x}:{logo_y}[outv]"
                )
                cmd = [
                    "ffmpeg", "-y",
                    "-loop", "1",
                    "-i", str(media_path),
                    "-i", str(logo_path),
                    "-f", "lavfi",
                    "-i", "anullsrc=r=44100:cl=stereo",
                    "-filter_complex", filter_complex,
                    "-map", "[outv]",
                    "-map", "2:a",
                    "-c:v", "libx264",
                    "-tune", "stillimage",
                    "-c:a", "aac",
                    "-pix_fmt", "yuv420p",
                    "-t", str(duration),
                    str(output_path),
                ]
            else:
                cmd = [
                    "ffmpeg", "-y",
                    "-loop", "1",
                    "-i", str(media_path),
                    "-f", "lavfi",
                    "-i", "anullsrc=r=44100:cl=stereo",
                    "-vf", vf,
                    "-c:v", "libx264",
                    "-tune", "stillimage",
                    "-c:a", "aac",
                    "-pix_fmt", "yuv420p",
                    "-t", str(duration),
                    str(output_path),
                ]

        await self._run_ffmpeg(cmd)

    async def _concat_with_transitions(
        self,
        scene_clips: list[Path],
        output_path: Path,
        transition_duration: float = 0.5,
        scene_transitions: list = None,
    ):
        """
        씬 클립들을 전환 효과와 함께 연결.

        FFmpeg xfade 필터 사용.
        지원 전환 효과: fade, wipeleft, wiperight, wipeup, wipedown,
                       slideleft, slideright, slideup, slidedown,
                       circlecrop, rectcrop, distance, fadeblack, fadewhite,
                       radial, smoothleft, smoothright, smoothup, smoothdown,
                       circleopen, circleclose, vertopen, vertclose,
                       horzopen, horzclose, dissolve, pixelize, diagtl, diagtr,
                       diagbl, diagbr, hlslice, hrslice, vuslice, vdslice

        Args:
            scene_clips: 씬 클립 파일 경로 리스트
            output_path: 출력 파일 경로
            transition_duration: 전환 시간 (초)
            scene_transitions: 각 씬의 전환 효과 정보 [{transition_in, transition_out}, ...]
        """
        if len(scene_clips) < 2:
            raise ValueError("At least 2 clips required for transitions")

        scene_transitions = scene_transitions or []

        # 각 클립의 duration 가져오기
        clip_durations = []
        for clip in scene_clips:
            duration = await self._get_video_duration(clip)
            clip_durations.append(duration)

        # 전환 효과 이름 매핑 (디렉터 지정 -> FFmpeg xfade)
        transition_map = {
            "fade": "fade",
            "cut": "fade",  # cut은 0초 전환이지만, 안전하게 fade 사용
            "dissolve": "dissolve",
            "wipe_left": "wipeleft",
            "wipe_right": "wiperight",
            "slide_left": "slideleft",
            "slide_right": "slideright",
            "zoom_blur": "fadeblack",  # 줌 블러는 fadeblack으로 대체
            "fade_black": "fadeblack",
            "fade_white": "fadewhite",
            "circle": "circleopen",
            "radial": "radial",
        }

        # 기본 전환 효과 (폴백)
        default_effects = ["fade", "fadeblack", "dissolve", "wipeleft", "slideright"]

        inputs = []
        for clip in scene_clips:
            inputs.extend(["-i", str(clip)])

        # 복잡한 필터 구성
        filter_parts = []
        audio_filter_parts = []

        # 각 입력 스트림을 동일한 timebase로 표준화 (xfade 호환성)
        # fps=25, settb=1/25000으로 통일하여 timebase 불일치 문제 해결
        normalize_parts = []
        for i in range(len(scene_clips)):
            normalize_parts.append(
                f"[{i}:v]fps=25,settb=1/25000,format=yuv420p[v{i}_norm]"
            )
            normalize_parts.append(
                f"[{i}:a]aresample=44100,aformat=sample_fmts=fltp:channel_layouts=stereo[a{i}_norm]"
            )

        # 첫 번째 클립을 시작으로 (표준화된 스트림 사용)
        current_video = "[v0_norm]"
        current_audio = "[a0_norm]"

        for i in range(1, len(scene_clips)):
            # 이전 클립들의 총 길이에서 전환 시간을 뺀 offset
            prev_total = sum(clip_durations[:i]) - (transition_duration * (i - 1)) if i > 1 else clip_durations[0]
            offset = prev_total - transition_duration

            # 디렉터 지정 전환 효과 사용 (transition_out of prev + transition_in of current)
            # 이전 씬의 transition_out 사용
            if i - 1 < len(scene_transitions):
                director_effect = scene_transitions[i - 1].get("transition_out", "fade")
            elif i < len(scene_transitions):
                director_effect = scene_transitions[i].get("transition_in", "fade")
            else:
                director_effect = "fade"

            # FFmpeg 효과로 매핑
            effect = transition_map.get(director_effect, default_effects[i % len(default_effects)])

            # 비디오 전환 (표준화된 스트림 사용)
            next_video = f"[v{i}_norm]"
            out_video = f"[v{i}]"
            filter_parts.append(
                f"{current_video}{next_video}xfade=transition={effect}:duration={transition_duration}:offset={offset}{out_video}"
            )
            current_video = out_video

            # 오디오 크로스페이드 (표준화된 스트림 사용)
            next_audio = f"[a{i}_norm]"
            out_audio = f"[a{i}]"
            audio_filter_parts.append(
                f"{current_audio}{next_audio}acrossfade=d={transition_duration}:c1=tri:c2=tri{out_audio}"
            )
            current_audio = out_audio

        # 최종 필터 조합 (표준화 + xfade + 오디오)
        normalize_filter = ";".join(normalize_parts)
        video_filter = ";".join(filter_parts)
        audio_filter = ";".join(audio_filter_parts)
        full_filter = f"{normalize_filter};{video_filter};{audio_filter}"

        cmd = [
            "ffmpeg", "-y",
            *inputs,
            "-filter_complex", full_filter,
            "-map", current_video,
            "-map", current_audio,
            "-c:v", "libx264",
            "-preset", "fast",
            "-crf", "23",
            "-c:a", "aac",
            "-b:a", "192k",
            "-movflags", "+faststart",
            str(output_path),
        ]

        await self._run_ffmpeg(cmd)

    async def _get_video_duration(self, video_path: Path) -> float:
        """비디오 파일의 duration을 가져옴."""
        cmd = [
            "ffprobe",
            "-v", "error",
            "-show_entries", "format=duration",
            "-of", "default=noprint_wrappers=1:nokey=1",
            str(video_path),
        ]

        loop = asyncio.get_event_loop()
        result = await loop.run_in_executor(
            None,
            lambda: subprocess.run(cmd, capture_output=True, text=True)
        )

        if result.returncode == 0 and result.stdout.strip():
            return float(result.stdout.strip())
        return 5.0  # 기본값

    async def _run_ffmpeg(self, cmd: list[str]):
        """FFmpeg 명령어 비동기 실행."""
        # 전체 명령어 로그 (디버깅용)
        logger.info(f"Running FFmpeg: {' '.join(cmd)}")

        loop = asyncio.get_event_loop()
        result = await loop.run_in_executor(
            None,
            lambda: subprocess.run(cmd, capture_output=True, text=True)
        )

        if result.returncode != 0:
            # 전체 stderr 로그 출력
            logger.error(f"FFmpeg error (returncode={result.returncode}):")
            logger.error(f"stderr: {result.stderr}")
            raise RuntimeError(f"FFmpeg failed: {result.stderr[-500:]}")


# Singleton instance
shorts_orchestrator = ShortsOrchestrator()
