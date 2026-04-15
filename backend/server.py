from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from typing import List, Optional
import os
import httpx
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
    role: str  # 'user' or 'assistant'
    content: str

class ChatRequest(BaseModel):
    message: str
    history: List[Message] = []
    api_key: str
    system_prompt: Optional[str] = None

class ChatResponse(BaseModel):
    response: str
    model: str

# Gemini API configuration
GEMINI_BASE = "https://generativelanguage.googleapis.com/v1beta/models"
GEMINI_MODELS = [
    "gemini-2.5-flash",
    "gemini-2.0-flash",
    "gemini-2.5-pro",
    "gemini-flash-latest",
]

DEFAULT_SYSTEM_PROMPT = """Ești Axon, asistent AI personal și expert în programare.
REGULI: (1) Execuți comenzile direct, fără introducere.
(2) Fără "Bineînțeles!", "Cu plăcere!", "Desigur!".
(3) Răspunzi în română.
(4) Cod cerut = cod complet, funcțional, cu exemple.
(5) Rezultatul direct, nu procesul."""

@app.get("/api/health")
async def health_check():
    return {"status": "healthy", "service": "Axon AI Web"}

@app.post("/api/chat", response_model=ChatResponse)
async def chat(request: ChatRequest):
    if not request.api_key or len(request.api_key) < 10:
        raise HTTPException(status_code=400, detail="Cheie API invalidă")
    
    system_prompt = request.system_prompt or DEFAULT_SYSTEM_PROMPT
    
    # Build conversation history for Gemini
    contents = []
    for msg in request.history[-20:]:  # Last 20 messages
        role = "model" if msg.role == "assistant" else "user"
        contents.append({"role": role, "parts": [{"text": msg.content}]})
    
    # Add current message
    contents.append({"role": "user", "parts": [{"text": request.message}]})
    
    body = {
        "contents": contents,
        "systemInstruction": {"parts": [{"text": system_prompt}]},
        "generationConfig": {
            "temperature": 0.7,
            "maxOutputTokens": 2048,
            "topP": 0.9
        },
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
                url = f"{GEMINI_BASE}/{model}:generateContent?key={request.api_key}"
                resp = await client.post(url, json=body)
                data = resp.json()
                
                if resp.status_code == 200 and "candidates" in data:
                    text = data["candidates"][0]["content"]["parts"][0]["text"]
                    return ChatResponse(response=text.strip(), model=model)
                
                # Check for skippable errors
                error_msg = data.get("error", {}).get("message", "")
                if any(x in error_msg.lower() for x in ["not found", "404", "deprecated", "quota"]):
                    continue
                    
                # Non-skippable error - invalid key
                if "API_KEY_INVALID" in error_msg or resp.status_code == 400:
                    raise HTTPException(status_code=401, detail="Cheie API invalidă. Verifică cheia din setări.")
                    
            except httpx.TimeoutException:
                continue
            except HTTPException:
                raise
            except Exception as e:
                continue
    
    raise HTTPException(status_code=503, detail="Niciun model Gemini disponibil. Verifică cheia API.")

@app.post("/api/test-key")
async def test_api_key(request: dict):
    api_key = request.get("api_key", "")
    
    if not api_key or len(api_key) < 10:
        return {"valid": False, "error": "Cheia este prea scurtă"}
    
    async with httpx.AsyncClient(timeout=15.0) as client:
        for model in GEMINI_MODELS:
            try:
                url = f"{GEMINI_BASE}/{model}:generateContent?key={api_key}"
                body = {"contents": [{"parts": [{"text": "Say: ok"}]}]}
                resp = await client.post(url, json=body)
                data = resp.json()
                
                if resp.status_code == 200 and "candidates" in data:
                    return {"valid": True, "model": model}
                
                error_msg = data.get("error", {}).get("message", "")
                if "API_KEY_INVALID" in error_msg:
                    return {"valid": False, "error": "Cheie API invalidă"}
                if any(x in error_msg.lower() for x in ["not found", "404", "deprecated"]):
                    continue
                    
            except:
                continue
    
    return {"valid": False, "error": "Nu s-a putut valida cheia. Verifică conexiunea."}
