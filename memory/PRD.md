# Axon AI Web - PRD

## Problem Statement
User had 3 GitHub repos (axon-ai, Ai.fabian, Jarvis-) with AI assistant apps. Wanted to merge best features into one working app. Axon AI (React Native/Expo) was most complete but API keys weren't working. User then requested a web version instead of mobile.

## Architecture
- **Backend**: FastAPI (Python) on port 8001
- **Frontend**: React + Tailwind CSS on port 3000
- **AI Provider**: Google Gemini API (2.5 Flash / 2.0 Flash)
- **Storage**: localStorage for API keys and chat history
- **No database required** - all data client-side

## Core Requirements
1. Chat with Gemini AI in Romanian
2. API key configuration and validation
3. Conversation history with multiple chats
4. Mobile-responsive dark theme
5. Clear, readable text on all devices

## What's Been Implemented (Apr 14-15, 2026)
- [x] Backend: /api/health, /api/chat, /api/test-key endpoints
- [x] Frontend: Full chat UI with sidebar, settings modal
- [x] Gemini integration with model fallback chain
- [x] Mobile-responsive layout with proper text contrast
- [x] API key validation and secure storage
- [x] Multiple conversation management
- [x] Fixed: Modal overlay blocking on mobile
- [x] Fixed: Sidebar closing after settings on mobile
- [x] Also fixed original mobile app (axon-ai) Gemini models

## User's Gemini Key
AIzaSyAf5qOM-HT5RfRFlSzDWb2Qqc0lCTz2NTM (valid, tested)

## Backlog / Future
- P0: N/A (core complete)
- P1: Message search, export conversations
- P2: Streaming responses, code syntax highlighting
- P2: Voice input/output
- P3: Document upload and analysis
