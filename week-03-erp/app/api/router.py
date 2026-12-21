from fastapi import APIRouter

from app.api.routes import analytics, attendance, auth, health, users

API_V1_PREFIX = "/api/v1"

api_router = APIRouter()
api_router.include_router(health.router)
api_router.include_router(auth.router, prefix=API_V1_PREFIX)
api_router.include_router(users.router, prefix=API_V1_PREFIX)
api_router.include_router(attendance.router, prefix=API_V1_PREFIX)
api_router.include_router(attendance.staff_router, prefix=API_V1_PREFIX)
api_router.include_router(analytics.router, prefix=API_V1_PREFIX)
