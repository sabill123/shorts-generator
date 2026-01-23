"""Shorts Director Agent - Main AI orchestrator for short-form video production.

This is the central AI agent that:
1. Receives a topic from user
2. Researches content (from Doopedia for doopedia template, or web search for others)
3. Calls Scenario Writer Agent to create storyline
4. Creates a comprehensive production plan (작업지시서) with assets and effects
5. Orchestrates all modules to produce the final video

Information Sources:
- template="doopedia": Uses Doopedia (두산백과) API for encyclopedia content
- template=None or other: Uses GPT-5.2 web search for general web information
"""

import asyncio
import json
import re
from pathlib import Path
from typing import Optional, Literal
from urllib.parse import quote

import httpx
from bs4 import BeautifulSoup

from core.config import settings
from core.logging import logger
from services.llm import llm_service
from services.shorts_scenario_writer import scenario_writer_agent
from services.remotion_guide import FULL_REMOTION_GUIDE, get_effect_recommendations_for_scene

# Template types
TemplateType = Literal["doopedia", "blank", None]


class ShortsDirectorAgent:
    """
    Main Director Agent for AI Short-form Video Production.

    Creates a detailed production plan (기획안/작업지시서) including:
    - 숏폼 시나리오 줄거리
    - 영상효과 (Visual Effects)
    - 자막효과 (Subtitle Effects)
    - 컷분할 (Scene Cuts)
    - 임팩트 후킹 (Hook Strategy)
    - 오디오 (BGM, Narration, Sound Effects)
    """

    def __init__(self):
        """Initialize the Shorts Director Agent."""
        self.doopedia_search_url = "https://www.doopedia.co.kr/search/encyber/new_totalSearch.jsp"
        self.doopedia_base_url = "https://www.doopedia.co.kr"

    async def fetch_doopedia_content(self, keyword: str) -> dict:
        """
        Fetch content from Doopedia (두산백과사전).

        두산백과 크롤링 프로세스:
        1. POST 요청으로 AJAX 검색 결과 페이지 호출
        2. 첫 번째 검색 결과에서 항목 URL(MAS_IDX) 추출
        3. 항목 상세 페이지에서 제목, 요약, 본문 추출

        Args:
            keyword: Search keyword

        Returns:
            Dict with title, summary, content, and source URL
        """
        logger.info(f"Fetching Doopedia content for: {keyword}")

        content_data = {
            "keyword": keyword,
            "title": keyword,
            "summary": "",
            "content": "",
            "source_url": f"https://www.doopedia.co.kr/search?q={quote(keyword)}",
            "found": False
        }

        try:
            async with httpx.AsyncClient(timeout=30) as client:
                headers = {
                    "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36",
                    "Content-Type": "application/x-www-form-urlencoded",
                    "X-Requested-With": "XMLHttpRequest",
                }

                # Step 1: AJAX 검색 결과 페이지 호출 (POST)
                search_url = "https://www.doopedia.co.kr/search/encyber/new_totalSearch_result.jsp"
                search_data = {
                    "searchTerm": keyword,
                    "category": "Dic",
                    "pageNo": "1",
                    "iPageSize": "10",
                }

                search_response = await client.post(
                    search_url,
                    data=search_data,
                    headers=headers,
                    follow_redirects=True
                )
                search_response.raise_for_status()

                soup = BeautifulSoup(search_response.text, "html.parser")

                # Step 2: 첫 번째 검색 결과에서 항목 링크 추출
                entry_link = None
                entry_links = soup.find_all("a", href=lambda h: h and "master.do" in h and "MAS_IDX" in h)

                if entry_links:
                    href = entry_links[0].get("href", "")
                    entry_link = href if href.startswith("http") else self.doopedia_base_url + href
                    logger.info(f"Found Doopedia entry: {entry_link}")

                if not entry_link:
                    logger.warning(f"No Doopedia search results for: {keyword}")
                    content_data["summary"] = f"{keyword}에 대한 백과사전 검색 결과가 없습니다."
                    return content_data

                content_data["source_url"] = entry_link

                # Step 3: 항목 상세 페이지 가져오기
                article_headers = {
                    "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36",
                }

                article_response = await client.get(
                    entry_link,
                    headers=article_headers,
                    follow_redirects=True
                )
                article_response.raise_for_status()

                article_soup = BeautifulSoup(article_response.text, "html.parser")

                # 제목 추출
                title_elem = article_soup.select_one("h2.titleEntryNm, .titleEntryNm")
                if title_elem:
                    content_data["title"] = title_elem.get_text(strip=True)

                # 요약 추출
                summary_elem = article_soup.select_one("div.title")
                if summary_elem:
                    content_data["summary"] = summary_elem.get_text(strip=True)

                # 본문 추출 - p 태그에서 의미있는 텍스트 찾기
                content_texts = []

                # 방법 1: p 태그에서 긴 텍스트 추출
                all_p = article_soup.find_all("p")
                for p in all_p:
                    text = p.get_text(strip=True)
                    # 100자 이상이고 광고/저작권 텍스트가 아닌 것
                    if len(text) > 100 and "저작권" not in text and "광고" not in text:
                        content_texts.append(text)
                        if len(content_texts) >= 5:  # 최대 5개 단락
                            break

                # 방법 2: p 태그에서 못 찾으면 section에서 찾기
                if not content_texts:
                    section = article_soup.select_one("section.layout-wrap")
                    if section:
                        # 이미지 캡션 등 제외하고 텍스트 추출
                        for elem in section.find_all(["p", "div"]):
                            text = elem.get_text(strip=True)
                            if len(text) > 80 and "저작권" not in text:
                                # 반복되는 텍스트 제거
                                if text not in content_texts and content_data["summary"] not in text:
                                    content_texts.append(text)
                                    if len(content_texts) >= 5:
                                        break

                content_data["content"] = "\n\n".join(content_texts)
                content_data["found"] = bool(content_data["content"] or content_data["summary"])

                if content_data["found"]:
                    logger.info(f"Successfully fetched Doopedia content for: {keyword}")
                    logger.info(f"  Title: {content_data['title']}")
                    logger.info(f"  Summary length: {len(content_data['summary'])} chars")
                    logger.info(f"  Content length: {len(content_data['content'])} chars")
                else:
                    logger.warning(f"No content found in Doopedia article for: {keyword}")
                    content_data["summary"] = f"{keyword}에 대한 백과사전 정보를 찾지 못했습니다."

                return content_data

        except Exception as e:
            logger.error(f"Failed to fetch Doopedia content: {e}")
            import traceback
            logger.error(traceback.format_exc())
            return {
                "keyword": keyword,
                "title": keyword,
                "summary": f"{keyword}에 대한 정보 수집 중 오류 발생: {str(e)}",
                "content": "",
                "source_url": f"https://www.doopedia.co.kr/search?q={quote(keyword)}",
                "found": False,
                "error": str(e)
            }

    def _get_director_style_guide(self, style: str) -> str:
        """Get style-specific guide for production plan.

        4가지 스타일별 느낌/방향성만 제공.
        """
        style_guides = {
            "educational": """**교육적 스타일**
깔끔하고 정돈된 화면, 차분한 색감, 부드러운 전환.
다이어그램/인포그래픽 활용, 정보 전달 중심.""",

            "engaging": """**참여 유도형 스타일**
역동적이고 에너지 넘치는 화면, 밝은 색감.
빠른 전환, 시청자 참여 유도하는 효과.""",

            "dramatic": """**드라마틱 스타일**
영화적이고 시네마틱한 화면, 대비 강한 색감.
긴장감 있는 전환, 스토리텔링 강조.""",

            "humorous": """**유머러스 스타일**
가볍고 재미있는 화면, 밝고 따뜻한 색감.
경쾌한 전환, 유쾌한 효과.""",
        }

        return style_guides.get(style, style_guides["educational"])

    async def generate_production_plan(
        self,
        topic: str,
        reference_content: dict,
        scenario: dict = None,  # Scenario Writer가 생성한 시나리오
        duration: int = 60,
        style: str = "educational",
        aspect_ratio: str = "9:16",
    ) -> dict:
        """
        Generate a comprehensive production plan (기획안/작업지시서).

        This is the core planning function that creates detailed specifications for:
        - Visual effects and transitions (based on scenario)
        - Subtitle styling and animations
        - Scene cuts and timing
        - Asset prompts for image/video generation
        - Audio design (BGM, narration, SFX)

        Note: 줄거리/나레이션은 Scenario Writer가 제공, 디렉터는 에셋/효과 기획
        """
        logger.info(f"Generating production plan for: {topic}, style: {style}")

        # 스타일별 가이드 가져오기 (LLM이 자유롭게 창작하도록 느낌만 제공)
        style_guide = self._get_director_style_guide(style)

        system_prompt = f"""당신은 숏폼 전문 PD입니다. 고품질 숏폼을 제작합니다.

## 🎯 현재 스타일
{style_guide}

스타일에 맞는 전환 효과, Ken Burns 강도, 색감 톤, BGM, 자막 애니메이션 등을 자유롭게 선택하세요.

{FULL_REMOTION_GUIDE}

## 🎯 분석 기반 핵심 원칙 (50개 레퍼런스 영상 분석 결과)

### 1. 영상 구조 (5단계, 총 50초)
1. **인트로 (0-4초)**: 주제 키워드 + 호기심 유발 질문 ("어떻게 다를까?", "왜 그럴까?")
2. **정의 (4-14초)**: 기본 개념 설명 ("~은(는) ~입니다")
3. **상세 (14-35초)**: 핵심 정보 전달, 특징/원리 설명
4. **예시 (35-48초)**: 실생활 연결, 응용 사례
5. **마무리 (48-52초)**: 요약/종료

### 2. 자막 시스템 (2-Layer 필수!)
- **나레이션 자막**: 화면 최하단, 44-48px, 흰색, 반투명 검정 배경, word-highlight
- **포인트 자막**: 화면 중앙, 64-100px, 배경 없음 (외곽선+그림자로 가독성), 핵심 개념마다 출현

### 3. 포인트 자막 유형 (6종) - 배경 박스 없이 외곽선+그림자로 디자인
| 유형 | 용도 | 글자색 | 애니메이션 |
|------|------|--------|------------|
| **keyword** | 핵심 단어/개념 | 흰색 | pop, bounce |
| **emphasis** | 강조/감탄 (!!, 놀라운 사실) | 노란색 | shake, glow |
| **question** | 질문/호기심 유발 (?, 왜?) | 하늘색 | bounce |
| **number** | 숫자/데이터/통계 | 빨간색 | scale_up |
| **fact** | 정보/팩트/결론 | 녹색 | fade_pop |
| **comparison** | 비교 (A vs B, 전후) | 주황색 | pop |

### 4. 애니메이션 효과 선택 가이드

**기본 애니메이션 (6종)**
- **pop**: 빠른 등장 (120% → 100%), 핵심 키워드용
- **bounce**: 탄성 효과, 재미있는 느낌 (130% → 95% → 102% → 100%)
- **shake**: 흔들림, 강조/놀라움 표현
- **glow**: 블러에서 선명하게, 중요한 내용
- **scale_up**: 작게 시작 → 커짐, 숫자/데이터에 적합
- **fade_pop**: 투명+작게 → 나타남, 부드러운 등장

**🔥 트렌디 애니메이션 (9종) - 숏폼 트렌드, 적극 활용 필수!**
- **glitch**: RGB 분리 + 노이즈, 테크/사이버/충격적 반전, MZ세대 트렌드
- **wave**: 글자별 물결 효과, 유쾌한 느낌, 음악/리듬 콘텐츠
- **split_reveal**: 좌우에서 분리→합체, 결합/통합 개념
- **elastic_drop**: 위에서 탄성 드롭+찌그러짐, 강한 임팩트/발표
- **flash**: 플래시+빠른 등장, 놀라운 사실/충격/속보
- **kinetic**: 글자별 다른 방향에서 등장, 역동적/스포츠/액션
- **zoom_blur**: 줌+방사형 블러, 강한 임팩트/결론/핵심 메시지
- **flip**: 3D Y축 뒤집기, 반전/전환/변화 강조
- **stamp**: 도장 찍는 효과, 인증/확인/팩트체크

⚡️ **창의적 애니메이션 원칙**:
1. 같은 애니메이션 연속 사용 금지! 매 포인트 자막마다 다른 효과
2. 트렌디 애니메이션 최소 50% 이상 사용
3. 핵심 메시지에는 zoom_blur, stamp, flash 등 강한 효과
4. 숏폼 트렌드 반영: glitch, kinetic, elastic_drop 적극 활용

### 5. 포인트 자막 배치 전략
- **인트로**: question 유형 (호기심 유발)
- **정의**: keyword 유형 (핵심 개념)
- **상세**: number, fact 유형 (정보 전달)
- **예시**: comparison 유형 (비교 설명)
- **마무리**: emphasis 유형 (핵심 메시지)

### 6. 이미지 스타일 (세분화 - 레퍼런스 분석 기반)
⚠️ 중요: 이미지 프롬프트는 반드시 한글로 작성! 이미지 내 텍스트도 한글로 표기!

**🎨 씬 유형별 이미지 스타일 선택 가이드:**
- **인트로/도입**: photo_scene, photo_human (분위기 조성)
- **정의/설명**: diagram_process, diagram_comparison (개념 이해)
- **상세 정보**: diagram_medical, diagram_process (원리/구조 설명)
- **예시/응용**: photo_object, photo_human (실제 사례)
- **마무리**: photo_scene (인상적인 마무리)

**실사 계열 (일반 전달 내용에 사용 - 60%):**
- **photo_human**: 실제 인물 사진 (아기, 어린이, 성인, 가족 등)
  → "실제 인물 사진, 자연스러운 포즈, 자연광 조명"
- **photo_object**: 실물/제품 사진 (음식, 물건, 동물 등)
  → "고품질 제품 사진, 깔끔한 배경, 스튜디오 조명"
- **photo_macro**: 클로즈업/매크로 사진 (디테일, 질감)
  → "매크로 촬영, 극단적 클로즈업, 선명한 초점, 세밀한 질감"
- **photo_scene**: 장면/환경 사진 (자연, 도시, 실내)
  → "에디토리얼 사진, 환경 장면, 분위기 있는 조명"

**교육/정보 계열 (개념 설명, 정보 전달에 사용 - 35%):**
- **diagram_medical**: 의료/해부학 다이어그램
  → "의료 일러스트레이션, 해부학 다이어그램, 교육용 인포그래픽 (텍스트는 한글로)"
- **diagram_process**: 프로세스/흐름도, 원리 설명
  → "인포그래픽 흐름도, 단계별 다이어그램, 깔끔한 현대적 디자인 (텍스트는 한글로)"
- **diagram_comparison**: 비교/대조, 수치 설명
  → "비교 차트, 데이터 시각화, 전후 비교 (텍스트와 숫자는 한글로)"

**기타 (5%):**
- **model_3d**: 3D 모형/교구 사진
  → "교육용 모형, 플라스틱 모델, 시연용 소품, 스튜디오 촬영"
- **historical**: 역사적/아카이브 자료
  → "아카이브 사진 스타일, 역사 다큐멘터리 느낌"

※ 핵심: 일반 전달은 실사 이미지, 개념/원리/정보 전달은 다이어그램/인포그래픽으로 적절히 배분!
※ 모든 이미지 프롬프트는 한글로 작성하고, 이미지 내 텍스트/라벨/캡션도 반드시 한글로!

### 7. 나레이션 스타일
- 톤: 친근하면서 전문적 ("~해요", "~합니다" 혼용)
- 속도: 분당 200-250자
- 문장: 15-25자 (짧고 명확하게)

## 📝 JSON 출력 형식

{{
    "metadata": {{
        "title": "제목 (호기심 유발)",
        "topic": "주제",
        "topic_category": "기술|자연|의학|역사|환경|일반",
        "total_duration": 50,
        "aspect_ratio": "9:16",
        "style": "educational",
        "target_audience": "전 연령",
        "key_message": "핵심 메시지 한 문장"
    }},

    "hook_strategy": {{
        "opening_question": "호기심 유발 질문 (어떻게 다를까?, 왜 그럴까?)",
        "visual_hook": "첫 이미지 설명",
        "hook_type": "question"
    }},

    "scenes": [
        {{
            "scene_number": 1,
            "scene_type": "intro|definition|detail|example|closing",
            "duration": 4,
            "timing": {{"start": 0, "end": 4}},

            "visual": {{
                "type": "image|video",
                "style": "photo_human|photo_object|photo_macro|photo_scene|diagram_medical|diagram_process|diagram_comparison|model_3d|historical",
                "prompt": "한글 프롬프트. 이미지에 포함될 텍스트나 숫자가 있다면 반드시 한글로 작성. [스타일별 프롬프트 템플릿 참조], 인공적이지 않고 자연스러운 스톡 이미지 품질",
                "prompt_negative": "artificial, plastic, CGI, 3D render, cartoon, anime, blurry, watermark, AI generated, English text",
                "color_tone": "warm|cool|neutral",
                "motion": "동영상인 경우만: 카메라 움직임이나 객체 모션 설명"
            }},

            "narration": {{
                "text": "친근하고 교육적인 나레이션 (15-25자 문장)",
                "style": "friendly|professional|curious",
                "keywords": ["핵심", "키워드", "배열"]
            }},

            "subtitles": [
                {{
                    "type": "point",
                    "text": "포인트 자막 텍스트",
                    "point_type": "keyword|emphasis|question|number|fact|comparison",
                    "start_offset": 0.5,
                    "duration": 3,
                    "position": "center",
                    "animation": "pop|bounce|shake|glow|scale_up|fade_pop|glitch|wave|split_reveal|elastic_drop|flash|kinetic|zoom_blur|flip|stamp"
                }},
                {{
                    "type": "narration",
                    "text": "전체 나레이션 텍스트",
                    "start_offset": 0,
                    "position": "bottom",
                    "animation": "word-highlight"
                }}
            ],

            "effects": {{
                "transition_in": "fade",
                "transition_out": "cut",
                "ken_burns": {{"enabled": true, "direction": "zoom_in", "intensity": 1.2}}
            }}
        }}
    ],

    "subtitle_design": {{
        "point_style": {{
            "font": "Noto Sans KR",
            "size": 72,
            "no_background": true,
            "outline": 4,
            "shadow": 3
        }},
        "narration_style": {{
            "font": "Noto Sans KR",
            "size": 52,
            "color": "#FFFFFF",
            "background": "rgba(0,0,0,0.7)"
        }},
        "note": "폰트 크기는 Export 해상도(1080x1920) 기준. Preview에서는 자동 스케일됨"
    }},

    "audio_design": {{
        "narration_voice": "friendly_professional",
        "pacing": "medium",
        "speaking_rate": "200-250 chars/min"
    }},

    "color_palette": {{
        "primary": "주제별 메인 색상",
        "secondary": "보조 색상",
        "background_tone": "warm|cool|neutral"
    }},

    "hashtags": ["#shorts", "#교육", "#지식"]
}}

## ⚠️ 필수 규칙
1. **subtitles 배열**: 모든 씬에 point + narration 2개 필수!
2. **5단계 구조**: intro(4초) → definition(10초) → detail(21초) → example(13초) → closing(4초)
3. **포인트 자막**: 씬당 1-2회, 영상 전체 5-7회, 유형별 적절히 배분
4. **포인트 자막 유형 활용**:
   - intro: question (호기심 유발)
   - definition: keyword (핵심 개념)
   - detail: number, fact (정보 전달)
   - example: comparison (비교)
   - closing: emphasis (핵심 메시지)
5. **이미지 프롬프트**: 반드시 "natural", "stock photo", "NOT AI" 포함
6. **나레이션**: 짧은 문장, 친근한 톤
7. **Ken Burns**: intensity 1.2로 자연스러운 줌 효과

## 🎬 Export 버전 기준 기획 (중요!)
모든 효과, 폰트 크기, 위치는 **최종 Export 해상도(1080x1920)** 기준으로 설계해야 합니다.
- **폰트 크기**: 포인트 자막 72px, 나레이션 자막 52px (1920px 높이 기준)
- **자막 위치**: bottom = 화면 하단 15-20% 영역
- **Opening VFX**: 흑백 배경 + 파란 프레임 + 주제 키워드 (네이비 배경)
- **Closing VFX**: 영상 내용 총정리 이미지 (핵심 메시지 요약, 로고/구독/좋아요/알림 등 SNS 홍보 문구 절대 금지!)
- Preview 화면은 실제 Export보다 작으므로, Preview에서 커보이는 것이 Export에서는 적절한 크기입니다."""

        reference_text = ""
        if reference_content.get("found"):
            reference_text = f"""
[백과사전 참고 자료]
제목: {reference_content.get('title', topic)}
요약: {reference_content.get('summary', '')}
출처: {reference_content.get('source_url', '')}
"""

        # Scenario Writer가 제공한 시나리오 정보
        scenario_text = ""
        if scenario:
            scenario_text = f"""
[Scenario Writer가 작성한 줄거리]
제목: {scenario.get('title', topic)}
줄거리: {scenario.get('synopsis', '')}
핵심 메시지: {scenario.get('key_message', '')}
주제 카테고리: {scenario.get('topic_category', '일반')}

[씬별 나레이션 - 반드시 이 내용을 그대로 사용하세요]
"""
            for scene in scenario.get('scenes', []):
                scenario_text += f"씬 {scene.get('scene_number', 0)} ({scene.get('scene_type', 'content')}, {scene.get('duration', 5)}초): {scene.get('narration', '')}\n"
                scenario_text += f"  - 키워드: {', '.join(scene.get('keywords', []))}\n"
                scenario_text += f"  - 감정: {scene.get('emotion', 'informative')}\n"
                scenario_text += f"  - 시각적 컨셉: {scene.get('visual_concept', '')}\n\n"

        user_prompt = f"""주제: {topic}
목표 영상 길이: {duration}초
영상 스타일: {style}
화면 비율: {aspect_ratio}

{reference_text}
{scenario_text}

위 시나리오를 바탕으로 **{style} 스타일**의 숏폼 영상 기획안(작업지시서)을 JSON 형식으로 작성해주세요.

⚠️ 중요: Scenario Writer가 작성한 나레이션을 그대로 사용하고, 당신은 다음만 담당:
1. 각 씬의 이미지/비디오 프롬프트 작성 (visual.prompt) - 스타일에 맞게
2. 장면 전환 효과 설계 (effects)
3. 자막 스타일 및 애니메이션 설계 (subtitles)
4. Ken Burns 효과 방향 결정
5. 오디오 설계 (BGM 무드)

나레이션 텍스트는 수정하지 말고 그대로 사용하세요!"""

        loop = asyncio.get_event_loop()

        def _generate():
            response = llm_service.client.chat.completions.create(
                model=llm_service.model,
                messages=[
                    {"role": "system", "content": system_prompt},
                    {"role": "user", "content": user_prompt},
                ],
                temperature=0.8,
            )
            return response.choices[0].message.content

        result = await loop.run_in_executor(None, _generate)

        # Parse JSON response
        try:
            json_match = re.search(r'\{[\s\S]*\}', result)
            if json_match:
                plan = json.loads(json_match.group())
            else:
                plan = json.loads(result)

            # Add reference info
            plan["reference"] = {
                "source": "doopedia",
                "url": reference_content.get("source_url", ""),
                "found": reference_content.get("found", False)
            }

            return plan

        except json.JSONDecodeError as e:
            logger.error(f"Failed to parse production plan JSON: {e}")
            return self._create_fallback_plan(topic, duration, style, aspect_ratio, result)

    def _create_fallback_plan(
        self,
        topic: str,
        duration: int,
        style: str,
        aspect_ratio: str,
        raw_response: str = ""
    ) -> dict:
        """Create a fallback plan when JSON parsing fails."""
        scene_count = max(3, duration // 15)
        scene_duration = duration // scene_count

        return {
            "metadata": {
                "title": f"{topic}의 비밀",
                "topic": topic,
                "total_duration": duration,
                "aspect_ratio": aspect_ratio,
                "style": style,
                "target_audience": "호기심 많은 시청자",
                "key_message": f"{topic}에 대해 알아보자"
            },
            "hook_strategy": {
                "opening_hook": f"{topic}, 당신이 몰랐던 사실",
                "hook_type": "mystery",
                "retention_hooks": [],
                "cta": "더 알고 싶다면 팔로우!"
            },
            "story_arc": {
                "synopsis": f"{topic}에 대한 흥미로운 정보를 알아봅니다.",
                "structure": "hook → explanation → cta",
                "emotional_journey": ["호기심", "이해", "만족"]
            },
            "scenes": [
                {
                    "scene_number": i + 1,
                    "scene_type": "hook" if i == 0 else ("cta" if i == scene_count - 1 else "content"),
                    "duration": scene_duration,
                    "timing": {"start": i * scene_duration, "end": (i + 1) * scene_duration},
                    "visual": {
                        "type": "image",
                        "prompt": f"Cinematic visualization of {topic}, scene {i+1}, dramatic lighting, 4K quality, {style} style",
                        "style": "cinematic, dramatic",
                        "camera_movement": "zoom_in" if i == 0 else "pan",
                        "color_grade": "cinematic"
                    },
                    "narration": {
                        "text": f"{topic}에 대한 설명 {i+1}",
                        "emotion": "engaging",
                        "pace": "medium"
                    },
                    "subtitle": {
                        "text": f"{topic}" if i == 0 else f"Part {i+1}",
                        "style_preset": "bold",
                        "animation": "word-highlight",
                        "position": "bottom",
                        "emphasis_words": [topic]
                    },
                    "effects": {
                        "transition_in": "fade",
                        "transition_out": "fade",
                        "overlay": None,
                        "ken_burns": {"enabled": True, "direction": "zoom_in", "intensity": 1.2}
                    },
                    "audio": {
                        "bgm_moment": "steady",
                        "sfx": [],
                        "narration_volume": 1.0,
                        "bgm_volume": 0.3
                    }
                }
                for i in range(scene_count)
            ],
            "audio_design": {
                "bgm": {
                    "mood": "engaging",
                    "tempo": "medium",
                    "genre": "modern_cinematic",
                    "key_moments": []
                },
                "narration": {
                    "voice_character": "friendly, informative",
                    "pacing": "steady",
                    "emphasis_moments": []
                },
                "sfx_palette": ["whoosh", "transition"]
            },
            "subtitle_design": {
                "global_style": {
                    "preset": "bold",
                    "font_family": "Pretendard",
                    "base_font_size": 48,
                    "color": "#FFFFFF",
                    "outline_color": "#000000",
                    "outline_width": 2,
                    "shadow": True
                },
                "animation_pattern": "word-highlight",
                "highlight_color": "#FFFF00",
                "position_strategy": "bottom"
            },
            "visual_consistency": {
                "color_palette": ["#1a1a2e", "#e94560"],
                "overall_mood": "engaging",
                "lighting_style": "dramatic",
                "recurring_motifs": []
            },
            "hashtags": ["#shorts", "#viral"],
            "raw_response": raw_response,
            "fallback": True
        }

    async def fetch_web_content(self, keyword: str) -> dict:
        """
        Fetch content from web search using GPT-5.2.

        웹 검색 기반 정보 수집:
        - GPT-5.2의 웹 검색 기능을 활용하여 최신 정보 수집
        - 두산백과 템플릿이 아닌 경우 기본 정보 소스로 사용

        Args:
            keyword: Search keyword

        Returns:
            Dict with title, summary, content, and source information
        """
        logger.info(f"Fetching web content for: {keyword}")

        try:
            result = await llm_service.web_search(keyword)
            if result.get("found"):
                logger.info(f"Web search successful: {result.get('title')}")
                logger.info(f"  Summary length: {len(result.get('summary', ''))} chars")
                logger.info(f"  Content length: {len(result.get('content', ''))} chars")
            else:
                logger.warning(f"No web content found for: {keyword}")
            return result
        except Exception as e:
            logger.error(f"Web search failed: {e}")
            import traceback
            logger.error(traceback.format_exc())
            return {
                "keyword": keyword,
                "title": keyword,
                "summary": f"{keyword}에 대한 정보 수집 중 오류 발생: {str(e)}",
                "content": "",
                "source_url": "",
                "source_type": "web_search",
                "found": False,
                "error": str(e)
            }

    async def create_production_plan(
        self,
        topic: str,
        duration: int = 60,
        style: str = "educational",
        aspect_ratio: str = "9:16",
        template: TemplateType = None,  # 템플릿 타입 (doopedia, blank, None)
        skip_research: bool = False,  # 정보 수집 스킵 (테스트용)
        context: str = None,  # 직접 컨텍스트 제공 (테스트용)
        output_dir: Optional[Path] = None,  # 시나리오 저장 디렉토리
        # Legacy parameters for backwards compatibility
        skip_doopedia: bool = None,  # Deprecated: use template instead
    ) -> dict:
        """
        Main entry point: Create a complete production plan.

        프로세스:
        1. 정보 수집 (템플릿에 따라 소스 선택)
           - template="doopedia": 두산백과 API 사용
           - template=None/other: GPT-5.2 웹 검색 사용
        2. Scenario Writer Agent에게 줄거리/시나리오 생성 요청
        3. 디렉터가 시나리오를 받아 에셋/효과 기획
        4. 시나리오 검증 및 보완

        Args:
            topic: Video topic keyword
            duration: Target duration in seconds
            style: Video style (educational, engaging, dramatic, humorous)
            aspect_ratio: Video aspect ratio
            template: Template type ("doopedia" for 두산백과, None for web search)
            skip_research: Skip information research (for testing)
            context: 직접 제공되는 레퍼런스 컨텍스트 (skip_research=True일 때 사용)
            output_dir: 시나리오 및 에셋 저장 디렉토리
            skip_doopedia: [Deprecated] Use template parameter instead

        Returns:
            Complete production plan ready for execution
        """
        # Handle legacy skip_doopedia parameter
        if skip_doopedia is not None:
            logger.warning("skip_doopedia is deprecated. Use template='doopedia' instead.")
            if skip_doopedia:
                skip_research = True
            elif template is None:
                # If skip_doopedia=False was explicitly set, use doopedia
                template = "doopedia"

        logger.info(f"Creating production plan for topic: {topic}, template: {template}")

        # Step 1: 정보 수집 (템플릿에 따라 소스 선택)
        reference_content = {
            "keyword": topic,
            "title": topic,
            "summary": "",
            "content": context or "",
            "source_url": "",
            "source_type": "none",
            "found": bool(context)
        }

        if not skip_research and not context:
            if template == "doopedia":
                # 두산백과 템플릿: Doopedia API 사용
                try:
                    logger.info(f"[Doopedia Template] Fetching Doopedia content for: {topic}")
                    reference_content = await self.fetch_doopedia_content(topic)
                    reference_content["source_type"] = "doopedia"
                    if reference_content.get("found"):
                        logger.info(f"Doopedia content fetched successfully: {reference_content.get('title')}")
                    else:
                        logger.warning(f"No Doopedia content found for: {topic}, using AI knowledge")
                except Exception as e:
                    logger.warning(f"Doopedia fetch failed, using AI knowledge: {e}")
            else:
                # 일반 템플릿: GPT-5.2 웹 검색 사용
                try:
                    logger.info(f"[Web Search] Fetching web content for: {topic}")
                    reference_content = await self.fetch_web_content(topic)
                    if reference_content.get("found"):
                        logger.info(f"Web content fetched successfully: {reference_content.get('title')}")
                    else:
                        logger.warning(f"No web content found for: {topic}, using AI knowledge")
                except Exception as e:
                    logger.warning(f"Web search failed, using AI knowledge: {e}")

        # Step 2: Scenario Writer Agent에게 줄거리/시나리오 생성 요청
        logger.info(f"[Director] Requesting scenario from Scenario Writer Agent...")
        scenario = await scenario_writer_agent.create_scenario(
            topic=topic,
            encyclopedia_content=reference_content,
            duration=duration,
            style=style,
            output_dir=output_dir,
        )
        logger.info(f"[Director] Received scenario: {scenario.get('title')}")

        # Step 3: 디렉터가 시나리오를 받아 에셋/효과 기획
        plan = await self.generate_production_plan(
            topic=topic,
            reference_content=reference_content,
            scenario=scenario,  # 시나리오 전달
            duration=duration,
            style=style,
            aspect_ratio=aspect_ratio,
        )

        # Step 4: Validate and enhance (템플릿 정보 전달)
        plan = self._validate_and_enhance_plan(plan, duration, aspect_ratio, template=template)

        # 시나리오 정보 추가
        plan["scenario"] = scenario

        # 템플릿 정보 추가
        plan["template"] = template

        # Reference source 정보 업데이트 (기존 doopedia 하드코딩 대신 실제 소스 반영)
        plan["reference"] = {
            "source": reference_content.get("source_type", "web_search"),
            "url": reference_content.get("source_url", ""),
            "found": reference_content.get("found", False)
        }

        return plan

    def _validate_and_enhance_plan(
        self,
        plan: dict,
        target_duration: int,
        aspect_ratio: str,
        template: TemplateType = None
    ) -> dict:
        """Validate and enhance the production plan.

        Args:
            plan: Production plan to validate
            target_duration: Target video duration
            aspect_ratio: Video aspect ratio
            template: Template type (doopedia, blank, None)
        """

        # Ensure metadata exists
        if "metadata" not in plan:
            plan["metadata"] = {
                "title": plan.get("title", "Untitled"),
                "topic": plan.get("topic", ""),
                "total_duration": target_duration,
                "aspect_ratio": aspect_ratio,
                "style": "educational",
                "target_audience": "general",
                "key_message": ""
            }

        plan["metadata"]["total_duration"] = target_duration
        plan["metadata"]["aspect_ratio"] = aspect_ratio

        # Ensure scenes exist and are valid
        scenes = plan.get("scenes", [])
        if not scenes:
            logger.warning("No scenes in plan, creating default structure")
            plan = self._create_fallback_plan(
                plan["metadata"].get("topic", "topic"),
                target_duration,
                plan["metadata"].get("style", "educational"),
                aspect_ratio
            )
            scenes = plan["scenes"]

        # Opening/Closing 씬 추가 (두산백과 템플릿일 때만)
        if template == "doopedia":
            # Add opening scene (scene_0) with doopedia logo
            plan = self._add_opening_scene(plan, use_doopedia_logo=True)
            # Add closing scene (scene_N+1) with doopedia logo
            plan = self._add_closing_scene(plan, use_doopedia_logo=True)
        else:
            # 일반 템플릿: Opening/Closing 씬 없음 (로고 없음)
            # Opening과 Closing은 프로젝트 설정에서 사용자가 직접 활성화해야 함
            logger.info(f"[Director] Template '{template}' - Skipping auto opening/closing scenes")
            pass

        # Re-fetch scenes after adding opening/closing
        scenes = plan.get("scenes", [])

        # Validate each scene (skip scene_0 which is opening)
        content_scene_index = 0
        OPENING_DURATION = 3  # Opening은 항상 3초
        CLOSING_DURATION = 3  # Closing은 오프닝과 동일하게 3초

        for i, scene in enumerate(scenes):
            if scene.get("scene_type") == "opening":
                scene["scene_number"] = 0
                # Opening duration 강제 3초
                scene["duration"] = OPENING_DURATION
                scene["timing"] = {"start": 0, "end": OPENING_DURATION}
            elif scene.get("scene_type") == "closing":
                scene["scene_number"] = len(scenes) - 1
                # Closing duration 강제 3초 (오프닝과 동일)
                scene["duration"] = CLOSING_DURATION
            else:
                content_scene_index += 1
                scene["scene_number"] = content_scene_index
            scene.setdefault("duration", 5)
            scene.setdefault("scene_type", "content")

            # Ensure visual
            if "visual" not in scene:
                scene["visual"] = {
                    "type": "image",
                    "prompt": f"Scene {i+1} visualization",
                    "style": "cinematic",
                    "camera_movement": "static",
                    "color_grade": "cinematic"
                }
            scene["visual"].setdefault("type", "image")

            # Ensure narration
            if "narration" not in scene:
                scene["narration"] = {
                    "text": "",
                    "emotion": "neutral",
                    "pace": "medium"
                }

            # Ensure subtitle
            if "subtitle" not in scene:
                scene["subtitle"] = {
                    "text": "",
                    "style_preset": "bold",
                    "animation": "word-highlight",
                    "position": "bottom",
                    "emphasis_words": []
                }

            # Ensure effects
            if "effects" not in scene:
                scene["effects"] = {
                    "transition_in": "fade",
                    "transition_out": "fade",
                    "overlay": None,
                    "ken_burns": {"enabled": True, "direction": "zoom_in", "intensity": 1.2}
                }

            # Ensure audio
            if "audio" not in scene:
                scene["audio"] = {
                    "bgm_moment": "steady",
                    "sfx": [],
                    "narration_volume": 1.0,
                    "bgm_volume": 0.3
                }

        # Adjust durations to match target (Opening/Closing 제외)
        # Opening과 Closing은 고정 duration 유지
        content_scenes = [s for s in scenes if s.get("scene_type") not in ["opening", "closing"]]
        opening_duration = OPENING_DURATION  # 3초 고정
        closing_scene = next((s for s in scenes if s.get("scene_type") == "closing"), None)
        closing_duration = closing_scene.get("duration", CLOSING_DURATION) if closing_scene else 0

        content_total = sum(s.get("duration", 5) for s in content_scenes)
        target_content_duration = target_duration - opening_duration - closing_duration

        if content_total != target_content_duration and content_scenes and target_content_duration > 0:
            ratio = target_content_duration / content_total
            for scene in content_scenes:
                scene["duration"] = max(2, int(scene.get("duration", 5) * ratio))

        # 전체 씬의 timing 재계산 (Opening 3초 후부터 시작)
        cumulative_time = 0
        for scene in scenes:
            if scene.get("scene_type") == "opening":
                scene["duration"] = OPENING_DURATION
                scene["timing"] = {"start": 0, "end": OPENING_DURATION}
                cumulative_time = OPENING_DURATION
            elif scene.get("scene_type") == "closing":
                scene["duration"] = CLOSING_DURATION
                scene["timing"] = {"start": cumulative_time, "end": cumulative_time + CLOSING_DURATION}
                cumulative_time += CLOSING_DURATION
            else:
                duration = scene.get("duration", 5)
                scene["timing"] = {"start": cumulative_time, "end": cumulative_time + duration}
                cumulative_time += duration

        # Ensure other required sections
        plan.setdefault("hook_strategy", {
            "opening_hook": "",
            "hook_type": "mystery",
            "retention_hooks": [],
            "cta": ""
        })

        plan.setdefault("story_arc", {
            "synopsis": "",
            "structure": "hook → content → cta",
            "emotional_journey": []
        })

        plan.setdefault("audio_design", {
            "bgm": {"mood": "engaging", "tempo": "medium", "genre": "cinematic", "key_moments": []},
            "narration": {"voice_character": "friendly", "pacing": "steady", "emphasis_moments": []},
            "sfx_palette": []
        })

        plan.setdefault("subtitle_design", {
            "global_style": {
                "preset": "bold",
                "font_family": "Pretendard",
                "base_font_size": 48,
                "color": "#FFFFFF",
                "outline_color": "#000000",
                "outline_width": 2,
                "shadow": True
            },
            "animation_pattern": "word-highlight",
            "highlight_color": "#FFFF00",
            "position_strategy": "bottom"
        })

        plan.setdefault("visual_consistency", {
            "color_palette": [],
            "overall_mood": "",
            "lighting_style": "",
            "recurring_motifs": []
        })

        plan.setdefault("hashtags", [])

        return plan

    def _add_opening_scene(self, plan: dict, use_doopedia_logo: bool = False) -> dict:
        """
        오프닝 씬 (scene_0) 추가.

        오프닝 씬 구성:
        - duration: 3초
        - scene_type: "opening"
        - 배경: 첫 번째 콘텐츠 씬의 이미지 사용 (흑백 → 컬러 전환)
        - 로고: doopedia 로고 (두산백과 템플릿일 때만)
        - 메인 키워드: 주제 텍스트 (중앙)
        - 효과: Ken Burns 줌인, 흑백→컬러 전환

        Args:
            plan: Production plan
            use_doopedia_logo: Whether to use doopedia logo (only for doopedia template)
        """
        scenes = plan.get("scenes", [])

        # Opening duration은 항상 3초로 고정
        OPENING_DURATION = 3

        # 이미 오프닝 씬이 있으면 duration만 보정하고 리턴
        if scenes and scenes[0].get("scene_type") == "opening":
            existing_opening = scenes[0]
            # Opening duration을 3초로 강제 보정
            if existing_opening.get("duration") != OPENING_DURATION:
                existing_opening["duration"] = OPENING_DURATION
                existing_opening["timing"] = {"start": 0, "end": OPENING_DURATION}
                # 나머지 씬들의 timing도 재계산
                current_time = OPENING_DURATION
                for scene in scenes[1:]:
                    duration = scene.get("duration", 5)
                    scene["timing"] = {"start": current_time, "end": current_time + duration}
                    current_time += duration
            return plan

        metadata = plan.get("metadata", {})
        title = metadata.get("title", "")
        topic = metadata.get("topic", "")
        key_message = metadata.get("key_message", "")

        # 오프닝에 사용할 메인 키워드 결정
        main_keyword = topic if topic else title

        # 부제목 (title과 topic이 다르면 title 사용)
        subtitle = title if (title and topic and title != topic) else ""

        # 오프닝 이미지 프롬프트 (첫 번째 씬과 연관되면서 인상적인)
        first_scene = scenes[0] if scenes else {}
        first_visual = first_scene.get("visual", {})

        opening_scene = {
            "scene_number": 0,
            "scene_type": "opening",
            "duration": 3,
            "timing": {"start": 0, "end": 3},
            "visual": {
                "type": "image",
                "style": first_visual.get("style", "photo_scene"),
                "prompt": first_visual.get("prompt", f"{topic}에 대한 인상적인 이미지, 고품질 스톡 사진"),
                "prompt_negative": "text, watermark, logo, blurry, low quality",
                "color_tone": "cinematic",
                "use_first_scene_image": True,  # 첫 번째 씬 이미지 재사용 플래그
            },
            "opening_config": {
                "logo_src": "/api/static/doopedia_logo.png" if use_doopedia_logo else "",
                "main_keyword": main_keyword,
                "subtitle": subtitle,
                "effects": {
                    "grayscale_to_color": True,
                    "ken_burns_zoom_in": True,
                    "blur_fade_in": True,
                },
                "overlay_elements": (
                    [
                        {"type": "logo", "position": "top-center", "size": "large"},
                        {"type": "main_keyword", "position": "center", "animation": "pop"},
                        {"type": "subtitle", "position": "below-keyword", "animation": "fade"},
                        {"type": "frame", "color": "#5B8BD9", "style": "rounded"},
                    ] if use_doopedia_logo else [
                        {"type": "main_keyword", "position": "center", "animation": "pop"},
                        {"type": "subtitle", "position": "below-keyword", "animation": "fade"},
                    ]
                ),
            },
            "narration": {
                "text": "",  # 오프닝에는 나레이션 없음
                "style": "none",
            },
            "subtitles": [],  # 오프닝에는 자막 없음 (UI 오버레이만)
            "effects": {
                "transition_in": "fade",
                "transition_out": "fade",
                "ken_burns": {"enabled": True, "direction": "zoom_in", "intensity": 1.15},
            },
            "audio": {
                "bgm_moment": "intro",
                "sfx": ["whoosh"],
                "narration_volume": 0,
                "bgm_volume": 0.5,
            },
        }

        # 씬 배열 앞에 오프닝 추가
        plan["scenes"] = [opening_scene] + scenes

        # 기존 씬들의 timing 재계산 (오프닝 3초 이후부터 시작)
        current_time = OPENING_DURATION
        for scene in plan["scenes"][1:]:
            duration = scene.get("duration", 5)
            scene["timing"] = {"start": current_time, "end": current_time + duration}
            current_time += duration

        logger.info(f"[Director] Added opening scene (scene_0) with keyword: {main_keyword}")

        return plan

    def _add_closing_scene(self, plan: dict, use_doopedia_logo: bool = False) -> dict:
        """
        클로징 씬 (scene_N+1) 추가.

        클로징 씬 구성:
        - duration: 3초
        - scene_type: "closing"
        - 배경: 마지막 콘텐츠 씬의 이미지 사용 (어두운 오버레이)
        - 로고: doopedia 로고 (두산백과 템플릿일 때만)
        - CTA 텍스트: "다음 영상을 기대해주세요" 등
        - 효과: 어두워지는 오버레이, 로고 페이드인

        Args:
            plan: Production plan
            use_doopedia_logo: Whether to use doopedia logo (only for doopedia template)
        """
        scenes = plan.get("scenes", [])

        # 마지막 씬이 closing이지만 나레이션이 있으면 → 콘텐츠 씬으로 변경 후 순수 클로징 추가
        # LLM이 마지막 콘텐츠 씬을 closing으로 분류하는 경우 대응
        if scenes and scenes[-1].get("scene_type") == "closing":
            last_scene = scenes[-1]
            last_narration = last_scene.get("narration", {})
            narration_text = last_narration.get("text", "") if isinstance(last_narration, dict) else ""

            if narration_text.strip():
                # 나레이션이 있는 "closing" 씬 → 실제로는 콘텐츠 씬
                # scene_type을 "summary"로 변경하고 순수 클로징 씬 추가
                logger.info(f"[Director] Last scene has narration but marked as closing. Converting to 'summary' scene.")
                last_scene["scene_type"] = "summary"  # 요약/정리 씬으로 변경
            else:
                # 나레이션이 없는 순수 클로징 씬 → 이미 올바름, 스킵
                return plan

        metadata = plan.get("metadata", {})
        title = metadata.get("title", "")
        topic = metadata.get("topic", "")
        key_message = metadata.get("key_message", "")

        # 클로징에 사용할 텍스트
        cta_text = "다음 영상을 기대해주세요"
        channel_name = title if title else topic

        # 클로징 이미지 프롬프트 (마지막 씬과 연관)
        last_content_scene = None
        for scene in reversed(scenes):
            if scene.get("scene_type") not in ["opening", "closing"]:
                last_content_scene = scene
                break

        last_visual = last_content_scene.get("visual", {}) if last_content_scene else {}

        # 현재까지의 총 duration 계산 (클로징 시작 시간)
        total_content_duration = sum(s.get("duration", 0) for s in scenes)
        closing_duration = 3

        closing_scene = {
            "scene_number": len(scenes),  # 0-indexed (opening이 0이면 closing은 마지막 index)
            "scene_type": "closing",
            "duration": closing_duration,
            "timing": {
                "start": total_content_duration,
                "end": total_content_duration + closing_duration,
            },
            "isClosing": True,  # FE에서 클로징 클립 감지용 플래그
            "visual": {
                "type": "image",
                "style": last_visual.get("style", "photo_scene"),
                "prompt": last_visual.get("prompt", f"{topic}에 대한 마무리 이미지"),
                "prompt_negative": "text, watermark, logo, blurry, low quality",
                "color_tone": "dark",
                "use_last_scene_image": True,  # 마지막 씬 이미지 재사용 플래그
            },
            "closing_config": {
                "logo_src": "/api/static/doopedia_logo.png" if use_doopedia_logo else "",
                "cta_text": cta_text,
                "channel_name": channel_name,
                "effects": {
                    "dark_overlay": True,
                    "logo_fade_in": use_doopedia_logo,
                },
                "overlay_elements": (
                    [
                        {"type": "dark_overlay", "opacity": 0.5},
                        {"type": "logo", "position": "center", "size": "xlarge"},
                        {"type": "cta_text", "position": "below-logo", "animation": "fade"},
                        {"type": "channel_name", "position": "bottom", "animation": "fade"},
                    ] if use_doopedia_logo else [
                        {"type": "dark_overlay", "opacity": 0.5},
                        {"type": "cta_text", "position": "center", "animation": "fade"},
                    ]
                ),
            },
            "narration": {
                "text": "",  # 클로징에는 나레이션 없음
                "style": "none",
            },
            "subtitles": [],  # 클로징에는 자막 없음
            "effects": {
                "transition_in": "fade",
                "transition_out": "fade",
                "ken_burns": {"enabled": False},
            },
            "audio": {
                "bgm_moment": "outro",
                "sfx": [],
                "narration_volume": 0,
                "bgm_volume": 0.4,
            },
        }

        # 씬 배열 끝에 클로징 추가
        plan["scenes"].append(closing_scene)

        logger.info(f"[Director] Added closing scene (scene_{len(scenes)}) with CTA: {cta_text}")

        return plan

    # Legacy method for backwards compatibility
    async def create_shorts_plan(self, *args, **kwargs) -> dict:
        """Legacy method - redirects to create_production_plan."""
        return await self.create_production_plan(*args, **kwargs)


# Singleton instance
shorts_director = ShortsDirectorAgent()
