"""Remotion render service.

Python 서버에서 Remotion CLI를 호출하여 고품질 비디오를 렌더링.
기존 FFmpeg 파이프라인을 대체하여 Preview와 동일한 자막/효과 품질 제공.
"""

import asyncio
import json
import os
import shutil
import subprocess
import tempfile
from pathlib import Path
from typing import Optional, Dict, Any, List

from core.config import settings
from core.logging import logger


class RemotionRenderService:
    """Service to render videos using Remotion CLI."""

    def __init__(self):
        """Initialize the Remotion render service."""
        # Path to the make_short frontend directory
        self.frontend_dir = Path(__file__).parent.parent.parent
        self.remotion_entry = self.frontend_dir / "src" / "remotion" / "index.tsx"
        self.node_modules = self.frontend_dir / "node_modules"

        # Check if Remotion is available
        self._check_remotion_available()

    def _check_remotion_available(self) -> bool:
        """Check if Remotion CLI is available."""
        remotion_cli = self.node_modules / ".bin" / "remotion"
        if not remotion_cli.exists():
            logger.warning(f"Remotion CLI not found at {remotion_cli}")
            return False
        return True

    def _get_composition_id(self, aspect_ratio: str) -> str:
        """Get the Remotion composition ID based on aspect ratio."""
        aspect_map = {
            "9:16": "Shortform-9x16",
            "16:9": "Shortform-16x9",
            "1:1": "Shortform-1x1",
            "4:5": "Shortform-4x5",
        }
        return aspect_map.get(aspect_ratio, "Shortform-9x16")

    async def render(
        self,
        timeline_data: Dict[str, Any],
        output_path: str,
        fps: int = 30,
        codec: str = "h264",
        crf: int = 18,
        concurrency: int = 4,
    ) -> Dict[str, Any]:
        """
        Render video using Remotion.

        Args:
            timeline_data: Timeline data containing project and clips info
            output_path: Path to save the rendered video
            fps: Frames per second
            codec: Video codec (h264, h265, vp9)
            crf: Constant Rate Factor (quality, lower = better)
            concurrency: Number of concurrent render workers

        Returns:
            Dict with render result info
        """
        logger.info(f"Starting Remotion render to {output_path}")

        # Extract project info
        project = timeline_data.get("project", {})
        aspect_ratio = project.get("aspectRatio", "9:16")
        duration = project.get("duration", 10)

        # Get composition ID
        composition_id = self._get_composition_id(aspect_ratio)

        # Create temporary props file
        props_file = None
        try:
            # Debug: Log full timeline data structure
            clips_list = timeline_data.get('clips', [])
            logger.info(f"Timeline data for Remotion: clips={len(clips_list)}")
            for idx, clip in enumerate(clips_list[:10]):
                clip_data = clip.get('data', {})
                clip_src = clip_data.get('src') or clip_data.get('url') or 'N/A'
                logger.info(f"  Clip {idx}: type={clip.get('type')}, startTime={clip.get('startTime')}, duration={clip.get('duration')}")
                logger.info(f"    data.type={clip_data.get('type')}, data.src={clip_src[:80] if isinstance(clip_src, str) else clip_src}")

            with tempfile.NamedTemporaryFile(
                mode="w",
                suffix=".json",
                delete=False,
                dir=str(self.frontend_dir)
            ) as f:
                json.dump({"timelineData": timeline_data}, f, default=str, indent=2)
                props_file = f.name

            logger.info(f"Props file saved: {props_file}")

            # Build Remotion CLI command
            remotion_cli = str(self.node_modules / ".bin" / "remotion")
            cmd = [
                remotion_cli,
                "render",
                str(self.remotion_entry),
                composition_id,
                output_path,
                "--props", props_file,
                "--codec", codec,
                "--crf", str(crf),
                "--concurrency", str(concurrency),
                "--log", "verbose",
            ]

            logger.info(f"Running Remotion CLI: {' '.join(cmd)}")

            # Run the render process - use Remotion's bundled FFmpeg (libfdk_aac supported)
            # Note: Bundled FFmpeg requires execute permissions (chmod +x) after npm install
            render_env = {
                **os.environ,
                "NODE_ENV": "production",
            }
            process = await asyncio.create_subprocess_exec(
                *cmd,
                cwd=str(self.frontend_dir),
                stdout=asyncio.subprocess.PIPE,
                stderr=asyncio.subprocess.PIPE,
                env=render_env,
            )

            stdout, stderr = await process.communicate()

            if process.returncode != 0:
                stdout_msg = stdout.decode() if stdout else ""
                stderr_msg = stderr.decode() if stderr else ""
                error_msg = stderr_msg or stdout_msg or "Unknown error"
                logger.error(f"Remotion render failed (code {process.returncode}):")
                logger.error(f"STDOUT: {stdout_msg[:2000]}")
                logger.error(f"STDERR: {stderr_msg[:2000]}")
                raise RuntimeError(f"Remotion render failed: {error_msg}")

            logger.info(f"Remotion render completed: {output_path}")

            return {
                "success": True,
                "output_path": output_path,
                "duration": duration,
                "aspect_ratio": aspect_ratio,
                "codec": codec,
            }

        finally:
            # Keep props file for debugging - copy to output dir
            if props_file and os.path.exists(props_file):
                debug_props_path = Path(output_path).parent / "remotion_props_debug.json"
                try:
                    shutil.copy(props_file, debug_props_path)
                    logger.info(f"Debug props saved to: {debug_props_path}")
                except Exception as e:
                    logger.warning(f"Failed to save debug props: {e}")
                os.remove(props_file)

    async def render_with_progress(
        self,
        timeline_data: Dict[str, Any],
        output_path: str,
        progress_callback: Optional[callable] = None,
        fps: int = 30,
        codec: str = "h264",
        crf: int = 18,
        concurrency: int = 4,
    ) -> Dict[str, Any]:
        """
        Render video with progress callback.

        Similar to render() but provides progress updates.
        """
        logger.info(f"Starting Remotion render with progress to {output_path}")

        project = timeline_data.get("project", {})
        aspect_ratio = project.get("aspectRatio", "9:16")
        duration = project.get("duration", 10)
        total_frames = int(duration * fps)

        composition_id = self._get_composition_id(aspect_ratio)

        props_file = None
        try:
            with tempfile.NamedTemporaryFile(
                mode="w",
                suffix=".json",
                delete=False,
                dir=str(self.frontend_dir)
            ) as f:
                json.dump({"timelineData": timeline_data}, f, default=str)
                props_file = f.name

            remotion_cli = str(self.node_modules / ".bin" / "remotion")
            cmd = [
                remotion_cli,
                "render",
                str(self.remotion_entry),
                composition_id,
                output_path,
                "--props", props_file,
                "--codec", codec,
                "--crf", str(crf),
                "--concurrency", str(concurrency),
                "--log", "verbose",
            ]

            logger.info(f"Running Remotion CLI: {' '.join(cmd)}")

            # Use Remotion's bundled FFmpeg (libfdk_aac supported)
            # Note: Bundled FFmpeg requires execute permissions (chmod +x) after npm install
            render_env = {
                **os.environ,
                "NODE_ENV": "production",
            }
            process = await asyncio.create_subprocess_exec(
                *cmd,
                cwd=str(self.frontend_dir),
                stdout=asyncio.subprocess.PIPE,
                stderr=asyncio.subprocess.PIPE,
                env=render_env,
            )

            # Parse progress from stderr and collect error messages
            rendered_frames = 0
            stderr_lines = []
            while True:
                line = await process.stderr.readline()
                if not line:
                    break

                line_str = line.decode().strip()
                stderr_lines.append(line_str)
                logger.info(f"Remotion: {line_str}")  # Changed to INFO for visibility

                # Parse progress from Remotion output
                # Format: "Rendered frame X/Y"
                if "Rendered frame" in line_str:
                    try:
                        parts = line_str.split("Rendered frame")[1].strip().split("/")
                        rendered_frames = int(parts[0])
                        if progress_callback:
                            progress = min(1.0, rendered_frames / total_frames)
                            await progress_callback(progress, f"렌더링 중: {rendered_frames}/{total_frames} 프레임")
                    except (IndexError, ValueError):
                        pass

            # Also read stdout
            stdout_data = await process.stdout.read()
            stdout_str = stdout_data.decode() if stdout_data else ""

            await process.wait()

            if process.returncode != 0:
                stderr_str = "\n".join(stderr_lines[-50:])  # Last 50 lines
                logger.error(f"Remotion render with progress failed (code {process.returncode})")
                logger.error(f"STDERR:\n{stderr_str}")
                logger.error(f"STDOUT:\n{stdout_str[:2000]}")
                raise RuntimeError(f"Remotion render failed: {stderr_str[:500]}")

            if progress_callback:
                await progress_callback(1.0, "렌더링 완료")

            return {
                "success": True,
                "output_path": output_path,
                "duration": duration,
                "aspect_ratio": aspect_ratio,
                "codec": codec,
                "total_frames": total_frames,
            }

        finally:
            # Keep props file for debugging - copy to output dir
            if props_file and os.path.exists(props_file):
                debug_props_path = Path(output_path).parent / "remotion_props_debug.json"
                try:
                    shutil.copy(props_file, debug_props_path)
                    logger.info(f"Debug props saved to: {debug_props_path}")
                except Exception as e:
                    logger.warning(f"Failed to save debug props: {e}")
                os.remove(props_file)

    def convert_timeline_to_remotion_data(
        self,
        clips: List[Dict[str, Any]],
        project_info: Dict[str, Any],
        opening_config: Optional[Dict[str, Any]] = None,
        closing_config: Optional[Dict[str, Any]] = None,
    ) -> Dict[str, Any]:
        """
        Convert internal timeline format to Remotion-compatible format.

        Args:
            clips: List of clip dictionaries
            project_info: Project metadata
            opening_config: Opening scene configuration (enabled, duration, title, logoSrc)
            closing_config: Closing scene configuration (enabled, duration, title, logoSrc)

        Returns:
            Remotion-compatible timeline data
        """
        # Logo URL for Remotion - use HTTP URL since Remotion's headless Chrome
        # cannot access file:// URLs due to security restrictions
        backend_url = "http://localhost:9001"
        default_logo_src = f"{backend_url}/api/static/doopedia_logo.png"

        # Default opening/closing config
        # CHANGED: Default to FALSE to prevent auto-generated opening/closing
        opening = opening_config or {
            "enabled": False,  # Default FALSE
            "duration": 3,
            "title": project_info.get("name", ""),
            "logoSrc": "",  # Empty by default - user must provide
        }
        # Ensure title has project name if not set
        if not opening.get("title"):
            opening["title"] = project_info.get("name", "")
        # Handle logoSrc:
        # - data:image/... URLs (base64) are passed through as-is (user uploaded)
        # - http:// or https:// URLs are passed through as-is
        # - Empty string: use default logo only if enabled
        # - Relative paths (/) or file:// URLs: convert to HTTP URL
        opening_logo = opening.get("logoSrc", "")
        if opening_logo.startswith("data:") or opening_logo.startswith("http://") or opening_logo.startswith("https://"):
            pass  # Keep as-is (user-provided data URL or HTTP URL)
        elif opening_logo.startswith("/") or opening_logo.startswith("file://"):
            # Convert relative/file paths to HTTP URL (for Remotion compatibility)
            opening["logoSrc"] = default_logo_src
        elif not opening_logo and opening.get("enabled", False):
            # Only use default logo if enabled but no logo provided
            opening["logoSrc"] = default_logo_src

        closing = closing_config or {
            "enabled": False,  # Default FALSE
            "duration": 2,
            "title": project_info.get("name", ""),
            "logoSrc": "",  # Empty by default - user must provide
        }
        # Ensure title has project name if not set
        if not closing.get("title"):
            closing["title"] = project_info.get("name", "")
        # Handle logoSrc (same logic as opening)
        closing_logo = closing.get("logoSrc", "")
        if closing_logo.startswith("data:") or closing_logo.startswith("http://") or closing_logo.startswith("https://"):
            pass  # Keep as-is (user-provided data URL or HTTP URL)
        elif closing_logo.startswith("/") or closing_logo.startswith("file://"):
            # Convert relative/file paths to HTTP URL (for Remotion compatibility)
            closing["logoSrc"] = default_logo_src
        elif not closing_logo and closing.get("enabled", False):
            # Only use default logo if enabled but no logo provided
            closing["logoSrc"] = default_logo_src

        logger.info(f"convert_timeline_to_remotion_data: opening={opening}, closing={closing}, project_name={project_info.get('name')}")

        # Calculate content duration from visual clips only (video/image)
        # BGM, 오디오, 자막 클립은 제외 - 비주얼 클립이 메인 타이밍을 결정
        content_duration = 0
        for clip in clips:
            clip_type = clip.get("type", "")
            # 비주얼 클립만 사용 (video, image)
            if clip_type not in ("video", "image"):
                continue
            end_time = clip.get("startTime", 0) + clip.get("duration", 0)
            content_duration = max(content_duration, end_time)

        logger.info(f"Content duration calculated from visual clips: {content_duration}s")

        # Total duration including opening and closing
        opening_duration = opening.get("duration", 3) if opening.get("enabled", True) else 0
        closing_duration = closing.get("duration", 3) if closing.get("enabled", True) else 0
        total_duration = opening_duration + content_duration + closing_duration

        # Build project object
        project = {
            "id": project_info.get("id", "render"),
            "name": project_info.get("name", "Export"),
            "createdAt": project_info.get("createdAt", ""),
            "updatedAt": project_info.get("updatedAt", ""),
            "aspectRatio": project_info.get("aspectRatio", "9:16"),
            "resolution": project_info.get("resolution", "1080p"),
            "fps": project_info.get("fps", 30),
            "duration": total_duration,
            "tracks": [],
        }

        return {
            "project": project,
            "clips": clips,
            "opening": opening,
            "closing": closing,
        }

    async def check_dependencies(self) -> Dict[str, Any]:
        """Check if all Remotion dependencies are properly installed."""
        results = {
            "remotion_cli": False,
            "node_modules": False,
            "entry_file": False,
        }

        # Check node_modules
        results["node_modules"] = self.node_modules.exists()

        # Check Remotion CLI
        remotion_cli = self.node_modules / ".bin" / "remotion"
        results["remotion_cli"] = remotion_cli.exists()

        # Check entry file
        results["entry_file"] = self.remotion_entry.exists()

        # Overall status
        results["ready"] = all(results.values())

        return results


# Singleton instance
remotion_service = RemotionRenderService()
