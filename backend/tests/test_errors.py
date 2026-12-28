from fastapi import FastAPI
from fastapi.testclient import TestClient
from pydantic import BaseModel
from sqlalchemy import text

from app.errors import AppError, register_handlers
from app.main import app as main_app


class Body(BaseModel):
    qty: int


def make_test_app() -> TestClient:
    app = FastAPI()
    register_handlers(app)

    @app.get("/boom")
    def boom() -> None:
        raise AppError(409, "HAWB_DUPLICATE", "HAWB 5000000001 already exists", "hawb_no")

    @app.post("/echo")
    def echo(body: Body) -> Body:
        return body

    return TestClient(app)


def test_app_error_returns_documented_json():
    r = make_test_app().get("/boom")
    assert r.status_code == 409
    assert r.json() == {
        "error": {
            "code": "HAWB_DUPLICATE",
            "message": "HAWB 5000000001 already exists",
            "field": "hawb_no",
        }
    }


def test_bad_body_is_validation_error_with_first_field():
    r = make_test_app().post("/echo", json={"qty": "not-a-number"})
    assert r.status_code == 422
    error = r.json()["error"]
    assert error["code"] == "VALIDATION_ERROR"
    assert error["field"] == "qty"


def test_main_app_has_handlers_registered():
    assert AppError in main_app.exception_handlers


def test_tests_run_on_test_database_only(db):
    assert db.execute(text("select current_database()")).scalar() == "cargo360_test"
