"""OpenAI Whisper transcription service."""

import asyncio
import subprocess
from pathlib import Path
from typing import Optional

from openai import OpenAI

from core.config import settings
from core.logging import logger


class WhisperService:
    """Whisper transcription service using OpenAI API."""

    def __init__(self):
        """Initialize Whisper service."""
        self.client = OpenAI(api_key=settings.openai_api_key)

    async def _extract_audio(self, video_path: Path) -> Path:
        """Extract audio from video file using ffmpeg."""
        audio_path = video_path.with_suffix('.mp3')

        cmd = [
            "ffmpeg", "-y",
            "-i", str(video_path),
            "-vn",  # No video
            "-acodec", "libmp3lame",
            "-ab", "128k",  # 128kbps - good quality, small file
            "-ar", "16000",  # 16kHz sample rate (optimal for Whisper)
            "-ac", "1",  # Mono (reduces file size)
            str(audio_path),
        ]

        loop = asyncio.get_event_loop()
        result = await loop.run_in_executor(
            None,
            lambda: subprocess.run(cmd, capture_output=True, text=True),
        )

        if result.returncode != 0:
            logger.error(f"Audio extraction failed: {result.stderr}")
            raise RuntimeError(f"Failed to extract audio: {result.stderr}")

        logger.info(f"Extracted audio: {audio_path} ({audio_path.stat().st_size / 1024 / 1024:.2f}MB)")
        return audio_path

    async def transcribe(
        self,
        file_path: Path,
        language: Optional[str] = None,
        word_timestamps: bool = True,
    ) -> dict:
        """
        Transcribe audio/video file to text.

        Args:
            file_path: Path to audio/video file
            language: Language code (e.g., 'en', 'ko')
            word_timestamps: Include word-level timestamps

        Returns:
            Dict with transcription result including segments and words
        """
        logger.info(f"Starting transcription: {file_path}")

        # Check if it's a video file - extract audio first
        video_extensions = {'.mp4', '.mov', '.avi', '.mkv', '.webm', '.m4v'}
        audio_path = file_path
        extracted_audio = False

        if file_path.suffix.lower() in video_extensions:
            logger.info("Video file detected - extracting audio first...")
            audio_path = await self._extract_audio(file_path)
            extracted_audio = True

        # Check file size (25MB limit for OpenAI API)
        file_size = audio_path.stat().st_size
        if file_size > 25 * 1024 * 1024:
            if extracted_audio:
                audio_path.unlink()
            raise ValueError(f"Audio file too large ({file_size / 1024 / 1024:.1f}MB). Maximum is 25MB.")

        loop = asyncio.get_event_loop()

        def _transcribe():
            with open(audio_path, "rb") as audio_file:
                response = self.client.audio.transcriptions.create(
                    model="whisper-1",
                    file=audio_file,
                    language=language,
                    response_format="verbose_json",
                    timestamp_granularities=["word", "segment"] if word_timestamps else ["segment"],
                )
                return response

        try:
            result = await loop.run_in_executor(None, _transcribe)

            # Convert to dict
            return {
                "text": result.text,
                "language": result.language,
                "duration": result.duration,
                "segments": [
                    {
                        "id": i,
                        "text": seg.text,
                        "start": seg.start,
                        "end": seg.end,
                        "words": [
                            {
                                "word": w.word,
                                "start": w.start,
                                "end": w.end,
                                "probability": getattr(w, "probability", 1.0),
                            }
                            for w in getattr(seg, "words", [])
                        ]
                        if hasattr(seg, "words")
                        else [],
                    }
                    for i, seg in enumerate(result.segments)
                ],
                "words": [
                    {
                        "word": w.word,
                        "start": w.start,
                        "end": w.end,
                    }
                    for w in getattr(result, "words", [])
                ]
                if hasattr(result, "words")
                else [],
            }
        finally:
            # Clean up extracted audio file
            if extracted_audio and audio_path.exists():
                audio_path.unlink()
                logger.info(f"Cleaned up extracted audio: {audio_path}")

    async def transcribe_with_diarization(
        self,
        file_path: Path,
        num_speakers: Optional[int] = None,
    ) -> dict:
        """
        Transcribe with speaker diarization.

        Note: OpenAI Whisper doesn't support diarization natively.
        This would require additional processing with a diarization model.
        """
        # Basic transcription first
        result = await self.transcribe(file_path, word_timestamps=True)

        # TODO: Add speaker diarization using pyannote.audio or similar
        # For now, return basic result
        logger.warning("Speaker diarization not implemented - returning basic transcription")
        return result
