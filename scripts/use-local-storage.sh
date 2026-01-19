#!/bin/bash

# ============================================
# Make Shorts - 로컬 스토리지 전환 스크립트
# ============================================
# S3 대신 로컬 디스크 스토리지를 사용하도록 설정합니다.
#
# 사용법:
#   chmod +x scripts/use-local-storage.sh
#   ./scripts/use-local-storage.sh
# ============================================

set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(dirname "$SCRIPT_DIR")"
ENV_FILE="$PROJECT_ROOT/.env"

echo "============================================"
echo "Make Shorts - 로컬 스토리지 전환"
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
        sed -i '' 's/USE_S3_STORAGE=.*/USE_S3_STORAGE=False/' "$ENV_FILE"
    else
        # Linux
        sed -i 's/USE_S3_STORAGE=.*/USE_S3_STORAGE=False/' "$ENV_FILE"
    fi
    echo "[+] USE_S3_STORAGE=False 로 변경 완료"
else
    # 값이 없으면 추가
    echo "" >> "$ENV_FILE"
    echo "USE_S3_STORAGE=False" >> "$ENV_FILE"
    echo "[+] USE_S3_STORAGE=False 추가 완료"
fi

# 로컬 스토리지 디렉토리 생성
LOCAL_STORAGE_DIRS=(
    "$PROJECT_ROOT/temp"
    "$PROJECT_ROOT/output"
    "$PROJECT_ROOT/cache"
    "$PROJECT_ROOT/temp/images"
    "$PROJECT_ROOT/temp/audio"
    "$PROJECT_ROOT/temp/video"
)

echo ""
echo "[*] 로컬 스토리지 디렉토리 생성 중..."

for dir in "${LOCAL_STORAGE_DIRS[@]}"; do
    if [ ! -d "$dir" ]; then
        mkdir -p "$dir"
        echo "    + $dir"
    else
        echo "    - $dir (이미 존재)"
    fi
done

echo ""
echo "============================================"
echo "[완료] 로컬 스토리지 설정 완료!"
echo "============================================"
echo ""
echo "파일 저장 위치:"
echo "  - 임시 파일: $PROJECT_ROOT/temp/"
echo "  - 출력 파일: $PROJECT_ROOT/output/"
echo "  - 캐시:     $PROJECT_ROOT/cache/"
echo ""
echo "AWS S3 환경변수 (AWS_ACCESS_KEY_ID 등)는"
echo "비워두어도 서버가 정상 동작합니다."
echo ""
