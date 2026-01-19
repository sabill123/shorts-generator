"""Twelve Labs Video Understanding Service.

This service provides video analysis and highlight extraction using Twelve Labs API v1.3.
Uses Marengo 3.0 for embedding and Pegasus 1.2 for generation.
Uses /analyze endpoint (replacing deprecated /summarize and /gist).

목표: 긴 영상을 업로드하면 AI가 하이라이트 구간(숏폼용)을 자동 추출하여
타임스탬프(start, end)와 함께 반환 → FE에서 타임라인에 자동 배치
"""

import os
import asyncio
import json
import httpx
from pathlib import Path
from typing import Optional
from datetime import datetime

from core.config import settings
from core.logging import logger


def _parse_json_response(data: str, key: str = None) -> dict:
    """Parse JSON response that might be NDJSON or contain extra data.

    Args:
        data: Raw string data from API
        key: Optional key to look for in parsed JSON (e.g., "highlights", "chapters")

    Returns:
        Parsed dict or empty dict on failure
    """
    import re

    if not isinstance(data, str):
        return data if isinstance(data, dict) else {}

    # Try parsing as regular JSON first
    try:
        return json.loads(data)
    except json.JSONDecodeError as e:
        logger.warning(f"JSON parse error: {e}, trying alternative parsing")

    # Try parsing as NDJSON (newline-delimited JSON)
    try:
        lines = data.strip().split('\n')
        # Take the last complete JSON object that contains the key
        for line in reversed(lines):
            line = line.strip()
            if line:
                try:
                    parsed = json.loads(line)
                    if isinstance(parsed, dict):
                        if key is None or key in parsed:
                            return parsed
                except json.JSONDecodeError:
                    continue

        # If no valid JSON found with key, try to extract JSON from the string
        if key:
            json_match = re.search(rf'\{{[\s\S]*"{key}"[\s\S]*\}}', data)
            if json_match:
                return json.loads(json_match.group())

        logger.error(f"Failed to parse response: {data[:500]}")
        return {}
    except Exception as parse_error:
        logger.error(f"Failed to parse response: {parse_error}")
        return {}


class TwelveLabsService:
    """Service for video understanding and highlight extraction using Twelve Labs API."""

    BASE_URL = "https://api.twelvelabs.io/v1.3"

    def __init__(self):
        self.api_key = settings.twelvelabs_api_key
        # 기본 인덱스 ID (이미 생성된 인덱스 사용)
        self.index_id = os.getenv("TWELVELABS_INDEX_ID", "6926a0193ab84ed82ee16ecf")

    def _get_headers(self) -> dict:
        """Get API headers."""
        return {
            "x-api-key": self.api_key,
            "Content-Type": "application/json",
        }

    async def create_index(self, name: str = None) -> dict:
        """Create a new index for video indexing.

        Uses Marengo 3.0 for embedding (visual + audio) and Pegasus 1.2 for generation.
        """
        if not name:
            name = f"shorts-index-{datetime.now().strftime('%Y%m%d%H%M%S')}"

        async with httpx.AsyncClient(timeout=60.0) as client:
            payload = {
                "index_name": name,
                "models": [
                    {
                        "name": "marengo3.0",
                        "options": ["visual", "audio"]
                    },
                    {
                        "name": "pegasus1.2",
                        "options": ["visual", "audio"]
                    }
                ]
            }
            logger.info(f"Creating index with payload: {payload}")

            response = await client.post(
                f"{self.BASE_URL}/indexes",
                headers=self._get_headers(),
                json=payload
            )

            if response.status_code != 200 and response.status_code != 201:
                logger.error(f"Index creation failed: {response.status_code} - {response.text}")
                response.raise_for_status()

            result = response.json()
            logger.info(f"Created Twelve Labs index: {result.get('_id')}")
            return result

    async def upload_video(
        self,
        video_path: str,
        index_id: str = None,
    ) -> dict:
        """Upload and index a video file."""
        index_id = index_id or self.index_id

        if not index_id:
            index_result = await self.create_index()
            index_id = index_result.get("_id")

        video_path = Path(video_path)
        if not video_path.exists():
            raise FileNotFoundError(f"Video file not found: {video_path}")

        # Upload video using multipart form
        logger.info(f"Uploading video to index: {index_id}, file: {video_path}")
        async with httpx.AsyncClient(timeout=600.0) as client:
            with open(video_path, "rb") as f:
                files = {"video_file": (video_path.name, f, "video/mp4")}
                data = {"index_id": index_id}
                headers = {"x-api-key": self.api_key}

                response = await client.post(
                    f"{self.BASE_URL}/tasks",
                    headers=headers,
                    data=data,
                    files=files,
                )

                if response.status_code != 200 and response.status_code != 201:
                    logger.error(f"Task creation failed: {response.status_code} - {response.text}")
                    response.raise_for_status()

                task = response.json()

        task_id = task.get("_id")
        logger.info(f"Created indexing task: {task_id}")

        # Wait for indexing to complete
        video_id = await self._wait_for_task(task_id)

        return {
            "task_id": task_id,
            "video_id": video_id,
            "index_id": index_id,
        }

    async def upload_video_from_url(
        self,
        video_url: str,
        index_id: str = None,
    ) -> dict:
        """Upload and index a video from URL.

        Note: Must be direct video file URL (not YouTube/Vimeo links).
        """
        index_id = index_id or self.index_id

        if not index_id:
            index_result = await self.create_index()
            index_id = index_result.get("_id")

        async with httpx.AsyncClient(timeout=60.0) as client:
            response = await client.post(
                f"{self.BASE_URL}/tasks",
                headers=self._get_headers(),
                json={
                    "index_id": index_id,
                    "url": video_url,
                }
            )
            response.raise_for_status()
            task = response.json()

        task_id = task.get("_id")
        logger.info(f"Created indexing task from URL: {task_id}")

        video_id = await self._wait_for_task(task_id)

        return {
            "task_id": task_id,
            "video_id": video_id,
            "index_id": index_id,
        }

    async def _wait_for_task(self, task_id: str, timeout: int = 600) -> str:
        """Wait for indexing task to complete."""
        start_time = asyncio.get_event_loop().time()

        async with httpx.AsyncClient(timeout=30.0) as client:
            while True:
                elapsed = asyncio.get_event_loop().time() - start_time
                if elapsed > timeout:
                    raise TimeoutError(f"Task {task_id} timed out after {timeout}s")

                response = await client.get(
                    f"{self.BASE_URL}/tasks/{task_id}",
                    headers=self._get_headers(),
                )
                response.raise_for_status()
                task = response.json()

                status = task.get("status")
                logger.info(f"Task {task_id} status: {status}")

                if status == "ready":
                    return task.get("video_id")
                elif status == "failed":
                    raise Exception(f"Task failed: {task.get('error', 'Unknown error')}")

                await asyncio.sleep(30)

    async def analyze(
        self,
        video_id: str,
        prompt: str,
        response_format: dict = None,
    ) -> dict:
        """Analyze video using /analyze endpoint (replaces /summarize and /gist).

        Args:
            video_id: The video ID
            prompt: Analysis prompt
            response_format: Optional JSON schema for structured output

        Returns:
            Analysis result
        """
        async with httpx.AsyncClient(timeout=300.0) as client:
            payload = {
                "video_id": video_id,
                "prompt": prompt,
            }

            if response_format:
                payload["response_format"] = response_format

            logger.info(f"Analyzing video {video_id} with prompt: {prompt[:100]}...")

            response = await client.post(
                f"{self.BASE_URL}/analyze",
                headers=self._get_headers(),
                json=payload
            )

            if response.status_code != 200:
                logger.error(f"Analyze failed: {response.status_code} - {response.text}")
                response.raise_for_status()

            # Handle streaming/NDJSON response from Twelve Labs
            raw_text = response.text
            logger.info(f"Raw analyze response (first 500 chars): {raw_text[:500]}")

            # Parse streaming response - collect text_generation events
            lines = raw_text.strip().split('\n')
            collected_text = []
            generation_id = None

            for line in lines:
                line = line.strip()
                if not line:
                    continue
                try:
                    event = json.loads(line)
                    event_type = event.get("event_type")

                    if event_type == "stream_start":
                        generation_id = event.get("metadata", {}).get("generation_id")
                        logger.info(f"Stream started with generation_id: {generation_id}")
                    elif event_type == "text_generation":
                        text_chunk = event.get("text", "")
                        collected_text.append(text_chunk)
                    elif event_type == "stream_end":
                        logger.info(f"Stream ended for generation_id: {generation_id}")
                except json.JSONDecodeError:
                    continue

            # Combine all text chunks
            full_text = "".join(collected_text)
            logger.info(f"Collected text from stream: {full_text[:500]}")

            # Parse the collected text as JSON
            result = {"data": {}}
            if full_text:
                try:
                    result["data"] = json.loads(full_text)
                except json.JSONDecodeError as e:
                    logger.warning(f"Failed to parse collected text as JSON: {e}")
                    result["data"] = full_text

            logger.info(f"Analyze completed for video {video_id}")

        return result

    async def generate_highlights(
        self,
        video_id: str,
        num_highlights: int = 5,
        max_duration: int = 90,
    ) -> list[dict]:
        """Generate highlights from a video using /analyze endpoint.

        Args:
            video_id: The video ID from Twelve Labs
            num_highlights: Number of highlights to generate
            max_duration: Maximum duration for each highlight in seconds

        Returns:
            List of highlights with start, end times and description
        """
        # Use explicit JSON format in prompt instead of response_format
        # to avoid API generating malformed JSON
        prompt = f"""Analyze this video and identify exactly {num_highlights} highlight moments suitable for short-form videos (under {max_duration} seconds each).

IMPORTANT: Return ONLY valid JSON in this exact format, no other text:
{{"highlights": [
  {{"start": 0, "end": 15, "description": "Brief description here"}},
  {{"start": 30, "end": 45, "description": "Brief description here"}}
]}}

Rules:
- "start" and "end" MUST be numbers (seconds as integers or decimals)
- "description" MUST be a short string (under 100 characters)
- Each highlight should be {max_duration} seconds or less
- Focus on: dramatic moments, reveals, funny scenes, key insights, visually stunning sequences"""

        # Don't use response_format - it causes malformed JSON responses
        result = await self.analyze(video_id, prompt, response_format=None)

        # Parse response
        highlights = []
        raw_data = result.get("data", {})

        logger.info(f"Raw analyze response data type: {type(raw_data)}, content: {str(raw_data)[:500]}")

        data = _parse_json_response(raw_data, "highlights")
        raw_highlights = data.get("highlights", [])

        for h in raw_highlights:
            try:
                # Validate that start and end are numbers
                start_val = h.get("start")
                end_val = h.get("end")

                # Skip if start or end is not a valid number
                if not isinstance(start_val, (int, float)):
                    logger.warning(f"Skipping highlight with invalid start value: {start_val}")
                    continue
                if not isinstance(end_val, (int, float)):
                    logger.warning(f"Skipping highlight with invalid end value: {end_val}")
                    continue

                start = float(start_val)
                end = float(end_val)
                duration = end - start

                if 0 < duration <= max_duration:
                    highlights.append({
                        "start": start,
                        "end": end,
                        "description": str(h.get("description", "")),
                        "duration": duration,
                    })
            except (ValueError, TypeError) as e:
                logger.warning(f"Skipping invalid highlight entry: {h}, error: {e}")
                continue

        logger.info(f"Generated {len(highlights)} highlights for video {video_id}")
        return highlights

    async def generate_chapters(
        self,
        video_id: str,
    ) -> list[dict]:
        """Generate chapters from a video using /analyze endpoint."""
        prompt = """Analyze this video and create chapters with timestamps.

IMPORTANT: Return ONLY valid JSON in this exact format:
{"chapters": [
  {"number": 1, "start": 0, "end": 60, "title": "Introduction", "summary": "Brief summary"},
  {"number": 2, "start": 60, "end": 120, "title": "Main Content", "summary": "Brief summary"}
]}

Rules:
- "number" must be an integer starting from 1
- "start" and "end" must be numbers (seconds)
- "title" and "summary" must be strings"""

        result = await self.analyze(video_id, prompt, response_format=None)

        raw_data = result.get("data", {})
        data = _parse_json_response(raw_data, "chapters")

        chapters = []
        for ch in data.get("chapters", []):
            try:
                chapters.append({
                    "number": int(ch.get("number", 0)),
                    "start": float(ch.get("start", 0)),
                    "end": float(ch.get("end", 0)),
                    "title": str(ch.get("title", "")),
                    "summary": str(ch.get("summary", "")),
                })
            except (ValueError, TypeError) as e:
                logger.warning(f"Skipping invalid chapter: {ch}, error: {e}")
                continue

        logger.info(f"Generated {len(chapters)} chapters for video {video_id}")
        return chapters

    async def generate_summary(
        self,
        video_id: str,
    ) -> str:
        """Generate a summary of the video using /analyze endpoint."""
        prompt = """Provide a comprehensive summary of this video in 2-3 paragraphs.

IMPORTANT: Return ONLY valid JSON in this exact format:
{"summary": "Your summary text here. Include main topics, key points, and conclusions."}

Rules:
- "summary" must be a string
- Keep the summary concise but informative"""

        result = await self.analyze(video_id, prompt, response_format=None)

        raw_data = result.get("data", {})
        data = _parse_json_response(raw_data, "summary")

        # If summary is not in expected format, try to extract text directly
        summary = data.get("summary", "")
        if not summary and isinstance(raw_data, str):
            summary = raw_data
        elif not summary and isinstance(raw_data, dict):
            # Try to find any text content
            summary = str(raw_data)

        return summary

    async def search_moments(
        self,
        index_id: str,
        query: str,
        video_id: str = None,
        threshold: str = "medium",
    ) -> list[dict]:
        """Search for specific moments in videos using Marengo 3.0.

        Args:
            index_id: The index to search in
            query: Natural language search query
            video_id: Optional - limit search to specific video
            threshold: Confidence threshold (low, medium, high)
        """
        payload = {
            "query_text": query,
            "index_id": index_id,
            "search_options": ["visual", "audio"],
            "threshold": threshold,
        }

        if video_id:
            payload["filter"] = {"id": [video_id]}

        async with httpx.AsyncClient(timeout=60.0) as client:
            response = await client.post(
                f"{self.BASE_URL}/search",
                headers=self._get_headers(),
                json=payload,
            )
            response.raise_for_status()
            result = response.json()

        moments = []
        for item in result.get("data", []):
            moments.append({
                "video_id": item.get("video_id"),
                "start": item.get("start"),
                "end": item.get("end"),
                "confidence": item.get("confidence"),
                "thumbnail": item.get("thumbnail_url"),
            })

        return moments

    async def analyze_video_for_shorts(
        self,
        video_path: str = None,
        video_url: str = None,
        num_shorts: int = 5,
        max_duration: int = 90,
        index_id: str = None,
    ) -> dict:
        """Complete pipeline: Upload video and extract shorts-ready highlights.

        Args:
            video_path: Local video file path
            video_url: Remote video URL (must be direct file URL)
            num_shorts: Target number of shorts to generate
            max_duration: Maximum duration per short in seconds
            index_id: Optional index ID to use

        Returns:
            Dict with video_id, highlights, and chapters
        """
        # Upload video
        if video_path:
            upload_result = await self.upload_video(video_path, index_id)
        elif video_url:
            upload_result = await self.upload_video_from_url(video_url, index_id)
        else:
            raise ValueError("Either video_path or video_url must be provided")

        video_id = upload_result["video_id"]
        logger.info(f"Video uploaded successfully: {video_id}")

        # Generate highlights optimized for shorts
        highlights = await self.generate_highlights(
            video_id=video_id,
            num_highlights=num_shorts,
            max_duration=max_duration,
        )

        # Also get chapters for context
        chapters = await self.generate_chapters(video_id)

        # Get summary
        summary = await self.generate_summary(video_id)

        return {
            "video_id": video_id,
            "index_id": upload_result["index_id"],
            "summary": summary,
            "highlights": highlights[:num_shorts],
            "chapters": chapters,
            "total_highlights_found": len(highlights),
        }


# Singleton instance
twelvelabs_service = TwelveLabsService()
