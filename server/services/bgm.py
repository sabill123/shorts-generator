"""BGM Generation Service using Suno AI API.

[DEPRECATED] 이 서비스는 더 이상 사용되지 않습니다.
대신 bgm_selector.py를 사용하여 사전 생성된 BGM을 선택합니다.

숏폼 영상에 적합한 배경음악을 자동 생성합니다.
- LLM이 주제/내용 분석하여 최적의 BGM 스타일 프롬프트 생성
- 영상 길이에 맞는 음악 선택
- 끊김 없이 영상 전체에 재생되는 하나의 BGM
"""

import asyncio
import json
import httpx
from pathlib import Path
from typing import Optional
from datetime import datetime

from core.config import settings
from core.logging import logger


# Suno API 설정
SUNO_API_KEY = "73c87cca0129033dddf71083efece02b"
SUNO_API_BASE = "https://api.sunoapi.org"

# BGM 프롬프트 생성을 위한 시스템 프롬프트
BGM_PROMPT_SYSTEM = """You are an expert music director for short-form video content.
Your job is to create the perfect background music (BGM) prompt for Suno AI based on the video's topic and content.

The BGM should:
- Be instrumental only (no vocals)
- Match the emotional tone and pacing of the content
- Be suitable for background music (not overpowering)
- Work well for educational/documentary style short videos

You must respond in JSON format:
{
    "style": "comma-separated music style tags (max 200 chars)",
    "negative_tags": "styles to avoid",
    "mood": "emotional description",
    "reasoning": "brief explanation of your choices"
}

Examples of good style prompts:
- "soft piano, gentle strings, contemplative, documentary ambient, warm"
- "electronic ambient, futuristic synth, modern technology, sleek production"
- "epic orchestral, dramatic strings, cinematic, historical documentary"
- "playful acoustic guitar, light percussion, cheerful, nature documentary"
- "mysterious piano, dark ambient, suspenseful, investigative documentary"
- "uplifting acoustic, hopeful strings, inspirational, heartwarming"

Be creative and specific based on the actual content, not just generic categories."""

# 폴백용 기본 스타일 (LLM 실패 시 사용)
FALLBACK_BGM_STYLES = {
    "기술": {
        "style": "electronic ambient, futuristic, synth wave, modern technology",
        "negative_tags": "Heavy Metal, Harsh Vocals, Distorted Guitar",
        "mood": "innovative, forward-thinking, sleek",
    },
    "과학": {
        "style": "orchestral ambient, wonder, discovery, cinematic documentary",
        "negative_tags": "Heavy Metal, Rap, Hip Hop",
        "mood": "curious, enlightening, awe-inspiring",
    },
    "자연": {
        "style": "acoustic ambient, nature sounds, peaceful piano, soft strings",
        "negative_tags": "Electronic, Heavy Bass, Industrial",
        "mood": "serene, calming, organic",
    },
    "역사": {
        "style": "epic orchestral, cinematic, historical documentary, dramatic strings",
        "negative_tags": "Electronic Dance, Modern Pop, Hip Hop",
        "mood": "majestic, timeless, dramatic",
    },
    "일반": {
        "style": "light ambient, soft piano, neutral background, documentary",
        "negative_tags": "Heavy Metal, Aggressive, Dark",
        "mood": "neutral, informative, pleasant",
    },
}


class BGMService:
    """Suno AI를 사용한 BGM 생성 서비스."""

    def __init__(self):
        """Initialize BGM service."""
        self.api_key = SUNO_API_KEY
        self.base_url = SUNO_API_BASE
        self.output_dir = settings.temp_dir / "bgm"
        self.output_dir.mkdir(parents=True, exist_ok=True)
        self._llm_client = None

    @property
    def llm_client(self):
        """Lazy load LLM client."""
        if self._llm_client is None:
            import openai
            self._llm_client = openai.OpenAI(
                base_url=settings.letsur_base_url,
                api_key=settings.letsur_api_key,
            )
        return self._llm_client

    def get_fallback_style(self, topic_category: str) -> dict:
        """폴백용 기본 스타일 반환."""
        return FALLBACK_BGM_STYLES.get(topic_category, FALLBACK_BGM_STYLES["일반"])

    async def generate_bgm_prompt(
        self,
        topic: str,
        topic_category: str,
        script_summary: Optional[str] = None,
        keywords: Optional[list] = None,
    ) -> dict:
        """
        LLM을 사용해 주제와 내용에 맞는 BGM 프롬프트를 동적으로 생성합니다.

        Args:
            topic: 영상 주제
            topic_category: 주제 카테고리
            script_summary: 스크립트 요약 (선택)
            keywords: 주요 키워드 목록 (선택)

        Returns:
            Dict with style, negative_tags, mood
        """
        logger.info(f"[BGM] Generating dynamic prompt for topic='{topic}', category='{topic_category}'")

        # 사용자 프롬프트 구성
        user_prompt = f"""Create a BGM style prompt for a short-form educational video.

Topic: {topic}
Category: {topic_category}
"""
        if script_summary:
            user_prompt += f"\nContent Summary: {script_summary}"
        if keywords:
            user_prompt += f"\nKey Topics: {', '.join(keywords[:10])}"

        user_prompt += """

Consider:
1. What emotions should viewers feel?
2. What pacing fits this content?
3. What instruments would complement the topic?
4. Should it be more contemplative, energetic, mysterious, hopeful, etc.?

Generate the perfect BGM style prompt."""

        try:
            loop = asyncio.get_event_loop()

            def _generate():
                response = self.llm_client.chat.completions.create(
                    model=settings.letsur_model,
                    messages=[
                        {"role": "system", "content": BGM_PROMPT_SYSTEM},
                        {"role": "user", "content": user_prompt},
                    ],
                    temperature=0.7,
                    max_tokens=500,
                )
                return response.choices[0].message.content

            response_text = await loop.run_in_executor(None, _generate)

            # JSON 파싱
            # 코드 블록 제거
            if "```json" in response_text:
                response_text = response_text.split("```json")[1].split("```")[0]
            elif "```" in response_text:
                response_text = response_text.split("```")[1].split("```")[0]

            result = json.loads(response_text.strip())

            logger.info(f"[BGM] LLM generated prompt: style='{result.get('style', '')[:50]}...', reasoning='{result.get('reasoning', '')[:50]}...'")

            return {
                "style": result.get("style", "")[:200],
                "negative_tags": result.get("negative_tags", "Heavy Metal, Harsh Vocals, Distorted Guitar"),
                "mood": result.get("mood", ""),
                "reasoning": result.get("reasoning", ""),
            }

        except Exception as e:
            logger.warning(f"[BGM] LLM prompt generation failed: {e}, using fallback")
            return self.get_fallback_style(topic_category)

    async def generate_bgm(
        self,
        topic: str,
        topic_category: str,
        duration: float = 60,
        title: Optional[str] = None,
        callback_url: Optional[str] = None,
        script_summary: Optional[str] = None,
        keywords: Optional[list] = None,
    ) -> dict:
        """
        주제에 맞는 BGM을 생성합니다.

        Args:
            topic: 영상 주제 (예: "인공지능의 역사")
            topic_category: 주제 카테고리 (예: "기술")
            duration: 영상 총 길이 (초) - BGM 길이 결정에 사용
            title: BGM 제목 (선택)
            callback_url: 완료 콜백 URL (선택)
            script_summary: 스크립트 요약 (선택) - LLM 프롬프트 생성에 사용
            keywords: 주요 키워드 목록 (선택) - LLM 프롬프트 생성에 사용

        Returns:
            Dict with task_id and status
        """
        # LLM으로 동적 BGM 프롬프트 생성
        style_config = await self.generate_bgm_prompt(
            topic=topic,
            topic_category=topic_category,
            script_summary=script_summary,
            keywords=keywords,
        )

        # BGM 제목 생성
        if not title:
            title = f"{topic} BGM"[:80]  # 최대 80자

        # 스타일 프롬프트 구성 (instrumental BGM용)
        style = f"{style_config['style']}, background music, {style_config['mood']}"[:200]

        logger.info(f"Generating BGM for topic '{topic}' with style: {style}")

        url = f"{self.base_url}/api/v1/generate"

        headers = {
            "Authorization": f"Bearer {self.api_key}",
            "Content-Type": "application/json",
        }

        # Suno API 요청 데이터
        # customMode=true, instrumental=true로 가사 없는 BGM 생성
        # duration: 영상 길이에 맞게 BGM 길이 설정 (최소 60초, 최대 480초)
        # Suno V4_5ALL 모델은 최대 8분(480초) 지원
        bgm_duration = max(60, min(480, int(duration) + 10))  # 여유분 10초 추가

        data = {
            "customMode": True,
            "instrumental": True,  # 가사 없음 (BGM)
            "style": style,
            "title": title,
            "model": "V4_5ALL",  # 최대 8분 지원
            # "duration": bgm_duration,  # V4_5ALL 모델은 duration 파라미터 미지원으로 제거
            "negativeTags": style_config["negative_tags"],
        }

        # callBackUrl은 필수 - API가 요구함 (더미 URL 사용)
        # 실제로는 callback을 사용하지 않고 polling으로 상태 확인
        data["callBackUrl"] = callback_url or "https://localhost/callback"

        logger.info(f"Requesting BGM with duration={bgm_duration}s for video duration={duration}s")

        async with httpx.AsyncClient() as client:
            try:
                response = await client.post(
                    url,
                    json=data,
                    headers=headers,
                    timeout=30
                )
                response.raise_for_status()
                result = response.json()

                if result.get("code") == 200:
                    task_id = result.get("data", {}).get("taskId")
                    logger.info(f"BGM generation started: task_id={task_id}")
                    return {
                        "task_id": task_id,
                        "status": "generating",
                        "style": style,
                        "title": title,
                    }
                else:
                    logger.error(f"Suno API error: {result}")
                    return {
                        "error": result.get("msg", "Unknown error"),
                        "status": "failed",
                    }

            except httpx.HTTPStatusError as e:
                logger.error(f"Suno API HTTP error: {e}")
                return {"error": str(e), "status": "failed"}
            except Exception as e:
                logger.error(f"BGM generation failed: {e}")
                return {"error": str(e), "status": "failed"}

    async def check_status(self, task_id: str) -> dict:
        """
        BGM 생성 상태를 확인합니다.

        Args:
            task_id: Suno 태스크 ID

        Returns:
            Dict with status and audio URLs if complete
        """
        # 올바른 엔드포인트: /api/v1/generate/record-info (GET)
        url = f"{self.base_url}/api/v1/generate/record-info?taskId={task_id}"

        headers = {
            "Authorization": f"Bearer {self.api_key}",
        }

        async with httpx.AsyncClient() as client:
            try:
                response = await client.get(
                    url,
                    headers=headers,
                    timeout=300  # 타임아웃 5분으로 증가
                )
                response.raise_for_status()
                result = response.json()

                if result.get("code") == 200:
                    data = result.get("data", {})
                    # API 응답 구조: data.status, data.response.sunoData[]
                    status = data.get("status", "unknown")

                    logger.info(f"BGM status check: status={status}")

                    # 상태값 매핑:
                    # - FIRST_SUCCESS: 첫 번째 트랙 생성 완료
                    # - SUCCESS: 모든 트랙 생성 완료
                    # - PENDING, PROCESSING: 진행 중
                    # - FAILED: 실패
                    if status in ("FIRST_SUCCESS", "SUCCESS"):
                        response_data = data.get("response", {})
                        tracks = response_data.get("sunoData", [])
                        logger.info(f"BGM complete: found {len(tracks) if tracks else 0} tracks")

                        if tracks:
                            # audioUrl이 있는 트랙 중 가장 긴 것 선택
                            valid_tracks = [t for t in tracks if t.get("audioUrl")]
                            if valid_tracks:
                                best_track = max(valid_tracks, key=lambda t: t.get("duration") or 0)
                                audio_url = best_track.get("audioUrl") or best_track.get("sourceAudioUrl")
                                logger.info(f"BGM best track: audio_url={audio_url[:50] if audio_url else 'None'}...")
                                return {
                                    "status": "complete",
                                    "audio_url": audio_url,
                                    "stream_url": best_track.get("streamAudioUrl"),
                                    "duration": best_track.get("duration"),
                                    "title": best_track.get("title"),
                                    "image_url": best_track.get("imageUrl"),
                                }
                            else:
                                # audioUrl이 아직 없음 - 계속 대기
                                logger.info("BGM tracks found but no audioUrl yet, continuing...")
                                return {"status": "processing", "task_id": task_id}
                        else:
                            logger.warning(f"BGM complete but no tracks! Full data: {data}")
                            return {"status": "complete_no_tracks", "task_id": task_id}

                    elif status == "FAILED":
                        error_msg = data.get("errorMessage", "Unknown error")
                        logger.error(f"BGM generation failed: {error_msg}")
                        return {"status": "error", "error": error_msg}

                    # PENDING, PROCESSING 등
                    return {"status": "processing", "task_id": task_id}
                else:
                    return {"status": "error", "error": result.get("msg")}

            except httpx.HTTPStatusError as e:
                # 5xx 서버 에러 (524 Cloudflare timeout 포함)는 재시도 가능
                if e.response.status_code >= 500:
                    logger.warning(f"Status check got {e.response.status_code}, will retry: {e}")
                    return {"status": "retry", "task_id": task_id, "error": str(e)}
                else:
                    logger.error(f"Status check HTTP error: {e}")
                    return {"status": "error", "error": str(e)}
            except (httpx.TimeoutException, httpx.ConnectError) as e:
                # 타임아웃, 연결 오류는 재시도 가능
                logger.warning(f"Status check network error, will retry: {e}")
                return {"status": "retry", "task_id": task_id, "error": str(e)}
            except Exception as e:
                import traceback
                error_detail = f"{repr(e)}\n{traceback.format_exc()}"
                logger.error(f"Status check failed: {error_detail}")
                return {"status": "error", "error": str(e)}

    async def wait_for_completion(
        self,
        task_id: str,
        timeout: int = 300,  # 5분 타임아웃
        poll_interval: int = 10,
    ) -> dict:
        """
        BGM 생성이 완료될 때까지 대기합니다.

        Args:
            task_id: Suno 태스크 ID
            timeout: 최대 대기 시간 (초)
            poll_interval: 폴링 간격 (초)

        Returns:
            완료된 BGM 정보
        """
        start_time = asyncio.get_event_loop().time()

        while True:
            elapsed = asyncio.get_event_loop().time() - start_time
            if elapsed > timeout:
                logger.warning(f"BGM generation timeout after {timeout}s")
                return {"status": "timeout", "task_id": task_id}

            result = await self.check_status(task_id)
            status = result.get("status")

            if status == "complete":
                logger.info(f"BGM generation completed with audio_url: {result.get('audio_url', 'None')[:50] if result.get('audio_url') else 'None'}...")
                return result
            elif status == "error":
                logger.error(f"BGM generation error: {result.get('error')}")
                return result
            elif status == "retry":
                # 일시적 네트워크 오류 - 재시도 (에러로 처리 안 함)
                logger.info(f"BGM status check will retry after network error, elapsed={int(elapsed)}s")
            elif status == "complete_no_tracks":
                logger.warning("BGM API returned complete but with no tracks - this may be an API issue")
                return {"status": "failed", "error": "API returned complete but no audio tracks"}

            logger.info(f"BGM generation in progress... status={status}, elapsed={int(elapsed)}s")
            await asyncio.sleep(poll_interval)

    async def download_bgm(self, audio_url: str, filename: str = None, output_dir: Optional[Path] = None) -> Path:
        """
        생성된 BGM을 로컬에 다운로드합니다.

        Args:
            audio_url: Suno 오디오 URL
            filename: 저장할 파일명 (선택)
            output_dir: 저장 디렉토리 (선택, 기본값은 temp/bgm)

        Returns:
            다운로드된 파일 경로
        """
        if not filename:
            filename = f"bgm_{datetime.now().strftime('%Y%m%d_%H%M%S')}.mp3"

        # output_dir이 지정되면 해당 경로 사용, 아니면 기본 temp/bgm 사용
        target_dir = Path(output_dir) if output_dir else self.output_dir
        target_dir.mkdir(parents=True, exist_ok=True)

        output_path = target_dir / filename
        logger.info(f"Downloading BGM from {audio_url[:80]}... to {output_path}")

        async with httpx.AsyncClient() as client:
            try:
                response = await client.get(audio_url, timeout=120)
                response.raise_for_status()

                content_length = len(response.content)
                logger.info(f"BGM download received {content_length} bytes")

                with open(output_path, "wb") as f:
                    f.write(response.content)

                # 파일이 실제로 생성되었는지 확인
                if output_path.exists():
                    file_size = output_path.stat().st_size
                    logger.info(f"BGM downloaded successfully: {output_path} ({file_size} bytes)")
                else:
                    logger.error(f"BGM file was not created at {output_path}")

            except Exception as e:
                logger.error(f"BGM download failed: {e}")
                raise

        return output_path

    async def generate_and_download(
        self,
        topic: str,
        topic_category: str,
        duration: float = 60,
        title: Optional[str] = None,
        output_dir: Optional[Path] = None,
        script_summary: Optional[str] = None,
        keywords: Optional[list] = None,
        job_id: Optional[str] = None,
    ) -> dict:
        """
        BGM을 생성하고 다운로드하여 S3에 업로드합니다.
        """
        logger.info(f"[BGM] Starting generate_and_download for topic='{topic}', category='{topic_category}', duration={duration}s")
        
        from services.storage_utils import TempWorkspace, get_asset_key, save_to_s3

        # 1. 생성 요청
        gen_result = await self.generate_bgm(
            topic=topic,
            topic_category=topic_category,
            duration=duration,
            title=title,
            script_summary=script_summary,
            keywords=keywords,
        )

        if gen_result.get("status") == "failed":
            logger.error(f"[BGM] Generation request failed: {gen_result.get('error')}")
            return gen_result

        task_id = gen_result.get("task_id")
        if not task_id:
            logger.error("[BGM] No task ID received from API")
            return {"status": "failed", "error": "No task ID received"}

        logger.info(f"[BGM] Generation started with task_id={task_id}, waiting for completion...")

        # 2. 완료 대기
        completion = await self.wait_for_completion(task_id)

        if completion.get("status") != "complete":
            # 실패 처리
            return completion

        # 3. 다운로드 및 S3 업로드
        audio_url = completion.get("audio_url")
        if not audio_url:
            return {"status": "failed", "error": "No audio URL in response"}

        logger.info(f"[BGM] Downloading audio from {audio_url[:50]}...")
        
        # S3 업로드 로직
        s3_url = ""
        s3_key = ""
        
        try:
            # TempWorkspace 사용
            temp_job_id = job_id or f"bgm_{task_id}"
            async with TempWorkspace(temp_job_id) as ws:
                filename = f"bgm_{task_id}.mp3"
                local_path = await self.download_bgm(audio_url, filename=filename, output_dir=ws.work_dir)
                
                # S3 Key 결정
                if job_id:
                    s3_key = get_asset_key(job_id, "audio", filename)
                else:
                    s3_key = f"assets/bgm/{filename}"
                
                s3_url = await ws.upload_to_s3(local_path, s3_key, "audio/mpeg")
                logger.info(f"[BGM] Uploaded to S3: {s3_url}")

        except Exception as e:
            logger.error(f"[BGM] Failed to process/upload BGM: {e}")
            return {"status": "failed", "error": str(e)}

        result = {
            "status": "complete",
            "path": s3_key,  # S3 Key
            "url": s3_url,   # S3 URL
            "duration": completion.get("duration"),
            "title": completion.get("title"),
            "source_url": audio_url,
        }
        return result


# Singleton instance
bgm_service = BGMService()
