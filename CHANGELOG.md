# Changelog

All notable changes to **Study Buddy AI** are documented in this file.

## [1.0.0] - 2026-12-13

### Added
- **Studio Glass 2.0 UI** with Light & Dark themes, Command Palette (`Ctrl+K`), and zero-jank streaming chat.
- **Multi-Turn Gemini Chat** with Fast (`gemini-3.5-flash-lite`) & Smart (`gemini-4-hydrogen`) modes, plus mutually exclusive **Google Search** and **Google Maps** grounding with clickable source citations.
- **Document & File Analyzer** supporting `.pdf`, `.docx`, `.xlsx`, `.pptx`, `.txt`, `.md`, and images.
- **Live AI Studio**:
  - Real-time Voice Tutor (`gemini-4-live` via WebSocket 16kHz/24kHz PCM streaming)
  - Live Lecture Translator (`gemini-4-live-translate`)
  - Audio File & Live Microphone Transcription (`gemini-3.5-transcribe` & `gemini-3.5-transcribe-live`)
  - Semantic Concept Search (`gemini-embedding-2`)
  - Calibrated Rubric Grader & Subject Router (`gemini-decision-1`)
- **Study Spots Explorer** powered by Google Maps Platform (`@vis.gl/react-google-maps`, Places API New, Advanced Markers) + Gemini Maps Grounding Advisor.
- **3D Study Lab** powered by Three.js with interactive PBR Solar System Orrery and Carbon-12 Atomic models.
- **Cloud SQL PostgreSQL (Drizzle ORM)** + **Firebase Auth & Firestore** persistence and **Google Chat** sharing.
- **Python FastAPI Edition** (`/python-study-buddy/`) with one-click ZIP export and automated GitHub Releases workflow.
