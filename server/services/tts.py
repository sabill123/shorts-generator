"""Text-to-Speech service using OpenAI and ElevenLabs.

숏폼 영상에 적합한 자연스러운 TTS 생성을 위한 서비스.
- OpenAI TTS-1-HD: 고품질, 하지만 다소 기계적
- ElevenLabs: 가장 자연스러운 음성 (권장)

ElevenLabs 음성 모델 (사용자 지정):
- 10대 여성 밝고 명랑: B8gJV1IhpuegLxdpXFOE
- 노인 남성 낮고 진지: NOpBlnGInO9m6vDvFkFC
- 20대 여성 아나운서: uyVNoMrnUku1dZyVEXwD
"""

import asyncio
from pathlib import Path
from typing import Optional, Literal

from openai import OpenAI
import httpx

from core.config import settings
from core.logging import logger


# ElevenLabs 사용자 지정 한국어 음성 모델
ELEVENLABS_VOICES = {
    # 사용자 지정 음성 모델 (주요 사용)
    "teen_female_bright": "B8gJV1IhpuegLxdpXFOE",    # 10대 여성 밝고 명랑
    "elder_male_serious": "NOpBlnGInO9m6vDvFkFC",   # 노인 남성 낮고 진지
    "adult_female_announcer": "uyVNoMrnUku1dZyVEXwD",  # 20대 여성 아나운서
    # 주제별 기본 매핑
    "education": "uyVNoMrnUku1dZyVEXwD",     # 교육: 아나운서 스타일
    "entertainment": "B8gJV1IhpuegLxdpXFOE", # 엔터테인먼트: 밝고 명랑
    "history": "NOpBlnGInO9m6vDvFkFC",       # 역사/다큐: 진지한 톤
    "science": "uyVNoMrnUku1dZyVEXwD",       # 과학: 정확한 발음
    "health": "uyVNoMrnUku1dZyVEXwD",        # 건강: 신뢰감 있는 발음
    "culture": "B8gJV1IhpuegLxdpXFOE",       # 문화: 친근한 톤
    # 기본값
    "default": "uyVNoMrnUku1dZyVEXwD",  # 기본값: 아나운서 스타일
}

# 음성 모델 정보 (UI 표시용)
ELEVENLABS_VOICE_INFO = {
    "B8gJV1IhpuegLxdpXFOE": {
        "name": "10대 여성 (밝고 명랑)",
        "description": "밝고 에너지 넘치는 젊은 여성 음성. 엔터테인먼트, 문화 콘텐츠에 적합",
        "tags": ["young", "bright", "energetic", "female"],
        "best_for": ["entertainment", "culture", "lifestyle"],
    },
    "NOpBlnGInO9m6vDvFkFC": {
        "name": "노인 남성 (낮고 진지)",
        "description": "깊고 신뢰감 있는 남성 음성. 역사, 다큐멘터리 콘텐츠에 적합",
        "tags": ["mature", "deep", "serious", "male"],
        "best_for": ["history", "documentary", "nature"],
    },
    "uyVNoMrnUku1dZyVEXwD": {
        "name": "20대 여성 (아나운서)",
        "description": "정확하고 또렷한 발음의 전문 아나운서 스타일. 교육, 과학 콘텐츠에 적합",
        "tags": ["professional", "clear", "announcer", "female"],
        "best_for": ["education", "science", "health", "technology"],
    },
}

# 주제 카테고리별 음성 자동 선택 매핑
TOPIC_CATEGORY_VOICE_MAP = {
    "기술": "uyVNoMrnUku1dZyVEXwD",      # 아나운서
    "과학": "uyVNoMrnUku1dZyVEXwD",      # 아나운서
    "자연": "NOpBlnGInO9m6vDvFkFC",      # 진지한 남성
    "의학": "uyVNoMrnUku1dZyVEXwD",      # 아나운서
    "건강": "uyVNoMrnUku1dZyVEXwD",      # 아나운서
    "역사": "NOpBlnGInO9m6vDvFkFC",      # 진지한 남성
    "문화": "B8gJV1IhpuegLxdpXFOE",      # 밝은 여성
    "환경": "NOpBlnGInO9m6vDvFkFC",      # 진지한 남성
    "에너지": "uyVNoMrnUku1dZyVEXwD",    # 아나운서
    "일반": "uyVNoMrnUku1dZyVEXwD",      # 아나운서
    "엔터테인먼트": "B8gJV1IhpuegLxdpXFOE",  # 밝은 여성
    "라이프스타일": "B8gJV1IhpuegLxdpXFOE",  # 밝은 여성
}

# OpenAI 음성 특성
OPENAI_VOICE_CHARACTERISTICS = {
    "alloy": "중성적, 차분한",
    "echo": "남성적, 깊은",
    "fable": "영국식, 내레이션",
    "onyx": "남성적, 권위있는",
    "nova": "여성적, 밝고 친근한 (숏폼 추천)",
    "shimmer": "여성적, 부드러운",
}


class TTSService:
    """Text-to-Speech service optimized for short-form videos."""

    def __init__(self):
        """Initialize TTS service."""
        self.openai_client = OpenAI(api_key=settings.openai_api_key)
        self.elevenlabs_key = getattr(settings, 'elevenlabs_api_key', None)

    def get_voice_for_topic(self, topic_category: str) -> str:
        """
        주제 카테고리에 맞는 최적의 음성 ID를 반환합니다.

        Args:
            topic_category: 주제 카테고리 (기술, 과학, 자연, 역사, 문화 등)

        Returns:
            ElevenLabs voice ID
        """
        return TOPIC_CATEGORY_VOICE_MAP.get(topic_category, ELEVENLABS_VOICES["default"])

    def get_voice_info(self, voice_id: str) -> dict:
        """
        음성 ID에 대한 정보를 반환합니다.

        Args:
            voice_id: ElevenLabs voice ID

        Returns:
            음성 정보 딕셔너리
        """
        return ELEVENLABS_VOICE_INFO.get(voice_id, {
            "name": "Unknown",
            "description": "Unknown voice",
            "tags": [],
            "best_for": [],
        })

    async def generate_for_topic(
        self,
        text: str,
        topic_category: str,
        output_path: Path = None,
    ) -> dict:
        """
        주제 카테고리에 맞는 음성으로 TTS를 생성합니다.

        Args:
            text: 변환할 텍스트
            topic_category: 주제 카테고리
            output_path: 출력 파일 경로

        Returns:
            Dict with audio file info
        """
        voice_id = self.get_voice_for_topic(topic_category)
        voice_info = self.get_voice_info(voice_id)

        logger.info(f"Generating TTS for topic '{topic_category}' using voice: {voice_info['name']}")

        return await self.generate_elevenlabs(
            text=text,
            voice_id=voice_id,
            output_path=output_path,
        )

    async def generate_natural(
        self,
        text: str,
        style: str = "casual",
        output_path: Path = None,
        prefer_elevenlabs: bool = True,
        topic_category: str = None,
    ) -> dict:
        """
        Generate natural-sounding speech optimized for short-form videos.

        Args:
            text: Text to convert (should be conversational Korean)
            style: Speech style (casual, excited, mysterious, dramatic)
            output_path: Path to save audio file
            prefer_elevenlabs: Use ElevenLabs if available (more natural)
            topic_category: 주제 카테고리 (지정 시 해당 카테고리에 맞는 음성 사용)

        Returns:
            Dict with audio file info
        """
        logger.info(f"Generating natural TTS: style={style}, prefer_elevenlabs={prefer_elevenlabs}")

        # ElevenLabs가 설정되어 있고 선호하면 사용
        if prefer_elevenlabs and self.elevenlabs_key:
            try:
                # 주제 카테고리가 지정된 경우 해당 음성 사용
                if topic_category:
                    voice_id = self.get_voice_for_topic(topic_category)
                else:
                    voice_id = self._get_elevenlabs_voice_for_style(style)

                return await self.generate_elevenlabs(
                    text=text,
                    voice_id=voice_id,
                    output_path=output_path,
                    style=style,
                )
            except Exception as e:
                logger.warning(f"ElevenLabs failed, falling back to OpenAI: {e}")

        # OpenAI 폴백
        return await self.generate_openai(
            text=text,
            voice=self._get_openai_voice_for_style(style),
            model="tts-1-hd",  # HD 모델 사용 (더 자연스러움)
            speed=self._get_speed_for_style(style),
            output_path=output_path,
        )

    def _get_elevenlabs_voice_for_style(self, style: str) -> str:
        """Get appropriate ElevenLabs voice for style."""
        style_voice_map = {
            "casual": "B8gJV1IhpuegLxdpXFOE",        # 밝은 여성
            "excited": "B8gJV1IhpuegLxdpXFOE",       # 밝은 여성
            "mysterious": "NOpBlnGInO9m6vDvFkFC",   # 진지한 남성
            "dramatic": "NOpBlnGInO9m6vDvFkFC",     # 진지한 남성
            "informative": "uyVNoMrnUku1dZyVEXwD",  # 아나운서
            "professional": "uyVNoMrnUku1dZyVEXwD", # 아나운서
        }
        return style_voice_map.get(style, ELEVENLABS_VOICES["default"])

    def _get_openai_voice_for_style(self, style: str) -> str:
        """Get appropriate OpenAI voice for style."""
        style_voice_map = {
            "casual": "nova",      # 친근하고 밝은
            "excited": "nova",     # 에너지 넘치는
            "mysterious": "onyx",  # 깊고 미스터리한
            "dramatic": "echo",    # 극적인
            "informative": "alloy", # 중립적 정보 전달
        }
        return style_voice_map.get(style, "nova")

    def _get_speed_for_style(self, style: str) -> float:
        """Get appropriate speech speed for style."""
        style_speed_map = {
            "casual": 1.1,      # 약간 빠르게 (숏폼 특성)
            "excited": 1.15,   # 더 빠르게
            "mysterious": 0.95, # 약간 느리게
            "dramatic": 1.0,   # 보통
            "informative": 1.05, # 약간 빠르게
        }
        return style_speed_map.get(style, 1.1)

    async def generate_openai(
        self,
        text: str,
        voice: str = "nova",
        model: str = "tts-1-hd",
        speed: float = 1.1,
        output_path: Path = None,
    ) -> dict:
        """
        Generate speech using OpenAI TTS.

        Args:
            text: Text to convert to speech
            voice: Voice ID (alloy, echo, fable, onyx, nova, shimmer)
            model: Model to use (tts-1, tts-1-hd) - HD is more natural
            speed: Speech speed (0.25 to 4.0) - 1.1 recommended for shorts
            output_path: Path to save audio file

        Returns:
            Dict with audio file info
        """
        logger.info(f"Generating OpenAI TTS: voice={voice}, model={model}, speed={speed}")

        loop = asyncio.get_event_loop()

        def _generate():
            response = self.openai_client.audio.speech.create(
                model=model,
                voice=voice,
                input=text,
                speed=speed,
            )
            return response

        response = await loop.run_in_executor(None, _generate)

        # Save to file
        if output_path:
            output_path.parent.mkdir(parents=True, exist_ok=True)
            response.stream_to_file(str(output_path))

        # Estimate duration based on Korean text
        # Korean speaking rate is about 3.5-4 syllables per second
        # Rough estimation: 1 Korean character ≈ 0.25-0.3 seconds
        korean_chars = sum(1 for c in text if '\uac00' <= c <= '\ud7a3')
        other_chars = len(text) - korean_chars
        # Korean syllables speak faster, estimate duration
        estimated_duration = (korean_chars * 0.25 + other_chars * 0.1) / speed

        return {
            "path": str(output_path) if output_path else None,
            "duration": max(1.0, estimated_duration),  # Minimum 1 second
            "voice": voice,
            "model": model,
            "speed": speed,
            "provider": "openai",
        }

    async def generate_elevenlabs(
        self,
        text: str,
        voice_id: str = "uyVNoMrnUku1dZyVEXwD",  # 기본: 아나운서 스타일
        output_path: Path = None,
        model_id: str = "eleven_multilingual_v2",
        stability: float = 0.5,
        similarity_boost: float = 0.8,
        style: str = "casual",
    ) -> dict:
        """
        Generate speech using ElevenLabs (most natural TTS).

        Args:
            text: Text to convert to speech
            voice_id: ElevenLabs voice ID
                - B8gJV1IhpuegLxdpXFOE: 10대 여성 밝고 명랑
                - NOpBlnGInO9m6vDvFkFC: 노인 남성 낮고 진지
                - uyVNoMrnUku1dZyVEXwD: 20대 여성 아나운서
            output_path: Path to save audio file
            model_id: Model to use (eleven_multilingual_v2 for Korean)
            stability: Voice stability (0-1) - lower = more expressive
            similarity_boost: Similarity boost (0-1)
            style: Speech style for parameter adjustment

        Returns:
            Dict with audio file info
        """
        voice_info = self.get_voice_info(voice_id)
        logger.info(f"Generating ElevenLabs TTS: voice={voice_info['name']}, style={style}")

        # 한국어 발음 최적화된 파라미터 (개선된 버전)
        # - stability: 0.75-0.85 (한국어는 높은 stability가 발음 명확성에 도움)
        # - similarity_boost: 0.65-0.75 (너무 높으면 부자연스러운 억양)
        # - style: 0.15-0.25 (한국어는 낮은 값이 자연스러움, 높으면 과장된 억양)
        #
        # 한국어 특성:
        # - 음절 단위 발음 -> stability 높여서 명확하게
        # - 평음/경음/격음 구분 -> similarity_boost 적당히 낮춰서 자연스럽게
        # - 억양이 영어보다 평탄 -> style_exaggeration 낮춰서 부자연스러운 억양 방지
        style_params = {
            "casual": {"stability": 0.78, "similarity_boost": 0.70, "style_exaggeration": 0.20},
            "excited": {"stability": 0.72, "similarity_boost": 0.72, "style_exaggeration": 0.30},
            "mysterious": {"stability": 0.82, "similarity_boost": 0.65, "style_exaggeration": 0.15},
            "dramatic": {"stability": 0.75, "similarity_boost": 0.70, "style_exaggeration": 0.25},
            "professional": {"stability": 0.85, "similarity_boost": 0.72, "style_exaggeration": 0.15},
            "informative": {"stability": 0.80, "similarity_boost": 0.70, "style_exaggeration": 0.18},
        }
        params = style_params.get(style, {"stability": 0.80, "similarity_boost": 0.70, "style_exaggeration": 0.20})

        url = f"https://api.elevenlabs.io/v1/text-to-speech/{voice_id}"

        headers = {
            "Accept": "audio/mpeg",
            "Content-Type": "application/json",
            "xi-api-key": self.elevenlabs_key,
        }

        # 한국어 최적화 파라미터:
        # - 한국어는 음절 단위로 발음되므로 stability를 높여 명확하게
        # - use_speaker_boost: 발음 선명도 향상
        # - style: 너무 높으면 부자연스러운 억양 발생
        data = {
            "text": text,
            "model_id": model_id,
            "voice_settings": {
                "stability": params["stability"],
                "similarity_boost": params["similarity_boost"],
                "style": params["style_exaggeration"],
                "use_speaker_boost": True,  # 한국어 발음 명확하게
            },
        }

        async with httpx.AsyncClient() as client:
            response = await client.post(url, json=data, headers=headers, timeout=60)
            response.raise_for_status()

            if output_path:
                output_path.parent.mkdir(parents=True, exist_ok=True)
                with open(output_path, "wb") as f:
                    f.write(response.content)

        # 실제 오디오 파일에서 duration 측정 (ffprobe 사용)
        actual_duration = None
        if output_path and output_path.exists():
            actual_duration = await self._get_audio_duration(output_path)
            logger.info(f"ElevenLabs audio actual duration: {actual_duration:.3f}s")

        # 실제 duration을 측정할 수 없으면 추정값 사용
        if not actual_duration:
            korean_chars = sum(1 for c in text if '\uac00' <= c <= '\ud7a3')
            other_chars = len(text) - korean_chars
            actual_duration = max(1.0, korean_chars * 0.22 + other_chars * 0.08)
            logger.warning(f"Using estimated duration: {actual_duration:.3f}s")

        return {
            "path": str(output_path) if output_path else None,
            "duration": actual_duration,
            "voice_id": voice_id,
            "voice_name": voice_info["name"],
            "provider": "elevenlabs",
            "style": style,
        }

    async def _get_audio_duration(self, audio_path: Path) -> float:
        """
        ffprobe를 사용하여 오디오 파일의 실제 duration을 측정합니다.

        Args:
            audio_path: 오디오 파일 경로

        Returns:
            duration in seconds, or None if failed
        """
        import subprocess
        import asyncio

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
            logger.error(f"Failed to get audio duration: {e}")

        return None

    async def list_elevenlabs_voices(self) -> list[dict]:
        """List available ElevenLabs voices (custom + API voices)."""
        # 먼저 사용자 지정 음성 추가
        voices = [
            {
                "id": voice_id,
                "name": info["name"],
                "provider": "elevenlabs",
                "language": "ko",
                "description": info["description"],
                "tags": info["tags"],
                "best_for": info["best_for"],
                "is_custom": True,
            }
            for voice_id, info in ELEVENLABS_VOICE_INFO.items()
        ]

        # API에서 추가 음성 가져오기 (선택적)
        if self.elevenlabs_key:
            url = "https://api.elevenlabs.io/v1/voices"
            headers = {"xi-api-key": self.elevenlabs_key}

            try:
                async with httpx.AsyncClient() as client:
                    response = await client.get(url, headers=headers, timeout=30)
                    response.raise_for_status()
                    data = response.json()

                    # 사용자 지정 음성이 아닌 것만 추가
                    custom_ids = set(ELEVENLABS_VOICE_INFO.keys())
                    for voice in data.get("voices", []):
                        if voice["voice_id"] not in custom_ids:
                            voices.append({
                                "id": voice["voice_id"],
                                "name": voice["name"],
                                "provider": "elevenlabs",
                                "language": voice.get("labels", {}).get("language", "en"),
                                "preview_url": voice.get("preview_url"),
                                "is_custom": False,
                            })
            except Exception as e:
                logger.error(f"Failed to fetch ElevenLabs voices: {e}")

        return voices

    def get_available_voices(self) -> list[dict]:
        """사용 가능한 모든 음성 목록을 반환합니다 (동기)."""
        return [
            {
                "id": voice_id,
                "name": info["name"],
                "description": info["description"],
                "tags": info["tags"],
                "best_for": info["best_for"],
            }
            for voice_id, info in ELEVENLABS_VOICE_INFO.items()
        ]


# Singleton instance
tts_service = TTSService()
