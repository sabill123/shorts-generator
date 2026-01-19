"""LLM service using Letsur Gateway (GPT-5.2)."""

import asyncio
import json
import re
from typing import Optional
from urllib.parse import quote_plus, urljoin

import httpx
import openai
from bs4 import BeautifulSoup

from core.config import settings
from core.logging import logger


class LLMService:
    """LLM service for script generation, subtitle correction, content analysis."""

    def __init__(self):
        """Initialize LLM client with Letsur Gateway."""
        self.client = openai.OpenAI(
            base_url=settings.letsur_base_url,
            api_key=settings.letsur_api_key,
        )
        self.model = settings.letsur_model

    async def generate_script(
        self,
        topic: str,
        duration: int = 60,
        style: str = "engaging",
        language: str = "ko",
    ) -> dict:
        """
        Generate video script from topic.

        Args:
            topic: Video topic/theme
            duration: Target duration in seconds
            style: Script style (engaging, educational, storytelling, humorous)
            language: Output language

        Returns:
            Dict with script, scenes, and suggested visuals
        """
        logger.info(f"Generating script for topic: {topic}")

        system_prompt = """You are an expert short-form video scriptwriter.
Create engaging scripts optimized for TikTok/YouTube Shorts/Instagram Reels.
Always structure your response as JSON with the following format:
{
    "title": "Video title",
    "hook": "Opening hook (first 3 seconds)",
    "script": "Full narration script",
    "scenes": [
        {
            "duration": 5,
            "narration": "Text for this scene",
            "visual_suggestion": "Description of what to show"
        }
    ],
    "hashtags": ["relevant", "hashtags"],
    "estimated_duration": 60
}"""

        user_prompt = f"""Create a {duration}-second {style} video script about: {topic}

Requirements:
- Language: {language}
- Hook viewers in the first 3 seconds
- Keep sentences short and punchy
- Include visual suggestions for each scene
- End with a call-to-action"""

        loop = asyncio.get_event_loop()

        def _generate():
            response = self.client.chat.completions.create(
                model=self.model,
                messages=[
                    {"role": "system", "content": system_prompt},
                    {"role": "user", "content": user_prompt},
                ],
                temperature=0.7,
            )
            return response.choices[0].message.content

        result = await loop.run_in_executor(None, _generate)

        # Parse JSON response
        import json
        try:
            return json.loads(result)
        except json.JSONDecodeError:
            return {"script": result, "raw": True}

    async def correct_subtitles(
        self,
        text: str,
        context: Optional[str] = None,
    ) -> str:
        """
        Correct and improve transcribed subtitles.

        Args:
            text: Raw transcription text
            context: Optional context about the video

        Returns:
            Corrected text
        """
        logger.info("Correcting subtitles...")

        system_prompt = """You are a subtitle editor. Your job is to:
1. Fix any transcription errors
2. Add proper punctuation
3. Fix grammar issues
4. Keep the original meaning intact
5. Do NOT change the style or add new content

Return ONLY the corrected text, nothing else."""

        user_prompt = f"Correct these subtitles:\n\n{text}"
        if context:
            user_prompt += f"\n\nContext: {context}"

        loop = asyncio.get_event_loop()

        def _correct():
            response = self.client.chat.completions.create(
                model=self.model,
                messages=[
                    {"role": "system", "content": system_prompt},
                    {"role": "user", "content": user_prompt},
                ],
                temperature=0.3,
            )
            return response.choices[0].message.content

        return await loop.run_in_executor(None, _correct)

    async def generate_image_prompt(
        self,
        description: str,
        style: str = "cinematic",
    ) -> str:
        """
        Generate optimized prompt for image generation.

        Args:
            description: What to generate
            style: Visual style

        Returns:
            Optimized prompt for Flux/Imagen
        """
        system_prompt = """You are an expert at writing prompts for AI image generation.
Create detailed, vivid prompts that produce high-quality images.
Include: subject, composition, lighting, mood, style, camera angle.
Keep prompts under 200 words. Return ONLY the prompt."""

        user_prompt = f"Create an image prompt for: {description}\nStyle: {style}"

        loop = asyncio.get_event_loop()

        def _generate():
            response = self.client.chat.completions.create(
                model=self.model,
                messages=[
                    {"role": "system", "content": system_prompt},
                    {"role": "user", "content": user_prompt},
                ],
                temperature=0.8,
            )
            return response.choices[0].message.content

        return await loop.run_in_executor(None, _generate)

    async def analyze_video_content(
        self,
        transcript: str,
    ) -> dict:
        """
        Analyze video content for highlights and key moments.

        Args:
            transcript: Video transcript with timestamps

        Returns:
            Dict with highlights, key moments, summary
        """
        logger.info("Analyzing video content...")

        system_prompt = """You are a video content analyst. Analyze the transcript and identify:
1. Key highlights (most engaging moments)
2. Topic segments
3. Best moments for clips
4. Summary

Return JSON format:
{
    "summary": "Brief summary",
    "highlights": [
        {"timestamp": "0:00-0:30", "reason": "Why this is a highlight"}
    ],
    "topics": [
        {"name": "Topic name", "start": "0:00", "end": "1:00"}
    ],
    "suggested_clips": [
        {"start": "0:15", "end": "0:45", "title": "Clip title"}
    ]
}"""

        loop = asyncio.get_event_loop()

        def _analyze():
            response = self.client.chat.completions.create(
                model=self.model,
                messages=[
                    {"role": "system", "content": system_prompt},
                    {"role": "user", "content": f"Analyze this transcript:\n\n{transcript}"},
                ],
                temperature=0.5,
            )
            return response.choices[0].message.content

        result = await loop.run_in_executor(None, _analyze)

        import json
        try:
            return json.loads(result)
        except json.JSONDecodeError:
            return {"summary": result, "raw": True}

    async def translate_text(
        self,
        text: str,
        target_language: str,
        preserve_timing: bool = True,
    ) -> str:
        """
        Translate text while preserving timing markers.

        Args:
            text: Text to translate (may include timestamps)
            target_language: Target language code
            preserve_timing: Keep timestamp markers intact

        Returns:
            Translated text
        """
        system_prompt = f"""You are a professional translator.
Translate the text to {target_language}.
{"Keep any timestamp markers [00:00] intact." if preserve_timing else ""}
Maintain the original tone and style.
Return ONLY the translated text."""

        loop = asyncio.get_event_loop()

        def _translate():
            response = self.client.chat.completions.create(
                model=self.model,
                messages=[
                    {"role": "system", "content": system_prompt},
                    {"role": "user", "content": text},
                ],
                temperature=0.3,
            )
            return response.choices[0].message.content

        return await loop.run_in_executor(None, _translate)

    async def web_search(
        self,
        keyword: str,
        language: str = "ko",
    ) -> dict:
        """
        Search the web for information using DuckDuckGo + web crawling.

        Args:
            keyword: Search keyword/topic
            language: Language for results (default: Korean)

        Returns:
            Dict with title, summary, content, and source information
        """
        logger.info(f"Web search (DuckDuckGo) for: {keyword}")

        try:
            # Step 1: DuckDuckGo 검색으로 관련 URL 찾기
            search_results = await self._duckduckgo_search(keyword, language)

            if not search_results:
                logger.warning(f"No DuckDuckGo results for: {keyword}")
                # Fallback: LLM 지식 기반 응답
                return await self._fallback_llm_search(keyword, language)

            logger.info(f"Found {len(search_results)} search results for '{keyword}'")

            # Step 2: 상위 결과에서 콘텐츠 크롤링
            crawled_content = []
            source_urls = []

            for result in search_results[:3]:  # 상위 3개 결과만 크롤링
                url = result.get("url", "")
                title = result.get("title", "")
                snippet = result.get("snippet", "")

                if url:
                    content = await self._crawl_url(url)
                    if content:
                        crawled_content.append({
                            "title": title,
                            "url": url,
                            "snippet": snippet,
                            "content": content
                        })
                        source_urls.append(url)
                        logger.info(f"Crawled {len(content)} chars from: {url}")

            if not crawled_content:
                logger.warning(f"Failed to crawl any content for: {keyword}")
                # 스니펫이라도 있으면 사용
                if search_results:
                    snippets = "\n\n".join([
                        f"**{r.get('title', '')}**\n{r.get('snippet', '')}"
                        for r in search_results[:5]
                    ])
                    return {
                        "keyword": keyword,
                        "title": search_results[0].get("title", keyword),
                        "summary": search_results[0].get("snippet", ""),
                        "content": snippets,
                        "key_facts": [],
                        "source_url": search_results[0].get("url", ""),
                        "source_type": "duckduckgo_snippet",
                        "found": True
                    }
                return await self._fallback_llm_search(keyword, language)

            # Step 3: LLM으로 크롤링된 콘텐츠 요약 및 정리
            summarized = await self._summarize_crawled_content(keyword, crawled_content, language)

            return {
                "keyword": keyword,
                "title": summarized.get("title", crawled_content[0].get("title", keyword)),
                "summary": summarized.get("summary", ""),
                "content": summarized.get("content", ""),
                "key_facts": summarized.get("key_facts", []),
                "source_url": source_urls[0] if source_urls else "",
                "source_type": "duckduckgo_crawl",
                "found": True
            }

        except Exception as e:
            logger.error(f"Web search error: {e}")
            return await self._fallback_llm_search(keyword, language)

    async def _duckduckgo_search(self, keyword: str, language: str = "ko") -> list:
        """
        DuckDuckGo HTML 검색을 수행합니다.

        Args:
            keyword: 검색 키워드
            language: 언어 코드

        Returns:
            검색 결과 리스트 [{title, url, snippet}, ...]
        """
        encoded_keyword = quote_plus(keyword)

        # DuckDuckGo HTML 검색 URL
        search_url = f"https://html.duckduckgo.com/html/?q={encoded_keyword}"

        headers = {
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
            "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8",
            "Accept-Language": "ko-KR,ko;q=0.9,en-US;q=0.8,en;q=0.7",
        }

        try:
            async with httpx.AsyncClient(timeout=15.0, follow_redirects=True) as client:
                response = await client.get(search_url, headers=headers)
                response.raise_for_status()

                soup = BeautifulSoup(response.text, "html.parser")
                results = []

                # DuckDuckGo HTML 결과 파싱
                for result in soup.select(".result"):
                    title_elem = result.select_one(".result__title a")
                    snippet_elem = result.select_one(".result__snippet")

                    if title_elem:
                        # DuckDuckGo는 리다이렉트 URL을 사용하므로 실제 URL 추출
                        href = title_elem.get("href", "")
                        # uddg= 파라미터에서 실제 URL 추출
                        if "uddg=" in href:
                            import urllib.parse
                            parsed = urllib.parse.parse_qs(urllib.parse.urlparse(href).query)
                            actual_url = parsed.get("uddg", [href])[0]
                        else:
                            actual_url = href

                        results.append({
                            "title": title_elem.get_text(strip=True),
                            "url": actual_url,
                            "snippet": snippet_elem.get_text(strip=True) if snippet_elem else ""
                        })

                logger.info(f"DuckDuckGo found {len(results)} results for '{keyword}'")
                return results

        except Exception as e:
            logger.error(f"DuckDuckGo search error: {e}")
            return []

    async def _crawl_url(self, url: str, max_chars: int = 5000) -> str:
        """
        URL에서 메인 콘텐츠를 크롤링합니다.

        Args:
            url: 크롤링할 URL
            max_chars: 최대 문자 수

        Returns:
            추출된 텍스트 콘텐츠
        """
        headers = {
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
            "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
            "Accept-Language": "ko-KR,ko;q=0.9,en-US;q=0.8,en;q=0.7",
        }

        try:
            async with httpx.AsyncClient(timeout=10.0, follow_redirects=True) as client:
                response = await client.get(url, headers=headers)
                response.raise_for_status()

                soup = BeautifulSoup(response.text, "html.parser")

                # 불필요한 요소 제거
                for tag in soup(["script", "style", "nav", "header", "footer", "aside", "form", "iframe", "noscript"]):
                    tag.decompose()

                # 메인 콘텐츠 추출 시도
                content = ""

                # 일반적인 메인 콘텐츠 선택자
                main_selectors = [
                    "article", "main", ".content", ".post-content", ".entry-content",
                    ".article-content", ".article-body", "#content", "#main-content",
                    ".wiki-content", ".mw-parser-output"  # Wikipedia 등
                ]

                for selector in main_selectors:
                    main_elem = soup.select_one(selector)
                    if main_elem:
                        content = main_elem.get_text(separator="\n", strip=True)
                        break

                # 메인 콘텐츠를 찾지 못하면 body 전체 사용
                if not content:
                    body = soup.find("body")
                    if body:
                        content = body.get_text(separator="\n", strip=True)

                # 텍스트 정리
                lines = [line.strip() for line in content.split("\n") if line.strip()]
                content = "\n".join(lines)

                # 최대 길이 제한
                if len(content) > max_chars:
                    content = content[:max_chars] + "..."

                return content

        except Exception as e:
            logger.warning(f"Failed to crawl {url}: {e}")
            return ""

    async def _summarize_crawled_content(
        self,
        keyword: str,
        crawled_content: list,
        language: str = "ko"
    ) -> dict:
        """
        크롤링된 콘텐츠를 LLM으로 요약합니다.

        Args:
            keyword: 원래 검색 키워드
            crawled_content: 크롤링된 콘텐츠 리스트
            language: 출력 언어

        Returns:
            요약된 정보 dict
        """
        # 크롤링된 콘텐츠 결합
        combined_content = ""
        for item in crawled_content:
            combined_content += f"\n\n### 출처: {item.get('title', '')}\n"
            combined_content += item.get("content", "")[:2000]  # 각 소스당 최대 2000자

        system_prompt = """당신은 정보 요약 전문가입니다.
주어진 웹 검색 결과를 바탕으로 주제에 대한 정확하고 유용한 정보를 정리해주세요.

반드시 JSON 형식으로 응답하세요:
{
    "title": "주제의 정식 명칭",
    "summary": "1-2문장 요약",
    "content": "상세한 설명 (최소 500자). 정의, 특징, 역사, 관련 정보 포함.",
    "key_facts": ["핵심 팩트 1", "핵심 팩트 2", "핵심 팩트 3"]
}"""

        user_prompt = f"""다음은 '{keyword}'에 대한 웹 검색 결과입니다. 이 정보를 바탕으로 교육용 쇼츠 영상 제작에 사용할 수 있도록 정리해주세요.

{combined_content[:6000]}

한국어로 응답해주세요."""

        loop = asyncio.get_event_loop()

        def _summarize():
            try:
                response = self.client.chat.completions.create(
                    model=self.model,
                    messages=[
                        {"role": "system", "content": system_prompt},
                        {"role": "user", "content": user_prompt},
                    ],
                    temperature=0.3,
                )
                return response.choices[0].message.content
            except Exception as e:
                logger.error(f"Summarize API error: {e}")
                return None

        result = await loop.run_in_executor(None, _summarize)

        if not result:
            # API 실패시 크롤링된 콘텐츠 직접 반환
            return {
                "title": crawled_content[0].get("title", keyword),
                "summary": crawled_content[0].get("snippet", ""),
                "content": combined_content[:3000],
                "key_facts": []
            }

        try:
            # JSON 추출
            json_match = re.search(r'\{[\s\S]*\}', result)
            if json_match:
                return json.loads(json_match.group())
            return json.loads(result)
        except json.JSONDecodeError:
            return {
                "title": keyword,
                "summary": result[:200],
                "content": result,
                "key_facts": []
            }

    async def _fallback_llm_search(self, keyword: str, language: str = "ko") -> dict:
        """
        웹 검색 실패시 LLM 지식 기반 fallback.

        Args:
            keyword: 검색 키워드
            language: 언어 코드

        Returns:
            LLM 기반 정보 dict
        """
        logger.info(f"Using LLM fallback for: {keyword}")

        system_prompt = """당신은 지식 백과사전입니다.
주어진 주제에 대해 알고 있는 정보를 정확하게 제공해주세요.

반드시 JSON 형식으로 응답하세요:
{
    "found": true/false,
    "title": "주제의 정식 명칭",
    "summary": "1-2문장 요약",
    "content": "상세한 설명 (최소 500자)",
    "key_facts": ["핵심 팩트 1", "핵심 팩트 2", "핵심 팩트 3"]
}

모르는 주제인 경우 found: false로 설정하세요."""

        user_prompt = f"'{keyword}'에 대해 설명해주세요. 한국어로 응답해주세요."

        loop = asyncio.get_event_loop()

        def _search():
            try:
                response = self.client.chat.completions.create(
                    model=self.model,
                    messages=[
                        {"role": "system", "content": system_prompt},
                        {"role": "user", "content": user_prompt},
                    ],
                    temperature=0.3,
                )
                return response.choices[0].message.content
            except Exception as e:
                logger.error(f"LLM fallback error: {e}")
                return None

        result = await loop.run_in_executor(None, _search)

        if not result:
            return {
                "keyword": keyword,
                "title": keyword,
                "summary": f"{keyword}에 대한 정보를 찾을 수 없습니다.",
                "content": "",
                "key_facts": [],
                "source_url": "",
                "source_type": "llm_fallback",
                "found": False
            }

        try:
            json_match = re.search(r'\{[\s\S]*\}', result)
            if json_match:
                data = json.loads(json_match.group())
            else:
                data = json.loads(result)

            return {
                "keyword": keyword,
                "title": data.get("title", keyword),
                "summary": data.get("summary", ""),
                "content": data.get("content", ""),
                "key_facts": data.get("key_facts", []),
                "source_url": "",
                "source_type": "llm_fallback",
                "found": data.get("found", bool(data.get("content")))
            }
        except json.JSONDecodeError:
            return {
                "keyword": keyword,
                "title": keyword,
                "summary": result[:200],
                "content": result,
                "key_facts": [],
                "source_url": "",
                "source_type": "llm_fallback",
                "found": bool(result.strip())
            }


# Singleton instance
llm_service = LLMService()
