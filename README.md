<p align="center">
  <img src="https://img.shields.io/badge/Python-3.11+-3776AB?style=for-the-badge&logo=python&logoColor=white" />
  <img src="https://img.shields.io/badge/React-18-61DAFB?style=for-the-badge&logo=react&logoColor=black" />
  <img src="https://img.shields.io/badge/FastAPI-009688?style=for-the-badge&logo=fastapi&logoColor=white" />
  <img src="https://img.shields.io/badge/Remotion-5B37B7?style=for-the-badge&logo=data:image/svg+xml;base64,PHN2Zy8+&logoColor=white" />
  <img src="https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white" />
</p>

<h1 align="center">Make Shorts</h1>

<p align="center">
  <strong>AI-Powered Short-Form Video Generator</strong><br/>
  키워드 하나로 시나리오, 이미지, 나레이션, 자막까지 — 완성된 숏폼 영상을 자동 생성합니다.
</p>

<p align="center">
  <a href="docs/ARCHITECTURE.md">Architecture</a> &bull;
  <a href="docs/API_REFERENCE.md">API Reference</a> &bull;
  <a href="docs/AGENTS.md">AI Agents</a> &bull;
  <a href="docs/EFFECTS.md">Effects System</a>
</p>

---

## Overview

```
Topic Input  ──>  AI Scenario  ──>  Image Gen  ──>  TTS  ──>  Subtitle  ──>  Export MP4
                     Writer          (Gemini)      (OpenAI)    Layout        (Remotion)
```

Make Shorts는 3가지 핵심 기능을 제공합니다:

| Feature | Description |
|---------|-------------|
| **AI Shorts Generation** | 키워드 입력 → 5단계 시나리오 → AI 이미지 → TTS → 2-Layer 자막 → 완성 |
| **Highlight Extraction** | 긴 영상 → Twelve Labs 분석 → 하이라이트 추출 → AI 재평가 → 자동 편집 |
| **Timeline Editor** | Remotion 기반 실시간 프리뷰, 드래그앤드롭 편집, MP4 Export |

---

## Tech Stack

```
Frontend                          Backend                         External APIs
┌──────────────────────┐         ┌──────────────────────┐        ┌─────────────────┐
│ React 18 + TypeScript│         │ FastAPI (Python 3.11)│        │ OpenAI (TTS)    │
│ Remotion (Video)     │  ──>   │ AI Agent System      │  ──>  │ Google Gemini   │
│ Zustand (State)      │         │ Async REST API       │        │ Twelve Labs     │
│ TailwindCSS          │         │ S3 / Local Storage   │        │ AWS S3          │
└──────────────────────┘         └──────────────────────┘        └─────────────────┘
```

---

## Quick Start

### Prerequisites

- Python 3.11+
- Node.js 18+

### Installation

```bash
# Clone
git clone https://github.com/sabill123/shorts-generator.git
cd shorts-generator

# Environment
cp .env.example .env
# Edit .env with your API keys

# Backend
cd server
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cd ..

# Frontend
npm install
```

### Run

```bash
# Terminal 1 - Backend
cd server && source .venv/bin/activate
uvicorn main:app --reload --port 9001

# Terminal 2 - Frontend
npm run dev
```

Open http://localhost:9000

---

## AI Agent System

3개의 AI 에이전트가 협력하여 영상을 생성합니다.

```
                    ┌──────────────────┐
                    │  Shorts Director │  총괄 PD — 정보 수집, 에셋 기획, 효과 설계
                    └────────┬─────────┘
                             │
                ┌────────────┼────────────┐
                ▼                         ▼
   ┌────────────────────┐    ┌────────────────────┐
   │  Scenario Writer   │    │ Highlight Director │
   │  시나리오/나레이션    │    │  하이라이트 재평가   │
   └────────────────────┘    └────────────────────┘
```

> 자세한 에이전트 워크플로우는 [docs/AGENTS.md](docs/AGENTS.md)를 참조하세요.

---

## API Usage

### Generate Shorts

```bash
curl -X POST http://localhost:9001/api/shorts/generate \
  -H "Content-Type: application/json" \
  -d '{
    "topic": "Black Hole",
    "duration": 60,
    "style": "educational",
    "aspect_ratio": "9:16"
  }'
```

### Analyze Video (Highlight Extraction)

```bash
curl -X POST http://localhost:9001/api/video-analysis/analyze/url \
  -H "Content-Type: application/json" \
  -d '{
    "video_url": "https://example.com/video.mp4",
    "num_shorts": 3,
    "target_duration": 60,
    "style": "engaging"
  }'
```

> 전체 API 스펙은 [docs/API_REFERENCE.md](docs/API_REFERENCE.md)를 참조하세요.

---

## Environment Variables

`.env.example`을 `.env`로 복사 후 설정:

| Variable | Description |
|----------|-------------|
| `LLM_API_KEY` | OpenAI-compatible LLM API Key |
| `LLM_BASE_URL` | LLM API Base URL |
| `OPENAI_API_KEY` | OpenAI API Key (TTS, Whisper) |
| `GOOGLE_API_KEY` | Google AI (Gemini) API Key |
| `TWELVELABS_API_KEY` | Twelve Labs Video AI API Key |
| `TWELVELABS_INDEX_ID` | Twelve Labs Index ID |
| `ELEVENLABS_API_KEY` | ElevenLabs TTS API Key (optional) |

### Storage

```bash
# Local (default, for development)
USE_S3_STORAGE=False

# S3 (production)
USE_S3_STORAGE=True
AWS_ACCESS_KEY_ID=...
AWS_SECRET_ACCESS_KEY=...
AWS_REGION=ap-northeast-2
AWS_S3_BUCKET=your-bucket
```

---

## Project Structure

```
├── server/                     # Backend (FastAPI)
│   ├── api/                    # REST API routes
│   ├── services/               # AI agents & business logic
│   │   ├── shorts_director.py        # Shorts Director Agent
│   │   ├── highlight_director.py     # Highlight Director Agent
│   │   ├── shorts_scenario_writer.py # Scenario Writer Agent
│   │   ├── shorts_orchestrator.py    # Plan executor & renderer
│   │   ├── llm.py                    # LLM service
│   │   ├── image_gen.py              # Image generation (Gemini)
│   │   └── tts.py                    # Text-to-speech
│   └── core/                   # Config, logging, middleware
│
├── src/                        # Frontend (React + TypeScript)
│   ├── components/             # UI components
│   │   ├── editor/             # Timeline editor
│   │   └── panels/             # Property, Media, AI panels
│   ├── remotion/               # Video compositions
│   ├── stores/                 # Zustand state management
│   └── services/               # API client
│
└── docs/                       # Technical documentation
```

---

## Documentation

| Document | Content |
|----------|---------|
| [ARCHITECTURE.md](docs/ARCHITECTURE.md) | System architecture, data flow, module dependencies |
| [AGENTS.md](docs/AGENTS.md) | AI agent workflows and collaboration |
| [API_REFERENCE.md](docs/API_REFERENCE.md) | Full REST API specification |
| [EFFECTS.md](docs/EFFECTS.md) | 2-Layer subtitle system, animations, Ken Burns |
| [LLM_USAGE.md](docs/LLM_USAGE.md) | LLM service usage and prompt guide |

---

## License

MIT
