"""BGM Selection Service - 사전 생성된 BGM 파일 선택.

주제와 키워드에 맞는 적절한 BGM을 S3에서 선택하여 반환합니다.
Suno API를 통한 실시간 생성 대신, 미리 생성된 BGM 라이브러리를 활용합니다.
"""

import random
from typing import Optional
from pathlib import Path

from core.config import settings
from core.logging import logger


# S3 버킷 정보
S3_BUCKET = "make-short-assets"
S3_BGM_PREFIX = "bgms"
S3_REGION = "ap-northeast-2"

# BGM 카테고리 정의 및 매핑
BGM_CATEGORIES = {
    "education-bright": {
        "description": "밝고 경쾌한 교육 다큐 톤. 자연, 농업, 생활 정보 등에 적합.",
        "files": [f"education-bright-{str(i).zfill(3)}.mp3" for i in range(1, 11)],
        "keywords": [
            "자연", "농업", "식물", "동물", "생물", "환경", "생태", "재배", "키우기",
            "요리", "음식", "건강", "운동", "취미", "DIY", "만들기", "생활",
            "교육", "학습", "어린이", "유아", "과학실험", "탐구", "발견",
        ],
        "categories": ["자연", "생활", "교육", "취미"],
    },
    "lofi-ambient": {
        "description": "차분하고 맑은 로파이/앰비언트. 힐링, 자연 다큐, DIY 콘텐츠에 적합.",
        "files": [f"lofi-ambient-{str(i).zfill(3)}.mp3" for i in range(1, 4)],
        "keywords": [
            "힐링", "명상", "휴식", "마음", "감성", "여행", "풍경", "일상",
            "카페", "공부", "집중", "수면", "ASMR", "자연음", "빗소리",
        ],
        "categories": ["힐링", "여행", "일상"],
    },
    "classic-academic": {
        "description": "지적이고 세련된 클래식 톤. 미술, 역사, 문화 콘텐츠에 적합.",
        "files": [f"classic-academic-{str(i).zfill(3)}.mp3" for i in range(1, 4)],
        "keywords": [
            "미술", "예술", "그림", "회화", "조각", "건축", "디자인", "문화유산",
            "박물관", "전시", "갤러리", "클래식", "음악", "오페라", "발레",
            "문학", "시", "소설", "철학", "사상", "고전",
        ],
        "categories": ["미술", "문화", "예술", "철학"],
    },
    "modern-news": {
        "description": "모던하고 신뢰감 있는 시사/교육 톤. 경제, 사회, 건강 이슈에 적합.",
        "files": [f"modern-news-{str(i).zfill(3)}.mp3" for i in range(1, 10)],
        "keywords": [
            "경제", "금융", "주식", "투자", "부동산", "시장", "산업", "기업",
            "정치", "사회", "이슈", "뉴스", "시사", "현안", "정책", "법률",
            "건강", "의학", "질병", "병원", "약", "치료", "예방", "증상",
            "대통령", "정부", "국회", "선거", "외교", "국제", "세계",
        ],
        "categories": ["경제", "정치", "사회", "건강", "시사"],
    },
    "modern-tech": {
        "description": "미래적이고 테크 느낌. IT, 기술, 혁신 콘텐츠에 적합.",
        "files": [f"modern-tech-{str(i).zfill(3)}.mp3" for i in range(1, 3)],
        "keywords": [
            "기술", "테크", "IT", "컴퓨터", "프로그래밍", "소프트웨어", "하드웨어",
            "AI", "인공지능", "로봇", "자동화", "머신러닝", "딥러닝", "데이터",
            "스마트폰", "앱", "인터넷", "클라우드", "블록체인", "암호화폐",
            "우주", "NASA", "SpaceX", "로켓", "위성", "탐사", "화성",
            "DNA", "유전자", "생명공학", "바이오", "나노", "혁신", "미래",
        ],
        "categories": ["기술", "과학", "IT", "우주"],
    },
    "historical-korean": {
        "description": "한국 역사/사극 다큐 톤. 역사 인물, 사건 콘텐츠에 적합.",
        "files": [f"historical-korean-{str(i).zfill(3)}.mp3" for i in range(1, 16)],
        "keywords": [
            # 한국 역사 일반
            "역사", "한국사", "조선", "고려", "삼국", "신라", "백제", "고구려",
            "왕", "왕조", "궁궐", "경복궁", "창덕궁", "덕수궁", "광화문",
            # 역사 인물
            "세종", "이순신", "정조", "광개토", "장영실", "김구", "안중근", "유관순",
            "이황", "이이", "정약용", "신사임당", "허준", "장보고", "을지문덕",
            "단군", "주몽", "선덕여왕", "무령왕", "근초고왕",
            # 역사 개념
            "임진왜란", "병자호란", "일제강점기", "독립운동", "6.25", "한국전쟁",
            "훈민정음", "한글", "거북선", "수원화성", "불국사", "석굴암",
            # 사극 관련
            "사극", "시대극", "왕실", "양반", "선비", "무사", "장군",
        ],
        "categories": ["역사", "한국사", "인물", "문화재"],
    },
    "korean-traditional": {
        "description": "한국 전통 악기 기반 앰비언트. 전통 마을, 문화재 콘텐츠에 적합.",
        "files": [f"korean-traditional-{str(i).zfill(3)}.mp3" for i in range(1, 4)],
        "keywords": [
            "전통", "한옥", "마을", "민속", "풍습", "명절", "설날", "추석",
            "한복", "도자기", "공예", "서예", "수묵화", "민화",
            "판소리", "사물놀이", "국악", "가야금", "거문고", "대금", "피리",
            "탈춤", "농악", "굿", "무속", "사찰", "불교", "유교", "제사",
        ],
        "categories": ["전통", "민속", "문화", "종교"],
    },
    "world-festival": {
        "description": "월드뮤직/축제 톤. 해외 문화, 축제 콘텐츠에 적합.",
        "files": [f"world-festival-{str(i).zfill(3)}.mp3" for i in range(1, 4)],
        "keywords": [
            "세계", "해외", "외국", "국제", "글로벌", "다문화",
            "축제", "페스티벌", "카니발", "퍼레이드", "행사", "이벤트",
            "유럽", "미국", "일본", "중국", "인도", "아프리카", "남미",
            "음식축제", "영화제", "음악축제", "문화행사", "올림픽", "월드컵",
        ],
        "categories": ["세계", "축제", "문화", "여행"],
    },
}

# 카테고리 우선순위 매핑 (topic_category -> BGM category)
CATEGORY_PRIORITY_MAP = {
    # 한국 역사 관련
    "역사": ["historical-korean", "korean-traditional", "classic-academic"],
    "한국사": ["historical-korean", "korean-traditional"],
    "인물": ["historical-korean", "modern-news", "classic-academic"],

    # 전통/문화
    "전통": ["korean-traditional", "historical-korean"],
    "문화": ["classic-academic", "korean-traditional", "world-festival"],
    "예술": ["classic-academic", "lofi-ambient"],
    "미술": ["classic-academic", "lofi-ambient"],

    # 과학/기술
    "과학": ["modern-tech", "education-bright"],
    "기술": ["modern-tech", "modern-news"],
    "IT": ["modern-tech"],
    "우주": ["modern-tech", "education-bright"],

    # 시사/사회
    "경제": ["modern-news"],
    "정치": ["modern-news"],
    "사회": ["modern-news", "education-bright"],
    "시사": ["modern-news"],
    "건강": ["modern-news", "education-bright"],

    # 자연/생활
    "자연": ["education-bright", "lofi-ambient"],
    "생활": ["education-bright", "lofi-ambient"],
    "교육": ["education-bright", "classic-academic"],
    "취미": ["education-bright", "lofi-ambient"],

    # 여행/힐링
    "여행": ["world-festival", "lofi-ambient"],
    "힐링": ["lofi-ambient", "korean-traditional"],
    "세계": ["world-festival", "modern-news"],
    "축제": ["world-festival"],

    # 기본값
    "일반": ["education-bright", "modern-news"],
}


class BGMSelector:
    """사전 생성된 BGM 파일을 선택하는 서비스."""

    def __init__(self):
        """Initialize BGM selector."""
        self.s3_bucket = S3_BUCKET
        self.s3_prefix = S3_BGM_PREFIX
        self.categories = BGM_CATEGORIES

    def _get_s3_url(self, filename: str) -> str:
        """S3 URL 생성."""
        return f"https://{self.s3_bucket}.s3.{S3_REGION}.amazonaws.com/{self.s3_prefix}/{filename}"

    def _score_category(
        self,
        category_name: str,
        topic: str,
        topic_category: str,
        keywords: Optional[list] = None,
    ) -> int:
        """
        카테고리 점수 계산.

        Args:
            category_name: BGM 카테고리 이름
            topic: 영상 주제
            topic_category: 주제 카테고리
            keywords: 키워드 목록

        Returns:
            점수 (높을수록 적합)
        """
        score = 0
        category_info = self.categories[category_name]
        category_keywords = category_info["keywords"]
        category_categories = category_info["categories"]

        # 1. topic_category가 직접 매칭되면 높은 점수
        if topic_category in category_categories:
            score += 100

        # 2. CATEGORY_PRIORITY_MAP에서 우선순위 확인
        priority_list = CATEGORY_PRIORITY_MAP.get(topic_category, [])
        if category_name in priority_list:
            # 우선순위가 높을수록 높은 점수
            priority_index = priority_list.index(category_name)
            score += 80 - (priority_index * 20)

        # 3. topic에 카테고리 키워드가 포함되면 점수 추가
        topic_lower = topic.lower()
        for kw in category_keywords:
            if kw.lower() in topic_lower:
                score += 30
                break  # 하나만 매칭해도 충분

        # 4. keywords 매칭
        if keywords:
            matching_keywords = 0
            for kw in keywords:
                kw_lower = kw.lower()
                for cat_kw in category_keywords:
                    if cat_kw.lower() in kw_lower or kw_lower in cat_kw.lower():
                        matching_keywords += 1
                        break
            score += min(matching_keywords * 10, 50)  # 최대 50점

        return score

    def select_bgm(
        self,
        topic: str,
        topic_category: str,
        keywords: Optional[list] = None,
        exclude_files: Optional[list] = None,
    ) -> dict:
        """
        주제와 키워드에 맞는 BGM을 선택합니다.

        Args:
            topic: 영상 주제 (예: "세종대왕의 업적")
            topic_category: 주제 카테고리 (예: "역사")
            keywords: 주요 키워드 목록 (선택)
            exclude_files: 제외할 파일 목록 (선택)

        Returns:
            Dict with url, filename, category, etc.
        """
        logger.info(f"[BGM Selector] Selecting BGM for topic='{topic}', category='{topic_category}'")

        exclude_files = exclude_files or []

        # 1. 각 카테고리별 점수 계산
        category_scores = {}
        for cat_name in self.categories:
            score = self._score_category(cat_name, topic, topic_category, keywords)
            category_scores[cat_name] = score

        # 2. 점수 기준 정렬
        sorted_categories = sorted(
            category_scores.items(),
            key=lambda x: x[1],
            reverse=True
        )

        logger.info(f"[BGM Selector] Category scores: {dict(sorted_categories[:3])}")

        # 3. 가장 높은 점수의 카테고리에서 랜덤 선택
        best_category = sorted_categories[0][0]
        best_score = sorted_categories[0][1]

        # 점수가 0이면 기본 카테고리 사용
        if best_score == 0:
            best_category = "education-bright"
            logger.info(f"[BGM Selector] No matching category, using default: {best_category}")

        # 4. 해당 카테고리에서 파일 선택
        available_files = [
            f for f in self.categories[best_category]["files"]
            if f not in exclude_files
        ]

        if not available_files:
            # 모든 파일이 제외된 경우 두 번째 카테고리 시도
            if len(sorted_categories) > 1:
                second_category = sorted_categories[1][0]
                available_files = [
                    f for f in self.categories[second_category]["files"]
                    if f not in exclude_files
                ]
                if available_files:
                    best_category = second_category

        if not available_files:
            # 그래도 없으면 전체에서 랜덤
            all_files = []
            for cat_info in self.categories.values():
                all_files.extend(cat_info["files"])
            available_files = [f for f in all_files if f not in exclude_files]

        # 5. 랜덤 선택
        selected_file = random.choice(available_files) if available_files else "education-bright-001.mp3"

        result = {
            "status": "complete",
            "filename": selected_file,
            "category": best_category,
            "url": self._get_s3_url(selected_file),
            "path": f"s3://{self.s3_bucket}/{self.s3_prefix}/{selected_file}",
            "description": self.categories.get(best_category, {}).get("description", ""),
        }

        logger.info(f"[BGM Selector] Selected: {selected_file} (category={best_category})")

        return result

    async def get_bgm(
        self,
        topic: str,
        topic_category: str,
        duration: float = 60,
        keywords: Optional[list] = None,
        job_id: Optional[str] = None,
    ) -> dict:
        """
        BGM을 선택하고 정보를 반환합니다.
        (기존 bgm_service.generate_and_download와 호환되는 인터페이스)

        Args:
            topic: 영상 주제
            topic_category: 주제 카테고리
            duration: 영상 길이 (현재 미사용, 호환성 유지)
            keywords: 키워드 목록
            job_id: 작업 ID (현재 미사용, 호환성 유지)

        Returns:
            Dict with status, url, path, etc.
        """
        return self.select_bgm(
            topic=topic,
            topic_category=topic_category,
            keywords=keywords,
        )


# Singleton instance
bgm_selector = BGMSelector()
