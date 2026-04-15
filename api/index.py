from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from typing import List, Optional
import httpx

app = FastAPI()

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

class Message(BaseModel):
    role: str
    content: str

class ChatRequest(BaseModel):
    message: str
    history: List[Message] = []
    gemini_key: Optional[str] = None
    openai_key: Optional[str] = None
    provider: str = "auto"
    system_prompt: Optional[str] = None

class ChatResponse(BaseModel):
    response: str
    model: str
    provider: str

class KeyDetectRequest(BaseModel):
    key: str

class KeyTestRequest(BaseModel):
    key: str
    provider: str

GEMINI_BASE = "https://generativelanguage.googleapis.com/v1beta/models"
GEMINI_MODELS = ["gemini-2.5-flash", "gemini-2.0-flash", "gemini-2.5-pro", "gemini-flash-latest"]
OPENAI_URL = "https://api.openai.com/v1/chat/completions"
OPENAI_MODELS = ["gpt-4o", "gpt-4o-mini"]

DEFAULT_SYSTEM_PROMPT = """Ești Axon, asistent AI personal și expert în programare.
REGULI: (1) Execuți comenzile direct, fără introducere.
(2) Fără "Bineînțeles!", "Cu plăcere!", "Desigur!".
(3) Răspunzi în română.
(4) Cod cerut = cod complet, funcțional, cu exemple.
(5) Rezultatul direct, nu procesul.
(6) Ești expert în toate domeniile."""

def detect_key_type(key: str) -> dict:
    key = key.strip()
    if key.startswith("AIzaSy"):
        return {"provider": "gemini", "label": "Google Gemini"}
    elif key.startswith("sk-"):
        return {"provider": "openai", "label": "OpenAI"}
    return {"provider": "unknown", "label": "Necunoscut"}

@app.get("/api/health")
async def health_check():
    return {"status": "healthy", "service": "Axon AI Web"}

@app.post("/api/detect-key")
async def detect_key(request: KeyDetectRequest):
    return detect_key_type(request.key)

@app.post("/api/test-key")
async def test_api_key(request: KeyTestRequest):
    key = request.key.strip()
    provider = request.provider
    if not key or len(key) < 10:
        return {"valid": False, "error": "Cheia este prea scurta"}
    if provider == "auto":
        detected = detect_key_type(key)
        provider = detected["provider"]
    if provider == "gemini":
        async with httpx.AsyncClient(timeout=15.0) as client:
            for model in GEMINI_MODELS:
                try:
                    url = f"{GEMINI_BASE}/{model}:generateContent?key={key}"
                    resp = await client.post(url, json={"contents": [{"parts": [{"text": "Say: ok"}]}]})
                    data = resp.json()
                    if resp.status_code == 200 and "candidates" in data:
                        return {"valid": True, "model": model, "provider": "gemini"}
                    error_msg = data.get("error", {}).get("message", "")
                    if "API_KEY_INVALID" in error_msg:
                        return {"valid": False, "error": "Cheie Gemini invalida"}
                    if any(x in error_msg.lower() for x in ["not found", "404", "deprecated"]):
                        continue
                except:
                    continue
        return {"valid": False, "error": "Nu s-a putut valida cheia Gemini."}
    elif provider == "openai":
        async with httpx.AsyncClient(timeout=15.0) as client:
            try:
                resp = await client.post(OPENAI_URL, json={"model": "gpt-4o-mini", "messages": [{"role": "user", "content": "Say: ok"}], "max_tokens": 5}, headers={"Authorization": f"Bearer {key}", "Content-Type": "application/json"})
                if resp.status_code == 200:
                    return {"valid": True, "model": "gpt-4o-mini", "provider": "openai"}
                if resp.status_code == 401:
                    return {"valid": False, "error": "Cheie OpenAI invalida"}
                return {"valid": False, "error": "Eroare OpenAI"}
            except:
                return {"valid": False, "error": "Eroare de conexiune"}
    return {"valid": False, "error": "Tip de cheie necunoscut"}

async def _call_gemini(message, history, key, system_prompt):
    contents = []
    for msg in history[-20:]:
        role = "model" if msg.role == "assistant" else "user"
        contents.append({"role": role, "parts": [{"text": msg.content}]})
    contents.append({"role": "user", "parts": [{"text": message}]})
    body = {
        "contents": contents,
        "systemInstruction": {"parts": [{"text": system_prompt}]},
        "generationConfig": {"temperature": 0.7, "maxOutputTokens": 2048, "topP": 0.9},
        "safetySettings": [
            {"category": "HARM_CATEGORY_HATE_SPEECH", "threshold": "BLOCK_NONE"},
            {"category": "HARM_CATEGORY_SEXUALLY_EXPLICIT", "threshold": "BLOCK_NONE"},
            {"category": "HARM_CATEGORY_DANGEROUS_CONTENT", "threshold": "BLOCK_NONE"},
            {"category": "HARM_CATEGORY_HARASSMENT", "threshold": "BLOCK_NONE"},
        ]
    }
    async with httpx.AsyncClient(timeout=30.0) as client:
        for model in GEMINI_MODELS:
            try:
                url = f"{GEMINI_BASE}/{model}:generateContent?key={key}"
                resp = await client.post(url, json=body)
                data = resp.json()
                if resp.status_code == 200 and "candidates" in data:
                    text = data["candidates"][0]["content"]["parts"][0]["text"]
                    return {"response": text.strip(), "model": model, "provider": "gemini"}
                error_msg = data.get("error", {}).get("message", "")
                if any(x in error_msg.lower() for x in ["not found", "404", "deprecated", "quota"]):
                    continue
            except:
                continue
    return None

async def _call_openai(message, history, key, system_prompt):
    messages = [{"role": "system", "content": system_prompt}]
    for msg in history[-20:]:
        messages.append({"role": msg.role, "content": msg.content})
    messages.append({"role": "user", "content": message})
    async with httpx.AsyncClient(timeout=30.0) as client:
        for model in OPENAI_MODELS:
            try:
                resp = await client.post(OPENAI_URL, json={"model": model, "messages": messages, "max_tokens": 2048, "temperature": 0.7}, headers={"Authorization": f"Bearer {key}", "Content-Type": "application/json"})
                data = resp.json()
                if resp.status_code == 200:
                    text = data["choices"][0]["message"]["content"]
                    return {"response": text.strip(), "model": model, "provider": "openai"}
            except:
                continue
    return None

@app.post("/api/chat", response_model=ChatResponse)
async def chat(request: ChatRequest):
    gemini_key = request.gemini_key
    openai_key = request.openai_key
    system_prompt = request.system_prompt or DEFAULT_SYSTEM_PROMPT
    provider = request.provider
    if not gemini_key and not openai_key:
        raise HTTPException(status_code=400, detail="Nicio cheie API configurata.")
    if provider in ("auto", "gemini") and gemini_key:
        result = await _call_gemini(request.message, request.history, gemini_key, system_prompt)
        if result:
            return ChatResponse(**result)
    if provider in ("auto", "openai") and openai_key:
        result = await _call_openai(request.message, request.history, openai_key, system_prompt)
        if result:
            return ChatResponse(**result)
    if provider == "openai" and gemini_key:
        result = await _call_gemini(request.message, request.history, gemini_key, system_prompt)
        if result:
            return ChatResponse(**result)
    if provider == "gemini" and openai_key:
        result = await _call_openai(request.message, request.history, openai_key, system_prompt)
        if result:
            return ChatResponse(**result)
    raise HTTPException(status_code=503, detail="Niciun provider AI disponibil.")
