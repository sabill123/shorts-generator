# LLM Service Usage Guide

## Overview

Make Shorts uses an **OpenAI-compatible LLM API** for scenario generation, subtitle creation, and content planning.

## Configuration

### Environment Variables

```bash
# .env
LLM_API_KEY=your_api_key_here
LLM_BASE_URL=https://api.openai.com/v1
LLM_MODEL=gpt-4o
```

### LLM Service Initialization

```python
# server/services/llm.py

from openai import OpenAI
from core.config import settings

class LLMService:
    def __init__(self):
        self.client = OpenAI(
            base_url=settings.llm_base_url,
            api_key=settings.llm_api_key,
        )
        self.model = settings.llm_model
```

## Basic Usage

### Async Call (Recommended)

```python
import asyncio

async def generate_content():
    loop = asyncio.get_event_loop()

    def _generate():
        response = llm_service.client.chat.completions.create(
            model=llm_service.model,
            messages=[
                {"role": "system", "content": "System prompt"},
                {"role": "user", "content": "User prompt"},
            ],
            temperature=0.7,
        )
        return response.choices[0].message.content

    result = await loop.run_in_executor(None, _generate)
    return result
```

## Prompt Guide

### 1. JSON Output

```python
system_prompt = """You are a short-form video production director.

## Output Format (JSON)
```json
{
    "title": "Title",
    "scenes": [
        {"scene_number": 1, "narration": "Narration text"}
    ]
}
```

Respond only in the JSON format above."""
```

### 2. JSON Parsing

```python
import json
import re

result = llm_response

try:
    json_match = re.search(r'\{[\s\S]*\}', result)
    if json_match:
        data = json.loads(json_match.group())
    else:
        data = json.loads(result)
except json.JSONDecodeError:
    data = {"error": "JSON parsing failed", "raw": result}
```

## Agent Prompts

### Shorts Director - Production Plan

```python
system_prompt = """You are a short-form video production director.

## 5-Stage Video Structure
1. Intro (0-4s): Hook question
2. Definition (4-14s): Basic concept
3. Detail (14-35s): Key information
4. Example (35-48s): Real-life connection
5. Conclusion (48-52s): Summary

## Subtitle System (2-Layer)
- Narration subtitle: bottom, 48px, with background
- Point subtitle: center, 72px, no background

## Point Subtitle Types (6)
| Type | Purpose | Color | Animation |
|------|---------|-------|-----------|
| keyword | Key word | White | pop, bounce |
| emphasis | Emphasis | Yellow | shake, glow |
| question | Question | Sky blue | bounce |
| number | Data/stats | Red | scale_up |
| fact | Fact/conclusion | Green | fade_pop |
| comparison | Compare | Orange | pop |

## Output JSON Format
{
    "metadata": {...},
    "scenes": [...],
    "audio_design": {...}
}
"""
```

### Highlight Director - Evaluation

```python
system_prompt = """You are a short-form video production director.

## Evaluation Criteria (1-10 each)

### 1. Hook Power
- Can it grab attention in the first 1-3 seconds?

### 2. Entertainment Value
- Is it fun or moving?

### 3. Story Completeness
- Does it have a beginning, middle, and end?

### 4. Visual Appeal
- Are there actions, expressions, or dynamic visuals?

### 5. Audio Quality
- Is the dialogue or narration clear?

## Output JSON Format
{
    "analysis": "Overall video analysis",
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

## Temperature Guide

| Use Case | Temperature | Notes |
|----------|-------------|-------|
| Scenario generation | 0.7 | Creative + consistent |
| Information summary | 0.3 | Accuracy-focused |
| Subtitle correction | 0.3 | Preserve original |
| Image prompts | 0.8 | Maximize creativity |
| JSON structuring | 0.5 | Format compliance |

## Error Handling

```python
async def safe_llm_call(prompt: str) -> dict:
    try:
        result = await generate_content(prompt)

        json_match = re.search(r'\{[\s\S]*\}', result)
        if json_match:
            return json.loads(json_match.group())

        return {"raw": result, "error": "JSON parsing failed"}

    except Exception as e:
        logger.error(f"LLM call failed: {e}")
        return {"error": str(e)}
```

## Cost Optimization

### Token Saving Tips

1. **Reuse system prompts** - Cache identical prompts
2. **Limit output length**
   ```python
   response = client.chat.completions.create(
       model=model,
       messages=messages,
       max_tokens=2000,
   )
   ```
3. **Chunk processing** - Split long inputs

### Monitoring

```python
response = client.chat.completions.create(...)

if response.usage:
    logger.info(f"Tokens - Prompt: {response.usage.prompt_tokens}, "
                f"Completion: {response.usage.completion_tokens}, "
                f"Total: {response.usage.total_tokens}")
```
