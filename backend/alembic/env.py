from __future__ import annotations

import os
import sys
from logging.config import fileConfig
from pathlib import Path

from alembic import context
from sqlalchemy import engine_from_config, pool

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))  # /app/backend
from app.auth import Base

config = context.config
if config.config_file_name and config.file_config.has_section("formatters"):
    fileConfig(config.config_file_name)


def _db_url() -> str:
    url = os.environ.get("DATABASE_URL") or config.get_main_option("sqlalchemy.url") or ""
    if url.startswith("postgres://"):
        url = "postgresql://" + url[len("postgres://"):]
    if url.startswith("postgresql://"):
        url = "postgresql+psycopg://" + url[len("postgresql://"):]
    return url


# "%" must be doubled or configparser chokes on passwords containing it
config.set_main_option("sqlalchemy.url", _db_url().replace("%", "%%"))
target_metadata = Base.metadata
# ... rest of the file unchanged