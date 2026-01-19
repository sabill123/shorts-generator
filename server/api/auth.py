"""Authentication API for user management and workspaces.

Supports two modes:
- Admin Mode: Access to existing S3 structure (projects/{job_id}/)
- User Mode: Personal workspace structure (users/{userId}/workspaces/{workspaceId}/)
"""

import json
import uuid
import hashlib
import secrets
from datetime import datetime, timedelta
from pathlib import Path
from typing import Optional, List

from fastapi import APIRouter, HTTPException, Depends, Header
from pydantic import BaseModel, EmailStr

from core.config import settings
from core.logging import logger
from services.s3_storage import s3_storage

router = APIRouter()

# Simple in-memory user store (in production, use a proper database)
# For demo purposes, we'll store users in a JSON file
USERS_FILE = settings.temp_dir / "users.json"


# ============ Models ============

class UserCreate(BaseModel):
    email: EmailStr
    password: str
    name: str


class UserLogin(BaseModel):
    email: EmailStr
    password: str


class UserResponse(BaseModel):
    id: str
    email: str
    name: str
    role: str
    createdAt: str
    lastLoginAt: Optional[str] = None


class AuthResponse(BaseModel):
    user: UserResponse
    token: str


class WorkspaceCreate(BaseModel):
    name: str
    description: Optional[str] = None
    color: Optional[str] = None


class WorkspaceResponse(BaseModel):
    id: str
    name: str
    description: Optional[str] = None
    ownerId: str
    createdAt: str
    updatedAt: str
    projectCount: int
    color: Optional[str] = None


class WorkspaceListResponse(BaseModel):
    workspaces: List[WorkspaceResponse]


class ProjectCreate(BaseModel):
    name: str
    aspectRatio: str = "9:16"
    resolution: str = "1080p"


class WorkspaceProjectResponse(BaseModel):
    id: str
    workspaceId: str
    name: str
    description: Optional[str] = None
    thumbnail: Optional[str] = None
    aspectRatio: str
    duration: float
    createdAt: str
    updatedAt: str
    status: str


class ProjectListResponse(BaseModel):
    projects: List[WorkspaceProjectResponse]


# ============ Helper Functions ============

def _hash_password(password: str) -> str:
    """Hash password with salt."""
    salt = "makeshorts_salt_2025"  # In production, use per-user salts
    return hashlib.sha256(f"{password}{salt}".encode()).hexdigest()


def _generate_token() -> str:
    """Generate a secure token."""
    return secrets.token_urlsafe(32)


def _load_users() -> dict:
    """Load users from JSON file."""
    if USERS_FILE.exists():
        try:
            with open(USERS_FILE, "r", encoding="utf-8") as f:
                return json.load(f)
        except Exception:
            pass
    return {"users": {}, "tokens": {}}


def _save_users(data: dict):
    """Save users to JSON file."""
    USERS_FILE.parent.mkdir(parents=True, exist_ok=True)
    with open(USERS_FILE, "w", encoding="utf-8") as f:
        json.dump(data, f, indent=2)


def _get_user_from_token(token: str) -> Optional[dict]:
    """Get user from token."""
    data = _load_users()
    user_id = data.get("tokens", {}).get(token)
    if user_id:
        return data.get("users", {}).get(user_id)
    return None


async def get_current_user(authorization: str = Header(None)) -> dict:
    """Dependency to get current user from Authorization header."""
    if not authorization:
        raise HTTPException(status_code=401, detail="인증이 필요합니다")

    # Handle "Bearer <token>" format
    token = authorization.replace("Bearer ", "") if authorization.startswith("Bearer ") else authorization

    # Admin token check
    if token == "admin-local-token":
        return {
            "id": "admin",
            "email": "admin@makeshorts.local",
            "name": "관리자",
            "role": "admin",
            "createdAt": datetime.now().isoformat(),
        }

    user = _get_user_from_token(token)
    if not user:
        raise HTTPException(status_code=401, detail="유효하지 않은 토큰입니다")

    return user


# ============ Auth Endpoints ============

@router.post("/signup", response_model=AuthResponse)
async def signup(request: UserCreate):
    """Register a new user."""
    data = _load_users()

    # Check if email already exists
    for user in data.get("users", {}).values():
        if user.get("email") == request.email:
            raise HTTPException(status_code=400, detail="이미 등록된 이메일입니다")

    # Create user
    user_id = str(uuid.uuid4())
    now = datetime.now().isoformat()

    user = {
        "id": user_id,
        "email": request.email,
        "name": request.name,
        "passwordHash": _hash_password(request.password),
        "role": "user",
        "createdAt": now,
        "lastLoginAt": now,
    }

    # Generate token
    token = _generate_token()

    # Save user
    data.setdefault("users", {})[user_id] = user
    data.setdefault("tokens", {})[token] = user_id
    _save_users(data)

    # Create user's S3 folder structure
    if settings.use_s3_storage:
        try:
            # Create empty folder marker
            await s3_storage.upload_json(
                {"userId": user_id, "createdAt": now},
                f"users/{user_id}/.user_info.json"
            )
            logger.info(f"Created S3 folder for user: {user_id}")
        except Exception as e:
            logger.warning(f"Failed to create S3 folder for user {user_id}: {e}")

    logger.info(f"New user registered: {request.email}")

    return AuthResponse(
        user=UserResponse(
            id=user_id,
            email=user["email"],
            name=user["name"],
            role=user["role"],
            createdAt=user["createdAt"],
            lastLoginAt=user["lastLoginAt"],
        ),
        token=token,
    )


@router.post("/login", response_model=AuthResponse)
async def login(request: UserLogin):
    """Login with email and password."""
    data = _load_users()

    # Find user by email
    user = None
    user_id = None
    for uid, u in data.get("users", {}).items():
        if u.get("email") == request.email:
            user = u
            user_id = uid
            break

    if not user:
        raise HTTPException(status_code=401, detail="이메일 또는 비밀번호가 올바르지 않습니다")

    # Check password
    if user.get("passwordHash") != _hash_password(request.password):
        raise HTTPException(status_code=401, detail="이메일 또는 비밀번호가 올바르지 않습니다")

    # Update last login
    now = datetime.now().isoformat()
    user["lastLoginAt"] = now

    # Generate new token
    token = _generate_token()
    data.setdefault("tokens", {})[token] = user_id
    _save_users(data)

    logger.info(f"User logged in: {request.email}")

    return AuthResponse(
        user=UserResponse(
            id=user_id,
            email=user["email"],
            name=user["name"],
            role=user["role"],
            createdAt=user["createdAt"],
            lastLoginAt=user["lastLoginAt"],
        ),
        token=token,
    )


@router.post("/logout")
async def logout(current_user: dict = Depends(get_current_user), authorization: str = Header(None)):
    """Logout current user."""
    if authorization:
        token = authorization.replace("Bearer ", "") if authorization.startswith("Bearer ") else authorization
        data = _load_users()
        if token in data.get("tokens", {}):
            del data["tokens"][token]
            _save_users(data)

    return {"status": "logged_out"}


@router.get("/me", response_model=UserResponse)
async def get_me(current_user: dict = Depends(get_current_user)):
    """Get current user info."""
    return UserResponse(
        id=current_user["id"],
        email=current_user["email"],
        name=current_user["name"],
        role=current_user["role"],
        createdAt=current_user["createdAt"],
        lastLoginAt=current_user.get("lastLoginAt"),
    )


# ============ Workspace Endpoints ============

@router.get("/workspaces", response_model=WorkspaceListResponse)
async def list_workspaces(current_user: dict = Depends(get_current_user)):
    """List user's workspaces."""
    if current_user["role"] == "admin":
        # Admin doesn't use workspaces
        return WorkspaceListResponse(workspaces=[])

    user_id = current_user["id"]
    workspaces = []

    if settings.use_s3_storage:
        try:
            # List workspace folders
            prefix = f"users/{user_id}/workspaces/"
            folders = await s3_storage.list_folders(prefix)

            for folder in folders:
                workspace_id = folder.strip("/").split("/")[-1]
                if not workspace_id:
                    continue

                # Read workspace info
                info = await s3_storage.read_json(f"{folder}.workspace_info.json")
                if info:
                    # Count projects
                    projects_prefix = f"{folder}projects/"
                    project_folders = await s3_storage.list_folders(projects_prefix)

                    workspaces.append(WorkspaceResponse(
                        id=workspace_id,
                        name=info.get("name", "Untitled"),
                        description=info.get("description"),
                        ownerId=user_id,
                        createdAt=info.get("createdAt", datetime.now().isoformat()),
                        updatedAt=info.get("updatedAt", datetime.now().isoformat()),
                        projectCount=len(project_folders),
                        color=info.get("color"),
                    ))
        except Exception as e:
            logger.error(f"Failed to list workspaces for user {user_id}: {e}")

    return WorkspaceListResponse(workspaces=workspaces)


@router.post("/workspaces", response_model=WorkspaceResponse)
async def create_workspace(
    request: WorkspaceCreate,
    current_user: dict = Depends(get_current_user),
):
    """Create a new workspace."""
    if current_user["role"] == "admin":
        raise HTTPException(status_code=400, detail="관리자는 워크스페이스를 사용하지 않습니다")

    user_id = current_user["id"]
    workspace_id = str(uuid.uuid4())[:8]  # Short ID
    now = datetime.now().isoformat()

    workspace_info = {
        "id": workspace_id,
        "name": request.name,
        "description": request.description,
        "ownerId": user_id,
        "createdAt": now,
        "updatedAt": now,
        "color": request.color or "from-violet-500 to-purple-600",
    }

    if settings.use_s3_storage:
        try:
            # Create workspace folder with info file
            prefix = f"users/{user_id}/workspaces/{workspace_id}/"
            await s3_storage.upload_json(workspace_info, f"{prefix}.workspace_info.json")

            # Create projects subfolder marker
            await s3_storage.upload_json(
                {"workspaceId": workspace_id, "createdAt": now},
                f"{prefix}projects/.folder_info.json"
            )

            logger.info(f"Created workspace {workspace_id} for user {user_id}")
        except Exception as e:
            logger.error(f"Failed to create workspace: {e}")
            raise HTTPException(status_code=500, detail="워크스페이스 생성 실패")

    return WorkspaceResponse(
        id=workspace_id,
        name=request.name,
        description=request.description,
        ownerId=user_id,
        createdAt=now,
        updatedAt=now,
        projectCount=0,
        color=workspace_info["color"],
    )


@router.delete("/workspaces/{workspace_id}")
async def delete_workspace(
    workspace_id: str,
    current_user: dict = Depends(get_current_user),
):
    """Delete a workspace and all its contents."""
    if current_user["role"] == "admin":
        raise HTTPException(status_code=400, detail="관리자는 워크스페이스를 사용하지 않습니다")

    user_id = current_user["id"]

    if settings.use_s3_storage:
        try:
            prefix = f"users/{user_id}/workspaces/{workspace_id}/"

            # List and delete all files
            files = await s3_storage.list_files(prefix)
            for f in files:
                await s3_storage.delete_file(f["key"])

            logger.info(f"Deleted workspace {workspace_id} for user {user_id}")
        except Exception as e:
            logger.error(f"Failed to delete workspace: {e}")
            raise HTTPException(status_code=500, detail="워크스페이스 삭제 실패")

    return {"status": "deleted", "workspaceId": workspace_id}


# ============ Workspace Project Endpoints ============

@router.get("/workspaces/{workspace_id}/projects", response_model=ProjectListResponse)
async def list_workspace_projects(
    workspace_id: str,
    current_user: dict = Depends(get_current_user),
):
    """List projects in a workspace."""
    if current_user["role"] == "admin":
        raise HTTPException(status_code=400, detail="관리자는 워크스페이스를 사용하지 않습니다")

    user_id = current_user["id"]
    projects = []

    if settings.use_s3_storage:
        try:
            prefix = f"users/{user_id}/workspaces/{workspace_id}/projects/"
            folders = await s3_storage.list_folders(prefix)

            for folder in folders:
                project_id = folder.strip("/").split("/")[-1]
                if not project_id or project_id.startswith("."):
                    continue

                # Read project info
                info = await s3_storage.read_json(f"{folder}.project_info.json")
                if info:
                    projects.append(WorkspaceProjectResponse(
                        id=project_id,
                        workspaceId=workspace_id,
                        name=info.get("name", "Untitled"),
                        description=info.get("description"),
                        thumbnail=info.get("thumbnail"),
                        aspectRatio=info.get("aspectRatio", "9:16"),
                        duration=info.get("duration", 0),
                        createdAt=info.get("createdAt", datetime.now().isoformat()),
                        updatedAt=info.get("updatedAt", datetime.now().isoformat()),
                        status=info.get("status", "draft"),
                    ))
        except Exception as e:
            logger.error(f"Failed to list projects for workspace {workspace_id}: {e}")

    # Sort by updated time
    projects.sort(key=lambda p: p.updatedAt, reverse=True)

    return ProjectListResponse(projects=projects)


@router.post("/workspaces/{workspace_id}/projects", response_model=WorkspaceProjectResponse)
async def create_workspace_project(
    workspace_id: str,
    request: ProjectCreate,
    current_user: dict = Depends(get_current_user),
):
    """Create a new project in a workspace."""
    if current_user["role"] == "admin":
        raise HTTPException(status_code=400, detail="관리자는 워크스페이스를 사용하지 않습니다")

    user_id = current_user["id"]
    project_id = datetime.now().strftime("%y%m%d%H%M%S") + "-" + str(uuid.uuid4())[:4]
    now = datetime.now().isoformat()

    project_info = {
        "id": project_id,
        "workspaceId": workspace_id,
        "name": request.name,
        "aspectRatio": request.aspectRatio,
        "resolution": request.resolution,
        "duration": 0,
        "createdAt": now,
        "updatedAt": now,
        "status": "draft",
    }

    if settings.use_s3_storage:
        try:
            prefix = f"users/{user_id}/workspaces/{workspace_id}/projects/{project_id}/"

            # Create project info file
            await s3_storage.upload_json(project_info, f"{prefix}.project_info.json")

            # Create asset folders
            for folder in ["assets/images", "assets/audio", "assets/video", "final"]:
                await s3_storage.upload_json(
                    {"projectId": project_id, "createdAt": now},
                    f"{prefix}{folder}/.folder_info.json"
                )

            logger.info(f"Created project {project_id} in workspace {workspace_id}")
        except Exception as e:
            logger.error(f"Failed to create project: {e}")
            raise HTTPException(status_code=500, detail="프로젝트 생성 실패")

    return WorkspaceProjectResponse(
        id=project_id,
        workspaceId=workspace_id,
        name=request.name,
        aspectRatio=request.aspectRatio,
        duration=0,
        createdAt=now,
        updatedAt=now,
        status="draft",
    )


@router.delete("/workspaces/{workspace_id}/projects/{project_id}")
async def delete_workspace_project(
    workspace_id: str,
    project_id: str,
    current_user: dict = Depends(get_current_user),
):
    """Delete a project from a workspace."""
    if current_user["role"] == "admin":
        raise HTTPException(status_code=400, detail="관리자는 워크스페이스를 사용하지 않습니다")

    user_id = current_user["id"]

    if settings.use_s3_storage:
        try:
            prefix = f"users/{user_id}/workspaces/{workspace_id}/projects/{project_id}/"

            # List and delete all files
            files = await s3_storage.list_files(prefix)
            for f in files:
                await s3_storage.delete_file(f["key"])

            logger.info(f"Deleted project {project_id} from workspace {workspace_id}")
        except Exception as e:
            logger.error(f"Failed to delete project: {e}")
            raise HTTPException(status_code=500, detail="프로젝트 삭제 실패")

    return {"status": "deleted", "projectId": project_id}
