# API 레퍼런스

## Base URL

```
http://localhost:9001/api
```

---

## Shorts API

### POST /shorts/generate

AI 숏츠 영상 생성 (키워드 → 완성 플랜)

**Request Body**
```json
{
  "topic": "피라미드",
  "duration": 60,
  "style": "educational",
  "aspect_ratio": "9:16",
  "template": "encyclopedia"
}
```

| 필드 | 타입 | 필수 | 설명 |
|------|------|------|------|
| topic | string | O | 영상 주제 |
| duration | int | X | 목표 길이 (기본: 60초) |
| style | string | X | 스타일: educational, engaging, dramatic, humorous |
| aspect_ratio | string | X | 화면 비율: 9:16, 16:9, 1:1, 4:5 |
| template | string | X | 템플릿: encyclopedia, blank |

**Response**
```json
{
  "metadata": {
    "title": "피라미드의 비밀",
    "total_duration": 50,
    "aspect_ratio": "9:16"
  },
  "scenes": [
    {
      "scene_number": 1,
      "scene_type": "intro",
      "duration": 4,
      "visual": {
        "type": "image",
        "url": "https://s3.../image.png",
        "prompt": "이집트 기자 피라미드..."
      },
      "narration": {
        "text": "세계 7대 불가사의...",
        "audio_url": "https://s3.../audio.mp3"
      },
      "subtitles": [...]
    }
  ]
}
```

---

## Video Analysis API

### POST /video-analysis/analyze/url

URL로 영상 분석 및 하이라이트 추출

**Request Body**
```json
{
  "video_url": "https://example.com/video.mp4",
  "num_shorts": 3,
  "max_duration": 120,
  "min_duration": 30,
  "target_duration": 60,
  "style": "engaging",
  "aspect_ratio": "9:16",
  "generate_production_plan": true
}
```

| 필드 | 타입 | 필수 | 설명 |
|------|------|------|------|
| video_url | string | O | 영상 URL |
| num_shorts | int | X | 추출할 클립 수 (기본: 5) |
| max_duration | int | X | 최대 길이 (기본: 120초) |
| min_duration | int | X | 최소 길이 (기본: 30초) |
| target_duration | int | X | 목표 길이 (기본: 60초) |
| style | string | X | 스타일 |
| generate_production_plan | bool | X | 제작 플랜 생성 여부 (기본: true) |

**Response**
```json
{
  "job_id": "uuid",
  "video_id": "twelve_labs_video_id",
  "index_id": "twelve_labs_index_id",
  "summary": "영상 요약",
  "highlights": [
    {
      "start": 10.5,
      "end": 70.5,
      "duration": 60,
      "description": "하이라이트 설명"
    }
  ],
  "chapters": [
    {
      "number": 1,
      "start": 0,
      "end": 120,
      "title": "챕터 제목",
      "summary": "챕터 요약"
    }
  ],
  "total_highlights_found": 5,
  "video_url": "https://s3.../video.mp4",
  "production_plan": {
    "metadata": {...},
    "scenes": [...],
    "timeline_data": {...}
  }
}
```

### POST /video-analysis/analyze/upload

파일 업로드로 영상 분석

**Request (multipart/form-data)**
| 필드 | 타입 | 필수 | 설명 |
|------|------|------|------|
| file | File | O | 영상 파일 (mp4, mov, webm, mkv) |
| num_shorts | int | X | 추출할 클립 수 |
| max_duration | int | X | 최대 길이 |
| style | string | X | 스타일 |

---

## Media API

### POST /media/upload

미디어 파일 업로드

**Request (multipart/form-data)**
```
file: (binary)
```

**Response**
```json
{
  "url": "https://s3.../uploaded_file.mp4",
  "key": "media/uuid.mp4",
  "content_type": "video/mp4",
  "size": 12345678
}
```

### GET /media/{key}

미디어 파일 조회 (S3 URL 반환)

---

## Image Generation API

### POST /image-generation/generate

AI 이미지 생성 (Gemini)

**Request Body**
```json
{
  "prompt": "이집트 피라미드, 황금빛 석양, 사실적인 사진",
  "negative_prompt": "cartoon, anime, blurry",
  "width": 1080,
  "height": 1920,
  "style": "photo_scene"
}
```

**Response**
```json
{
  "url": "https://s3.../generated_image.png",
  "prompt_used": "...",
  "generation_time": 5.2
}
```

---

## TTS API

### POST /tts/generate

텍스트 → 음성 변환 (OpenAI TTS)

**Request Body**
```json
{
  "text": "안녕하세요, 오늘은 피라미드에 대해 알아보겠습니다.",
  "voice": "nova",
  "speed": 1.0
}
```

| voice | 설명 |
|-------|------|
| alloy | 중성적 |
| echo | 남성적 |
| fable | 서술적 |
| onyx | 깊은 남성 |
| nova | 여성적 (기본) |
| shimmer | 밝은 여성 |

**Response**
```json
{
  "url": "https://s3.../tts_audio.mp3",
  "duration": 8.5
}
```

---

## Transcription API

### POST /transcription/transcribe

음성 → 텍스트 변환 (Whisper)

**Request (multipart/form-data)**
```
file: (audio binary)
language: ko
```

**Response**
```json
{
  "text": "전체 텍스트",
  "segments": [
    {
      "id": 0,
      "start": 0.0,
      "end": 2.5,
      "text": "안녕하세요"
    }
  ],
  "words": [
    {
      "word": "안녕하세요",
      "start": 0.0,
      "end": 0.8,
      "confidence": 0.95
    }
  ],
  "language": "ko"
}
```

---

## Export API

### POST /export/render

타임라인 → MP4 렌더링

**Request Body**
```json
{
  "project_id": "uuid",
  "format": "mp4",
  "resolution": "1080p",
  "fps": 30,
  "quality": "high"
}
```

**Response**
```json
{
  "job_id": "uuid",
  "status": "processing"
}
```

### GET /export/status/{job_id}

렌더링 상태 조회

**Response**
```json
{
  "job_id": "uuid",
  "status": "completed",
  "progress": 100,
  "output_url": "https://s3.../exported_video.mp4"
}
```

---

## LLM API

### POST /llm/generate-script

스크립트 생성

**Request Body**
```json
{
  "topic": "피라미드",
  "duration": 60,
  "style": "engaging",
  "language": "ko"
}
```

### POST /llm/correct-subtitles

자막 교정

**Request Body**
```json
{
  "text": "원본 자막 텍스트",
  "context": "영상 컨텍스트 (선택)"
}
```

### POST /llm/translate

번역

**Request Body**
```json
{
  "text": "번역할 텍스트",
  "target_language": "en",
  "preserve_timing": true
}
```

---

## 에러 응답

모든 API는 에러 시 다음 형식으로 응답:

```json
{
  "detail": "에러 메시지"
}
```

| HTTP 코드 | 설명 |
|-----------|------|
| 400 | 잘못된 요청 (파라미터 오류) |
| 401 | 인증 실패 |
| 404 | 리소스 없음 |
| 500 | 서버 내부 오류 |
