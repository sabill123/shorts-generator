"""Highlight Director Agent - AI orchestrator for highlight-to-shorts conversion.

This agent takes Twelve Labs video analysis results and creates a complete
short-form video production plan with:
- Intelligent clip selection (30-90 second highlights)
- Narrative arc and storytelling
- Auto-generated subtitles (narration + point)
- Visual effects and transitions
- BGM and audio design

Workflow:
1. Receive Twelve Labs analysis (highlights, chapters, summary)
2. AI evaluates and re-scores highlights for short-form potential
3. Select best segments and merge into 30-90 second clips
4. Generate narration script and subtitles
5. Design visual effects and transitions
6. Output timeline-ready production plan
"""

import asyncio
import json
import re
from typing import Optional
from datetime import datetime

from core.config import settings
from core.logging import logger
from services.llm import llm_service


class HighlightDirectorAgent:
    """
    AI Director for transforming long video highlights into engaging shorts.

    Takes raw Twelve Labs analysis and creates production-ready timeline data
    with professional-quality subtitles, effects, and audio design.
    """

    def __init__(self):
        """Initialize the Highlight Director Agent."""
        pass

    async def create_shorts_from_highlights(
        self,
        video_url: str,
        summary: str,
        highlights: list[dict],
        chapters: list[dict],
        target_duration: int = 60,
        min_duration: int = 30,
        max_duration: int = 120,
        style: str = "engaging",
        aspect_ratio: str = "9:16",
    ) -> dict:
        """
        Create a complete shorts production plan from video analysis.

        Args:
            video_url: Source video URL
            summary: Video summary from Twelve Labs
            highlights: Raw highlights from Twelve Labs
            chapters: Video chapters from Twelve Labs
            target_duration: Target duration for final short (default 60s)
            min_duration: Minimum acceptable duration (default 30s)
            max_duration: Maximum acceptable duration (default 120s)
            style: Content style (engaging, dramatic, humorous, educational)
            aspect_ratio: Output aspect ratio

        Returns:
            Complete production plan with timeline, subtitles, effects
        """
        logger.info(f"[HighlightDirector] Creating shorts from {len(highlights)} highlights")
        logger.info(f"[HighlightDirector] Target duration: {target_duration}s (min: {min_duration}s, max: {max_duration}s)")

        # Step 1: AI re-evaluation of highlights for short-form potential
        evaluated_highlights = await self._evaluate_highlights_for_shorts(
            summary=summary,
            highlights=highlights,
            chapters=chapters,
            target_duration=target_duration,
            min_duration=min_duration,
            max_duration=max_duration,
            style=style,
        )

        # Step 2: Select and merge clips to meet duration requirements
        selected_clips = self._select_optimal_clips(
            evaluated_highlights=evaluated_highlights,
            target_duration=target_duration,
            min_duration=min_duration,
            max_duration=max_duration,
        )

        # Step 3: Generate narration script and subtitles
        narration_plan = await self._generate_narration_plan(
            summary=summary,
            selected_clips=selected_clips,
            style=style,
        )

        # Step 4: Design visual effects and transitions
        effects_plan = self._design_effects(
            clips=selected_clips,
            style=style,
        )

        # Step 5: Build final production plan
        production_plan = self._build_production_plan(
            video_url=video_url,
            summary=summary,
            selected_clips=selected_clips,
            narration_plan=narration_plan,
            effects_plan=effects_plan,
            style=style,
            aspect_ratio=aspect_ratio,
        )

        logger.info(f"[HighlightDirector] Created production plan with {len(production_plan.get('scenes', []))} scenes")
        logger.info(f"[HighlightDirector] Total duration: {production_plan.get('metadata', {}).get('total_duration', 0)}s")

        return production_plan

    async def _evaluate_highlights_for_shorts(
        self,
        summary: str,
        highlights: list[dict],
        chapters: list[dict],
        target_duration: int,
        min_duration: int,
        max_duration: int,
        style: str,
    ) -> list[dict]:
        """
        Use AI to re-evaluate and score highlights for short-form video potential.

        Scoring criteria:
        - Hook potential (does it grab attention?)
        - Entertainment value (is it interesting/funny/dramatic?)
        - Story completeness (does it have a beginning/middle/end?)
        - Visual appeal (is there movement/action/emotion?)
        - Audio quality (is there speech/music/sound effects?)
        """
        logger.info(f"[HighlightDirector] Evaluating {len(highlights)} highlights for shorts potential")

        system_prompt = """당신은 숏폼 영상 전문 PD입니다. 긴 영상에서 추출된 하이라이트들을 분석하여
바이럴 숏폼 영상으로 만들기에 가장 적합한 구간을 선택해야 합니다.

## 평가 기준 (각 1-10점)

### 1. 후킹력 (Hook Power)
- 첫 1-3초 안에 시청자 관심을 끌 수 있는가?
- 놀라운 장면, 충격적인 발언, 궁금증 유발 요소가 있는가?

### 2. 엔터테인먼트 가치 (Entertainment Value)
- 재미있거나, 감동적이거나, 흥미로운가?
- 시청자가 끝까지 볼 이유가 있는가?

### 3. 스토리 완성도 (Story Completeness)
- 시작-전개-결말이 있는가?
- 맥락 없이도 이해 가능한가?

### 4. 시각적 매력 (Visual Appeal)
- 동작, 표정, 액션이 있는가?
- 화면이 단조롭지 않은가?

### 5. 오디오 품질 (Audio Quality)
- 대화나 나레이션이 명확한가?
- 흥미로운 사운드가 있는가?

## 필수 규칙
- 하이라이트를 **확장/병합**하여 최소 {min_duration}초 이상의 클립으로 만들어야 함
- 원본 하이라이트가 짧으면 주변 맥락을 포함하여 확장
- 연속된 하이라이트는 하나로 병합
- 최종 추천 클립은 {target_duration}초 내외가 되도록 구성

## 출력 형식 (JSON)
```json
{{
    "analysis": "전체 영상 분석 요약 (한국어)",
    "recommendations": [
        {{
            "rank": 1,
            "start": 10.5,
            "end": 70.5,
            "duration": 60,
            "title": "클립 제목 (한국어)",
            "description": "왜 이 구간이 좋은지 설명",
            "hook_element": "첫 장면에서 후킹할 요소",
            "scores": {{
                "hook_power": 8,
                "entertainment": 9,
                "story": 7,
                "visual": 8,
                "audio": 7,
                "total": 39
            }},
            "source_highlights": [0, 1, 2],
            "suggested_narration": "이 클립에 어울리는 한 줄 나레이션",
            "suggested_bgm_mood": "upbeat|dramatic|emotional|chill"
        }}
    ]
}}
```"""

        # Format highlights for prompt
        highlights_text = "\n".join([
            f"[{i}] {h.get('start', 0):.1f}s - {h.get('end', 0):.1f}s ({h.get('duration', 0):.1f}s): {h.get('description', '')}"
            for i, h in enumerate(highlights)
        ])

        # Format chapters for context
        chapters_text = "\n".join([
            f"Chapter {ch.get('number', 0)}: {ch.get('start', 0):.0f}s - {ch.get('end', 0):.0f}s | {ch.get('title', '')} - {ch.get('summary', '')}"
            for ch in chapters
        ])

        user_prompt = f"""## 영상 요약
{summary}

## 챕터 구조
{chapters_text}

## 추출된 하이라이트 (원본)
{highlights_text}

## 요구사항
- 목표 길이: {target_duration}초
- 최소 길이: {min_duration}초
- 최대 길이: {max_duration}초
- 스타일: {style}

위 하이라이트들을 분석하고, 숏폼 영상으로 만들기에 가장 적합한 구간을 추천해주세요.
짧은 하이라이트는 확장/병합하여 {min_duration}초 이상의 의미있는 클립으로 구성하세요."""

        loop = asyncio.get_event_loop()

        def _generate():
            response = llm_service.client.chat.completions.create(
                model=llm_service.model,
                messages=[
                    {"role": "system", "content": system_prompt.format(
                        min_duration=min_duration,
                        target_duration=target_duration
                    )},
                    {"role": "user", "content": user_prompt},
                ],
                temperature=0.7,
            )
            return response.choices[0].message.content

        result = await loop.run_in_executor(None, _generate)

        # Parse JSON response
        try:
            json_match = re.search(r'\{[\s\S]*\}', result)
            if json_match:
                evaluation = json.loads(json_match.group())
            else:
                evaluation = json.loads(result)

            recommendations = evaluation.get("recommendations", [])
            logger.info(f"[HighlightDirector] AI recommended {len(recommendations)} clips")

            return recommendations

        except json.JSONDecodeError as e:
            logger.error(f"[HighlightDirector] Failed to parse AI evaluation: {e}")
            # Fallback: merge all highlights into one clip
            return self._create_fallback_clips(highlights, target_duration, min_duration, max_duration)

    def _create_fallback_clips(
        self,
        highlights: list[dict],
        target_duration: int,
        min_duration: int,
        max_duration: int,
    ) -> list[dict]:
        """Create fallback clips when AI evaluation fails."""
        if not highlights:
            return []

        # Sort by start time
        sorted_highlights = sorted(highlights, key=lambda x: x.get("start", 0))

        # Try to create a clip that meets minimum duration
        total_duration = 0
        merged_start = sorted_highlights[0].get("start", 0)
        merged_end = merged_start

        for h in sorted_highlights:
            h_start = h.get("start", 0)
            h_end = h.get("end", 0)

            # Extend the clip
            if h_end > merged_end:
                merged_end = h_end

            total_duration = merged_end - merged_start

            if total_duration >= target_duration:
                break

        # If still too short, extend the end
        if total_duration < min_duration:
            merged_end = merged_start + min_duration

        return [{
            "rank": 1,
            "start": merged_start,
            "end": min(merged_end, merged_start + max_duration),
            "duration": min(merged_end - merged_start, max_duration),
            "title": "Auto-merged highlight",
            "description": "Automatically merged from extracted highlights",
            "hook_element": highlights[0].get("description", "Opening scene"),
            "scores": {"total": 25},
            "source_highlights": list(range(len(highlights))),
            "suggested_narration": "",
            "suggested_bgm_mood": "engaging",
        }]

    def _select_optimal_clips(
        self,
        evaluated_highlights: list[dict],
        target_duration: int,
        min_duration: int,
        max_duration: int,
    ) -> list[dict]:
        """Select the best clips that meet duration requirements."""
        if not evaluated_highlights:
            return []

        # Sort by total score (descending)
        sorted_clips = sorted(
            evaluated_highlights,
            key=lambda x: x.get("scores", {}).get("total", 0),
            reverse=True
        )

        selected = []
        total_duration = 0

        for clip in sorted_clips:
            clip_duration = clip.get("duration", 0)

            # Skip if clip is too short
            if clip_duration < 10:
                continue

            # Check if adding this clip exceeds max
            if total_duration + clip_duration > max_duration:
                # Try to fit a shorter version
                remaining = max_duration - total_duration
                if remaining >= 15:  # At least 15 seconds
                    clip = clip.copy()
                    clip["duration"] = remaining
                    clip["end"] = clip["start"] + remaining
                    selected.append(clip)
                    total_duration += remaining
                break

            selected.append(clip)
            total_duration += clip_duration

            # Stop if we've reached target
            if total_duration >= target_duration:
                break

        logger.info(f"[HighlightDirector] Selected {len(selected)} clips, total duration: {total_duration}s")

        return selected

    async def _generate_narration_plan(
        self,
        summary: str,
        selected_clips: list[dict],
        style: str,
    ) -> dict:
        """Generate narration script and subtitles for selected clips."""
        if not selected_clips:
            return {"narrations": [], "subtitles": []}

        system_prompt = """당신은 숏폼 영상 전문 PD입니다. 하이라이트 클립에 맞는 자막과 효과를 설계합니다.

## 🎬 자막 시스템 (2-Layer 필수!)
모든 클립에는 2가지 자막이 필요합니다:

### 1. 나레이션 자막 (하단 배치)
- 위치: 화면 최하단 (bottom)
- 폰트: 48px, 흰색, 반투명 검정 배경 (rgba(0,0,0,0.7))
- 애니메이션: word-highlight (단어 하이라이트)
- 용도: 영상 내용 설명, 자연스러운 해설

### 2. 포인트 자막 (중앙 배치)
- 위치: 화면 중앙 (center)
- 폰트: 64-100px, 흰색, 배경 없음 (외곽선 4px + 그림자)
- 용도: 핵심 키워드, 강조 문구, 숫자/팩트 강조

## 🎯 포인트 자막 유형 (6종) - 반드시 적절히 활용!

| 유형 | 용도 | 글자색 | 애니메이션 |
|------|------|--------|------------|
| **keyword** | 핵심 단어/개념 | 흰색 | pop, bounce |
| **emphasis** | 강조/감탄 (!!, 놀라운 사실) | 노란색 | shake, glow |
| **question** | 질문/호기심 유발 (?, 왜?) | 하늘색 | bounce |
| **number** | 숫자/데이터/통계 | 빨간색 | scale_up |
| **fact** | 정보/팩트/결론 | 녹색 | fade_pop |
| **comparison** | 비교 (A vs B, 전후) | 주황색 | pop |

## 🎨 애니메이션 효과 선택 가이드

| 애니메이션 | 효과 | 적합한 상황 |
|------------|------|------------|
| **pop** | 빠른 등장 (120% → 100%) | 기본, 모든 상황 |
| **bounce** | 탄성 효과 (130% → 95% → 102% → 100%) | 재미, 경쾌함 |
| **shake** | 흔들림 | 놀라움, 강조 |
| **glow** | 블러 → 선명 | 중요한 내용 |
| **scale_up** | 작게 → 크게 | 숫자, 데이터 |
| **fade_pop** | 투명+작게 → 나타남 | 부드러운 등장 |
| **word-highlight** | 단어별 하이라이트 | 나레이션 자막 전용 |
| **karaoke** | 노래방 스타일 | 긴 자막 |
| **typewriter** | 타자기 효과 | 정보 전달 |
| **neon** | 네온 글로우 | 강렬한 느낌 |

## 📍 포인트 자막 배치 전략 (클립당 2-4개)

- **도입부 (0-5초)**: question 유형 (호기심 유발) - "왜?", "어떻게?"
- **전개부 (5-40초)**: keyword, number, fact 유형 (정보 전달)
- **클라이맥스**: emphasis 유형 (하이라이트 순간) - "!!", "대박"
- **마무리**: fact, keyword 유형 (핵심 요약)

## 출력 형식 (JSON)
```json
{{
    "opening_hook": "영상 시작 1-2초에 나올 후킹 문구 (질문/놀라운 사실)",
    "narrations": [
        {{
            "clip_index": 0,
            "text": "나레이션 텍스트 (자연스러운 설명체, 15-30자 문장)",
            "start_offset": 0,
            "duration": 10,
            "emotion": "curious|excited|calm|dramatic",
            "keywords": ["핵심", "키워드"]
        }}
    ],
    "point_subtitles": [
        {{
            "clip_index": 0,
            "text": "포인트 자막 (1-5단어)",
            "start_offset": 2,
            "duration": 2,
            "type": "keyword|emphasis|question|number|fact|comparison",
            "animation": "pop|bounce|shake|glow|scale_up|fade_pop|neon"
        }}
    ],
    "closing_message": "마무리 메시지"
}}
```

## ⚠️ 필수 규칙
1. **모든 클립에 나레이션 + 포인트 자막 필수**
2. 포인트 자막은 클립당 2-4개 배치
3. 포인트 자막 텍스트는 짧게! (1-5단어)
4. 나레이션은 자연스러운 설명체 (~해요, ~합니다)
5. 후킹 문구는 질문 또는 놀라운 사실로
6. 구독/좋아요/알림 등 SNS 홍보 멘트 절대 금지!"""

        clips_text = "\n".join([
            f"[{i}] {c.get('start', 0):.1f}s - {c.get('end', 0):.1f}s ({c.get('duration', 0):.1f}s)\n"
            f"   제목: {c.get('title', '')}\n"
            f"   설명: {c.get('description', '')}\n"
            f"   후킹요소: {c.get('hook_element', '')}"
            for i, c in enumerate(selected_clips)
        ])

        user_prompt = f"""## 영상 요약
{summary}

## 선택된 클립들
{clips_text}

## 스타일
{style}

위 클립들에 어울리는 나레이션과 포인트 자막을 작성해주세요."""

        loop = asyncio.get_event_loop()

        def _generate():
            response = llm_service.client.chat.completions.create(
                model=llm_service.model,
                messages=[
                    {"role": "system", "content": system_prompt},
                    {"role": "user", "content": user_prompt},
                ],
                temperature=0.7,
            )
            return response.choices[0].message.content

        result = await loop.run_in_executor(None, _generate)

        try:
            json_match = re.search(r'\{[\s\S]*\}', result)
            if json_match:
                narration_plan = json.loads(json_match.group())
            else:
                narration_plan = json.loads(result)
            return narration_plan
        except json.JSONDecodeError:
            logger.error("[HighlightDirector] Failed to parse narration plan")
            return {"narrations": [], "point_subtitles": []}

    def _design_effects(
        self,
        clips: list[dict],
        style: str,
    ) -> dict:
        """
        Design visual effects and transitions based on style.

        사용 가능한 효과들:

        ## 전환 효과 (Transition)
        - none: 전환 없음
        - fade: 페이드 인/아웃
        - cut: 컷 전환
        - wipe: 와이프 전환
        - slide: 슬라이드 전환
        - zoom: 줌 전환
        - dissolve: 디졸브 전환

        ## Ken Burns 효과 (방향)
        - zoom_in: 줌 인
        - zoom_out: 줌 아웃
        - pan_left: 왼쪽으로 패닝
        - pan_right: 오른쪽으로 패닝
        - pan_up: 위로 패닝
        - pan_down: 아래로 패닝

        ## 컬러 톤
        - warm: 따뜻한 톤
        - cool: 차가운 톤
        - neutral: 중립
        - vibrant: 선명한
        - cinematic: 시네마틱 (대비 강조)
        """
        # 스타일별 기본 효과 설정
        style_effects = {
            "engaging": {
                "transition_in": "fade",
                "transition_out": "cut",
                "ken_burns": {"enabled": True, "direction": "zoom_in", "intensity": 1.15},
                "color_grade": "vibrant",
                "scene_transition": "cut",
            },
            "dramatic": {
                "transition_in": "fade",
                "transition_out": "fade",
                "ken_burns": {"enabled": True, "direction": "zoom_in", "intensity": 1.2},
                "color_grade": "cinematic",
                "scene_transition": "dissolve",
            },
            "humorous": {
                "transition_in": "cut",
                "transition_out": "cut",
                "ken_burns": {"enabled": False, "direction": "zoom_in", "intensity": 1.0},
                "color_grade": "bright",
                "scene_transition": "cut",
            },
            "educational": {
                "transition_in": "fade",
                "transition_out": "fade",
                "ken_burns": {"enabled": True, "direction": "pan_right", "intensity": 1.1},
                "color_grade": "neutral",
                "scene_transition": "fade",
            },
        }

        base_effects = style_effects.get(style, style_effects["engaging"])

        # 클립별 개별 효과 설정 (위치에 따라 다르게)
        clip_effects = []
        for i, clip in enumerate(clips):
            is_first = (i == 0)
            is_last = (i == len(clips) - 1)

            # Ken Burns 방향 다양화
            ken_burns_directions = ["zoom_in", "zoom_out", "pan_left", "pan_right"]
            direction = ken_burns_directions[i % len(ken_burns_directions)]

            clip_effect = {
                "clip_index": i,
                "transition_in": "fade" if is_first else base_effects.get("scene_transition", "cut"),
                "transition_out": "fade" if is_last else "cut",
                "ken_burns": {
                    "enabled": base_effects["ken_burns"]["enabled"],
                    "direction": direction,
                    "intensity": base_effects["ken_burns"]["intensity"],
                },
                "color_grade": base_effects["color_grade"],
                "scene_transition": base_effects.get("scene_transition", "cut"),
            }
            clip_effects.append(clip_effect)

        return {
            "global_effects": base_effects,
            "bgm_mood": clips[0].get("suggested_bgm_mood", "engaging") if clips else "engaging",
            "clip_effects": clip_effects,
        }

    def _build_production_plan(
        self,
        video_url: str,
        summary: str,
        selected_clips: list[dict],
        narration_plan: dict,
        effects_plan: dict,
        style: str,
        aspect_ratio: str,
    ) -> dict:
        """Build the final production plan ready for timeline rendering."""
        if not selected_clips:
            return self._create_empty_plan(video_url, summary, style, aspect_ratio)

        total_duration = sum(c.get("duration", 0) for c in selected_clips)

        # Build scenes from clips
        scenes = []
        current_time = 0

        for i, clip in enumerate(selected_clips):
            clip_duration = clip.get("duration", 30)
            clip_start = clip.get("start", 0)
            clip_end = clip.get("end", clip_start + clip_duration)

            # Find matching narration
            narration = next(
                (n for n in narration_plan.get("narrations", []) if n.get("clip_index") == i),
                {"text": "", "emotion": "neutral", "keywords": []}
            )

            # Find matching point subtitles
            point_subs = [
                s for s in narration_plan.get("point_subtitles", [])
                if s.get("clip_index") == i
            ]

            # Build subtitles array
            subtitles = []

            # Add narration subtitle
            if narration.get("text"):
                subtitles.append({
                    "type": "narration",
                    "text": narration["text"],
                    "start_offset": narration.get("start_offset", 0),
                    "duration": narration.get("duration", clip_duration),
                    "position": "bottom",
                    "animation": "word-highlight",
                    "style": {
                        "fontSize": 48,
                        "color": "#FFFFFF",
                        "backgroundColor": "rgba(0,0,0,0.7)",
                    }
                })

            # Add point subtitles
            for ps in point_subs:
                subtitles.append({
                    "type": "point",
                    "text": ps.get("text", ""),
                    "point_type": ps.get("type", "keyword"),
                    "start_offset": ps.get("start_offset", 0),
                    "duration": ps.get("duration", 2),
                    "position": "center",
                    "animation": ps.get("animation", "pop"),
                    "style": {
                        "fontSize": 72,
                        "color": "#FFFFFF",
                        "outline": 4,
                        "shadow": True,
                    }
                })

            # Build scene
            scene = {
                "scene_number": i + 1,
                "scene_type": "hook" if i == 0 else ("closing" if i == len(selected_clips) - 1 else "content"),
                "duration": clip_duration,
                "timing": {"start": current_time, "end": current_time + clip_duration},

                # Source video reference
                "source": {
                    "url": video_url,
                    "start": clip_start,
                    "end": clip_end,
                    "type": "video_clip",
                },

                # Visual design
                "visual": {
                    "type": "video",
                    "src": video_url,
                    "source_start": clip_start,
                    "source_end": clip_end,
                    "style": "source_clip",
                    "color_tone": effects_plan.get("global_effects", {}).get("color_grade", "neutral"),
                },

                # Narration
                "narration": {
                    "text": narration.get("text", ""),
                    "emotion": narration.get("emotion", "neutral"),
                    "keywords": narration.get("keywords", []),
                },

                # Subtitles (both narration and point)
                "subtitles": subtitles,

                # Effects
                "effects": {
                    "transition_in": "fade" if i == 0 else "cut",
                    "transition_out": "fade" if i == len(selected_clips) - 1 else "cut",
                    "ken_burns": effects_plan.get("global_effects", {}).get("ken_burns", {"enabled": False}),
                },

                # Audio
                "audio": {
                    "bgm_moment": "intro" if i == 0 else ("outro" if i == len(selected_clips) - 1 else "steady"),
                    "sfx": [],
                    "narration_volume": 1.0,
                    "bgm_volume": 0.2,
                    "source_audio_volume": 0.7,  # Keep original audio at 70%
                },

                # Metadata
                "highlight_info": {
                    "title": clip.get("title", ""),
                    "description": clip.get("description", ""),
                    "scores": clip.get("scores", {}),
                },
            }

            scenes.append(scene)
            current_time += clip_duration

        # Build complete plan
        plan = {
            "metadata": {
                "title": selected_clips[0].get("title", "Highlight Short") if selected_clips else "Untitled",
                "topic": "Video Highlight",
                "total_duration": total_duration,
                "aspect_ratio": aspect_ratio,
                "style": style,
                "source_video": video_url,
                "created_at": datetime.now().isoformat(),
            },

            "hook_strategy": {
                "opening_hook": narration_plan.get("opening_hook", ""),
                "hook_type": "highlight",
                "visual_hook": selected_clips[0].get("hook_element", "") if selected_clips else "",
            },

            "scenes": scenes,

            "audio_design": {
                "bgm": {
                    "mood": effects_plan.get("bgm_mood", "engaging"),
                    "tempo": "medium",
                    "genre": "modern",
                },
                "narration": {
                    "voice_character": "friendly",
                    "pacing": "medium",
                },
                "source_audio": {
                    "enabled": True,
                    "volume": 0.7,
                }
            },

            "subtitle_design": {
                "narration_style": {
                    "font": "Noto Sans KR",
                    "size": 48,
                    "color": "#FFFFFF",
                    "background": "rgba(0,0,0,0.7)",
                    "position": "bottom",
                },
                "point_style": {
                    "font": "Noto Sans KR",
                    "size": 72,
                    "color": "#FFFFFF",
                    "outline": 4,
                    "shadow": True,
                    "position": "center",
                },
            },

            "reference": {
                "source": "highlight_extraction",
                "video_url": video_url,
                "summary": summary,
            },

            # For FE timeline rendering
            "timeline_data": self._build_timeline_data(scenes, video_url, total_duration),
        }

        return plan

    def _build_timeline_data(
        self,
        scenes: list[dict],
        video_url: str,
        total_duration: float,
    ) -> dict:
        """Build Remotion-ready timeline data from scenes."""
        clips = []

        for scene in scenes:
            scene_start = scene.get("timing", {}).get("start", 0)
            scene_duration = scene.get("duration", 5)
            source = scene.get("source", {})

            # Video clip
            clips.append({
                "id": f"scene-{scene['scene_number']}-video",
                "type": "video",
                "trackId": "video",
                "startTime": scene_start,
                "duration": scene_duration,
                "data": {
                    "src": video_url,
                    "sourceStart": source.get("start", 0),
                    "sourceEnd": source.get("end", scene_duration),
                    "name": f"Clip {scene['scene_number']}",
                    "volume": scene.get("audio", {}).get("source_audio_volume", 0.7),
                },
                "effects": scene.get("effects", {}),
            })

            # Subtitles
            for j, sub in enumerate(scene.get("subtitles", [])):
                sub_start = scene_start + sub.get("start_offset", 0)
                sub_duration = sub.get("duration", scene_duration)
                track_id = "subtitle-narration" if sub.get("type") == "narration" else "subtitle-point"

                clips.append({
                    "id": f"scene-{scene['scene_number']}-sub-{j}",
                    "type": "subtitle",
                    "trackId": track_id,
                    "startTime": sub_start,
                    "duration": sub_duration,
                    "data": {
                        "text": sub.get("text", ""),
                        "style": sub.get("style", {}),
                        "animation": sub.get("animation", "word-highlight"),
                        "position": sub.get("position", "bottom"),
                        "subtype": sub.get("type", "narration"),
                        "point_type": sub.get("point_type"),
                    },
                })

        return {
            "total_duration": total_duration,
            "clips": clips,
            "tracks": ["video", "audio", "subtitle-narration", "subtitle-point"],
            "metadata": {
                "source": "highlight_director",
                "type": "highlight_shorts",
            },
        }

    def _create_empty_plan(
        self,
        video_url: str,
        summary: str,
        style: str,
        aspect_ratio: str,
    ) -> dict:
        """Create an empty plan when no clips are available."""
        return {
            "metadata": {
                "title": "Untitled",
                "topic": "Video Highlight",
                "total_duration": 0,
                "aspect_ratio": aspect_ratio,
                "style": style,
                "source_video": video_url,
                "created_at": datetime.now().isoformat(),
                "error": "No valid clips found",
            },
            "scenes": [],
            "timeline_data": {
                "total_duration": 0,
                "clips": [],
                "tracks": ["video", "audio", "subtitle-narration", "subtitle-point"],
            },
        }


# Singleton instance
highlight_director = HighlightDirectorAgent()
