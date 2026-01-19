"""Storage Utility for S3-First Architecture.

이 모듈은 모든 파일 I/O를 S3 중심으로 처리합니다.
로컬 파일은 처리를 위한 일시적인 캐시로만 사용되며, 컨텍스트 종료 시 자동 삭제됩니다.
"""

import os
import uuid
import shutil
import asyncio
from pathlib import Path
from typing import Optional, Union, AsyncGenerator
from contextlib import asynccontextmanager

from core.config import settings
from core.logging import logger
from services.s3_storage import s3_storage

# ============================================================================
# S3 Key Generators (Strict naming convention)
# ============================================================================

def get_project_root(job_id: str) -> str:
    return f"projects/{job_id}"

def get_source_key(job_id: str, filename: str) -> str:
    return f"projects/{job_id}/source/{filename}"

def get_asset_key(job_id: str, category: str, filename: str) -> str:
    """
    category: 'images', 'audio', 'video'
    """
    return f"projects/{job_id}/assets/{category}/{filename}"

def get_final_key(job_id: str, filename: str) -> str:
    return f"projects/{job_id}/final/{filename}"

# ============================================================================
# Local Temporary Workspace Manager
# ============================================================================

class TempWorkspace:
    """
    임시 작업을 위한 로컬 공간을 관리합니다.
    사용 후 자동으로 정리(cleanup)됩니다.
    """
    def __init__(self, job_id: Optional[str] = None):
        self.job_id = job_id or f"temp_{uuid.uuid4().hex[:8]}"
        self.work_dir = settings.temp_dir / f"proc_{uuid.uuid4().hex[:8]}"
    
    async def __aenter__(self):
        self.work_dir.mkdir(parents=True, exist_ok=True)
        return self

    async def __aexit__(self, exc_type, exc_val, exc_tb):
        try:
            if self.work_dir.exists():
                shutil.rmtree(self.work_dir)
                logger.debug(f"Cleaned up workspace: {self.work_dir}")
        except Exception as e:
            logger.warning(f"Failed to cleanup workspace {self.work_dir}: {e}")

    def get_path(self, filename: str) -> Path:
        """작업 공간 내의 로컬 경로를 반환합니다."""
        return self.work_dir / filename

    async def download_from_s3(self, s3_key: str, local_filename: Optional[str] = None) -> Path:
        """S3에서 파일을 다운로드하여 작업 공간에 배치합니다."""
        filename = local_filename or Path(s3_key).name
        local_path = self.get_path(filename)
        
        if settings.use_s3_storage:
            await s3_storage.download_file(s3_key, local_path)
        else:
            # Fallback for local dev mode (if S3 disabled)
            # This logic assumes local simulation mapping (not implemented fully here)
            raise NotImplementedError("S3 is required for this architecture.")
            
        return local_path

    async def upload_to_s3(self, local_path: Path, s3_key: str, content_type: Optional[str] = None) -> str:
        """작업 공간의 파일을 S3로 업로드하고 URL을 반환합니다."""
        if not local_path.exists():
            raise FileNotFoundError(f"File to upload not found: {local_path}")
            
        result = await s3_storage.upload_file(local_path, s3_key, content_type)
        return result['url']


# ============================================================================
# Simplified Helpers (For stateless operations)
# ============================================================================

async def save_to_s3(data: bytes, key: str, content_type: str = "application/octet-stream") -> str:
    """메모리 상의 데이터를 직접 S3에 저장"""
    result = await s3_storage.upload_bytes(data, key, content_type)
    return result['url']

def get_s3_url(key: str) -> str:
    """S3 Key에 대한 Public URL 반환"""
    return s3_storage.get_public_url(key)

async def delete_s3_file(key: str):
    """S3 파일 삭제"""
    await s3_storage.delete_file(key)
