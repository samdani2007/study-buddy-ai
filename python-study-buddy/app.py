"""Study Buddy AI — FastAPI + Google GenAI Python Backend."""

from __future__ import annotations

import base64
import json
import os
from pathlib import Path
from typing import Any, Literal

from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import HTMLResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from google import genai
from google.genai import types
from pydantic import BaseModel, Field

import database as db

load_dotenv()

BASE_DIR = Path(__file__).resolve().parent
FAST_MODEL = "gemini-3.5-flash-lite"
SMART_MODEL = "gemini-4-hydrogen"

app = FastAPI(title="Study Buddy AI", version="2.0.0")
app.mount("/static", StaticFiles(directory=str(BASE_DIR / "static")), name="static")

_ai_client: genai.Client | None = None


def get_ai_client() -> genai.Client:
    global _ai_client
    api_key = os.environ.get("GEMINI_API_KEY", "").strip()
    if not api_key:
        raise HTTPException(
            status_code=500,
            detail="GEMINI_API_KEY is not set. Add it to your .env file.",
        )
    if _ai_client is None:
        _ai_client = genai.Client(api_key=api_key)
    return _ai_client


def build_system_instruction(
    explanation_style: str, material_context: dict[str, Any] | None = None
) -> str:
    if explanation_style == "detailed":
        style_guide = (
            "Provide thorough, structured academic explanations with definitions, "
            "examples, and key edge cases."
        )
    elif explanation_style == "step-by-step":
        style_guide = (
            "Break every explanation into clear numbered steps so the student can "
            "follow the logic one step at a time."
        )
    else:
        style_guide = (
            "Explain concepts in simple, friendly everyday English using clear "
            "analogies and concise paragraphs."
        )

    instruction = (
        "You are Study Buddy AI, a calm, encouraging personal study assistant.\n"
        f"{style_guide}\n"
        "Use clean Markdown headings, bullet lists, and bold key terms. "
        "Keep answers focused and directly useful for learning and exam revision."
    )

    if material_context and (
        material_context.get("extracted_text") or material_context.get("summary")
    ):
        excerpt = (
            material_context.get("extracted_text")
            or material_context.get("summary")
            or ""
        )[:22000]
        instruction += (
            f"\n\nActive Study Material:\n"
            f"Title: {material_context.get('title', 'Study Notes')}\n"
            f"Excerpt:\n{excerpt}"
        )
    return instruction


@app.on_event("startup")
def startup_event() -> None:
    db.init_db()


# ---------- Request Models ----------


class ChatMessageIn(BaseModel):
    role: Literal["user", "assistant"]
    content: str


class AttachmentIn(BaseModel):
    fileName: str
    mimeType: str
    base64Data: str


class StreamChatRequest(BaseModel):
    chatId: str | None = None
    messages: list[ChatMessageIn] = Field(min_length=1)
    explanationStyle: Literal["simple", "detailed", "step-by-step"] = "simple"
    speedMode: Literal["fast", "balanced"] = "fast"
    materialContext: dict[str, Any] | None = None
    attachment: AttachmentIn | None = None


class AnalyzeMaterialRequest(BaseModel):
    fileName: str
    mimeType: str = "text/plain"
    base64Data: str | None = None
    textContent: str | None = None


class QuizRequest(BaseModel):
    topic: str = ""
    materialTitle: str = ""
    materialContent: str = ""
    questionCount: int = Field(default=5, ge=3, le=12)
    difficulty: Literal["easy", "medium", "hard"] = "medium"


class FlashcardsRequest(BaseModel):
    topic: str = ""
    materialTitle: str = ""
    materialContent: str = ""
    cardCount: int = Field(default=8, ge=4, le=20)


class StudySessionIn(BaseModel):
    activityType: str = "timer"
    label: str = "Focus Session"
    durationMinutes: int = Field(default=25, ge=1, le=600)


# ---------- Routes ----------


@app.get("/", response_class=HTMLResponse)
async def serve_index(_request: Request) -> HTMLResponse:
    html = (BASE_DIR / "templates" / "index.html").read_text(encoding="utf-8")
    return HTMLResponse(content=html)


@app.get("/api/health")
def health() -> dict[str, Any]:
    return {"ok": True, "runtime": "python-fastapi"}


@app.get("/api/chats")
def api_list_chats() -> list[dict[str, Any]]:
    return db.list_chats()


@app.get("/api/chats/{chat_id}/messages")
def api_list_messages(chat_id: str) -> list[dict[str, Any]]:
    return db.list_messages(chat_id)


@app.delete("/api/chats/{chat_id}")
def api_delete_chat(chat_id: str) -> dict[str, bool]:
    db.delete_chat(chat_id)
    return {"deleted": True}


@app.get("/api/materials")
def api_list_materials() -> list[dict[str, Any]]:
    return db.list_materials()


@app.delete("/api/materials/{material_id}")
def api_delete_material(material_id: str) -> dict[str, bool]:
    db.delete_material(material_id)
    return {"deleted": True}


@app.get("/api/sessions")
def api_list_sessions() -> list[dict[str, Any]]:
    return db.list_study_sessions()


@app.post("/api/sessions")
def api_create_session(payload: StudySessionIn) -> dict[str, Any]:
    return db.log_study_session(
        payload.activityType, payload.label, payload.durationMinutes
    )


@app.post("/api/chat/stream")
def api_chat_stream(payload: StreamChatRequest) -> StreamingResponse:
    client = get_ai_client()
    has_attachment = bool(payload.attachment and payload.attachment.base64Data)
    use_smart = payload.speedMode == "balanced" or has_attachment
    model = SMART_MODEL if use_smart else FAST_MODEL
    thinking_level = "LOW" if use_smart else "MINIMAL"

    chat_id = payload.chatId
    last_user_msg = payload.messages[-1].content
    if not chat_id:
        created = db.create_chat(last_user_msg[:48])
        chat_id = created["id"]
    db.save_message(
        chat_id,
        "user",
        last_user_msg,
        payload.attachment.fileName if payload.attachment else "",
    )

    contents: list[types.Content] = []
    recent = payload.messages[-16:]
    for idx, msg in enumerate(recent):
        parts: list[types.Part] = []
        is_last = idx == len(recent) - 1
        if is_last and msg.role == "user" and payload.attachment:
            raw_bytes = base64.b64decode(payload.attachment.base64Data)
            parts.append(
                types.Part.from_bytes(
                    data=raw_bytes, mime_type=payload.attachment.mimeType
                )
            )
        parts.append(types.Part.from_text(text=msg.content))
        contents.append(
            types.Content(
                role="model" if msg.role == "assistant" else "user",
                parts=parts,
            )
        )

    config = types.GenerateContentConfig(
        system_instruction=build_system_instruction(
            payload.explanationStyle, payload.materialContext
        ),
        thinking_config=types.ThinkingConfig(thinking_level=thinking_level),
    )

    def event_stream():
        accumulated: list[str] = []
        yield f"data: {json.dumps({'chatId': chat_id})}\n\n"
        try:
            stream = client.models.generate_content_stream(
                model=model, contents=contents, config=config
            )
            for chunk in stream:
                if chunk.text:
                    accumulated.append(chunk.text)
                    yield f"data: {json.dumps({'text': chunk.text})}\n\n"
            final_text = "".join(accumulated).strip() or "Done."
            db.save_message(chat_id, "assistant", final_text)
            yield f"data: {json.dumps({'done': True, 'chatId': chat_id})}\n\n"
        except Exception as exc:  # noqa: BLE001
            yield f"data: {json.dumps({'error': str(exc)})}\n\n"

    return StreamingResponse(
        event_stream(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


@app.post("/api/materials/analyze")
def api_analyze_material(payload: AnalyzeMaterialRequest) -> dict[str, Any]:
    if not payload.base64Data and not payload.textContent:
        raise HTTPException(
            status_code=400, detail="Provide a PDF/image file or text content."
        )

    client = get_ai_client()
    parts: list[types.Part] = []
    if payload.base64Data:
        raw_bytes = base64.b64decode(payload.base64Data)
        parts.append(types.Part.from_bytes(data=raw_bytes, mime_type=payload.mimeType))

    prompt = (
        f'Analyze "{payload.fileName}" and return JSON with keys: '
        '"title" (string), "summary" (2-4 concise paragraphs), '
        '"keyPoints" (array of 5-8 strings), and "extractedText" (structured study notes).'
    )
    if payload.textContent:
        prompt += f"\n\nDocument text:\n{payload.textContent[:28000]}"
    parts.append(types.Part.from_text(text=prompt))

    use_smart = bool(payload.base64Data)
    response = client.models.generate_content(
        model=SMART_MODEL if use_smart else FAST_MODEL,
        contents=types.Content(role="user", parts=parts),
        config=types.GenerateContentConfig(
            response_mime_type="application/json",
            thinking_config=types.ThinkingConfig(
                thinking_level="LOW" if use_smart else "MINIMAL"
            ),
        ),
    )

    parsed = json.loads((response.text or "{}").strip())
    saved = db.save_material(
        title=str(parsed.get("title") or payload.fileName),
        file_name=payload.fileName,
        mime_type=payload.mimeType,
        summary=str(parsed.get("summary") or ""),
        key_points=[str(p) for p in parsed.get("keyPoints", [])],
        extracted_text=str(
            parsed.get("extractedText") or parsed.get("summary") or ""
        ),
    )
    db.log_study_session("summary", f"Summarized {saved['title']}", 5)
    return saved


@app.post("/api/tools/quiz")
def api_generate_quiz(payload: QuizRequest) -> dict[str, Any]:
    if not payload.topic.strip() and not payload.materialContent.strip():
        raise HTTPException(
            status_code=400, detail="Enter a study topic or select study material."
        )

    client = get_ai_client()
    source = (
        f"Study Material ({payload.materialTitle}):\n{payload.materialContent[:22000]}"
        if payload.materialContent.strip()
        else f"Study Topic: {payload.topic}"
    )
    prompt = (
        f"Create a {payload.difficulty} multiple-choice quiz with exactly "
        f"{payload.questionCount} questions.\n{source}\n"
        'Return JSON: {"title": string, "questions": [{"question": string, '
        '"options": [4 strings], "correctIndex": 0-3, "explanation": string}]}.'
    )

    response = client.models.generate_content(
        model=FAST_MODEL,
        contents=prompt,
        config=types.GenerateContentConfig(
            response_mime_type="application/json",
            thinking_config=types.ThinkingConfig(thinking_level="MINIMAL"),
        ),
    )
    return json.loads((response.text or "{}").strip())


@app.post("/api/tools/flashcards")
def api_generate_flashcards(payload: FlashcardsRequest) -> dict[str, Any]:
    if not payload.topic.strip() and not payload.materialContent.strip():
        raise HTTPException(
            status_code=400, detail="Enter a study topic or select study material."
        )

    client = get_ai_client()
    source = (
        f"Study Material ({payload.materialTitle}):\n{payload.materialContent[:22000]}"
        if payload.materialContent.strip()
        else f"Study Topic: {payload.topic}"
    )
    prompt = (
        f"Generate {payload.cardCount} concise Q&A study flashcards.\n{source}\n"
        'Return JSON: {"title": string, "cards": [{"front": string, "back": string}]}.'
    )

    response = client.models.generate_content(
        model=FAST_MODEL,
        contents=prompt,
        config=types.GenerateContentConfig(
            response_mime_type="application/json",
            thinking_config=types.ThinkingConfig(thinking_level="MINIMAL"),
        ),
    )
    return json.loads((response.text or "{}").strip())


if __name__ == "__main__":
    import uvicorn

    port = int(os.environ.get("PORT", "8000"))
    uvicorn.run("app:app", host="0.0.0.0", port=port, reload=True)
