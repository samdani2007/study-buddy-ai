# Study Buddy AI (Python + FastAPI)

A fast, minimal, Apple-inspired **AI Study Assistant** built with **Python**, **FastAPI**, **SQLite**, and the official **`google-genai`** SDK.

## Features

- **Streaming AI Study Chat** — Instant low-latency **Fast** mode (`gemini-3.5-flash-lite`) and deeper **Smart** mode (`gemini-4-hydrogen`).
- **PDF & Image Analysis** — Upload PDFs, notes, or images to generate structured summaries, key exam takeaways, and searchable notes.
- **AI Quiz Generator** — Create multiple-choice practice quizzes with instant grading and explanations.
- **AI Flashcards** — Generate interactive Q&A active-recall decks.
- **Focus Timer & SQLite Persistence** — Chat history, materials, and study sessions are stored automatically in a local SQLite database.

## Quick Start

### 1. Clone & set up a virtual environment

```bash
python -m venv .venv
# Windows
.venv\Scripts\activate
# macOS / Linux
source .venv/bin/activate

pip install -r requirements.txt
```

### 2. Configure your Gemini API key

```bash
cp .env.example .env
# Edit .env and add your GEMINI_API_KEY
```

### 3. Run the app

```bash
uvicorn app:app --reload --port 8000
```

Open **http://localhost:8000** in your browser.

## Push to Your GitHub Repository

Inside this folder, run:

```bash
git init
git add .
git commit -m "Initial commit: Study Buddy AI (Python FastAPI)"
git branch -M main
git remote add origin https://github.com/<YOUR_USERNAME>/<YOUR_REPO_NAME>.git
git push -u origin main
```

## Project Structure

```text
python-study-buddy/
├── app.py                     # FastAPI server & Gemini AI endpoints
├── database.py                # SQLite persistence layer
├── requirements.txt           # Python dependencies
├── .env.example               # Environment variables template
├── .gitignore                 # Git ignore rules
├── LICENSE                    # MIT License
├── .github/workflows/ci.yml   # GitHub Actions CI workflow
├── templates/index.html       # Minimal Studio Glass web UI
└── static/
    ├── styles.css             # Light & Dark mode styles
    └── app.js                 # Streaming chat, quiz, flashcards & timer client
```
