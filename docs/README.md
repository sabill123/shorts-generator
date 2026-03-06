# Make Shorts - Technical Documentation

Technical documentation for the AI-powered short-form video generation platform.

## Documents

| Document | Description |
|----------|-------------|
| [ARCHITECTURE.md](./ARCHITECTURE.md) | System architecture & data flow |
| [AGENTS.md](./AGENTS.md) | AI agent structure & workflows |
| [LLM_USAGE.md](./LLM_USAGE.md) | LLM service usage & prompt guide |
| [API_REFERENCE.md](./API_REFERENCE.md) | API endpoint reference |
| [EFFECTS.md](./EFFECTS.md) | Video effects & subtitle system |

## Tech Stack

### Backend
- **Framework**: FastAPI (Python 3.11+)
- **LLM**: OpenAI-compatible API
- **Video Analysis**: Twelve Labs API (Marengo 3.0 + Pegasus 1.2)
- **Storage**: AWS S3 / Local
- **TTS**: OpenAI TTS
- **Image Generation**: Google Gemini

### Frontend
- **Framework**: React 18 + TypeScript
- **Video Rendering**: Remotion
- **State Management**: Zustand
- **UI**: TailwindCSS + Framer Motion

## Key Features

```
┌─────────────────────────────────────────────────────────────┐
│                    Make Shorts Platform                      │
├─────────────────────────────────────────────────────────────┤
│                                                             │
│  1. AI Shorts Generation (Topic → Video)                   │
│     - Keyword → Scenario → Image/Video generation          │
│     - Auto subtitle, BGM, effects                          │
│                                                             │
│  2. Long Video → Short-form (Highlight Extraction)         │
│     - Twelve Labs highlight extraction                     │
│     - AI Director optimal clip selection                   │
│     - Auto narration + point subtitles                     │
│                                                             │
│  3. Timeline Editor                                        │
│     - Drag & drop clip editing                             │
│     - Real-time preview (Remotion)                         │
│     - MP4 Export                                           │
│                                                             │
└─────────────────────────────────────────────────────────────┘
```

## Project Structure

```
shorts-generator/
├── server/                 # Backend (FastAPI)
│   ├── api/               # API routes
│   ├── services/          # Business logic & AI agents
│   ├── core/              # Config, logging
│   └── main.py            # App entrypoint
│
├── src/                    # Frontend (React)
│   ├── components/        # UI components
│   ├── remotion/          # Remotion video compositions
│   ├── stores/            # Zustand stores
│   ├── services/          # API client
│   └── types/             # TypeScript type definitions
│
└── docs/                   # Technical documentation
```
