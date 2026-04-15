# Axon AI Web - PRD

## Problem Statement
User had 4 GitHub repos (axon-ai, jarvis-ai, Ai.fabian, Jarvis-) with AI assistant apps. Wanted to merge best features into one working web app. Also wanted it downloadable (PWA) and supporting multiple AI providers.

## Architecture
- **Backend**: FastAPI (Python) on port 8001
- **Frontend**: React + Tailwind CSS on port 3000 (PWA)
- **AI Providers**: Google Gemini + OpenAI (auto-detect key type)
- **Storage**: localStorage for API keys and chat history
- **PWA**: manifest.json + service worker for install

## Core Requirements
1. Chat with multiple AI providers (Gemini, OpenAI)
2. Auto-detect API key type from prefix
3. Downloadable as app (PWA)
4. Conversation history with multiple chats
5. Mobile-responsive dark theme with clear text
6. Romanian language UI

## What's Been Implemented (Apr 14-15, 2026)
- [x] Backend: /api/health, /api/chat (multi-provider), /api/test-key, /api/detect-key
- [x] Frontend: Full chat UI with sidebar, settings modal
- [x] Multi-provider: Gemini + OpenAI with auto-fallback
- [x] Auto key detection (AIzaSy=Gemini, sk-=OpenAI)
- [x] PWA: manifest.json, service worker, install prompt
- [x] Mobile-responsive layout with proper text contrast
- [x] Multiple conversation management
- [x] Fixed axon-ai + jarvis-ai repos: Gemini models updated to 2.5/2.0
- [x] Provider badge under AI responses

## Backlog
- P1: Streaming responses (text appears character by character)
- P1: Code syntax highlighting with copy button
- P2: Voice input/output
- P2: Export/share conversations
- P3: Knowledge base (270+ Romanian topics from mobile app)
- P3: Document upload and analysis
