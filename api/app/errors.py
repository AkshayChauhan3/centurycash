"""Every refusal carries a code. The web app shows it in the chosen language."""

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse


class ApiError(Exception):
    def __init__(self, status: int, code: str, **details):
        super().__init__(code)
        self.status = status
        self.code = code
        self.details = details


def not_found() -> ApiError:
    return ApiError(404, "NOT_FOUND")


def install(app: FastAPI) -> None:
    @app.exception_handler(ApiError)
    def api_error(_: Request, error: ApiError):
        return JSONResponse({"code": error.code, **error.details}, error.status)

    @app.exception_handler(RequestValidationError)
    def invalid(_: Request, error: RequestValidationError):
        field = str(error.errors()[0]["loc"][-1])
        return JSONResponse({"code": "INVALID_INPUT", "field": field}, 422)
