# LLM 서비스 사용 가이드

## 개요

Make Shorts는 **Letsur Gateway**를 통해 GPT-5.2 모델을 사용합니다.
OpenAI SDK 호환 API로 구현되어 있습니다.

## 설정

### 환경 변수

```bash
# .env
LETSUR_API_KEY=your_api_key_here
LETSUR_BASE_URL=https://api.letsur.ai/v1
LETSUR_MODEL=gpt-5.2
```

### LLM Service 초기화

```python
# server/services/llm.py

from openai import OpenAI
from core.config import settings

class LLMService:
    def __init__(self):
        self.client = OpenAI(
            base_url=settings.letsur_base_url,
            api_key=settings.letsur_api_key,
        )
        self.model = settings.letsur_model
```

## 기본 사용법

### 동기 호출 (비권장)

```python
response = llm_service.client.chat.completions.create(
    model=llm_service.model,
    messages=[
        {"role": "system", "content": "시스템 프롬프트"},
        {"role": "user", "content": "유저 프롬프트"},
    ],
    temperature=0.7,
)
result = response.choices[0].message.content
```

### 비동기 호출 (권장)

```python
import asyncio

async def generate_content():
    loop = asyncio.get_event_loop()

    def _generate():
        response = llm_service.client.chat.completions.create(
            model=llm_service.model,
            messages=[
                {"role": "system", "content": "시스템 프롬프트"},
                {"role": "user", "content": "유저 프롬프트"},
            ],
            temperature=0.7,
        )
        return response.choices[0].message.content

    result = await loop.run_in_executor(None, _generate)
    return result
```

## 프롬프트 가이드

### 1. JSON 출력 요청

LLM이 JSON을 출력하도록 할 때:

```python
system_prompt = """당신은 숏폼 전문 PD입니다.

## 출력 형식 (JSON)
```json
{
    "title": "제목",
    "scenes": [
        {"scene_number": 1, "narration": "나레이션"}
    ]
}
```

반드시 위 JSON 형식으로만 응답하세요."""
```

### 2. JSON 파싱

```python
import json
import re

result = llm_response  # LLM 응답 텍스트

try:
    # JSON 블록 추출
    json_match = re.search(r'\{[\s\S]*\}', result)
    if json_match:
        data = json.loads(json_match.group())
    else:
        data = json.loads(result)
except json.JSONDecodeError:
    # 파싱 실패 시 fallback 처리
    data = {"error": "JSON 파싱 실패", "raw": result}
```

## 에이전트별 프롬프트

### Shorts Director - Production Plan 생성

```python
system_prompt = """당신은 숏폼 전문 PD입니다.

## 5단계 영상 구조
1. 인트로 (0-4초): 후킹 질문
2. 정의 (4-14초): 기본 개념
3. 상세 (14-35초): 핵심 정보
4. 예시 (35-48초): 실생활 연결
5. 마무리 (48-52초): 요약

## 자막 시스템 (2-Layer)
- 나레이션 자막: 하단, 48px, 배경 있음
- 포인트 자막: 중앙, 72px, 배경 없음

## 포인트 자막 유형 (6종)
| 유형 | 용도 | 글자색 | 애니메이션 |
|------|------|--------|------------|
| keyword | 핵심 단어 | 흰색 | pop, bounce |
| emphasis | 강조/감탄 | 노란색 | shake, glow |
| question | 질문 | 하늘색 | bounce |
| number | 숫자/데이터 | 빨간색 | scale_up |
| fact | 팩트/결론 | 녹색 | fade_pop |
| comparison | 비교 | 주황색 | pop |

## 출력 JSON 형식
{
    "metadata": {...},
    "scenes": [...],
    "audio_design": {...}
}
"""
```

### Highlight Director - 하이라이트 평가

```python
system_prompt = """당신은 숏폼 영상 전문 PD입니다.

## 평가 기준 (각 1-10점)

### 1. 후킹력 (Hook Power)
- 첫 1-3초 안에 시청자 관심을 끌 수 있는가?

### 2. 엔터테인먼트 가치
- 재미있거나 감동적인가?

### 3. 스토리 완성도
- 시작-전개-결말이 있는가?

### 4. 시각적 매력
- 동작, 표정, 액션이 있는가?

### 5. 오디오 품질
- 대화나 나레이션이 명확한가?

## 출력 JSON 형식
{
    "analysis": "전체 영상 분석",
    "recommendations": [
        {
            "rank": 1,
            "start": 10.5,
            "end": 70.5,
            "scores": {
                "hook_power": 8,
                "entertainment": 9,
                "story": 7,
                "visual": 8,
                "audio": 7,
                "total": 39
            }
        }
    ]
}
"""
```

### Highlight Director - 나레이션/자막 생성

```python
system_prompt = """당신은 숏폼 영상 전문 PD입니다.

## 자막 시스템 (2-Layer 필수!)

### 1. 나레이션 자막
- 위치: bottom
- 폰트: 48px, 흰색
- 애니메이션: word-highlight

### 2. 포인트 자막
- 위치: center
- 폰트: 64-100px, 외곽선 4px
- 유형별 색상/애니메이션 적용

## 애니메이션 효과
| 애니메이션 | 효과 |
|------------|------|
| pop | 빠른 등장 |
| bounce | 탄성 효과 |
| shake | 흔들림 |
| glow | 블러→선명 |
| scale_up | 작게→크게 |
| fade_pop | 투명+작게→나타남 |

## 출력 JSON 형식
{
    "opening_hook": "후킹 문구",
    "narrations": [...],
    "point_subtitles": [...]
}
"""
```

## Temperature 가이드

| 용도 | Temperature | 설명 |
|------|-------------|------|
| 시나리오 생성 | 0.7 | 창의적 + 일관성 |
| 정보 요약 | 0.3 | 정확성 중시 |
| 자막 교정 | 0.3 | 원본 유지 |
| 이미지 프롬프트 | 0.8 | 창의성 극대화 |
| JSON 구조화 | 0.5 | 형식 준수 |

## 에러 처리

```python
async def safe_llm_call(prompt: str) -> dict:
    try:
        result = await generate_content(prompt)

        # JSON 파싱 시도
        json_match = re.search(r'\{[\s\S]*\}', result)
        if json_match:
            return json.loads(json_match.group())

        return {"raw": result, "error": "JSON 파싱 실패"}

    except Exception as e:
        logger.error(f"LLM 호출 실패: {e}")
        return {"error": str(e)}
```

## 비용 최적화

### 토큰 절약 팁

1. **시스템 프롬프트 재사용**
   - 동일한 작업은 시스템 프롬프트를 캐싱

2. **출력 길이 제한**
   ```python
   response = client.chat.completions.create(
       model=model,
       messages=messages,
       max_tokens=2000,  # 출력 토큰 제한
   )
   ```

3. **청크 처리**
   - 긴 입력은 분할하여 처리

### 모니터링

```python
# 토큰 사용량 로깅
response = client.chat.completions.create(...)

if response.usage:
    logger.info(f"Tokens - Prompt: {response.usage.prompt_tokens}, "
                f"Completion: {response.usage.completion_tokens}, "
                f"Total: {response.usage.total_tokens}")
```
