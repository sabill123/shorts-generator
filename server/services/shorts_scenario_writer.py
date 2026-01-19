"""Shorts Scenario Writer Agent - Creates storyline and content for short-form videos.

This agent is responsible for:
1. Receiving encyclopedia content (from Doopedia)
2. Creating engaging storyline/script tailored to the target duration
3. Structuring content for educational short-form videos
4. Returning structured scenario for Director Agent to use
"""

import asyncio
import json
import re
from pathlib import Path
from typing import Optional

import openai

from core.config import settings
from core.logging import logger


class ShortsScenarioWriterAgent:
    """
    Scenario Writer Agent for AI Short-form Video Production.

    Creates storylines and content structure from encyclopedia data.
    The Director Agent calls this agent to get the narrative content,
    then proceeds with asset planning and visual design.
    """

    def __init__(self):
        """Initialize the Scenario Writer Agent with GPT-5.2."""
        self.client = openai.OpenAI(
            base_url=settings.letsur_base_url,
            api_key=settings.letsur_api_key,
        )
        self.model = "gpt-5.2"  # 명시적으로 GPT-5.2 사용

    async def create_scenario(
        self,
        topic: str,
        encyclopedia_content: dict,
        duration: int = 60,
        style: str = "educational",
        output_dir: Optional[Path] = None,
    ) -> dict:
        """
        Create a storyline/scenario from encyclopedia content.

        Args:
            topic: Main topic/keyword
            encyclopedia_content: Dict containing title, summary, content from Doopedia
            duration: Target video duration in seconds
            style: Content style (educational, engaging, dramatic, humorous)
            output_dir: Optional directory to save scenario files

        Returns:
            Structured scenario dict with storyline, scenes, narrations
        """
        logger.info(f"[ScenarioWriter] Creating scenario for: {topic} ({duration}s)")

        # Prepare reference content
        reference_text = self._prepare_reference_text(encyclopedia_content)

        # Generate scenario via LLM
        scenario = await self._generate_scenario(
            topic=topic,
            reference_text=reference_text,
            duration=duration,
            style=style,
        )

        # Save to output directory if provided
        if output_dir:
            await self._save_scenario(output_dir, topic, encyclopedia_content, scenario)

        logger.info(f"[ScenarioWriter] Scenario created: {len(scenario.get('scenes', []))} scenes")
        return scenario

    def _prepare_reference_text(self, encyclopedia_content: dict) -> str:
        """Prepare reference text from encyclopedia content."""
        if not encyclopedia_content.get("found"):
            return ""

        parts = []

        if encyclopedia_content.get("title"):
            parts.append(f"제목: {encyclopedia_content['title']}")

        if encyclopedia_content.get("summary"):
            parts.append(f"요약: {encyclopedia_content['summary']}")

        if encyclopedia_content.get("content"):
            # Limit content to prevent token overflow
            content = encyclopedia_content["content"][:3000]
            parts.append(f"본문:\n{content}")

        if encyclopedia_content.get("source_url"):
            parts.append(f"출처: {encyclopedia_content['source_url']}")

        return "\n\n".join(parts)

    def _get_style_guide(self, style: str) -> str:
        """Get style-specific guide for scenario generation.

        4가지 스타일별 느낌/방향성만 제공하고 LLM이 자유롭게 창작하도록 함.
        """
        style_guides = {
            "educational": """**교육적 스타일**
차분하고 신뢰감 있는 톤으로 정보를 명확하게 전달합니다.
객관적인 설명과 정확한 팩트 중심으로 구성하세요.""",

            "engaging": """**참여 유도형 스타일**
시청자에게 직접 말하는 듯한 에너지 넘치는 톤입니다.
질문을 던지고, 놀라운 팩트로 흥미를 유발하세요.""",

            "dramatic": """**드라마틱 스타일**
스토리텔링과 긴장감으로 몰입감을 높입니다.
감정의 고조와 클라이맥스를 구성하세요.""",

            "humorous": """**유머러스 스타일**
가볍고 재미있게 정보를 전달합니다.
친구에게 말하듯 편안하고 유쾌한 톤으로 작성하세요.""",
        }

        return style_guides.get(style, style_guides["educational"])

    async def _generate_scenario(
        self,
        topic: str,
        reference_text: str,
        duration: int,
        style: str,
    ) -> dict:
        """Generate scenario using GPT-5.2."""

        # 스타일 가이드 가져오기
        style_guide = self._get_style_guide(style)

        system_prompt = f"""당신은 숏폼 영상의 시나리오 작가입니다.

## 스타일
{style_guide}

## 작성 원칙
- 인트로에서 시청자의 관심을 사로잡기
- 짧고 명확한 문장 (분당 200-250자)
- 각 씬에 핵심 키워드 포함
- 씬 duration 합이 목표 길이와 일치

## JSON 출력 형식
```json
{{
    "title": "영상 제목",
    "synopsis": "줄거리 요약",
    "key_message": "핵심 메시지",
    "topic_category": "기술|과학|자연|동물|의학|건강|역사|문화|환경|에너지|일반",
    "hook": {{
        "opening_question": "오프닝 문구",
        "visual_suggestion": "첫 장면 제안"
    }},
    "scenes": [
        {{
            "scene_number": 1,
            "scene_type": "intro|definition|detail|example|closing",
            "duration": 5,
            "narration": "나레이션 텍스트",
            "keywords": ["키워드"],
            "emotion": "감정",
            "visual_concept": "시각적 컨셉"
        }}
    ],
    "content_highlights": ["핵심 정보 1", "핵심 정보 2"]
}}
```

## 금지 사항
- "구독", "좋아요", "알림" 등 SNS 홍보 멘트
- "다음 영상", "채널" 등 유튜브 관련 멘트
- 씬 간 나레이션 중복"""

        user_prompt = f"""주제: {topic}
목표 영상 길이: {duration}초
스타일: {style}

[참고 자료]
{reference_text if reference_text else f"참고 자료 없음. {topic}에 대한 일반 지식으로 작성하세요."}

위 스타일에 맞는 {duration}초 숏폼 시나리오를 JSON으로 작성해주세요."""

        loop = asyncio.get_event_loop()

        def _generate():
            response = self.client.chat.completions.create(
                model=self.model,
                messages=[
                    {"role": "system", "content": system_prompt},
                    {"role": "user", "content": user_prompt},
                ],
                temperature=0.8,
                # max_tokens 제거 - 모델 기본 최대값 사용
            )
            return response.choices[0].message.content

        result = await loop.run_in_executor(None, _generate)

        # Parse JSON response
        try:
            json_match = re.search(r'\{[\s\S]*\}', result)
            if json_match:
                scenario = json.loads(json_match.group())
            else:
                scenario = json.loads(result)

            # Validate and enhance
            scenario = self._validate_scenario(scenario, topic, duration)
            return scenario

        except json.JSONDecodeError as e:
            logger.error(f"[ScenarioWriter] Failed to parse JSON: {e}")
            return self._create_fallback_scenario(topic, duration, style)

    def _validate_scenario(self, scenario: dict, topic: str, duration: int) -> dict:
        """Validate and fill missing fields in scenario."""

        # Ensure required top-level fields
        scenario.setdefault("title", f"{topic}의 비밀")
        scenario.setdefault("synopsis", f"{topic}에 대해 알아봅니다.")
        scenario.setdefault("key_message", f"{topic}의 핵심을 이해합니다.")
        scenario.setdefault("topic_category", "일반")

        # Ensure hook
        if "hook" not in scenario:
            scenario["hook"] = {
                "opening_question": f"{topic}, 어떻게 다를까요?",
                "visual_suggestion": f"{topic} 관련 인상적인 이미지"
            }

        # Ensure scenes
        scenes = scenario.get("scenes", [])
        if not scenes:
            scenes = self._create_default_scenes(topic, duration)
            scenario["scenes"] = scenes

        # Prohibited words check
        prohibited_words = ["구독", "좋아요", "알림", "채널", "유튜브", "구독자", "영상"]

        # Validate each scene and check for duplicates
        seen_narrations = set()
        total_duration = 0
        cleaned_scenes = []

        for i, scene in enumerate(scenes):
            scene["scene_number"] = i + 1
            scene.setdefault("scene_type", "content")
            scene.setdefault("duration", 5)
            scene.setdefault("keywords", [topic])
            scene.setdefault("emotion", "informative")
            scene.setdefault("visual_concept", f"{topic} 관련 이미지")

            # Get narration text
            narration = scene.get("narration", "")
            if isinstance(narration, dict):
                narration_text = narration.get("text", "")
            else:
                narration_text = narration

            # Check for prohibited words
            has_prohibited = any(word in narration_text for word in prohibited_words)
            if has_prohibited:
                logger.warning(f"[ScenarioWriter] Scene {i+1} contains prohibited words, replacing...")
                narration_text = f"{topic}의 핵심을 정리해봅니다."

            # Check for duplicate narration
            if narration_text in seen_narrations:
                logger.warning(f"[ScenarioWriter] Scene {i+1} has duplicate narration, replacing...")
                narration_text = f"{topic}에 대해 더 알아볼까요? 씬 {i+1}"

            seen_narrations.add(narration_text)

            # Update narration
            if isinstance(scene.get("narration"), dict):
                scene["narration"]["text"] = narration_text
            else:
                scene["narration"] = narration_text

            total_duration += scene["duration"]
            cleaned_scenes.append(scene)

        scenario["scenes"] = cleaned_scenes

        # Adjust durations if needed
        if total_duration != duration:
            scale = duration / total_duration if total_duration > 0 else 1
            for scene in scenario["scenes"]:
                scene["duration"] = max(2, int(scene["duration"] * scale))

        # Ensure other fields
        scenario.setdefault("emotional_journey", ["호기심", "이해", "흥미", "공감", "만족"])
        scenario.setdefault("content_highlights", [f"{topic} 핵심 정보"])

        return scenario

    def _create_default_scenes(self, topic: str, duration: int) -> list:
        """Create default scene structure."""
        # 5-scene structure based on duration
        intro_dur = max(2, int(duration * 0.08))
        def_dur = max(3, int(duration * 0.20))
        detail_dur = max(5, int(duration * 0.40))
        example_dur = max(4, int(duration * 0.25))
        closing_dur = max(2, int(duration * 0.07))

        return [
            {
                "scene_number": 1,
                "scene_type": "intro",
                "duration": intro_dur,
                "narration": f"{topic}, 얼마나 알고 계신가요?",
                "keywords": [topic],
                "emotion": "curious",
                "visual_concept": f"{topic} 관련 흥미로운 이미지"
            },
            {
                "scene_number": 2,
                "scene_type": "definition",
                "duration": def_dur,
                "narration": f"{topic}은(는) 이런 것입니다.",
                "keywords": [topic, "정의"],
                "emotion": "informative",
                "visual_concept": f"{topic} 개념 설명 이미지"
            },
            {
                "scene_number": 3,
                "scene_type": "detail",
                "duration": detail_dur,
                "narration": f"{topic}의 특징을 자세히 알아볼까요?",
                "keywords": ["특징", "원리"],
                "emotion": "informative",
                "visual_concept": f"{topic} 상세 내용 시각화"
            },
            {
                "scene_number": 4,
                "scene_type": "example",
                "duration": example_dur,
                "narration": f"실생활에서 {topic}을(를) 만나볼 수 있습니다.",
                "keywords": ["예시", "실생활"],
                "emotion": "surprised",
                "visual_concept": f"{topic} 실제 사례"
            },
            {
                "scene_number": 5,
                "scene_type": "closing",
                "duration": closing_dur,
                "narration": f"이것이 {topic}의 핵심입니다.",
                "keywords": [topic],
                "emotion": "satisfied",
                "visual_concept": f"{topic} 마무리 이미지"
            }
        ]

    def _create_fallback_scenario(self, topic: str, duration: int, style: str) -> dict:
        """Create fallback scenario when LLM fails."""
        logger.warning(f"[ScenarioWriter] Using fallback scenario for: {topic}")

        return {
            "title": f"{topic}의 비밀",
            "synopsis": f"{topic}에 대한 흥미로운 정보를 알아봅니다.",
            "key_message": f"{topic}의 핵심을 이해합니다.",
            "topic_category": "일반",
            "hook": {
                "opening_question": f"{topic}, 어떻게 다를까요?",
                "visual_suggestion": f"{topic} 관련 인상적인 이미지"
            },
            "scenes": self._create_default_scenes(topic, duration),
            "emotional_journey": ["호기심", "이해", "흥미", "공감", "만족"],
            "content_highlights": [f"{topic}에 대한 핵심 정보"]
        }

    async def _save_scenario(
        self,
        output_dir: Path,
        topic: str,
        encyclopedia_content: dict,
        scenario: dict,
    ):
        """Save scenario and reference data to output directory."""
        scenario_dir = output_dir / "scenario"
        scenario_dir.mkdir(parents=True, exist_ok=True)

        # Save encyclopedia content
        encyclopedia_file = scenario_dir / "encyclopedia_content.json"
        with open(encyclopedia_file, "w", encoding="utf-8") as f:
            json.dump({
                "keyword": topic,
                "source": "doopedia",
                **encyclopedia_content
            }, f, ensure_ascii=False, indent=2)

        # Save scenario
        scenario_file = scenario_dir / "scenario.json"
        with open(scenario_file, "w", encoding="utf-8") as f:
            json.dump(scenario, f, ensure_ascii=False, indent=2)

        logger.info(f"[ScenarioWriter] Saved scenario to: {scenario_dir}")


# Singleton instance
scenario_writer_agent = ShortsScenarioWriterAgent()
