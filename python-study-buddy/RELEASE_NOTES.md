# Study Buddy AI v1.0.0 — Release Notes

## Quick Start for Everyone

1. Download and unzip `study-buddy-ai-python-v1.0.0-release.zip` from the Releases page.
2. Create a virtual environment and install requirements:
   ```bash
   python3 -m venv .venv
   source .venv/bin/activate   # Windows: .venv\Scripts\activate
   pip install -r requirements.txt
   ```
3. Copy `.env.example` to `.env` and add your `GEMINI_API_KEY`.
4. Start the app:
   ```bash
   uvicorn app:app --https://study-buddy-ai-9647.ai.studio--reload
   ```
5. Open `https://study-buddy-ai-9647.ai.studio` in your browser.
