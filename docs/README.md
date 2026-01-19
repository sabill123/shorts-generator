# Make Shorts - 기술 문서

AI 기반 숏폼 영상 자동 생성 플랫폼의 기술 문서입니다.

## 문서 목록

| 문서 | 설명 |
|------|------|
| [ARCHITECTURE.md](./ARCHITECTURE.md) | 시스템 아키텍처 및 데이터 플로우 |
| [AGENTS.md](./AGENTS.md) | AI 에이전트 구조 및 워크플로우 |
| [LLM_USAGE.md](./LLM_USAGE.md) | LLM 서비스 사용법 및 프롬프트 가이드 |
| [API_REFERENCE.md](./API_REFERENCE.md) | API 엔드포인트 레퍼런스 |
| [EFFECTS.md](./EFFECTS.md) | 영상 효과 및 자막 시스템 |

## 기술 스택

### Backend
- **Framework**: FastAPI (Python 3.11+)
- **LLM**: Letsur Gateway (GPT-5.2 호환)
- **Video Analysis**: Twelve Labs API (Marengo 3.0 + Pegasus 1.2)
- **Storage**: AWS S3
- **TTS**: OpenAI TTS
- **Image Generation**: Google Gemini / Flux

### Frontend
- **Framework**: React 18 + TypeScript
- **Video Rendering**: Remotion
- **State Management**: Zustand
- **UI**: TailwindCSS + Framer Motion

## 핵심 기능

```
┌─────────────────────────────────────────────────────────────┐
│                    Make Shorts Platform                      │
├─────────────────────────────────────────────────────────────┤
│                                                             │
│  1. AI 숏츠 생성 (Topic → Video)                            │
│     - 키워드 입력 → 시나리오 생성 → 이미지/영상 생성        │
│     - 자막, BGM, 효과 자동 배치                             │
│                                                             │
│  2. 긴 영상 → 숏폼 변환 (Highlight Extraction)              │
│     - Twelve Labs로 하이라이트 추출                         │
│     - AI Director가 최적 클립 선정 및 재구성                │
│     - 나레이션/포인트 자막 자동 생성                        │
│                                                             │
│  3. 타임라인 편집기                                         │
│     - 드래그앤드롭 클립 편집                                │
│     - 실시간 프리뷰 (Remotion)                              │
│     - MP4 Export                                            │
│                                                             │
└─────────────────────────────────────────────────────────────┘
```

## 프로젝트 구조

```
make_short/
├── server/                 # Backend (FastAPI)
│   ├── api/               # API 라우터
│   ├── services/          # 비즈니스 로직 & AI 에이전트
│   ├── core/              # 설정, 로깅
│   └── main.py            # 앱 엔트리포인트
│
├── src/                    # Frontend (React)
│   ├── components/        # UI 컴포넌트
│   ├── remotion/          # Remotion 영상 컴포지션
│   ├── stores/            # Zustand 스토어
│   ├── services/          # API 클라이언트
│   └── types/             # TypeScript 타입 정의
│
└── docs/                   # 기술 문서
```
