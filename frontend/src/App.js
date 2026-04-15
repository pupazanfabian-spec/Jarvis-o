import React, { useState, useEffect, useRef } from 'react';
import { Settings, Send, Plus, MessageSquare, Trash2, X, Check, Loader2, Menu, ChevronLeft } from 'lucide-react';
import axios from 'axios';
import './App.css';

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;
const AXON_AVATAR = "https://images.unsplash.com/photo-1750096319146-6310519b5af2?crop=entropy&cs=srgb&fm=jpg&ixid=M3w4NjAzMzJ8MHwxfHNlYXJjaHwxfHxyb2JvdCUyMGV5ZSUyMGdsb3dpbmd8ZW58MHx8fHwxNzc2MTk0MTM1fDA&ixlib=rb-4.1.0&q=85&w=64&h=64";

const WELCOME_MESSAGE = {
  role: 'assistant',
  content: `Salut! Sunt **Axon** — asistentul tău AI personal.

**Ce pot face:**
- Răspund la orice întrebare
- Scriu și explic cod în orice limbaj
- Redactez texte, emailuri, articole
- Analizez și rezum informații
- Ofer sfaturi și recomandări

Pentru a începe, **configurează cheia API Gemini** din setări (butonul din stânga jos).

Cu ce te pot ajuta astăzi?`
};

function App() {
  const [chats, setChats] = useState(() => {
    const saved = localStorage.getItem('axon_chats');
    return saved ? JSON.parse(saved) : [{ id: Date.now(), title: 'Conversație nouă', messages: [WELCOME_MESSAGE] }];
  });
  const [activeChatId, setActiveChatId] = useState(() => {
    const saved = localStorage.getItem('axon_active_chat');
    return saved ? parseInt(saved) : chats[0]?.id;
  });
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [apiKey, setApiKey] = useState(() => localStorage.getItem('axon_api_key') || '');
  const [tempApiKey, setTempApiKey] = useState('');
  const [keyStatus, setKeyStatus] = useState({ testing: false, valid: null, error: '' });
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const messagesEndRef = useRef(null);
  const inputRef = useRef(null);

  const activeChat = chats.find(c => c.id === activeChatId) || chats[0];

  useEffect(() => {
    localStorage.setItem('axon_chats', JSON.stringify(chats));
  }, [chats]);

  useEffect(() => {
    localStorage.setItem('axon_active_chat', activeChatId?.toString() || '');
  }, [activeChatId]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activeChat?.messages]);

  useEffect(() => {
    if (!isLoading) inputRef.current?.focus();
  }, [isLoading, activeChatId]);

  const createNewChat = () => {
    const newChat = { id: Date.now(), title: 'Conversație nouă', messages: [WELCOME_MESSAGE] };
    setChats(prev => [newChat, ...prev]);
    setActiveChatId(newChat.id);
    setSidebarOpen(false);
  };

  const deleteChat = (id) => {
    if (chats.length === 1) createNewChat();
    setChats(prev => prev.filter(c => c.id !== id));
    if (activeChatId === id) {
      const remaining = chats.filter(c => c.id !== id);
      setActiveChatId(remaining[0]?.id || Date.now());
    }
  };

  const updateChatTitle = (chatId, firstMessage) => {
    const title = firstMessage.slice(0, 30) + (firstMessage.length > 30 ? '...' : '');
    setChats(prev => prev.map(c => c.id === chatId ? { ...c, title } : c));
  };

  const sendMessage = async () => {
    if (!input.trim() || isLoading) return;
    if (!apiKey) { setShowSettings(true); return; }

    const userMessage = { role: 'user', content: input.trim() };
    const isFirstUserMessage = !activeChat.messages.some(m => m.role === 'user');

    setChats(prev => prev.map(c =>
      c.id === activeChatId ? { ...c, messages: [...c.messages, userMessage] } : c
    ));

    if (isFirstUserMessage) updateChatTitle(activeChatId, input.trim());

    setInput('');
    setIsLoading(true);

    try {
      const response = await axios.post(`${BACKEND_URL}/api/chat`, {
        message: userMessage.content,
        history: activeChat.messages.filter(m => m.role !== 'assistant' || !m.content.includes('Salut! Sunt **Axon**')),
        api_key: apiKey
      });
      const assistantMessage = { role: 'assistant', content: response.data.response };
      setChats(prev => prev.map(c =>
        c.id === activeChatId ? { ...c, messages: [...c.messages, assistantMessage] } : c
      ));
    } catch (error) {
      const errorMsg = error.response?.data?.detail || 'Eroare de conexiune.';
      setChats(prev => prev.map(c =>
        c.id === activeChatId ? { ...c, messages: [...c.messages, { role: 'assistant', content: `Eroare: ${errorMsg}` }] } : c
      ));
    } finally {
      setIsLoading(false);
    }
  };

  const testApiKey = async () => {
    if (!tempApiKey.trim()) return;
    setKeyStatus({ testing: true, valid: null, error: '' });
    try {
      const response = await axios.post(`${BACKEND_URL}/api/test-key`, { api_key: tempApiKey });
      if (response.data.valid) {
        setKeyStatus({ testing: false, valid: true, error: '' });
        setApiKey(tempApiKey);
        localStorage.setItem('axon_api_key', tempApiKey);
        // Close modal after short delay
        const timer = setTimeout(() => {
          setShowSettings(false);
          setKeyStatus({ testing: false, valid: null, error: '' });
        }, 600);
        return () => clearTimeout(timer);
      } else {
        setKeyStatus({ testing: false, valid: false, error: response.data.error });
      }
    } catch {
      setKeyStatus({ testing: false, valid: false, error: 'Eroare de conexiune' });
    }
  };

  const handleKeyPress = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendMessage(); }
  };

  const renderMarkdown = (text) => {
    let html = text
      .replace(/```(\w+)?\n([\s\S]*?)```/g, '<pre><code>$2</code></pre>')
      .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
      .replace(/\*(.*?)\*/g, '<em>$1</em>')
      .replace(/`([^`]+)`/g, '<code>$1</code>')
      .replace(/^### (.*$)/gim, '<h3>$1</h3>')
      .replace(/^## (.*$)/gim, '<h2>$1</h2>')
      .replace(/^# (.*$)/gim, '<h1>$1</h1>')
      .replace(/^[-*] (.*$)/gim, '<li>$1</li>')
      .replace(/^\d+\. (.*$)/gim, '<li>$1</li>')
      .replace(/\n/g, '<br />');
    return <div className="markdown-content" dangerouslySetInnerHTML={{ __html: html }} />;
  };

  return (
    <div className="flex h-screen bg-[#0a0a0a]" data-testid="app-container">

      {/* Sidebar overlay for mobile */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 bg-black/60 z-30 md:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Sidebar */}
      <div className={`
        fixed md:relative z-40 h-screen bg-[#0a0a0a] border-r border-white/10 flex flex-col
        transition-transform duration-300 w-[280px]
        ${sidebarOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'}
      `}>
        <div className="p-3 border-b border-white/10">
          <button
            onClick={createNewChat}
            data-testid="new-chat-btn"
            className="w-full flex items-center gap-3 px-4 py-3 bg-[#1a1a2e] hover:bg-[#252545] border border-white/10 rounded-xl transition-all text-white font-manrope text-base"
          >
            <Plus size={20} />
            <span>Conversație nouă</span>
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-2" data-testid="chat-history-list">
          {chats.map(chat => (
            <div
              key={chat.id}
              onClick={() => { setActiveChatId(chat.id); setSidebarOpen(false); }}
              className={`group flex items-center gap-3 px-3 py-3 rounded-lg cursor-pointer transition-all mb-1 ${
                chat.id === activeChatId ? 'bg-white/10' : 'hover:bg-white/5'
              }`}
            >
              <MessageSquare size={16} className="text-[#a0a0b0] flex-shrink-0" />
              <span className="flex-1 truncate text-sm text-[#c0c0d0]">{chat.title}</span>
              <button
                onClick={(e) => { e.stopPropagation(); deleteChat(chat.id); }}
                className="opacity-0 group-hover:opacity-100 p-1 hover:bg-white/10 rounded"
                data-testid={`delete-chat-${chat.id}`}
              >
                <Trash2 size={14} className="text-[#808090]" />
              </button>
            </div>
          ))}
        </div>

        <div className="p-3 border-t border-white/10">
          <button
            onClick={() => { setTempApiKey(apiKey); setShowSettings(true); setSidebarOpen(false); }}
            data-testid="settings-btn"
            className="w-full flex items-center gap-3 px-4 py-3 hover:bg-white/5 rounded-lg transition-all text-[#c0c0d0] text-base"
          >
            <Settings size={20} />
            <span>Setări</span>
            {apiKey && <Check size={16} className="ml-auto text-[#00ff66]" />}
          </button>
        </div>
      </div>

      {/* Main Chat Area */}
      <div className="flex-1 flex flex-col h-screen relative">

        {/* Header */}
        <div className="flex items-center gap-3 px-4 py-3 border-b border-white/10 bg-[#0a0a0a]">
          <button
            onClick={() => setSidebarOpen(!sidebarOpen)}
            className="p-2 hover:bg-white/10 rounded-lg transition-all md:hidden"
            data-testid="toggle-sidebar-btn"
          >
            <Menu size={22} className="text-white" />
          </button>
          <img src={AXON_AVATAR} alt="Axon" className="w-9 h-9 rounded-full shadow-[0_0_12px_rgba(0,85,255,0.5)] object-cover" />
          <div>
            <h1 className="font-outfit font-bold text-lg text-white tracking-tight leading-tight">Axon AI</h1>
            <p className="text-xs text-[#888]">Asistent AI personal</p>
          </div>
        </div>

        {/* Messages */}
        <div className="flex-1 overflow-y-auto px-3 sm:px-6 py-4 pb-40" data-testid="messages-container">
          <div className="max-w-3xl mx-auto space-y-5">
            {activeChat?.messages.map((msg, idx) => (
              <div key={idx} data-testid={`message-${idx}`}
                className={`flex gap-3 ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                {msg.role === 'assistant' && (
                  <img src={AXON_AVATAR} alt="Axon"
                    className="w-8 h-8 rounded-full shadow-[0_0_8px_rgba(0,85,255,0.5)] object-cover flex-shrink-0 mt-1"
                  />
                )}
                <div className={
                  msg.role === 'user'
                    ? 'bg-[#1a3a6a] border border-[#2a5aaa]/40 rounded-2xl rounded-tr-sm px-4 py-3 max-w-[85%]'
                    : 'flex-1 max-w-full'
                }>
                  {msg.role === 'user' ? (
                    <p className="text-white text-[15px] leading-relaxed whitespace-pre-wrap">{msg.content}</p>
                  ) : (
                    <div className="text-[#e8e8f0] text-[15px] leading-[1.7]">
                      {renderMarkdown(msg.content)}
                    </div>
                  )}
                </div>
                {msg.role === 'user' && (
                  <div className="w-8 h-8 rounded-full bg-[#0055FF]/40 flex items-center justify-center text-white font-bold text-xs flex-shrink-0 mt-1">
                    Tu
                  </div>
                )}
              </div>
            ))}

            {isLoading && (
              <div className="flex gap-3" data-testid="typing-indicator">
                <img src={AXON_AVATAR} alt="Axon" className="w-8 h-8 rounded-full shadow-[0_0_8px_rgba(0,85,255,0.5)] object-cover flex-shrink-0" />
                <div className="flex items-center gap-2 px-4 py-3 bg-[#151520] rounded-2xl">
                  <span className="w-2.5 h-2.5 bg-[#0055FF] rounded-full animate-bounce" style={{ animationDelay: '0ms' }}></span>
                  <span className="w-2.5 h-2.5 bg-[#0055FF] rounded-full animate-bounce" style={{ animationDelay: '150ms' }}></span>
                  <span className="w-2.5 h-2.5 bg-[#0055FF] rounded-full animate-bounce" style={{ animationDelay: '300ms' }}></span>
                </div>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>
        </div>

        {/* Input Area - fixed at bottom */}
        <div className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-[#0a0a0a] via-[#0a0a0a]/95 to-transparent pt-4 pb-4 px-3 sm:px-6">
          <div className="max-w-3xl mx-auto">
            <div className="bg-[#151520] border border-white/15 rounded-2xl flex items-end p-2 shadow-[0_0_30px_rgba(0,85,255,0.08)]">
              <textarea
                ref={inputRef}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyPress={handleKeyPress}
                placeholder="Scrie un mesaj..."
                disabled={isLoading}
                data-testid="chat-input"
                className="flex-1 bg-transparent text-white text-[16px] placeholder-[#555] resize-none px-3 py-2.5 outline-none min-h-[44px] max-h-[160px] font-manrope"
                rows={1}
                onInput={(e) => {
                  e.target.style.height = 'auto';
                  e.target.style.height = Math.min(e.target.scrollHeight, 160) + 'px';
                }}
              />
              <button
                onClick={sendMessage}
                disabled={isLoading || !input.trim()}
                data-testid="send-message-btn"
                className="p-3 bg-[#0055FF] hover:bg-[#0044CC] disabled:opacity-40 disabled:cursor-not-allowed rounded-xl transition-all"
              >
                {isLoading ? <Loader2 size={20} className="animate-spin text-white" /> : <Send size={20} className="text-white" />}
              </button>
            </div>
            <p className="text-center text-[11px] text-[#555] mt-2">
              Axon poate face greșeli. Verifică informațiile importante.
            </p>
          </div>
        </div>
      </div>

      {/* Settings Modal */}
      {showSettings && (
        <div
          className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-50 p-4"
          data-testid="settings-modal"
          onClick={(e) => { if (e.target === e.currentTarget) setShowSettings(false); }}
        >
          <div className="bg-[#111118] border border-white/15 rounded-2xl shadow-2xl w-full max-w-md overflow-hidden">
            <div className="flex items-center justify-between p-5 border-b border-white/10">
              <h2 className="font-outfit font-bold text-xl text-white">Setări</h2>
              <button onClick={() => setShowSettings(false)} className="p-2 hover:bg-white/10 rounded-lg transition-all">
                <X size={22} className="text-white" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div>
                <label className="block text-base text-[#c0c0d0] mb-2 font-semibold">Cheie API Gemini</label>
                <p className="text-sm text-[#888] mb-3">
                  Obține gratuit de la{' '}
                  <a href="https://aistudio.google.com" target="_blank" rel="noopener noreferrer" className="text-[#0055FF] underline">
                    aistudio.google.com
                  </a>
                </p>
                <input
                  type="password"
                  value={tempApiKey}
                  onChange={(e) => { setTempApiKey(e.target.value); setKeyStatus({ testing: false, valid: null, error: '' }); }}
                  placeholder="AIzaSy..."
                  data-testid="api-key-input"
                  className="w-full bg-[#1a1a2e] border border-white/15 text-white text-base rounded-xl px-4 py-3.5 outline-none focus:ring-2 focus:ring-[#0055FF] transition-all"
                />
              </div>

              {keyStatus.error && (
                <p className="text-sm text-[#ff4466] font-medium">{keyStatus.error}</p>
              )}
              {keyStatus.valid && (
                <p className="text-sm text-[#00ff66] flex items-center gap-2 font-medium">
                  <Check size={18} /> Cheie validă! Se salvează...
                </p>
              )}

              <button
                onClick={testApiKey}
                disabled={!tempApiKey.trim() || keyStatus.testing}
                data-testid="save-api-key-btn"
                className="w-full py-3.5 bg-[#0055FF] hover:bg-[#0044CC] disabled:opacity-40 rounded-xl font-semibold text-white text-base transition-all flex items-center justify-center gap-2"
              >
                {keyStatus.testing ? (
                  <><Loader2 size={18} className="animate-spin" /> Se verifică...</>
                ) : (
                  'Salvează și testează'
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
