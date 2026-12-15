import logging
from collections.abc import Sequence
from typing import Any

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from pydantic import ValidationError
from slowapi.errors import RateLimitExceeded
from starlette.exceptions import HTTPException

logger = logging.getLogger("petuvai")


class AppError(Exception):
    def __init__(self, code: str, message: str, status: int = 400) -> None:
        super().__init__(message)
        self.code = code
        self.message = message
        self.status = status


class NotFoundError(AppError):
    def __init__(self, message: str = "Не е намерено.") -> None:
        super().__init__("not_found", message, 404)


class ForbiddenError(AppError):
    def __init__(self, message: str = "Нямате права за това действие.") -> None:
        super().__init__("forbidden", message, 403)


class UnauthorizedError(AppError):
    def __init__(self, message: str = "Трябва да влезете в профила си.") -> None:
        super().__init__("unauthorized", message, 401)


class ConflictError(AppError):
    def __init__(self, message: str, code: str = "conflict") -> None:
        super().__init__(code, message, 409)


def error_response(code: str, message: str, status: int) -> JSONResponse:
    return JSONResponse({"error": {"code": code, "message": message}}, status_code=status)


def _validation_message(errors: Sequence[Any]) -> str:
    fields: list[str] = []
    for error in errors:
        location = ".".join(str(part) for part in error.get("loc", ())[1:])
        message = str(error.get("msg", ""))
        # Нашите валидатори връщат български текст след префикса "Value error, ".
        if message.startswith("Value error, "):
            fields.append(message.removeprefix("Value error, "))
        else:
            fields.append(f"невалидна стойност в „{location or 'заявката'}“")
    return "Проверете данните: " + "; ".join(dict.fromkeys(fields)) + "."


async def handle_exception(request: Request, exc: Exception) -> JSONResponse:
    if isinstance(exc, AppError):
        return error_response(exc.code, exc.message, exc.status)
    if isinstance(exc, ValidationError):
        # Модел, сглобен от query параметри в рутер.
        errors = [{**e, "loc": ("query", *e["loc"])} for e in exc.errors()]
        return error_response("validation_error", _validation_message(errors), 422)
    if isinstance(exc, RequestValidationError):
        return error_response("validation_error", _validation_message(exc.errors()), 422)
    if isinstance(exc, RateLimitExceeded):
        return error_response("rate_limited", "Твърде много заявки. Опитайте след малко.", 429)
    if isinstance(exc, HTTPException):
        messages = {404: "Не е намерено.", 405: "Методът не е позволен."}
        return error_response(
            "http_error", messages.get(exc.status_code, "Грешка в заявката."), exc.status_code
        )
    logger.exception("unhandled_error path=%s", request.url.path)
    return error_response("internal_error", "Възникна грешка. Опитайте отново.", 500)


def register_error_handlers(app: FastAPI) -> None:
    for exc_class in (
        AppError,
        RequestValidationError,
        ValidationError,
        HTTPException,
        RateLimitExceeded,
        Exception,
    ):
        app.add_exception_handler(exc_class, handle_exception)
