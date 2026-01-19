"""Export service for final video rendering using Remotion.

Remotion을 사용하여 Preview와 동일한 고품질 비디오를 렌더링합니다.
"""

import asyncio
import subprocess
from pathlib import Path
from typing import Callable, Optional
from uuid import uuid4
from urllib.parse import urlparse

from core.config import settings
from core.logging import logger
from services.remotion import remotion_service


class ExportService:
    """Export service for rendering final video using Remotion."""

    def __init__(self):
        """Initialize export service."""
        self.remotion = remotion_service
        if not self.remotion:
            raise RuntimeError("Remotion service is required for export")

    async def _ensure_video_browser_compatible(self, video_path: Path) -> Path:
        """
        Ensure video is browser-compatible by re-encoding if necessary.

        Some AI-generated videos (e.g., from fal.ai) may have codec issues
        that cause Chrome headless to fail during Remotion rendering.

        Args:
            video_path: Path to the video file

        Returns:
            Path to browser-compatible video (may be same or new file)
        """
        if not video_path.exists():
            logger.warning(f"Video file not found: {video_path}")
            return video_path

        # Check if file needs re-encoding by probing codec
        try:
            probe_cmd = [
                "ffprobe", "-v", "error",
                "-select_streams", "v:0",
                "-show_entries", "stream=codec_name,pix_fmt",
                "-of", "csv=p=0",
                str(video_path)
            ]
            probe_result = subprocess.run(probe_cmd, capture_output=True, text=True, timeout=10)
            probe_output = probe_result.stdout.strip()

            # If codec is h264 and pixel format is yuv420p, likely compatible
            if "h264" in probe_output and "yuv420p" in probe_output:
                logger.info(f"Video already browser-compatible: {video_path}")
                return video_path

        except Exception as e:
            logger.warning(f"Failed to probe video {video_path}: {e}")

        # Re-encode for browser compatibility
        reencoded_path = video_path.with_suffix('.reencoded.mp4')

        # Skip if already re-encoded
        if reencoded_path.exists():
            logger.info(f"Using existing re-encoded video: {reencoded_path}")
            return reencoded_path

        logger.info(f"Re-encoding video for browser compatibility: {video_path}")

        ffmpeg_cmd = [
            "ffmpeg", "-y",
            "-i", str(video_path),
            "-c:v", "libx264",
            "-preset", "fast",
            "-crf", "23",
            "-pix_fmt", "yuv420p",
            "-c:a", "aac",
            "-b:a", "128k",
            "-movflags", "+faststart",
            str(reencoded_path),
        ]

        try:
            process = await asyncio.create_subprocess_exec(
                *ffmpeg_cmd,
                stdout=asyncio.subprocess.PIPE,
                stderr=asyncio.subprocess.PIPE,
            )
            stdout, stderr = await process.communicate()

            if process.returncode != 0:
                logger.error(f"FFmpeg re-encode failed: {stderr.decode()}")
                return video_path  # Fallback to original

            logger.info(f"Video re-encoded successfully: {reencoded_path}")
            return reencoded_path

        except Exception as e:
            logger.error(f"FFmpeg process error: {e}")
            return video_path  # Fallback to original

    def _url_to_local_path(self, url: str) -> Optional[Path]:
        """Convert API URL to local file path."""
        if not url:
            return None

        # Parse URL to get path component
        parsed = urlparse(url)
        path = parsed.path

        # Handle /api/output/... pattern
        if '/api/output/' in path:
            relative_path = path.split('/api/output/')[-1]
            return settings.output_dir.parent / relative_path

        return None

    def _convert_url_to_absolute_path(self, url: str) -> str:
        """
        Convert relative API URL to full HTTP URL for Remotion.

        Remotion renders using headless Chrome which cannot access file:// URLs
        due to security restrictions. Instead, we convert all URLs to full HTTP
        URLs that point to the backend server (localhost:9001).
        """
        if not url:
            return url

        backend_url = "http://localhost:9001"

        # Already a full HTTP URL to our backend
        if url.startswith(f'{backend_url}/api/'):
            return url

        # Convert file:// URLs back to HTTP URLs
        if url.startswith('file://'):
            file_path = url.replace('file://', '')
            if '/output/' in file_path:
                relative_path = file_path.split('/output/')[-1]
                return f"{backend_url}/api/output/{relative_path}"
            logger.warning(f"Cannot convert file URL to HTTP: {url}")
            return url

        # Convert absolute file paths to HTTP URLs
        if url.startswith('/Users') or url.startswith('/var'):
            if '/output/' in url:
                relative_path = url.split('/output/')[-1]
                return f"{backend_url}/api/output/{relative_path}"
            logger.warning(f"Cannot convert absolute path to HTTP: {url}")
            return url

        # Remove other localhost prefixes if present
        if url.startswith('http://localhost:9000'):
            url = url.replace('http://localhost:9000', '')
        if url.startswith('http://localhost:3000'):
            url = url.replace('http://localhost:3000', '')

        # Convert relative /api/... paths to full HTTP URL
        if url.startswith('/api/'):
            return f"{backend_url}{url}"

        # Convert /doopedia_logo.png to HTTP URL
        if url == '/doopedia_logo.png' or url.endswith('/doopedia_logo.png'):
            return f"{backend_url}/api/static/doopedia_logo.png"

        return url

    async def render_project_remotion(
        self,
        tracks: list,
        duration: float,
        output_path: Path,
        width: int = 1080,
        height: int = 1920,
        fps: int = 30,
        codec: str = "h264",
        crf: int = 18,
        progress_callback: Optional[Callable] = None,
        opening_config: Optional[dict] = None,
        closing_config: Optional[dict] = None,
    ) -> Path:
        """
        Render project using Remotion (Preview와 동일한 품질).

        Args:
            tracks: List of track data with clips
            duration: Total project duration (content only, opening/closing will be added)
            output_path: Output file path
            width: Output width
            height: Output height
            fps: Output FPS
            codec: Video codec (h264, h265)
            crf: Quality (lower = better, default 18)
            progress_callback: Progress update callback
            opening_config: Opening scene configuration
            closing_config: Closing scene configuration

        Returns:
            Path to rendered video
        """
        logger.info(f"Starting Remotion export: {output_path}")
        output_path.parent.mkdir(parents=True, exist_ok=True)

        # Pre-process: Ensure all video files are browser-compatible
        if progress_callback:
            await progress_callback(0.02, "Checking video compatibility...")

        video_url_map = {}  # Map original URL to compatible URL
        for track in tracks:
            for clip in track.clips:
                clip_type = getattr(clip, 'type', None)
                if clip_type == 'video':
                    source_url = getattr(clip, 'source_url', None)
                    if source_url and source_url not in video_url_map:
                        local_path = self._url_to_local_path(source_url)
                        if local_path and local_path.exists():
                            compatible_path = await self._ensure_video_browser_compatible(local_path)
                            if compatible_path != local_path:
                                # Update URL to use re-encoded version
                                new_url = source_url.replace(
                                    local_path.name,
                                    compatible_path.name
                                )
                                video_url_map[source_url] = new_url
                                logger.info(f"Video URL remapped: {source_url} -> {new_url}")

        # Convert tracks to Remotion timeline data (with updated URLs)
        clips = self._tracks_to_clips(tracks, video_url_map=video_url_map)

        # Determine aspect ratio
        aspect_ratio = "9:16"
        if width == 1080 and height == 1920:
            aspect_ratio = "9:16"
        elif width == 1920 and height == 1080:
            aspect_ratio = "16:9"
        elif width == height:
            aspect_ratio = "1:1"
        elif width == 1080 and height == 1350:
            aspect_ratio = "4:5"

        project_info = {
            "id": str(uuid4()),
            "name": "Export",
            "aspectRatio": aspect_ratio,
            "resolution": f"{height}p",
            "fps": fps,
            "duration": duration,
        }

        # Convert logoSrc in opening/closing config to HTTP URL
        if opening_config and opening_config.get("logoSrc"):
            opening_config["logoSrc"] = self._convert_url_to_absolute_path(opening_config["logoSrc"])
        if closing_config and closing_config.get("logoSrc"):
            closing_config["logoSrc"] = self._convert_url_to_absolute_path(closing_config["logoSrc"])

        # Convert timeline with opening/closing configuration
        timeline_data = self.remotion.convert_timeline_to_remotion_data(
            clips=clips,
            project_info=project_info,
            opening_config=opening_config,
            closing_config=closing_config,
        )

        logger.info(f"Remotion timeline: opening={opening_config}, closing={closing_config}")

        # Render with progress
        if progress_callback:
            async def remotion_progress(progress: float, message: str):
                await progress_callback(progress, message)

            result = await self.remotion.render_with_progress(
                timeline_data=timeline_data,
                output_path=str(output_path),
                progress_callback=remotion_progress,
                fps=fps,
                codec=codec,
                crf=crf,
            )
        else:
            result = await self.remotion.render(
                timeline_data=timeline_data,
                output_path=str(output_path),
                fps=fps,
                codec=codec,
                crf=crf,
            )

        logger.info(f"Remotion export complete: {output_path}")
        return output_path

    def _tracks_to_clips(self, tracks: list, video_url_map: dict = None) -> list:
        """Convert track-based data to flat clips list for Remotion.

        Args:
            tracks: List of track data
            video_url_map: Optional mapping of original video URLs to re-encoded URLs
        """
        clips = []
        video_url_map = video_url_map or {}

        for track in tracks:
            track_type = track.type
            track_name = getattr(track, 'name', '')
            logger.info(f"Processing track: {track_type} ({track_name}), clips count: {len(track.clips)}")

            for clip in track.clips:
                # Pydantic 모델에서 속성 접근 (snake_case)
                clip_id = str(getattr(clip, 'id', None) or uuid4())
                clip_type = getattr(clip, 'type', None) or track_type
                start_time = getattr(clip, 'start_time', 0) or 0
                duration = getattr(clip, 'duration', 5) or 5
                source_start = getattr(clip, 'source_start', 0) or 0

                # 오디오 클립인 경우 BGM 여부 판별
                is_bgm = False
                if clip_type == "audio" or track_type == "audio":
                    source_url = getattr(clip, 'source_url', '') or ''
                    # Check clip's isBGM attribute first, then fall back to name/URL detection
                    clip_is_bgm = getattr(clip, 'is_bgm', False)
                    is_bgm = clip_is_bgm or 'bgm' in track_name.lower() or 'bgm' in source_url.lower()

                # Check if this video clip needs URL remapping
                remapped_url = None
                if clip_type == "video":
                    original_url = getattr(clip, 'source_url', None)
                    if original_url and original_url in video_url_map:
                        remapped_url = video_url_map[original_url]
                        logger.info(f"  Using re-encoded video: {remapped_url}")

                clip_dict = {
                    "id": clip_id,
                    "trackId": str(getattr(track, 'id', None) or uuid4()),
                    "type": clip_type,
                    "startTime": start_time,
                    "duration": duration,
                    "sourceStart": source_start,
                    "data": self._clip_to_data(clip, track_type, is_bgm=is_bgm, remapped_url=remapped_url),
                }

                # Add effects if present
                effects = getattr(clip, 'effects', None)
                if effects:
                    clip_dict["effects"] = effects

                # Add transitions if present
                transition_in = getattr(clip, 'transition_in', None)
                transition_out = getattr(clip, 'transition_out', None)
                if transition_in:
                    clip_dict["transitionIn"] = transition_in
                if transition_out:
                    clip_dict["transitionOut"] = transition_out

                logger.info(f"  Clip: type={clip_type}, startTime={start_time}, duration={duration}, is_bgm={is_bgm}")
                clips.append(clip_dict)

        return clips

    def _clip_to_data(self, clip, track_type: str, is_bgm: bool = False, remapped_url: str = None) -> dict:
        """Convert clip to data dictionary for Remotion.

        Args:
            clip: Clip data
            track_type: Type of the track
            is_bgm: Whether this is a BGM audio clip
            remapped_url: Optional URL to use instead of original (for re-encoded videos)
        """
        raw_src = getattr(clip, 'source_url', None) or getattr(clip, 'url', None)

        # Use remapped URL if provided (for re-encoded videos)
        if remapped_url:
            src = self._convert_url_to_absolute_path(remapped_url)
        else:
            src = self._convert_url_to_absolute_path(raw_src) if raw_src else None

        clip_type = getattr(clip, 'type', track_type)

        # Debug: Log source URL conversion for all media types
        if clip_type in ("video", "image", "audio"):
            logger.info(f"  {clip_type.upper()} src conversion:")
            logger.info(f"    raw_src = {raw_src}")
            logger.info(f"    remapped = {remapped_url}")
            logger.info(f"    converted = {src}")

        # Get transform from clip data (set by PreviewOverlay drag/resize)
        transform = getattr(clip, 'transform', None)

        if clip_type == "video":
            data = {
                "type": "video",
                "src": src,
                "volume": getattr(clip, 'volume', 1),
                "audioMuted": getattr(clip, 'audio_muted', False),
            }
            if transform:
                data["transform"] = transform
                logger.info(f"  VIDEO transform: {transform}")
            return data
        elif clip_type == "image":
            data = {
                "type": "image",
                "src": src,
                # Opening/Closing 플래그 전달 (FE에서 씬 감지용)
                "isOpening": getattr(clip, 'is_opening', False) or getattr(clip, 'isOpening', False),
                "isClosing": getattr(clip, 'is_closing', False) or getattr(clip, 'isClosing', False),
                "visual_style": getattr(clip, 'visual_style', None),
                "scene_type": getattr(clip, 'scene_type', None),
            }
            if transform:
                data["transform"] = transform
                logger.info(f"  IMAGE transform: {transform}")
            return data
        elif clip_type == "audio" or track_type == "audio":
            return {
                "type": "audio",
                "src": src,
                "volume": getattr(clip, 'volume', 1),
                "fadeIn": getattr(clip, 'fade_in', 0),
                "fadeOut": getattr(clip, 'fade_out', 0),
                "muted": getattr(clip, 'muted', False),
                "isBGM": is_bgm,
            }
        elif clip_type == "subtitle" or track_type == "subtitle":
            style = getattr(clip, 'style', None) or {}
            words = getattr(clip, 'words', None) or []
            text = getattr(clip, 'text', '') or ''
            logger.info(f"Subtitle clip: text='{text[:30] if text else 'N/A'}...', animation={style.get('animation') if isinstance(style, dict) else 'N/A'}, words_count={len(words)}")

            # Convert words to dict format
            words_data = []
            for w in words:
                if isinstance(w, dict):
                    words_data.append(w)
                else:
                    words_data.append({
                        "text": getattr(w, 'text', ''),
                        "startTime": getattr(w, 'start_time', getattr(w, 'startTime', 0)),
                        "endTime": getattr(w, 'end_time', getattr(w, 'endTime', 0)),
                    })

            # 스타일 추출 (dict 또는 Pydantic 모델 지원)
            def get_style_prop(prop_name, camel_name, default):
                if isinstance(style, dict):
                    return style.get(camel_name, style.get(prop_name, default))
                return getattr(style, prop_name, default)

            # 부드러운 폰트: Pretendard > Apple SD Gothic Neo > system-ui
            font_family = get_style_prop('font_family', 'fontFamily', 'Pretendard, Apple SD Gothic Neo, system-ui, sans-serif')

            return {
                "type": "subtitle",
                "text": text,
                "words": words_data,
                "style": {
                    "fontFamily": font_family,
                    "fontSize": get_style_prop('font_size', 'fontSize', 48),
                    "fontWeight": get_style_prop('font_weight', 'fontWeight', 600),
                    "color": get_style_prop('color', 'color', '#FFFFFF'),
                    "backgroundColor": get_style_prop('background_color', 'backgroundColor', 'rgba(0,0,0,0.75)'),
                    "position": get_style_prop('position', 'position', 'bottom'),
                    "yPercent": get_style_prop('y_percent', 'yPercent', None),
                    "animation": get_style_prop('animation', 'animation', 'word-highlight'),
                    "highlightColor": get_style_prop('highlight_color', 'highlightColor', '#FFD700'),
                    "outlineColor": get_style_prop('outline_color', 'outlineColor', '#000000'),
                    "outlineWidth": get_style_prop('outline_width', 'outlineWidth', 2),
                    # Point subtitle properties
                    "glowColor": get_style_prop('glow_color', 'glowColor', None),
                    "glowIntensity": get_style_prop('glow_intensity', 'glowIntensity', None),
                    "pointType": get_style_prop('point_type', 'pointType', None),
                    "shadowColor": get_style_prop('shadow_color', 'shadowColor', None),
                    "shadowBlur": get_style_prop('shadow_blur', 'shadowBlur', None),
                },
            }
        else:
            return {
                "type": clip_type,
                "src": src,
            }
