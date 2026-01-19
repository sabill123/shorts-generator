"""Application configuration."""

from pathlib import Path
from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    """Application settings."""

    # Directories
    base_dir: Path = Path(__file__).parent.parent.parent
    temp_dir: Path = base_dir / "temp"
    output_dir: Path = base_dir / "output"
    cache_dir: Path = base_dir / "cache"

    # Letsur LLM Gateway (GPT-5.2)
    letsur_api_key: str = ""
    letsur_base_url: str = "https://gateway.letsur.ai/v1"
    letsur_model: str = "gpt-5.2"

    # OpenAI (Whisper, TTS)
    openai_api_key: str = ""

    # ElevenLabs TTS
    # 음성 모델:
    # - B8gJV1IhpuegLxdpXFOE: 10대 여성 밝고 명랑
    # - NOpBlnGInO9m6vDvFkFC: 노인 남성 낮고 진지
    # - uyVNoMrnUku1dZyVEXwD: 20대 여성 아나운서
    elevenlabs_api_key: str = ""

    # fal.ai
    fal_key: str = ""

    # Google/Vertex AI
    google_api_key: str = ""
    google_project_id: str = ""

    # Stability AI
    stability_api_key: str = ""

    # Runway
    runway_api_key: str = ""

    # TwelveLabs
    twelvelabs_api_key: str = ""
    twelvelabs_index_id: str = ""  # Twelve Labs Index ID (필수)

    # AWS S3 Storage
    aws_access_key_id: str = ""
    aws_secret_access_key: str = ""
    aws_region: str = "ap-northeast-2"  # 서울
    aws_s3_bucket: str = "make-short-assets"
    use_s3_storage: bool = True  # S3 사용 여부

    # Server
    debug: bool = True
    log_level: str = "INFO"

    # Processing
    max_video_duration: int = 600  # 10 minutes
    max_file_size: int = 500 * 1024 * 1024  # 500MB
    default_fps: int = 30

    model_config = {
        "env_file": str(Path(__file__).parent.parent.parent / ".env"),
        "env_file_encoding": "utf-8",
        "extra": "ignore",
    }


settings = Settings()
