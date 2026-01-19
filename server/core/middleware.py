"""API Middleware for logging and monitoring."""

import time
import uuid
from typing import Callable
from datetime import datetime, timezone

from fastapi import Request, Response
from starlette.middleware.base import BaseHTTPMiddleware

from core.logging import logger


class APILoggingMiddleware(BaseHTTPMiddleware):
    """Middleware to log all API requests and responses."""

    async def dispatch(self, request: Request, call_next: Callable) -> Response:
        # Generate request ID
        request_id = str(uuid.uuid4())[:8]

        # Skip logging for static files and health checks
        skip_paths = ["/files/", "/api/images/", "/api/output/", "/api/static/", "/health"]
        if any(request.url.path.startswith(p) for p in skip_paths):
            return await call_next(request)

        # Start time
        start_time = time.time()
        timestamp = datetime.now(timezone.utc).isoformat()

        # Log request
        client_ip = request.client.host if request.client else "unknown"
        logger.info(
            f"[{request_id}] → {request.method} {request.url.path} "
            f"| client={client_ip}"
        )

        # Process request
        try:
            response = await call_next(request)

            # Calculate duration
            duration_ms = (time.time() - start_time) * 1000

            # Determine log level based on status code
            status_code = response.status_code
            if status_code >= 500:
                log_fn = logger.error
            elif status_code >= 400:
                log_fn = logger.warning
            else:
                log_fn = logger.info

            # Log response
            log_fn(
                f"[{request_id}] ← {status_code} "
                f"| duration={duration_ms:.1f}ms"
            )

            # Add custom headers
            response.headers["X-Request-ID"] = request_id
            response.headers["X-Response-Time"] = f"{duration_ms:.1f}ms"

            return response

        except Exception as e:
            duration_ms = (time.time() - start_time) * 1000
            logger.error(
                f"[{request_id}] ✗ ERROR {request.method} {request.url.path} "
                f"| duration={duration_ms:.1f}ms | error={str(e)}"
            )
            raise


class RequestContextMiddleware(BaseHTTPMiddleware):
    """Middleware to add request context for tracking."""

    async def dispatch(self, request: Request, call_next: Callable) -> Response:
        # Store start time in request state for other components
        request.state.start_time = time.time()
        request.state.request_id = str(uuid.uuid4())[:8]

        response = await call_next(request)
        return response
