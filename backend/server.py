from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from typing import List, Optional
import os
import httpx
import re
from dotenv import load_dotenv

load_dotenv()

app = FastAPI(title="Axon AI Web Backend")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Models
class Message(BaseModel):
    role: str
    content: str

class ChatRequest(BaseModel):
    message: str
    history: List[Message] = []
    gemini_key: Optional[str] = None
    openai_key: Optional[str] = None
    provider: str = "auto"  # "auto", "gemini", "openai"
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

# Gemini config
GEMINI_BASE = "https://generativelanguage.googleapis.com/v1beta/models"
GEMINI_MODELS = [
    "gemini-2.5-flash",
    "gemini-2.0-flash",
    "gemini-2.5-pro",
    "gemini-flash-latest",
]

# OpenAI config
OPENAI_URL = "https://api.openai.com/v1/chat/completions"
OPENAI_MODELS = ["gpt-4o", "gpt-4o-mini"]

DEFAULT_SYSTEM_PROMPT = """Ești Axon, asistent AI personal și expert în programare.
REGULI: (1) Execuți comenzile direct, fără introducere.
(2) Fără "Bineînțeles!", "Cu plăcere!", "Desigur!".
(3) Răspunzi în română.
(4) Cod cerut = cod complet, funcțional, cu exemple.
(5) Rezultatul direct, nu procesul.
(6) Ești expert în toate domeniile: programare, știință, istorie, medicină, psihologie, economie."""


def detect_key_type(key: str) -> dict:
    """Auto-detect API key type from prefix"""
    key = key.strip()
    if key.startswith("AIzaSy"):
        return {"provider": "gemini", "label": "Google Gemini"}
    elif key.startswith("sk-"):
        return {"provider": "openai", "label": "OpenAI"}
    elif key.startswith("sk-ant-"):
        return {"provider": "anthropic", "label": "Anthropic Claude"}
    else:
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
        return {"valid": False, "error": "Cheia este prea scurtă"}

    if provider == "auto":
        detected = detect_key_type(key)
        provider = detected["provider"]

    if provider == "gemini":
        return await _test_gemini_key(key)
    elif provider == "openai":
        return await _test_openai_key(key)
    else:
        return {"valid": False, "error": "Tip de cheie necunoscut. Suportăm Gemini (AIzaSy...) și OpenAI (sk-...)"}


async def _test_gemini_key(key: str):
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
                    return {"valid": False, "error": "Cheie Gemini invalidă"}
                if any(x in error_msg.lower() for x in ["not found", "404", "deprecated"]):
                    continue
            except:
                continue
    return {"valid": False, "error": "Nu s-a putut valida cheia Gemini."}


async def _test_openai_key(key: str):
    async with httpx.AsyncClient(timeout=15.0) as client:
        try:
            resp = await client.post(OPENAI_URL, json={
                "model": "gpt-4o-mini",
                "messages": [{"role": "user", "content": "Say: ok"}],
                "max_tokens": 5
            }, headers={"Authorization": f"Bearer {key}", "Content-Type": "application/json"})
            data = resp.json()
            if resp.status_code == 200:
                return {"valid": True, "model": "gpt-4o-mini", "provider": "openai"}
            error_msg = data.get("error", {}).get("message", "")
            if resp.status_code == 401:
                return {"valid": False, "error": "Cheie OpenAI invalidă sau expirată."}
            if resp.status_code == 429:
                return {"valid": False, "error": "Rate limit depășit. Încearcă din nou în câteva secunde."}
            if "insufficient_quota" in error_msg or resp.status_code == 402:
                return {"valid": False, "error": "Cont OpenAI fără credit. Adaugă credit pe platform.openai.com"}
            return {"valid": False, "error": f"Eroare: {error_msg[:100]}"}
        except httpx.TimeoutException:
            return {"valid": False, "error": "Timeout - verifică conexiunea."}
        except:
            return {"valid": False, "error": "Eroare de conexiune."}


async def _call_gemini(message: str, history: list, key: str, system_prompt: str):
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
                if "API_KEY_INVALID" in error_msg or resp.status_code == 400:
                    raise HTTPException(status_code=401, detail="Cheie Gemini invalidă.")
            except httpx.TimeoutException:
                continue
            except HTTPException:
                raise
            except:
                continue
    return None


async def _call_openai(message: str, history: list, key: str, system_prompt: str):
    messages = [{"role": "system", "content": system_prompt}]
    for msg in history[-20:]:
        messages.append({"role": msg.role, "content": msg.content})
    messages.append({"role": "user", "content": message})

    async with httpx.AsyncClient(timeout=30.0) as client:
        for model in OPENAI_MODELS:
            try:
                resp = await client.post(OPENAI_URL, json={
                    "model": model,
                    "messages": messages,
                    "max_tokens": 2048,
                    "temperature": 0.7,
                }, headers={"Authorization": f"Bearer {key}", "Content-Type": "application/json"})
                data = resp.json()
                if resp.status_code == 200:
                    text = data["choices"][0]["message"]["content"]
                    return {"response": text.strip(), "model": model, "provider": "openai"}
                if resp.status_code == 401:
                    raise HTTPException(status_code=401, detail="Cheie OpenAI invalidă.")
            except httpx.TimeoutException:
                continue
            except HTTPException:
                raise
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
        raise HTTPException(status_code=400, detail="Nicio cheie API configurată. Adaugă o cheie din Setări.")

    # Auto: try preferred provider first, then fallback
    if provider == "auto" or provider == "gemini":
        if gemini_key:
            result = await _call_gemini(request.message, request.history, gemini_key, system_prompt)
            if result:
                return ChatResponse(**result)
        if openai_key and provider == "auto":
            result = await _call_openai(request.message, request.history, openai_key, system_prompt)
            if result:
                return ChatResponse(**result)

    if provider == "openai":
        if openai_key:
            result = await _call_openai(request.message, request.history, openai_key, system_prompt)
            if result:
                return ChatResponse(**result)
        if gemini_key:
            result = await _call_gemini(request.message, request.history, gemini_key, system_prompt)
            if result:
                return ChatResponse(**result)

    raise HTTPException(status_code=503, detail="Niciun provider AI disponibil. Verifică cheile API.")
