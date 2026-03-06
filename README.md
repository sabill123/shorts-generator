# Make Shorts

AI 기반 숏폼 영상 자동 생성 플랫폼

> **프로젝트 기획 문서**: [Notion - x.AI 숏폼 자동 생성 플랫폼](https://www.notion.so/letsur/x-AI-2e6a0be0969d80d59981fbd619c05926)
>
> 이 프로젝트는 위 노션 문서의 개요, 요구사항, 목표를 기반으로 개발되었습니다.

---

## 주요 기능

### 1. AI 숏츠 생성 (Topic → Video)
키워드만 입력하면 완성된 숏폼 영상 생성

```
키워드 입력 → 시나리오 생성 → 이미지/영상 생성 → TTS → 자막 배치 → 완성
```

- 웹 검색 기반 정보 수집
- AI 시나리오 자동 생성 (5단계 구조)
- Google Gemini 이미지 생성
- OpenAI TTS 나레이션
- 2-Layer 자막 시스템 (나레이션 + 포인트 자막)
- Ken Burns 효과, 전환 효과 자동 적용

### 2. 긴 영상 → 숏폼 변환 (Highlight Extraction)
긴 영상에서 하이라이트 추출 및 자동 편집

```
영상 업로드 → Twelve Labs 분석 → 하이라이트 추출 → AI 재평가 → 클립 선정 → 자막 생성
```

- Twelve Labs Video AI로 영상 인덱싱 및 분석
- 5가지 기준 점수화 (후킹력, 엔터테인먼트, 스토리, 시각, 오디오)
- 최적 클립 자동 선정 및 병합 (30-120초)
- 나레이션 + 포인트 자막 자동 생성

### 3. 타임라인 편집기
Remotion 기반 실시간 프리뷰 및 편집

- 드래그앤드롭 클립 편집
- 실시간 프리뷰 (Remotion Player)
- 자막 스타일 커스터마이징
- MP4 Export

---

## 기술 스택

| 영역 | 기술 | 설명 |
|------|------|------|
| Backend | FastAPI, Python 3.11+ | 비동기 REST API 서버 |
| Frontend | React 18, TypeScript | SPA 웹 애플리케이션 |
| Video Rendering | Remotion | React 기반 영상 렌더링 |
| State Management | Zustand | 경량 상태 관리 |
| LLM | Letsur Gateway (GPT-5.2) | 시나리오/자막 생성 |
| Video AI | Twelve Labs (Marengo 3.0 + Pegasus 1.2) | 영상 분석/하이라이트 추출 |
| Image Gen | Google Gemini | AI 이미지 생성 |
| TTS | OpenAI TTS | 텍스트→음성 변환 |
| Storage | AWS S3 | 미디어 파일 저장 |

---

## 시작하기

### 요구사항

- Python 3.11+
- Node.js 18+
- npm 또는 yarn

### 설치

```bash
# 1. 저장소 클론
git clone https://github.com/your-repo/make-shorts.git
cd make-shorts

# 2. 환경 변수 설정
cp .env.example .env
# .env 파일을 열어 API 키 입력 (아래 '환경 변수' 섹션 참조)

# 3. Backend 설치
cd server
python -m venv .venv
source .venv/bin/activate  # Windows: .venv\Scripts\activate
pip install -r requirements.txt
cd ..

# 4. Frontend 설치
npm install
```

### 실행

**터미널 1 - Backend 서버:**
```bash
cd server
source .venv/bin/activate  # Windows: .venv\Scripts\activate
uvicorn main:app --reload --port 9001
```

**터미널 2 - Frontend 서버:**
```bash
npm run dev
```

브라우저에서 http://localhost:9000 접속

---

## 사용법

### 1. AI 숏츠 생성 (웹 UI)

1. **Welcome 페이지**에서 "AI 숏츠 생성" 선택
2. **주제 입력**: 원하는 키워드 입력 (예: "피라미드", "블랙홀", "DNA")
3. **옵션 설정**:
   - 영상 길이: 30초 / 60초 / 90초
   - 스타일: educational / engaging / dramatic / humorous
   - 화면 비율: 9:16 (세로) / 16:9 (가로) / 1:1 (정사각형)
   - 템플릿: encyclopedia (백과사전 스타일) / blank
4. **생성 시작** 클릭
5. 생성 완료 후 **타임라인 편집기**에서 결과 확인 및 수정
6. **Export**로 MP4 다운로드

### 2. 긴 영상 → 숏폼 변환 (웹 UI)

1. **Welcome 페이지**에서 "영상 분석" 선택
2. **영상 입력**:
   - URL 입력: YouTube, 직접 링크 등
   - 또는 파일 업로드: MP4, MOV, WebM, MKV
3. **옵션 설정**:
   - 추출할 클립 수: 1-10개
   - 클립 길이: 최소 30초 ~ 최대 120초
   - 목표 길이: 60초 (권장)
   - 스타일: engaging / dramatic / humorous / educational
4. **분석 시작** 클릭
5. Twelve Labs 분석 완료 후 **추천 클립** 목록 확인
6. 원하는 클립 선택 → **타임라인 편집기**에서 자막/효과 수정
7. **Export**로 MP4 다운로드

### 3. 타임라인 편집기 사용법

```
┌─────────────────────────────────────────────────────────────────────┐
│  [Preview]                              │ [Property Panel]          │
│  ┌─────────────────────────────────┐    │  - 클립 속성               │
│  │                                 │    │  - 자막 스타일             │
│  │         실시간 프리뷰            │    │  - 효과 설정               │
│  │                                 │    │                           │
│  └─────────────────────────────────┘    │                           │
├─────────────────────────────────────────┴───────────────────────────┤
│  [Timeline]                                                         │
│  ┌─────────────────────────────────────────────────────────────────┐│
│  │ Video   │████████████████████████████████████│                  ││
│  │ Audio   │▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓│                  ││
│  │ Subtitle│ ▪▪▪  ▪▪▪▪  ▪▪  ▪▪▪▪▪  ▪▪▪  ▪▪▪▪   │                  ││
│  └─────────────────────────────────────────────────────────────────┘│
└─────────────────────────────────────────────────────────────────────┘
```

**주요 기능:**
- **클립 드래그**: 타임라인에서 클립 위치/길이 조절
- **자막 편집**: 클립 선택 → Property Panel에서 텍스트/스타일 수정
- **효과 적용**: Ken Burns, 전환 효과, 자막 애니메이션 설정
- **Export**: 우상단 Export 버튼 → MP4 다운로드

---

## API 사용 예시

### AI 숏츠 생성

```bash
curl -X POST http://localhost:9001/api/shorts/generate \
  -H "Content-Type: application/json" \
  -d '{
    "topic": "피라미드",
    "duration": 60,
    "style": "educational",
    "aspect_ratio": "9:16",
    "template": "encyclopedia"
  }'
```

**응답 예시:**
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
        "url": "https://s3.../image.png"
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

### 영상 분석 (하이라이트 추출)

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

### 이미지 생성

```bash
curl -X POST http://localhost:9001/api/image/generate \
  -H "Content-Type: application/json" \
  -d '{
    "prompt": "이집트 피라미드, 황금빛 석양, 사실적인 사진",
    "width": 1080,
    "height": 1920
  }'
```

### TTS 생성

```bash
curl -X POST http://localhost:9001/api/tts/generate \
  -H "Content-Type: application/json" \
  -d '{
    "text": "안녕하세요, 오늘은 피라미드에 대해 알아보겠습니다.",
    "voice": "nova",
    "speed": 1.0
  }'
```

---

## 환경 변수

`.env.example`을 `.env`로 복사 후 아래 값들을 입력하세요:

### 필수 환경변수

| 변수 | 설명 | 발급처 |
|------|------|--------|
| `LETSUR_API_KEY` | Letsur Gateway API 키 | 내부 발급 |
| `LETSUR_BASE_URL` | Letsur Gateway URL | `https://gateway.letsur.ai/v1` |
| `TWELVELABS_API_KEY` | Twelve Labs API 키 | [Twelve Labs](https://twelvelabs.io) |
| `TWELVELABS_INDEX_ID` | Twelve Labs Index ID | Twelve Labs Console에서 생성 |
| `GOOGLE_API_KEY` | Google AI (Gemini) API 키 | [Google AI Studio](https://makersuite.google.com) |
| `OPENAI_API_KEY` | OpenAI API 키 (TTS, Whisper) | [OpenAI](https://platform.openai.com) |
| `ELEVENLABS_API_KEY` | ElevenLabs TTS API 키 | [ElevenLabs](https://elevenlabs.io) |

### 선택 환경변수 (S3 스토리지 사용 시)

| 변수 | 설명 | 발급처 |
|------|------|--------|
| `AWS_ACCESS_KEY_ID` | AWS 액세스 키 | [AWS Console](https://console.aws.amazon.com) |
| `AWS_SECRET_ACCESS_KEY` | AWS 시크릿 키 | AWS Console |
| `AWS_S3_BUCKET` | S3 버킷 이름 | AWS Console |
| `AWS_REGION` | AWS 리전 | `ap-northeast-2` (서울) |
| `USE_S3_STORAGE` | S3 사용 여부 | `True` / `False` |

---

## 스토리지 설정

### 로컬 스토리지 사용 (권장 - 개발/테스트)

AWS S3 없이 로컬 디스크에 파일을 저장합니다.

```bash
# 스크립트로 간편 설정
chmod +x scripts/use-local-storage.sh
./scripts/use-local-storage.sh
```

또는 수동으로 `.env` 파일에서:
```bash
USE_S3_STORAGE=False
```

로컬 스토리지 사용 시:
- AWS 관련 환경변수 (`AWS_ACCESS_KEY_ID` 등)는 비워두어도 됩니다
- 파일은 `temp/`, `output/`, `cache/` 폴더에 저장됩니다
- 개발/테스트 환경에 적합합니다

### S3 스토리지 사용 (프로덕션)

AWS S3에 파일을 저장합니다.

```bash
# 스크립트로 간편 설정
chmod +x scripts/use-s3-storage.sh
./scripts/use-s3-storage.sh
```

또는 수동으로 `.env` 파일에서:
```bash
USE_S3_STORAGE=True
AWS_ACCESS_KEY_ID=your_access_key
AWS_SECRET_ACCESS_KEY=your_secret_key
AWS_REGION=ap-northeast-2
AWS_S3_BUCKET=your_bucket_name
```

---

## 프로젝트 구조

```
make_short/
├── server/                      # Backend (FastAPI)
│   ├── api/                     # API 라우터
│   │   ├── shorts.py           # 숏츠 생성 API
│   │   ├── video_analysis.py   # 영상 분석 API
│   │   ├── media.py            # 미디어 업로드
│   │   ├── llm.py              # LLM API
│   │   ├── tts.py              # TTS API
│   │   └── image_generation.py # 이미지 생성 API
│   │
│   ├── services/                # 비즈니스 로직 & AI 에이전트
│   │   ├── shorts_director.py        # Shorts Director (총괄 PD)
│   │   ├── highlight_director.py     # Highlight Director (하이라이트 PD)
│   │   ├── shorts_scenario_writer.py # Scenario Writer (시나리오 작가)
│   │   ├── llm.py                    # LLM 서비스
│   │   ├── twelvelabs.py             # Twelve Labs 서비스
│   │   ├── image_generation.py       # 이미지 생성 서비스
│   │   ├── tts.py                    # TTS 서비스
│   │   └── s3_storage.py             # S3 스토리지 서비스
│   │
│   ├── core/                    # 핵심 모듈
│   │   ├── config.py           # 환경 변수 설정
│   │   ├── logging.py          # 로깅 설정
│   │   └── middleware.py       # API 미들웨어
│   │
│   ├── main.py                  # FastAPI 앱 엔트리포인트
│   └── requirements.txt         # Python 의존성
│
├── src/                         # Frontend (React)
│   ├── components/              # UI 컴포넌트
│   │   ├── editor/             # 타임라인 편집기
│   │   ├── panels/             # 패널 (Property, Media, AI Command)
│   │   └── common/             # 공통 컴포넌트
│   │
│   ├── remotion/                # Remotion 영상 컴포지션
│   │   ├── ShortformComposition.tsx  # 메인 컴포지션
│   │   ├── VideoClip.tsx             # 비디오 클립
│   │   ├── ImageWithKenBurns.tsx     # Ken Burns 효과 이미지
│   │   └── CanvasSubtitle.tsx        # 자막 렌더링
│   │
│   ├── services/                # API 클라이언트
│   ├── stores/                  # Zustand 스토어
│   ├── types/                   # TypeScript 타입 정의
│   └── pages/                   # 페이지 컴포넌트
│
├── docs/                        # 기술 문서
├── scripts/                     # 유틸리티 스크립트
│   ├── use-local-storage.sh    # 로컬 스토리지 전환
│   └── use-s3-storage.sh       # S3 스토리지 전환
├── public/                      # 정적 파일
├── temp/                        # 임시 파일 (로컬 스토리지)
├── output/                      # 출력 파일 (로컬 스토리지)
├── .env.example                 # 환경 변수 템플릿
├── package.json                 # Node.js 의존성
└── vite.config.ts               # Vite 설정
```

---

## 기술 문서

자세한 기술 문서는 `docs/` 폴더를 참조하세요:

| 문서 | 설명 | 주요 내용 |
|------|------|----------|
| [ARCHITECTURE.md](docs/ARCHITECTURE.md) | 시스템 아키텍처 | 전체 구조, 데이터 플로우, 모듈 의존성, 타임라인 데이터 구조 |
| [AGENTS.md](docs/AGENTS.md) | AI 에이전트 구조 | Shorts Director, Highlight Director, Scenario Writer 워크플로우 |
| [LLM_USAGE.md](docs/LLM_USAGE.md) | LLM 사용 가이드 | Letsur Gateway 설정, 프롬프트 가이드, 에러 처리 |
| [API_REFERENCE.md](docs/API_REFERENCE.md) | API 레퍼런스 | 전체 REST API 엔드포인트, 요청/응답 스펙 |
| [EFFECTS.md](docs/EFFECTS.md) | 효과/자막 시스템 | 2-Layer 자막, 포인트 자막 6종, 애니메이션, Ken Burns |

---

## 트러블슈팅

### Backend 서버가 시작되지 않음

```bash
# Python 버전 확인
python --version  # 3.11+ 필요

# 가상환경 재생성
rm -rf .venv
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
```

### API 키 오류

```bash
# .env 파일 확인
cat .env | grep API_KEY

# 환경 변수가 로드되었는지 확인
python -c "from core.config import settings; print(settings.letsur_api_key[:10])"
```

### Frontend 빌드 오류

```bash
# node_modules 재설치
rm -rf node_modules
npm install

# 캐시 클리어
npm cache clean --force
```

### CORS 오류

Backend에서 CORS가 이미 설정되어 있습니다. 문제가 지속되면:

```python
# server/main.py 확인
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
```

---

## 라이선스

MIT License
