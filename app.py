"""Single FastAPI entrypoint for the BRIDGE demo.

From the repository root:
    python -m uvicorn app:app --host 127.0.0.1 --port 8000

This mounts the readiness, verified-opportunity and interview routers together so
the frontend can talk to one origin. Each router keeps its own standalone app
under ``routes/`` for module work.

Validation errors are answered with a generic message: FastAPI's default payload
echoes invalid input values, which would put pasted opportunity text or an
interview transcript into an error response.
"""

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from routes.analyze_readiness import router as readiness_router
from routes.interview import router as interview_router


app = FastAPI(title="BRIDGE Demo API", debug=False)
app.include_router(readiness_router)
app.include_router(interview_router)


@app.exception_handler(RequestValidationError)
async def invalid_request(
    _request: Request,
    _error: RequestValidationError,
) -> JSONResponse:
    return JSONResponse(
        status_code=422,
        content={"detail": "Invalid request. Check the supplied fields."},
    )
