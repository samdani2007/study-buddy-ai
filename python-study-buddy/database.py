"""SQLite persistence layer for Study Buddy AI (Python Edition)."""

from __future__ import annotations

import json
import os
import sqlite3
import time
import uuid
from contextlib import contextmanager
from typing import Any, Iterator

DB_PATH = os.environ.get("STUDY_BUDDY_DB", "study_buddy.db")


@contextmanager
def get_conn() -> Iterator[sqlite3.Connection]:
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    try:
        yield conn
        conn.commit()
    finally:
        conn.close()


def make_id(prefix: str) -> str:
    return f"{prefix}_{int(time.time() * 1000)}_{uuid.uuid4().hex[:8]}"


def init_db() -> None:
    with get_conn() as conn:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS chats (
                id TEXT PRIMARY KEY,
                title TEXT NOT NULL,
                last_message_preview TEXT NOT NULL DEFAULT '',
                material_id TEXT NOT NULL DEFAULT '',
                created_at_ms INTEGER NOT NULL,
                updated_at_ms INTEGER NOT NULL
            );

            CREATE TABLE IF NOT EXISTS messages (
                id TEXT PRIMARY KEY,
                chat_id TEXT NOT NULL,
                role TEXT NOT NULL CHECK(role IN ('user', 'assistant')),
                content TEXT NOT NULL,
                attachment_name TEXT NOT NULL DEFAULT '',
                created_at_ms INTEGER NOT NULL,
                FOREIGN KEY (chat_id) REFERENCES chats(id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS materials (
                id TEXT PRIMARY KEY,
                title TEXT NOT NULL,
                file_name TEXT NOT NULL,
                mime_type TEXT NOT NULL,
                summary TEXT NOT NULL DEFAULT '',
                key_points_json TEXT NOT NULL DEFAULT '[]',
                extracted_text TEXT NOT NULL DEFAULT '',
                notes TEXT NOT NULL DEFAULT '',
                created_at_ms INTEGER NOT NULL,
                updated_at_ms INTEGER NOT NULL
            );

            CREATE TABLE IF NOT EXISTS study_sessions (
                id TEXT PRIMARY KEY,
                activity_type TEXT NOT NULL,
                label TEXT NOT NULL,
                duration_minutes INTEGER NOT NULL,
                created_at_ms INTEGER NOT NULL
            );
            """
        )


def list_chats() -> list[dict[str, Any]]:
    with get_conn() as conn:
        rows = conn.execute(
            "SELECT * FROM chats ORDER BY updated_at_ms DESC LIMIT 50"
        ).fetchall()
        return [dict(r) for r in rows]


def create_chat(title: str, material_id: str = "") -> dict[str, Any]:
    now = int(time.time() * 1000)
    chat_id = make_id("chat")
    clean_title = (title.strip() or "New Study Chat")[:140]
    with get_conn() as conn:
        conn.execute(
            """
            INSERT INTO chats (id, title, last_message_preview, material_id, created_at_ms, updated_at_ms)
            VALUES (?, ?, '', ?, ?, ?)
            """,
            (chat_id, clean_title, material_id, now, now),
        )
    return {
        "id": chat_id,
        "title": clean_title,
        "last_message_preview": "",
        "material_id": material_id,
        "created_at_ms": now,
        "updated_at_ms": now,
    }


def delete_chat(chat_id: str) -> None:
    with get_conn() as conn:
        conn.execute("DELETE FROM messages WHERE chat_id = ?", (chat_id,))
        conn.execute("DELETE FROM chats WHERE id = ?", (chat_id,))


def list_messages(chat_id: str) -> list[dict[str, Any]]:
    with get_conn() as conn:
        rows = conn.execute(
            "SELECT * FROM messages WHERE chat_id = ? ORDER BY created_at_ms ASC LIMIT 100",
            (chat_id,),
        ).fetchall()
        return [dict(r) for r in rows]


def save_message(
    chat_id: str, role: str, content: str, attachment_name: str = ""
) -> dict[str, Any]:
    now = int(time.time() * 1000)
    msg_id = make_id("msg")
    preview = content.replace("#", "").replace("*", "").strip()[:140]
    with get_conn() as conn:
        conn.execute(
            """
            INSERT INTO messages (id, chat_id, role, content, attachment_name, created_at_ms)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (msg_id, chat_id, role, content[:40000], attachment_name[:200], now),
        )
        conn.execute(
            "UPDATE chats SET last_message_preview = ?, updated_at_ms = ? WHERE id = ?",
            (preview, now, chat_id),
        )
    return {
        "id": msg_id,
        "chat_id": chat_id,
        "role": role,
        "content": content,
        "attachment_name": attachment_name,
        "created_at_ms": now,
    }


def list_materials() -> list[dict[str, Any]]:
    with get_conn() as conn:
        rows = conn.execute(
            "SELECT * FROM materials ORDER BY updated_at_ms DESC LIMIT 50"
        ).fetchall()
        result: list[dict[str, Any]] = []
        for r in rows:
            item = dict(r)
            item["keyPoints"] = json.loads(item.pop("key_points_json", "[]"))
            result.append(item)
        return result


def save_material(
    title: str,
    file_name: str,
    mime_type: str,
    summary: str,
    key_points: list[str],
    extracted_text: str,
) -> dict[str, Any]:
    now = int(time.time() * 1000)
    mat_id = make_id("mat")
    with get_conn() as conn:
        conn.execute(
            """
            INSERT INTO materials
            (id, title, file_name, mime_type, summary, key_points_json, extracted_text, notes, created_at_ms, updated_at_ms)
            VALUES (?, ?, ?, ?, ?, ?, ?, '', ?, ?)
            """,
            (
                mat_id,
                title[:200],
                file_name[:255],
                mime_type[:100],
                summary[:10000],
                json.dumps(key_points[:12]),
                extracted_text[:40000],
                now,
                now,
            ),
        )
    return {
        "id": mat_id,
        "title": title[:200],
        "file_name": file_name[:255],
        "mime_type": mime_type[:100],
        "summary": summary[:10000],
        "keyPoints": key_points[:12],
        "extracted_text": extracted_text[:40000],
        "notes": "",
        "created_at_ms": now,
        "updated_at_ms": now,
    }


def delete_material(material_id: str) -> None:
    with get_conn() as conn:
        conn.execute("DELETE FROM materials WHERE id = ?", (material_id,))


def log_study_session(
    activity_type: str, label: str, duration_minutes: int
) -> dict[str, Any]:
    now = int(time.time() * 1000)
    session_id = make_id("sess")
    mins = max(1, min(int(duration_minutes), 600))
    with get_conn() as conn:
        conn.execute(
            """
            INSERT INTO study_sessions (id, activity_type, label, duration_minutes, created_at_ms)
            VALUES (?, ?, ?, ?, ?)
            """,
            (session_id, activity_type[:40], label[:200], mins, now),
        )
    return {
        "id": session_id,
        "activity_type": activity_type[:40],
        "label": label[:200],
        "duration_minutes": mins,
        "created_at_ms": now,
    }


def list_study_sessions() -> list[dict[str, Any]]:
    with get_conn() as conn:
        rows = conn.execute(
            "SELECT * FROM study_sessions ORDER BY created_at_ms DESC LIMIT 100"
        ).fetchall()
        return [dict(r) for r in rows]
