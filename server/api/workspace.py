"""Workspace API for loading saved projects."""

import json
import asyncio
import shutil
from pathlib import Path
from typing import Optional
from datetime import datetime

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

from core.config import settings
from core.logging import logger
from services.s3_storage import s3_storage

router = APIRouter()


def _build_timeline_data_from_plan(plan: dict, assets: dict) -> dict:
    """
    Build Remotion-ready timeline data from plan and assets.

    This function centralizes timeline construction so FE doesn't need to
    recalculate timing offsets or transform data structures.

    Returns timeline_data with:
    - clips: Array of clips with absolute startTime (includes opening offset)
    - tracks: Track order for layering
    - total_duration: Total video duration in seconds
    - opening/closing: Scene configurations
    """
    metadata = plan.get("metadata", {})
    scenes = plan.get("scenes", [])

    # Find opening/closing scenes
    opening_scene = next((s for s in scenes if s.get("scene_type") == "opening"), None)
    closing_scene = next((s for s in scenes if s.get("scene_type") == "closing"), None)
    content_scenes = [s for s in scenes if s.get("scene_type") not in ["opening", "closing"]]

    # Opening/Closing durations
    opening_duration = opening_scene.get("duration", 3.0) if opening_scene else 3.0
    closing_duration = closing_scene.get("duration", 3.0) if closing_scene else 3.0

    # Build asset lookup maps for quick access
    images_by_scene = {}
    audio_by_scene = {}

    for img in assets.get("images", []):
        name = img.get("name", "")
        # Extract scene number from filename (e.g., "scene_1_image.jpg" -> 1)
        import re
        match = re.search(r'scene[_-]?(\d+)', name, re.IGNORECASE)
        if match:
            scene_num = int(match.group(1))
            images_by_scene[scene_num] = img

    for audio in assets.get("audio", []):
        name = audio.get("name", "")
        # Handle narration files (e.g., "narration_scene_1.mp3")
        import re
        match = re.search(r'scene[_-]?(\d+)', name, re.IGNORECASE)
        if match:
            scene_num = int(match.group(1))
            audio_by_scene[scene_num] = audio

    clips = []
    current_time = 0.0

    # Opening clip (scene 0)
    first_img = images_by_scene.get(1) or (assets.get("images", [{}])[0] if assets.get("images") else None)
    if first_img and first_img.get("url"):
        clips.append({
            "id": f"opening-visual",
            "type": "image",
            "trackId": "video",
            "startTime": 0,
            "duration": opening_duration,
            "data": {
                "src": first_img.get("url"),
                "name": "Opening",
                "isOpening": True,
                "visual_style": "opening",
            },
            "effects": {
                "transition_in": "fade",
                "transition_out": "dissolve",
                "ken_burns": {"enabled": True, "direction": "zoom_in", "intensity": 1.15},
            },
        })

    current_time = opening_duration

    # Content scenes
    for idx, scene in enumerate(content_scenes):
        # Use actual scene_number from plan (not loop index) for asset matching
        # Files are named with scene_number (e.g., scene_1_narration.mp3, scene_1_image.jpg)
        scene_num = scene.get("scene_number", idx + 1)
        scene_duration = scene.get("actual_duration") or scene.get("duration", 5.0)

        # Get scene image
        img = images_by_scene.get(scene_num)
        if img and img.get("url"):
            clips.append({
                "id": f"scene-{scene_num}-visual",
                "type": "image",
                "trackId": "video",
                "startTime": current_time,
                "duration": scene_duration,
                "data": {
                    "src": img.get("url"),
                    "name": f"Scene {scene_num}",
                    "scene": scene_num,
                },
                "effects": scene.get("effects", {
                    "transition_in": "fade",
                    "transition_out": "fade",
                    "ken_burns": {"enabled": True, "direction": "zoom_in", "intensity": 1.1},
                }),
            })

        # Get scene audio (narration)
        audio = audio_by_scene.get(scene_num)
        if audio and audio.get("url"):
            clips.append({
                "id": f"scene-{scene_num}-audio",
                "type": "audio",
                "trackId": "audio",
                "startTime": current_time,
                "duration": scene_duration,
                "data": {
                    "src": audio.get("url"),
                    "name": f"Narration {scene_num}",
                    "scene": scene_num,
                    "volume": 1.0,
                },
            })

        # Add subtitles from scene data
        scene_subtitles = scene.get("subtitles", [])
        for sub_idx, sub in enumerate(scene_subtitles):
            if not sub.get("text"):
                continue

            sub_type = sub.get("type", "narration")
            track_id = "subtitle-narration" if sub_type == "narration" else "subtitle-point"

            # For narration subtitles, split into sentences for better readability
            if sub_type == "narration":
                text = sub.get("text", "")
                # Split by sentence-ending punctuation
                sentences = re.split(r'(?<=[.!?])\s+', text.strip())
                sentences = [s.strip() for s in sentences if s.strip()]

                if len(sentences) > 1:
                    # Calculate duration per sentence based on character count
                    total_chars = sum(len(s) for s in sentences)
                    sub_start_offset = sub.get("start_offset", 0)

                    sentence_start = current_time + sub_start_offset
                    for sent_idx, sentence in enumerate(sentences):
                        # Duration proportional to character count
                        char_ratio = len(sentence) / total_chars if total_chars > 0 else 1.0 / len(sentences)
                        sentence_duration = scene_duration * char_ratio

                        # Generate word timestamps for sentence
                        words = sentence.split()
                        word_duration = sentence_duration / len(words) if words else sentence_duration
                        word_timestamps = []
                        word_time = 0
                        for word in words:
                            word_timestamps.append({
                                "text": word,
                                "startTime": round(word_time, 3),
                                "endTime": round(word_time + word_duration, 3),
                            })
                            word_time += word_duration

                        # Merge position into style if not already there
                        style = sub.get("style", {}).copy() if sub.get("style") else {}
                        if "position" not in style:
                            style["position"] = sub.get("position", "bottom")

                        clips.append({
                            "id": f"scene-{scene_num}-sub-{sub_idx}-sent-{sent_idx}",
                            "type": "subtitle",
                            "trackId": track_id,
                            "startTime": sentence_start,
                            "duration": sentence_duration,
                            "data": {
                                "text": sentence,
                                "words": word_timestamps,
                                "style": style,
                                "animation": sub.get("animation", "word-highlight"),
                                "subtype": sub_type,
                            },
                        })
                        sentence_start += sentence_duration
                else:
                    # Single sentence - use scene duration
                    sub_start = sub.get("start_time", current_time + sub.get("start_offset", 0))
                    sub_duration = sub.get("duration") or scene_duration

                    # Generate word timestamps
                    words = text.split()
                    word_duration = sub_duration / len(words) if words else sub_duration
                    word_timestamps = []
                    word_time = 0
                    for word in words:
                        word_timestamps.append({
                            "text": word,
                            "startTime": round(word_time, 3),
                            "endTime": round(word_time + word_duration, 3),
                        })
                        word_time += word_duration

                    # Merge position into style if not already there
                    single_style = sub.get("style", {}).copy() if sub.get("style") else {}
                    if "position" not in single_style:
                        single_style["position"] = sub.get("position", "bottom")

                    clips.append({
                        "id": f"scene-{scene_num}-sub-{sub_idx}",
                        "type": "subtitle",
                        "trackId": track_id,
                        "startTime": sub_start,
                        "duration": sub_duration,
                        "data": {
                            "text": text,
                            "words": word_timestamps,
                            "style": single_style,
                            "animation": sub.get("animation", "word-highlight"),
                            "subtype": sub_type,
                        },
                    })
            else:
                # Point subtitles - keep as is (position should be 'center')
                sub_start = sub.get("start_time", current_time + sub.get("start_offset", 0))
                sub_duration = sub.get("duration") or (scene_duration * 0.4)  # Point subtitles: 40% of scene duration

                # Merge position into style - point subtitles default to center
                point_style = sub.get("style", {}).copy() if sub.get("style") else {}
                if "position" not in point_style:
                    point_style["position"] = sub.get("position", "center")

                clips.append({
                    "id": f"scene-{scene_num}-sub-{sub_idx}",
                    "type": "subtitle",
                    "trackId": track_id,
                    "startTime": sub_start,
                    "duration": sub_duration,
                    "data": {
                        "text": sub.get("text", ""),
                        "words": sub.get("words", []),
                        "style": point_style,
                        "animation": sub.get("animation", "pop"),
                        "subtype": sub_type,
                    },
                })

        current_time += scene_duration

    # Closing clip
    last_img = images_by_scene.get(len(content_scenes)) or first_img
    if last_img and last_img.get("url"):
        clips.append({
            "id": f"closing-visual",
            "type": "image",
            "trackId": "video",
            "startTime": current_time,
            "duration": closing_duration,
            "data": {
                "src": last_img.get("url"),
                "name": "Closing",
                "isClosing": True,
                "visual_style": "closing",
            },
            "effects": {
                "transition_in": "fade",
                "transition_out": "fade",
            },
        })

    total_duration = current_time + closing_duration

    # ========== 자막 중복 제거 ==========
    # 같은 트랙에서 시간이 겹치는 자막이 있으면, 더 짧은(문장 분리된) 자막을 우선
    subtitle_clips = [c for c in clips if c.get("type") == "subtitle"]
    other_clips = [c for c in clips if c.get("type") != "subtitle"]

    # 트랙별로 자막 그룹화
    from collections import defaultdict
    subtitles_by_track = defaultdict(list)
    for sub in subtitle_clips:
        subtitles_by_track[sub.get("trackId", "subtitle")].append(sub)

    # 각 트랙에서 겹치는 자막 제거
    deduplicated_subtitles = []
    for track_id, track_subtitles in subtitles_by_track.items():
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
                    logger.info(f"Replaced overlapping subtitle: '{existing.get('data', {}).get('text', '')[:30]}...' with shorter")
            else:
                kept_subtitles.append(sub)

        deduplicated_subtitles.extend(kept_subtitles)

    # 클립 리스트 재구성
    clips = other_clips + deduplicated_subtitles

    # BGM clip (spans entire video)
    bgm = next((a for a in assets.get("audio", []) if "bgm" in a.get("name", "").lower()), None)
    if bgm and bgm.get("url"):
        clips.append({
            "id": "bgm",
            "type": "audio",
            "trackId": "bgm",
            "startTime": 0,
            "duration": total_duration,
            "data": {
                "src": bgm.get("url"),
                "name": "Background Music",
                "volume": 0.08,
                "isBGM": True,
                "fadeIn": 1.0,
                "fadeOut": 2.0,
            },
        })

    return {
        "total_duration": total_duration,
        "clips": clips,
        "tracks": ["video", "bgm", "audio", "subtitle-narration", "subtitle-point"],
        "opening": {
            "enabled": True,
            "duration": opening_duration,
            "title": metadata.get("title", ""),
        },
        "closing": {
            "enabled": True,
            "duration": closing_duration,
            "title": metadata.get("title", ""),
        },
        "metadata": {
            "title": metadata.get("title", ""),
            "aspect_ratio": metadata.get("aspect_ratio", "9:16"),
            "fps": 30,
        },
    }


class ProjectSummary(BaseModel):
    """Summary of a saved project."""

    job_id: str
    title: str
    topic: str
    topic_category: str
    created_at: str
    duration: int
    aspect_ratio: str
    scene_count: int
    has_audio: bool
    has_video: bool
    has_images: bool
    thumbnail_url: Optional[str] = None


class ProjectListResponse(BaseModel):
    """Response for project list."""

    projects: list[ProjectSummary]
    total: int


class ProjectDetailResponse(BaseModel):
    """Full project data for loading into editor."""

    job_id: str
    plan: dict
    scenario: Optional[dict] = None
    assets: dict  # Available assets (images, audio, video)
    timeline_data: Optional[dict] = None  # Remotion-ready timeline data (clips with absolute timing)


@router.get("/projects", response_model=ProjectListResponse)
async def list_projects():
    """List all saved projects (Supports Local & S3)."""
    if settings.use_s3_storage:
        return await _list_projects_s3()
    return await _list_projects_local()


async def _list_projects_s3() -> ProjectListResponse:
    projects = []
    try:
        # projects/ 폴더 목록 조회
        folders = await s3_storage.list_folders("projects")
        
        async def fetch_summary(prefix):
            try:
                job_id = prefix.strip("/").split("/")[-1]
                if not job_id: return None
                
                # project.json 우선, 없으면 plan.json (구조 호환)
                plan = await s3_storage.read_json(f"{prefix}project.json")
                if not plan:
                    plan = await s3_storage.read_json(f"{prefix}plan.json")
                
                if not plan: return None
                
                metadata = plan.get("metadata", {})
                scenes = plan.get("scenes", [])
                
                # 메타데이터 추출
                created_at = metadata.get("created_at")
                if not created_at:
                    # job_id에서 timestamp 추출 시도 (YYMMDDHHMMSS...)
                    try:
                        ts_str = job_id.split("-")[0]
                        dt = datetime.strptime(ts_str, "%y%m%d%H%M%S")
                        created_at = dt.isoformat()
                    except:
                        created_at = datetime.now().isoformat()

                # 썸네일 및 자산 확인 (이미지 폴더 조회)
                thumbnail_url = None
                has_images = False
                has_audio = False
                has_video = False
                
                # assets/images만 조회해서 썸네일과 이미지 여부 확인
                image_files = await s3_storage.list_files(f"{prefix}assets/images/")
                if image_files:
                    has_images = True
                    # scene_1 찾기
                    valid_imgs = [img for img in image_files if img['key'].lower().endswith(('.jpg', '.png', '.webp'))]
                    if valid_imgs:
                        scene_1 = next((img for img in valid_imgs if 'scene_1' in img['key']), valid_imgs[0])
                        thumbnail_url = scene_1['url']
                
                # 오디오/비디오는 존재 여부만 추측 (S3 리스팅 비용 절약 위해 생략하거나 필요시 추가)
                audio_files = await s3_storage.list_files(f"{prefix}assets/audio/")
                if audio_files: has_audio = True
                
                video_files = await s3_storage.list_files(f"{prefix}assets/video/")
                if video_files: has_video = True

                return ProjectSummary(
                    job_id=job_id,
                    title=metadata.get("title", "Untitled"),
                    topic=metadata.get("topic", "Unknown"),
                    topic_category=metadata.get("topic_category", "general"),
                    created_at=created_at,
                    duration=metadata.get("total_duration", 60),
                    aspect_ratio=metadata.get("aspect_ratio", "9:16"),
                    scene_count=len(scenes),
                    has_audio=has_audio,
                    has_video=has_video,
                    has_images=has_images,
                    thumbnail_url=thumbnail_url,
                )
            except Exception as e:
                logger.warning(f"Error processing S3 project {prefix}: {e}")
                return None

        # 병렬 처리
        tasks = [fetch_summary(f) for f in folders]
        results = await asyncio.gather(*tasks)
        projects = [r for r in results if r]
        
        projects.sort(key=lambda p: p.created_at, reverse=True)
        
    except Exception as e:
        logger.error(f"Failed to list S3 projects: {e}")
        
    return ProjectListResponse(projects=projects, total=len(projects))


async def _list_projects_local() -> ProjectListResponse:
    """Original local file system implementation."""
    projects = []
    output_dir = settings.output_dir
    if not output_dir.exists():
        return ProjectListResponse(projects=[], total=0)

    for project_dir in output_dir.iterdir():
        if not project_dir.is_dir() or project_dir.name == "uploads":
            continue

        plan_file = project_dir / "plan.json"
        if not plan_file.exists():
            continue

        try:
            with open(plan_file, "r", encoding="utf-8") as f:
                plan = json.load(f)

            metadata = plan.get("metadata", {})
            scenes = plan.get("scenes", [])

            has_audio = (project_dir / "audio").exists() and any((project_dir / "audio").iterdir())
            has_video = (project_dir / "video").exists() and any((project_dir / "video").iterdir())
            has_images = (project_dir / "images").exists() and any((project_dir / "images").iterdir())

            thumbnail_url = None
            images_dir = project_dir / "images"
            if images_dir.exists():
                for img in images_dir.iterdir():
                    if img.suffix.lower() in [".jpg", ".jpeg", ".png", ".webp"]:
                        thumbnail_url = f"/api/output/{project_dir.name}/images/{img.name}"
                        break

            created_at = datetime.fromtimestamp(plan_file.stat().st_mtime).isoformat()
            
            projects.append(ProjectSummary(
                job_id=project_dir.name,
                title=metadata.get("title", "Untitled"),
                topic=metadata.get("topic", "Unknown"),
                topic_category=metadata.get("topic_category", "general"),
                created_at=created_at,
                duration=metadata.get("total_duration", 60),
                aspect_ratio=metadata.get("aspect_ratio", "9:16"),
                scene_count=len(scenes),
                has_audio=has_audio,
                has_video=has_video,
                has_images=has_images,
                thumbnail_url=thumbnail_url,
            ))
        except Exception as e:
            logger.warning(f"Failed to read project {project_dir.name}: {e}")
            continue

    projects.sort(key=lambda p: p.created_at, reverse=True)
    return ProjectListResponse(projects=projects, total=len(projects))


@router.get("/projects/{job_id}", response_model=ProjectDetailResponse)
async def get_project(job_id: str):
    """Get full project data (Supports Local & S3)."""
    if settings.use_s3_storage:
        return await _get_project_s3(job_id)
    return await _get_project_local(job_id)


async def _get_project_s3(job_id: str) -> ProjectDetailResponse:
    prefix = f"projects/{job_id}/"
    
    # 1. Plan Load
    plan = await s3_storage.read_json(f"{prefix}project.json")
    if not plan:
        plan = await s3_storage.read_json(f"{prefix}plan.json")
        
    if not plan:
        raise HTTPException(status_code=404, detail="Project not found in S3")

    # 2. Scenario Load (if exists)
    scenario = await s3_storage.read_json(f"{prefix}scenario/scenario.json")
    
    # 3. Assets Load
    assets = {
        "images": [],
        "audio": [],
        "video": [],
    }
    
    # helper to list assets
    async def list_assets(subfolder, file_types, asset_type):
        files = await s3_storage.list_files(f"{prefix}assets/{subfolder}/")
        result = []
        for f in files:
            if f['key'].lower().endswith(file_types):
                result.append({
                    "name": f['key'].split('/')[-1],
                    "url": f['url'],
                    "type": asset_type
                })
        return result

    # Check 'assets' folder first.
    assets['images'] = await list_assets("images", ('.jpg', '.jpeg', '.png', '.webp', '.gif'), "image")
    assets['audio'] = await list_assets("audio", ('.mp3', '.wav', '.m4a', '.aac'), "audio")
    assets['video'] = await list_assets("video", ('.mp4', '.webm', '.mov'), "video")

    # Also check 'bgm' folder for background music (stored separately from narration audio)
    bgm_files = await s3_storage.list_files(f"{prefix}bgm/")
    for f in bgm_files:
        if f['key'].lower().endswith(('.mp3', '.wav', '.m4a', '.aac')):
            assets['audio'].append({
                "name": f['key'].split('/')[-1],
                "url": f['url'],
                "type": "audio"
            })

    # Build Remotion-ready timeline data
    timeline_data = _build_timeline_data_from_plan(plan, assets)

    return ProjectDetailResponse(
        job_id=job_id,
        plan=plan,
        scenario=scenario,
        assets=assets,
        timeline_data=timeline_data,
    )


async def _get_project_local(job_id: str) -> ProjectDetailResponse:
    """Original local implementation."""
    project_dir = settings.output_dir / job_id
    if not project_dir.exists():
        raise HTTPException(status_code=404, detail="Project not found")

    plan_file = project_dir / "plan.json"
    if not plan_file.exists():
        raise HTTPException(status_code=404, detail="Project plan not found")

    try:
        with open(plan_file, "r", encoding="utf-8") as f:
            plan = json.load(f)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to read plan: {e}")

    scenario = None
    scenario_file = project_dir / "scenario" / "scenario.json"
    if scenario_file.exists():
        try:
            with open(scenario_file, "r", encoding="utf-8") as f:
                scenario = json.load(f)
        except Exception:
            pass

    assets = {"images": [], "audio": [], "video": []}
    
    images_dir = project_dir / "images"
    if images_dir.exists():
        for img in images_dir.iterdir():
            if img.suffix.lower() in [".jpg", ".jpeg", ".png", ".webp", ".gif"]:
                assets["images"].append({
                    "name": img.name,
                    "url": f"/api/output/{job_id}/images/{img.name}",
                    "type": "image",
                })

    audio_dir = project_dir / "audio"
    if audio_dir.exists():
        for audio in audio_dir.iterdir():
            if audio.suffix.lower() in [".mp3", ".wav", ".m4a", ".aac"]:
                assets["audio"].append({
                    "name": audio.name,
                    "url": f"/api/output/{job_id}/audio/{audio.name}",
                    "type": "audio",
                })

    # Also check 'bgm' folder for background music (stored separately from narration audio)
    bgm_dir = project_dir / "bgm"
    if bgm_dir.exists():
        for bgm in bgm_dir.iterdir():
            if bgm.suffix.lower() in [".mp3", ".wav", ".m4a", ".aac"]:
                assets["audio"].append({
                    "name": bgm.name,
                    "url": f"/api/output/{job_id}/bgm/{bgm.name}",
                    "type": "audio",
                })

    video_dir = project_dir / "video"
    if video_dir.exists():
        for video in video_dir.iterdir():
            if video.suffix.lower() in [".mp4", ".webm", ".mov"]:
                assets["video"].append({
                    "name": video.name,
                    "url": f"/api/output/{job_id}/video/{video.name}",
                    "type": "video",
                })

    # Build Remotion-ready timeline data
    timeline_data = _build_timeline_data_from_plan(plan, assets)

    return ProjectDetailResponse(
        job_id=job_id,
        plan=plan,
        scenario=scenario,
        assets=assets,
        timeline_data=timeline_data,
    )


class SaveProjectRequest(BaseModel):
    """Request for saving project data."""
    project: dict  # Full project data including tracks, clips, etc.
    timeline_data: Optional[dict] = None  # Pre-computed timeline data


@router.put("/projects/{job_id}")
async def save_project(job_id: str, request: SaveProjectRequest):
    """Save/Update project data to storage (Supports Local & S3).

    This endpoint saves the project metadata and timeline data.
    Assets (images, audio, video) should be uploaded separately via the media API.
    """
    project_data = request.project
    timeline_data = request.timeline_data

    if settings.use_s3_storage:
        # S3 Save
        try:
            # Save project.json with updated timeline
            project_key = f"projects/{job_id}/project.json"

            # If timeline_data is provided, merge it into project data
            save_data = {
                **project_data,
                "timeline_data": timeline_data,
                "updated_at": datetime.now().isoformat(),
            }

            # Upload to S3
            await s3_storage.upload_json(project_key, save_data)
            logger.info(f"Project saved to S3: {project_key}")

            return {
                "status": "saved",
                "job_id": job_id,
                "storage": "s3",
                "key": project_key,
            }
        except Exception as e:
            logger.error(f"Failed to save project to S3: {e}")
            raise HTTPException(status_code=500, detail=f"Failed to save: {e}")

    # Local Save
    project_dir = settings.output_dir / job_id
    project_dir.mkdir(parents=True, exist_ok=True)

    project_file = project_dir / "project.json"
    try:
        save_data = {
            **project_data,
            "timeline_data": timeline_data,
            "updated_at": datetime.now().isoformat(),
        }
        with open(project_file, "w", encoding="utf-8") as f:
            json.dump(save_data, f, ensure_ascii=False, indent=2)
        logger.info(f"Project saved locally: {project_file}")

        return {
            "status": "saved",
            "job_id": job_id,
            "storage": "local",
            "path": str(project_file),
        }
    except Exception as e:
        logger.error(f"Failed to save project locally: {e}")
        raise HTTPException(status_code=500, detail=f"Failed to save: {e}")


@router.delete("/projects/{job_id}")
async def delete_project(job_id: str):
    """Delete a project (Supports Local & S3)."""
    if settings.use_s3_storage:
        # S3 Delete
        # List all files under projects/{job_id}/ and delete them
        prefix = f"projects/{job_id}/"
        files = await s3_storage.list_files(prefix)
        count = 0
        for f in files:
            await s3_storage.delete_file(f['key'])
            count += 1
        logger.info(f"Deleted S3 project {job_id} ({count} files)")
        return {"status": "deleted", "job_id": job_id}
    
    # Local Delete
    import shutil
    project_dir = settings.output_dir / job_id

    if not project_dir.exists():
        raise HTTPException(status_code=404, detail="Project not found")

    try:
        shutil.rmtree(project_dir)
        logger.info(f"Deleted local project: {job_id}")
        return {"status": "deleted", "job_id": job_id}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to delete project: {e}")
