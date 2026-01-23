"""Remotion Guide Module for AI Agents.

Remotion skills의 핵심 내용을 AI 에이전트 프롬프트에 주입하기 위한 모듈.
Director Agent와 Scenario Writer Agent가 영상 효과를 기획할 때 참조합니다.

Skills 출처: ~/.claude/skills/remotion-best-practices/rules/
"""

# ============================================================
# 자막 애니메이션 가이드 (display-captions.md, text-animations.md 기반)
# ============================================================

SUBTITLE_ANIMATIONS = {
    # 나레이션 자막용 (word-by-word 계열)
    "narration": {
        "word-highlight": {
            "description": "현재 발화 단어만 노란색 하이라이트",
            "use_case": "나레이션 자막 기본값, 오디오와 완벽 동기화",
            "effect": "words 배열의 timing에 맞춰 색상 변경",
            "recommended": True,
        },
        "word-by-word": {
            "description": "단어가 하나씩 순차적으로 나타남",
            "use_case": "강조하고 싶은 문장, 천천히 읽어야 할 내용",
            "effect": "각 단어가 시간에 따라 등장",
        },
        "typewriter": {
            "description": "타자기처럼 글자가 하나씩 타이핑됨",
            "use_case": "텍스트 메시지, 인용문, 레트로 느낌",
            "effect": "글자 단위로 순차 출현",
        },
        "clean": {
            "description": "배경 없이 깔끔한 스타일, 부드러운 그림자",
            "use_case": "미니멀 디자인, 클로징 장면",
            "effect": "외곽선 + 드롭 섀도우만 적용",
        },
        "minimal": {
            "description": "clean과 동일, 별칭",
            "use_case": "미니멀 디자인",
            "effect": "외곽선 + 드롭 섀도우",
        },
    },

    # 포인트 자막용 (강조 효과) - 기본 애니메이션
    "point": {
        "pop": {
            "description": "빠르게 튀어나오는 효과 (120% → 100%)",
            "use_case": "핵심 키워드, 빠른 강조",
            "timing": "0.15초",
            "easing": "ease-out",
        },
        "bounce": {
            "description": "탄성있게 튀는 효과 (130% → 95% → 102% → 100%)",
            "use_case": "재미있는 정보, 놀라운 사실, 어린이용",
            "timing": "0.4초",
            "easing": "spring",
        },
        "shake": {
            "description": "좌우로 흔들리며 등장 + RGB 진동",
            "use_case": "충격적인 사실, 경고, 강한 감정",
            "timing": "0.3초",
            "intensity": "±5px 진동",
        },
        "glow": {
            "description": "흐릿하게 시작해서 선명해짐 + 발광 효과",
            "use_case": "중요한 개념, 신비로운 느낌, 마법/과학",
            "timing": "0.3초",
            "effect": "blur 10px → 0px + glow",
        },
        "neon": {
            "description": "네온 사인처럼 발광하는 효과",
            "use_case": "도시적 느낌, 밤 장면, 트렌디한 콘텐츠",
            "timing": "0.25초",
            "effect": "다중 그림자로 네온 효과",
        },
        "slide-up": {
            "description": "아래에서 위로 슬라이드하며 등장",
            "use_case": "순차적 정보, 리스트 항목",
            "timing": "0.25초",
            "easing": "ease-out",
        },
        "scale_up": {
            "description": "작게 시작해서 커지며 등장 (50% → 100%)",
            "use_case": "숫자, 통계, 데이터 강조",
            "timing": "0.3초",
            "easing": "ease-out",
        },
        "fade_pop": {
            "description": "투명+작게 시작 → 선명+원래 크기",
            "use_case": "부드러운 등장, 정보 전달",
            "timing": "0.25초",
            "effect": "opacity + scale 동시 변화",
        },
    },

    # ============================================================
    # NEW: 트렌디 포인트 자막용 (MZ세대/숏폼 트렌드)
    # ============================================================
    "trendy": {
        "glitch": {
            "description": "RGB 분리 + 노이즈 글리치 효과",
            "use_case": "테크/사이버 느낌, 충격적 반전, MZ 트렌드, 디지털/해킹 주제",
            "timing": "0.3초",
            "effect": "Cyan/Magenta 오프셋 + 스캔라인",
            "recommended_for": ["tech", "shocking", "mz_trend"],
        },
        "wave": {
            "description": "글자별 물결치는 애니메이션",
            "use_case": "유쾌한 느낌, 바다/물 주제, 리드미컬한 콘텐츠",
            "timing": "지속적",
            "effect": "각 글자 다른 위상의 사인파 적용",
            "recommended_for": ["playful", "water", "music"],
        },
        "split_reveal": {
            "description": "좌우에서 분리되었다 합쳐지는 효과",
            "use_case": "합체/결합 개념, 비교 후 결론, 통합 주제",
            "timing": "0.4초",
            "effect": "텍스트 반 분할 → Spring 합체",
            "recommended_for": ["merge", "comparison", "unity"],
        },
        "elastic_drop": {
            "description": "위에서 탄성 있게 떨어지는 효과 + 찌그러짐",
            "use_case": "무게감/임팩트, 중요 발표, 강한 강조",
            "timing": "0.5초",
            "effect": "높은 바운스 + squash/stretch",
            "recommended_for": ["impact", "announcement", "heavy"],
        },
        "flash": {
            "description": "플래시 + 빠른 등장 (카메라 플래시)",
            "use_case": "놀라운 사실, 충격, 뉴스/속보 느낌",
            "timing": "0.15초",
            "effect": "화이트 플래시 + 빠른 스케일",
            "recommended_for": ["shocking", "news", "reveal"],
        },
        "kinetic": {
            "description": "글자별 다른 방향에서 운동감 있게 등장",
            "use_case": "역동적 콘텐츠, 스포츠, 액션, 에너지 넘치는 주제",
            "timing": "0.6초",
            "effect": "staggered spring + 방향별 진입",
            "recommended_for": ["dynamic", "sports", "action", "energy"],
        },
        "zoom_blur": {
            "description": "줌 + 방사형 블러 효과 (임팩트 줌)",
            "use_case": "강한 임팩트, 결론, 핵심 메시지",
            "timing": "0.25초",
            "effect": "확대 + 블러 레이어",
            "recommended_for": ["impact", "conclusion", "key_message"],
        },
        "flip": {
            "description": "3D Y축 뒤집기 효과",
            "use_case": "반전/전환 개념, 전후 비교, 변화 강조",
            "timing": "0.4초",
            "effect": "scaleX 3D 플립 시뮬레이션",
            "recommended_for": ["twist", "before_after", "transformation"],
        },
        "stamp": {
            "description": "도장 찍는 효과 (빠른 줌아웃)",
            "use_case": "인증/확인, 팩트 체크, 결론 도장",
            "timing": "0.2초",
            "effect": "2.5x → 1x + 임팩트 글로우 + 회전",
            "recommended_for": ["verified", "fact_check", "confirmed"],
        },
    },
}


# ============================================================
# 씬 전환 효과 가이드 (transitions.md 기반)
# ============================================================

TRANSITIONS = {
    "fade": {
        "description": "페이드 인/아웃 (부드러운 암전)",
        "use_case": "기본 전환, 시간 경과, 장면 변화",
        "duration": "0.3-0.5초",
    },
    "cut": {
        "description": "컷 (즉시 전환)",
        "use_case": "빠른 전환, 액션, 대비 효과",
        "duration": "0초",
    },
    "dissolve": {
        "description": "디졸브 (크로스페이드)",
        "use_case": "회상, 꿈, 부드러운 연결",
        "duration": "0.5-1초",
    },
    "wipe": {
        "description": "와이프 (한쪽에서 밀어내기)",
        "use_case": "비교, 전후 대조, 슬라이드쇼",
        "direction": "left, right, up, down",
    },
    "zoom": {
        "description": "줌 인/아웃 전환",
        "use_case": "집중, 확대, 디테일 보기",
        "intensity": "1.2-1.5x",
    },
    "slide": {
        "description": "슬라이드 (밀려들어오기)",
        "use_case": "다음 장면 진입, 리스트 전환",
        "direction": "left, right",
    },
}


# ============================================================
# Ken Burns 효과 가이드
# ============================================================

KEN_BURNS = {
    "zoom_in": {
        "description": "천천히 확대 (1.0 → 1.2)",
        "use_case": "집중, 긴장감, 디테일 강조",
        "intensity_range": "1.1-1.3",
    },
    "zoom_out": {
        "description": "천천히 축소 (1.2 → 1.0)",
        "use_case": "전체 보기, 맥락 제공, 마무리",
        "intensity_range": "1.1-1.3",
    },
    "pan_left": {
        "description": "왼쪽으로 패닝",
        "use_case": "넓은 장면, 파노라마, 시간 흐름",
    },
    "pan_right": {
        "description": "오른쪽으로 패닝",
        "use_case": "넓은 장면, 탐색",
    },
    "pan_up": {
        "description": "위로 패닝",
        "use_case": "높이 강조, 건물, 하늘",
    },
    "pan_down": {
        "description": "아래로 패닝",
        "use_case": "내려다보기, 디테일로 이동",
    },
}


# ============================================================
# 오디오 효과 가이드 (audio.md 기반)
# ============================================================

AUDIO_EFFECTS = {
    "fade_in": {
        "description": "볼륨 0에서 시작해 점점 커짐",
        "use_case": "영상 시작, BGM 진입",
        "duration": "1-2초",
        "code": "volume={(f) => interpolate(f, [0, fps*2], [0, 1])}",
    },
    "fade_out": {
        "description": "볼륨이 점점 작아짐",
        "use_case": "영상 종료, 장면 전환",
        "duration": "1-2초",
    },
    "ducking": {
        "description": "나레이션 시 BGM 볼륨 낮춤",
        "use_case": "나레이션 + BGM 동시 재생",
        "bgm_volume": "0.2-0.3",
    },
}


# ============================================================
# 포인트 자막 유형별 스타일 가이드
# ============================================================

POINT_SUBTITLE_TYPES = {
    "keyword": {
        "description": "핵심 단어/개념 강조",
        "color": "#FFFFFF",  # 흰색
        "animation": ["pop", "bounce"],
        "use_in_scene": ["intro", "definition"],
    },
    "emphasis": {
        "description": "강조/감탄 (!! 놀라운 사실)",
        "color": "#FFD700",  # 노란색/금색
        "animation": ["shake", "glow"],
        "use_in_scene": ["detail", "closing"],
    },
    "question": {
        "description": "질문/호기심 유발 (?, 왜?)",
        "color": "#87CEEB",  # 하늘색
        "animation": ["bounce"],
        "use_in_scene": ["intro"],
    },
    "number": {
        "description": "숫자/데이터/통계",
        "color": "#FF6B6B",  # 빨간색
        "animation": ["scale_up"],
        "use_in_scene": ["detail", "example"],
    },
    "fact": {
        "description": "정보/팩트/결론",
        "color": "#98D8AA",  # 녹색
        "animation": ["fade_pop"],
        "use_in_scene": ["detail", "closing"],
    },
    "comparison": {
        "description": "비교 (A vs B, 전후)",
        "color": "#FFA500",  # 주황색
        "animation": ["pop"],
        "use_in_scene": ["example"],
    },
}


# ============================================================
# 에이전트 프롬프트용 가이드 생성 함수
# ============================================================

def get_remotion_animation_guide() -> str:
    """Director Agent 프롬프트에 삽입할 애니메이션 가이드 생성."""

    guide = """
## 🎬 Remotion 애니메이션 효과 가이드 (Best Practices + 트렌드)

### 나레이션 자막 애니메이션 (5종)
| 애니메이션 | 설명 | 사용 상황 |
|-----------|------|----------|
"""
    for name, info in SUBTITLE_ANIMATIONS["narration"].items():
        recommended = " ⭐️" if info.get("recommended") else ""
        guide += f"| `{name}` | {info['description']} | {info['use_case']}{recommended} |\n"

    guide += """
### 포인트 자막 애니메이션 - 기본 (8종)
| 애니메이션 | 설명 | 타이밍 | 사용 상황 |
|-----------|------|--------|----------|
"""
    for name, info in SUBTITLE_ANIMATIONS["point"].items():
        timing = info.get("timing", "-")
        guide += f"| `{name}` | {info['description']} | {timing} | {info['use_case']} |\n"

    guide += """
### 🔥 포인트 자막 애니메이션 - 트렌디 (9종) ⚡️ NEW!
**숏폼 트렌드에 맞는 창의적 애니메이션 - 적극 활용 권장!**

| 애니메이션 | 설명 | 타이밍 | 사용 상황 | 추천 테마 |
|-----------|------|--------|----------|----------|
"""
    for name, info in SUBTITLE_ANIMATIONS["trendy"].items():
        timing = info.get("timing", "-")
        recommended_for = ", ".join(info.get("recommended_for", []))
        guide += f"| `{name}` | {info['description']} | {timing} | {info['use_case']} | {recommended_for} |\n"

    guide += """
### 🎯 트렌디 애니메이션 선택 가이드
- **테크/과학 주제**: `glitch`, `zoom_blur`, `flash`
- **역동적 콘텐츠**: `kinetic`, `elastic_drop`, `wave`
- **반전/비교 주제**: `flip`, `split_reveal`
- **결론/확인**: `stamp`, `zoom_blur`, `flash`
- **감정적 임팩트**: `elastic_drop`, `shake`, `flash`

### 포인트 자막 유형 (6종) - 씬별 권장 매칭
| 유형 | 색상 | 권장 애니메이션 | 적합한 씬 |
|------|------|----------------|----------|
"""
    for ptype, info in POINT_SUBTITLE_TYPES.items():
        anims = ", ".join(info["animation"])
        scenes = ", ".join(info["use_in_scene"])
        guide += f"| `{ptype}` | {info['color']} | {anims} | {scenes} |\n"

    guide += """
### 씬 전환 효과 (6종)
| 전환 | 설명 | 지속시간 | 사용 상황 |
|------|------|---------|----------|
"""
    for name, info in TRANSITIONS.items():
        duration = info.get("duration", "-")
        guide += f"| `{name}` | {info['description']} | {duration} | {info['use_case']} |\n"

    guide += """
### Ken Burns 효과
| 효과 | 설명 | 강도 | 사용 상황 |
|------|------|------|----------|
"""
    for name, info in KEN_BURNS.items():
        intensity = info.get("intensity_range", "-")
        guide += f"| `{name}` | {info['description']} | {intensity} | {info['use_case']} |\n"

    guide += """
### 오디오 효과
| 효과 | 설명 | 지속시간 |
|------|------|---------|
"""
    for name, info in AUDIO_EFFECTS.items():
        duration = info.get("duration", "-")
        guide += f"| `{name}` | {info['description']} | {duration} |\n"

    guide += """
### ⚡️ 창의적 애니메이션 사용 원칙
1. **다양성**: 같은 애니메이션 반복 금지! 매 포인트 자막마다 다른 효과 사용
2. **컨텍스트 매칭**: 주제와 감정에 맞는 트렌디 애니메이션 적극 활용
3. **임팩트 포인트**: 핵심 메시지에는 `zoom_blur`, `stamp`, `flash` 등 강한 효과
4. **트렌드 반영**: 숏폼에서 인기있는 `glitch`, `kinetic`, `elastic_drop` 자주 사용
"""

    return guide


def get_effect_recommendations_for_scene(scene_type: str) -> dict:
    """씬 타입에 맞는 권장 효과 반환."""

    recommendations = {
        "intro": {
            "point_types": ["question", "keyword"],
            "animations": ["bounce", "pop"],
            "transition_in": "fade",
            "ken_burns": "zoom_in",
            "tip": "호기심 유발하는 질문형 포인트 자막 사용",
        },
        "definition": {
            "point_types": ["keyword"],
            "animations": ["pop", "glow"],
            "transition_in": "cut",
            "ken_burns": "zoom_in",
            "tip": "핵심 개념을 키워드로 강조",
        },
        "detail": {
            "point_types": ["number", "fact"],
            "animations": ["scale_up", "fade_pop"],
            "transition_in": "cut",
            "ken_burns": "zoom_in",
            "tip": "숫자/데이터는 scale_up, 팩트는 fade_pop",
        },
        "example": {
            "point_types": ["comparison", "number"],
            "animations": ["pop", "scale_up"],
            "transition_in": "slide",
            "ken_burns": "pan_right",
            "tip": "비교 대조 시 comparison 유형 활용",
        },
        "closing": {
            "point_types": ["emphasis", "fact"],
            "animations": ["glow", "bounce"],
            "transition_in": "fade",
            "transition_out": "fade",
            "ken_burns": "zoom_out",
            "tip": "핵심 메시지를 emphasis로 강조",
        },
    }

    return recommendations.get(scene_type, recommendations["detail"])


# ============================================================
# 프롬프트 확장용 전체 가이드
# ============================================================

FULL_REMOTION_GUIDE = get_remotion_animation_guide()
