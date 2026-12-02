"""Render-style environment and static asset compatibility checks."""

from app.config import Settings


def test_settings_load_render_environment_without_dotenv(monkeypatch):
    monkeypatch.setenv(
        "DATABASE_URI",
        "postgresql://nestlink:placeholder@db.example.test/nestlink",
    )
    monkeypatch.setenv("SECRET_KEY", "test-only-secret")
    monkeypatch.setenv("ENV", "production")
    monkeypatch.setenv("PORT", "10000")

    settings = Settings(_env_file=None)

    assert settings.database_uri.startswith("postgresql://")
    assert settings.env == "production"
    assert settings.app_port == 10000


def test_render_postgres_connection_strings_are_supported():
    from app.database import sqlalchemy_uri

    assert sqlalchemy_uri("postgres://user:pass@db.example.test/app") == (
        "postgresql+psycopg2://user:pass@db.example.test/app"
    )
    assert sqlalchemy_uri("postgresql://user:pass@db.example.test/app") == (
        "postgresql+psycopg2://user:pass@db.example.test/app"
    )


def test_static_assets_are_served_from_fastapi(client):
    for path in (
        "/static/css/app.css?v=render-test",
        "/static/js/app.js?v=render-test",
        "/static/img/favicon.ico",
    ):
        response = client.get(path)
        assert response.status_code == 200


def test_frontend_api_requests_use_same_origin_paths():
    from pathlib import Path

    script_path = Path(__file__).resolve().parents[1] / "app/static/js/app.js"
    script = script_path.read_text(encoding="utf-8")

    assert "fetch(path" in script
    assert "http://localhost" not in script
    assert "http://127.0.0.1" not in script
