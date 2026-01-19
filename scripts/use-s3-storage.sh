#!/bin/bash

# ============================================
# Make Shorts - S3 스토리지 전환 스크립트
# ============================================
# AWS S3를 사용하도록 설정합니다.
# S3 사용 시 AWS 환경변수가 필요합니다.
#
# 사용법:
#   chmod +x scripts/use-s3-storage.sh
#   ./scripts/use-s3-storage.sh
# ============================================

set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(dirname "$SCRIPT_DIR")"
ENV_FILE="$PROJECT_ROOT/.env"

echo "============================================"
echo "Make Shorts - S3 스토리지 전환"
echo "============================================"
echo ""

# .env 파일 존재 확인
if [ ! -f "$ENV_FILE" ]; then
    echo "[!] .env 파일이 없습니다."
    echo "    .env.example을 복사하여 .env를 생성합니다..."
    cp "$PROJECT_ROOT/.env.example" "$ENV_FILE"
    echo "[+] .env 파일 생성 완료"
fi

# USE_S3_STORAGE 값 변경
if grep -q "USE_S3_STORAGE" "$ENV_FILE"; then
    # 기존 값 변경
    if [[ "$OSTYPE" == "darwin"* ]]; then
        # macOS
        sed -i '' 's/USE_S3_STORAGE=.*/USE_S3_STORAGE=True/' "$ENV_FILE"
    else
        # Linux
        sed -i 's/USE_S3_STORAGE=.*/USE_S3_STORAGE=True/' "$ENV_FILE"
    fi
    echo "[+] USE_S3_STORAGE=True 로 변경 완료"
else
    # 값이 없으면 추가
    echo "" >> "$ENV_FILE"
    echo "USE_S3_STORAGE=True" >> "$ENV_FILE"
    echo "[+] USE_S3_STORAGE=True 추가 완료"
fi

echo ""
echo "============================================"
echo "[완료] S3 스토리지 설정 완료!"
echo "============================================"
echo ""
echo "[!] S3 사용을 위해 다음 환경변수가 필요합니다:"
echo ""
echo "  AWS_ACCESS_KEY_ID=your_access_key"
echo "  AWS_SECRET_ACCESS_KEY=your_secret_key"
echo "  AWS_REGION=ap-northeast-2"
echo "  AWS_S3_BUCKET=your_bucket_name"
echo ""
echo ".env 파일에서 위 값들을 설정해주세요."
echo ""
