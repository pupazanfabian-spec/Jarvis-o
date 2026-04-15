import React, { useState, useEffect, useRef } from 'react';
import { Settings, Send, Plus, MessageSquare, Trash2, X, Check, Loader2, Menu, Key, Zap, MessageCircle, Download, AlertCircle } from 'lucide-react';
import './App.css';

const AXON_AVATAR = "https://images.unsplash.com/photo-1750096319146-6310519b5af2?crop=entropy&cs=srgb&fm=jpg&ixid=M3w4NjAzMzJ8MHwxfHNlYXJjaHwxfHxyb2JvdCUyMGV5ZSUyMGdsb3dpbmd8ZW58MHx8fHwxNzc2MTk0MTM1fDA&ixlib=rb-4.1.0&q=85&w=64&h=64";
const GEMINI_BASE = "https://generativelanguage.googleapis.com/v1beta/models";
const GEMINI_MODELS = ["gemini-2.5-flash", "gemini-2.0-flash", "gemini-2.5-pro"];
const OPENAI_URL = "https://api.openai.com/v1/chat/completions";

const SYSTEM_PROMPT = `Ești Axon, asistent AI personal și expert în programare.
REGULI: (1) Execuți comenzile direct, fără introducere.
(2) Fără "Bineînțeles!", "Cu plăcere!", "Desigur!".
(3) Răspunzi în română.
(4) Cod cerut = cod complet, funcțional, cu exemple.
(5) Rezultatul direct, nu procesul.
(6) Ești expert în toate domeniile.`;

const WELCOME_MSG = {
  role: 'assistant',
  content: `Salut! Sunt **Axon** — asistentul tău AI personal.

**Ce pot face:**
- Răspund la orice întrebare
- Scriu și explic cod în orice limbaj
- Redactez texte, emailuri, articole
- Analizez și rezum informații

**Configurează cheile API** din Setări pentru a începe:
- **Gemini** (gratuit) — chei AIzaSy...
- **OpenAI** — chei sk-...`
};

// --- Direct API calls (no backend needed) ---
async function callGemini(message, history, key) {
  const contents = [];
  for (const msg of history.slice(-20)) {
    contents.push({ role: msg.role === 'assistant' ? 'model' : 'user', parts: [{ text: msg.content }] });
  }
  contents.push({ role: 'user', parts: [{ text: message }] });

  const body = {
    contents,
    systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
    generationConfig: { temperature: 0.7, maxOutputTokens: 2048, topP: 0.9 },
    safetySettings: [
      { category: 'HARM_CATEGORY_HATE_SPEECH', threshold: 'BLOCK_NONE' },
      { category: 'HARM_CATEGORY_SEXUALLY_EXPLICIT', threshold: 'BLOCK_NONE' },
      { category: 'HARM_CATEGORY_DANGEROUS_CONTENT', threshold: 'BLOCK_NONE' },
      { category: 'HARM_CATEGORY_HARASSMENT', threshold: 'BLOCK_NONE' },
    ]
  };

  for (const model of GEMINI_MODELS) {
    try {
      const resp = await fetch(`${GEMINI_BASE}/${model}:generateContent?key=${key}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
      });
      const data = await resp.json();
      if (resp.ok && data.candidates) {
        return { text: data.candidates[0].content.parts[0].text.trim(), model, provider: 'gemini' };
      }
      const err = data.error?.message || '';
      if (err.includes('API_KEY_INVALID')) throw new Error('Cheie Gemini invalida');
      if (['not found', '404', 'deprecated', 'quota'].some(x => err.toLowerCase().includes(x))) continue;
    } catch (e) { if (e.message.includes('invalida')) throw e; }
  }
  return null;
}

async function callOpenAI(message, history, key) {
  const messages = [{ role: 'system', content: SYSTEM_PROMPT }];
  for (const msg of history.slice(-20)) messages.push({ role: msg.role, content: msg.content });
  messages.push({ role: 'user', content: message });

  try {
    const resp = await fetch(OPENAI_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${key}` },
      body: JSON.stringify({ model: 'gpt-4o', messages, max_tokens: 2048, temperature: 0.7 })
    });
    const data = await resp.json();
    if (resp.ok) return { text: data.choices[0].message.content.trim(), model: 'gpt-4o', provider: 'openai' };
    if (resp.status === 401) throw new Error('Cheie OpenAI invalida');
  } catch (e) { if (e.message.includes('invalida')) throw e; }
  return null;
}

async function testKey(key, provider) {
  if (provider === 'gemini') {
    try {
      const resp = await fetch(`${GEMINI_BASE}/gemini-2.5-flash:generateContent?key=${key}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contents: [{ parts: [{ text: 'Say: ok' }] }] })
      });
      const data = await resp.json();
      if (resp.ok && data.candidates) return { valid: true, model: 'gemini-2.5-flash' };
      return { valid: false, error: data.error?.message?.includes('API_KEY_INVALID') ? 'Cheie invalida' : 'Eroare Gemini' };
    } catch { return { valid: false, error: 'Eroare conexiune' }; }
  }
  if (provider === 'openai') {
    try {
      const resp = await fetch(OPENAI_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${key}` },
        body: JSON.stringify({ model: 'gpt-4o-mini', messages: [{ role: 'user', content: 'Say: ok' }], max_tokens: 5 })
      });
      if (resp.ok) return { valid: true, model: 'gpt-4o-mini' };
      if (resp.status === 401) return { valid: false, error: 'Cheie invalida' };
      return { valid: false, error: 'Eroare OpenAI' };
    } catch { return { valid: false, error: 'Eroare conexiune' }; }
  }
  return { valid: false, error: 'Tip necunoscut' };
}

function detectKeyType(key) {
  const k = key.trim();
  if (k.startsWith('AIzaSy')) return { provider: 'gemini', label: 'Gemini' };
  if (k.startsWith('sk-')) return { provider: 'openai', label: 'OpenAI' };
  return { provider: 'unknown', label: 'Necunoscut' };
}

function loadKeys() { try { return JSON.parse(localStorage.getItem('axon_keys') || '{}'); } catch { return {}; } }
function saveKeys(keys) { localStorage.setItem('axon_keys', JSON.stringify(keys)); }

// --- App ---
function App() {
  const [chats, setChats] = useState(() => {
    try { const s = localStorage.getItem('axon_chats'); return s ? JSON.parse(s) : [{ id: Date.now(), title: 'Conversatie noua', messages: [WELCOME_MSG] }]; }
    catch { return [{ id: Date.now(), title: 'Conversatie noua', messages: [WELCOME_MSG] }]; }
  });
  const [activeChatId, setActiveChatId] = useState(() => {
    const s = localStorage.getItem('axon_active_chat');
    return s ? parseInt(s) : chats[0]?.id;
  });
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [keys, setKeys] = useState(loadKeys);
  const [newKeyInput, setNewKeyInput] = useState('');
  const [keyTestStatus, setKeyTestStatus] = useState({ testing: false, msg: '', ok: null });
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [installPrompt, setInstallPrompt] = useState(null);
  const messagesEndRef = useRef(null);
  const inputRef = useRef(null);

  const activeChat = chats.find(c => c.id === activeChatId) || chats[0];
  const hasAnyKey = !!(keys.gemini || keys.openai);

  useEffect(() => { localStorage.setItem('axon_chats', JSON.stringify(chats)); }, [chats]);
  useEffect(() => { localStorage.setItem('axon_active_chat', activeChatId?.toString() || ''); }, [activeChatId]);
  useEffect(() => { setTimeout(() => messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 100); }, [chats]);
  useEffect(() => { if (!isLoading) inputRef.current?.focus(); }, [isLoading, activeChatId]);

  useEffect(() => {
    const handler = (e) => { e.preventDefault(); setInstallPrompt(e); };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  const installApp = async () => { if (!installPrompt) return; installPrompt.prompt(); await installPrompt.userChoice; setInstallPrompt(null); };

  const createNewChat = () => {
    const nc = { id: Date.now(), title: 'Conversatie noua', messages: [WELCOME_MSG] };
    setChats(prev => [nc, ...prev]); setActiveChatId(nc.id); setSidebarOpen(false);
  };

  const deleteChat = (id) => {
    if (chats.length === 1) createNewChat();
    setChats(prev => prev.filter(c => c.id !== id));
    if (activeChatId === id) setActiveChatId(chats.filter(c => c.id !== id)[0]?.id || Date.now());
  };

  const sendMessage = async () => {
    if (!input.trim() || isLoading) return;
    if (!hasAnyKey) { setShowSettings(true); return; }

    const userMsg = { role: 'user', content: input.trim() };
    const isFirst = !activeChat.messages.some(m => m.role === 'user');
    const newMessages = [...activeChat.messages, userMsg];

    // Update chats with user message immediately
    setChats(prev => prev.map(c => c.id === activeChatId ? { ...c, messages: newMessages, title: isFirst ? input.trim().slice(0, 30) + (input.trim().length > 30 ? '...' : '') : c.title } : c));
    setInput('');
    setIsLoading(true);

    try {
      let result = null;
      const history = newMessages.filter(m => !(m.role === 'assistant' && m.content.includes('Salut! Sunt **Axon**')));

      if (keys.gemini) result = await callGemini(userMsg.content, history, keys.gemini);
      if (!result && keys.openai) result = await callOpenAI(userMsg.content, history, keys.openai);

      const aiMsg = result
        ? { role: 'assistant', content: result.text, provider: result.provider, model: result.model }
        : { role: 'assistant', content: 'Eroare: Nu am primit raspuns. Cheia API poate fi invalida sau a depasit limita zilnica. Incearca din nou.' };

      setChats(prev => prev.map(c => c.id === activeChatId ? { ...c, messages: [...newMessages, aiMsg] } : c));
    } catch (err) {
      const errMsg = { role: 'assistant', content: `Eroare: ${err.message || 'Problema de conexiune.'}` };
      setChats(prev => prev.map(c => c.id === activeChatId ? { ...c, messages: [...newMessages, errMsg] } : c));
    } finally {
      setIsLoading(false);
    }
  };

  const addKey = async () => {
    const key = newKeyInput.trim();
    if (!key) return;
    const detected = detectKeyType(key);
    if (detected.provider === 'unknown') { setKeyTestStatus({ testing: false, msg: 'Cheie necunoscuta. Suportam Gemini (AIzaSy...) si OpenAI (sk-...)', ok: false }); return; }
    setKeyTestStatus({ testing: true, msg: `Se verifica ${detected.label}...`, ok: null });
    const result = await testKey(key, detected.provider);
    if (result.valid) {
      const newKeys = { ...keys, [detected.provider]: key };
      setKeys(newKeys); saveKeys(newKeys); setNewKeyInput('');
      setKeyTestStatus({ testing: false, msg: `${detected.label} activat! (${result.model})`, ok: true });
    } else {
      setKeyTestStatus({ testing: false, msg: result.error, ok: false });
    }
  };

  const removeKey = (provider) => { const nk = { ...keys }; delete nk[provider]; setKeys(nk); saveKeys(nk); };

  const handleKeyPress = (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendMessage(); } };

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

  const ProviderBadge = ({ provider, model }) => {
    if (!provider) return null;
    return (
      <span className="inline-flex items-center gap-1 mt-2 text-[11px] text-[#555]">
        {provider === 'gemini' ? <Zap size={10} className="text-[#4285f4]" /> : <MessageCircle size={10} className="text-[#10a37f]" />}
        {model}
      </span>
    );
  };

  return (
    <div className="flex h-screen bg-[#0a0a0a]" data-testid="app-container">
      {sidebarOpen && <div className="fixed inset-0 bg-black/60 z-30 md:hidden" onClick={() => setSidebarOpen(false)} />}

      <div className={`fixed md:relative z-40 h-screen bg-[#0a0a0a] border-r border-white/10 flex flex-col transition-transform duration-300 w-[280px] ${sidebarOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'}`}>
        <div className="p-3 border-b border-white/10">
          <button onClick={createNewChat} data-testid="new-chat-btn" className="w-full flex items-center gap-3 px-4 py-3 bg-[#1a1a2e] hover:bg-[#252545] border border-white/10 rounded-xl transition-all text-white text-base">
            <Plus size={20} /><span>Conversatie noua</span>
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-2" data-testid="chat-history-list">
          {chats.map(chat => (
            <div key={chat.id} onClick={() => { setActiveChatId(chat.id); setSidebarOpen(false); }}
              className={`group flex items-center gap-3 px-3 py-3 rounded-lg cursor-pointer transition-all mb-1 ${chat.id === activeChatId ? 'bg-white/10' : 'hover:bg-white/5'}`}>
              <MessageSquare size={16} className="text-[#a0a0b0] flex-shrink-0" />
              <span className="flex-1 truncate text-sm text-[#c0c0d0]">{chat.title}</span>
              <button onClick={(e) => { e.stopPropagation(); deleteChat(chat.id); }} className="opacity-0 group-hover:opacity-100 p-1 hover:bg-white/10 rounded" data-testid={`delete-chat-${chat.id}`}>
                <Trash2 size={14} className="text-[#808090]" />
              </button>
            </div>
          ))}
        </div>
        <div className="p-3 border-t border-white/10 space-y-1">
          {installPrompt && (
            <button onClick={installApp} data-testid="install-btn" className="w-full flex items-center gap-3 px-4 py-3 hover:bg-white/5 rounded-lg transition-all text-[#0055FF] text-sm font-semibold">
              <Download size={18} /><span>Instaleaza aplicatia</span>
            </button>
          )}
          <button onClick={() => { setShowSettings(true); setSidebarOpen(false); }} data-testid="settings-btn" className="w-full flex items-center gap-3 px-4 py-3 hover:bg-white/5 rounded-lg transition-all text-[#c0c0d0] text-base">
            <Settings size={20} /><span>Setari</span>
            {hasAnyKey && <Check size={16} className="ml-auto text-[#00ff66]" />}
          </button>
        </div>
      </div>

      <div className="flex-1 flex flex-col h-screen relative">
        <div className="flex items-center gap-3 px-4 py-3 border-b border-white/10 bg-[#0a0a0a]">
          <button onClick={() => setSidebarOpen(!sidebarOpen)} className="p-2 hover:bg-white/10 rounded-lg md:hidden" data-testid="toggle-sidebar-btn">
            <Menu size={22} className="text-white" />
          </button>
          <img src={AXON_AVATAR} alt="Axon" className="w-9 h-9 rounded-full shadow-[0_0_12px_rgba(0,85,255,0.5)] object-cover" />
          <div>
            <h1 className="font-outfit font-bold text-lg text-white tracking-tight leading-tight">Axon AI</h1>
            <div className="flex items-center gap-2 text-xs text-[#666]">
              {keys.gemini && <span className="flex items-center gap-1"><Zap size={10} className="text-[#4285f4]" />Gemini</span>}
              {keys.openai && <span className="flex items-center gap-1"><MessageCircle size={10} className="text-[#10a37f]" />OpenAI</span>}
              {!hasAnyKey && <span>Fara cheie API</span>}
            </div>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-3 sm:px-6 py-4 pb-40" data-testid="messages-container">
          <div className="max-w-3xl mx-auto space-y-5">
            {activeChat?.messages.map((msg, idx) => (
              <div key={idx} data-testid={`message-${idx}`} className={`flex gap-3 ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                {msg.role === 'assistant' && <img src={AXON_AVATAR} alt="Axon" className="w-8 h-8 rounded-full shadow-[0_0_8px_rgba(0,85,255,0.5)] object-cover flex-shrink-0 mt-1" />}
                <div className={msg.role === 'user' ? 'bg-[#1a3a6a] border border-[#2a5aaa]/40 rounded-2xl rounded-tr-sm px-4 py-3 max-w-[85%]' : 'flex-1 max-w-full'}>
                  {msg.role === 'user' ? (
                    <p className="text-white text-[15px] leading-relaxed whitespace-pre-wrap">{msg.content}</p>
                  ) : (
                    <div>
                      <div className="text-[#e8e8f0] text-[15px] leading-[1.7]">{renderMarkdown(msg.content)}</div>
                      <ProviderBadge provider={msg.provider} model={msg.model} />
                    </div>
                  )}
                </div>
                {msg.role === 'user' && <div className="w-8 h-8 rounded-full bg-[#0055FF]/40 flex items-center justify-center text-white font-bold text-xs flex-shrink-0 mt-1">Tu</div>}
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

        <div className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-[#0a0a0a] via-[#0a0a0a]/95 to-transparent pt-4 pb-4 px-3 sm:px-6">
          <div className="max-w-3xl mx-auto">
            <div className="bg-[#151520] border border-white/15 rounded-2xl flex items-end p-2 shadow-[0_0_30px_rgba(0,85,255,0.08)]">
              <textarea ref={inputRef} value={input} onChange={(e) => setInput(e.target.value)} onKeyPress={handleKeyPress}
                placeholder={hasAnyKey ? "Scrie un mesaj..." : "Configureaza o cheie API din Setari..."}
                disabled={isLoading} data-testid="chat-input"
                className="flex-1 bg-transparent text-white text-[16px] placeholder-[#555] resize-none px-3 py-2.5 outline-none min-h-[44px] max-h-[160px] font-manrope"
                rows={1} onInput={(e) => { e.target.style.height = 'auto'; e.target.style.height = Math.min(e.target.scrollHeight, 160) + 'px'; }} />
              <button onClick={sendMessage} disabled={isLoading || !input.trim()} data-testid="send-message-btn"
                className="p-3 bg-[#0055FF] hover:bg-[#0044CC] disabled:opacity-40 rounded-xl transition-all">
                {isLoading ? <Loader2 size={20} className="animate-spin text-white" /> : <Send size={20} className="text-white" />}
              </button>
            </div>
            <p className="text-center text-[11px] text-[#444] mt-2">Axon poate face greseli. Verifica informatiile importante.</p>
          </div>
        </div>
      </div>

      {showSettings && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-50 p-4" data-testid="settings-modal"
          onClick={(e) => { if (e.target === e.currentTarget) setShowSettings(false); }}>
          <div className="bg-[#111118] border border-white/15 rounded-2xl shadow-2xl w-full max-w-md overflow-hidden max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between p-5 border-b border-white/10">
              <h2 className="font-outfit font-bold text-xl text-white">Setari</h2>
              <button onClick={() => setShowSettings(false)} className="p-2 hover:bg-white/10 rounded-lg"><X size={22} className="text-white" /></button>
            </div>
            <div className="p-5 space-y-5 overflow-y-auto">
              <div>
                <h3 className="text-sm font-semibold text-[#aaa] mb-3 uppercase tracking-wider">Chei active</h3>
                {!hasAnyKey && <p className="text-sm text-[#666]">Nicio cheie adaugata.</p>}
                {keys.gemini && (
                  <div className="flex items-center gap-3 bg-[#1a1a2e] border border-white/10 rounded-xl px-4 py-3 mb-2">
                    <Zap size={18} className="text-[#4285f4]" />
                    <div className="flex-1"><p className="text-sm text-white font-semibold">Gemini</p><p className="text-xs text-[#666]">AIzaSy...{keys.gemini.slice(-6)}</p></div>
                    <button onClick={() => removeKey('gemini')} className="p-1.5 hover:bg-white/10 rounded-lg" data-testid="remove-gemini-key"><Trash2 size={14} className="text-[#ff4466]" /></button>
                  </div>
                )}
                {keys.openai && (
                  <div className="flex items-center gap-3 bg-[#1a1a2e] border border-white/10 rounded-xl px-4 py-3 mb-2">
                    <MessageCircle size={18} className="text-[#10a37f]" />
                    <div className="flex-1"><p className="text-sm text-white font-semibold">OpenAI</p><p className="text-xs text-[#666]">sk-...{keys.openai.slice(-6)}</p></div>
                    <button onClick={() => removeKey('openai')} className="p-1.5 hover:bg-white/10 rounded-lg" data-testid="remove-openai-key"><Trash2 size={14} className="text-[#ff4466]" /></button>
                  </div>
                )}
              </div>
              <div>
                <h3 className="text-sm font-semibold text-[#aaa] mb-2 uppercase tracking-wider">Adauga cheie</h3>
                <p className="text-xs text-[#666] mb-3">Lipeste orice cheie — detectare automata.
                  {' '}<a href="https://aistudio.google.com" target="_blank" rel="noopener noreferrer" className="text-[#0055FF] underline">Gemini (gratuit)</a>
                  {' '}sau{' '}<a href="https://platform.openai.com/api-keys" target="_blank" rel="noopener noreferrer" className="text-[#0055FF] underline">OpenAI</a>
                </p>
                <div className="flex gap-2">
                  <input type="text" value={newKeyInput} onChange={(e) => { setNewKeyInput(e.target.value); setKeyTestStatus({ testing: false, msg: '', ok: null }); }}
                    placeholder="AIzaSy... sau sk-..." data-testid="api-key-input"
                    className="flex-1 bg-[#1a1a2e] border border-white/15 text-white text-base rounded-xl px-4 py-3 outline-none focus:ring-2 focus:ring-[#0055FF]" />
                  <button onClick={addKey} disabled={!newKeyInput.trim() || keyTestStatus.testing} data-testid="save-api-key-btn"
                    className="px-5 py-3 bg-[#0055FF] hover:bg-[#0044CC] disabled:opacity-40 rounded-xl font-semibold text-white transition-all flex items-center gap-2">
                    {keyTestStatus.testing ? <Loader2 size={18} className="animate-spin" /> : <Key size={18} />}
                  </button>
                </div>
                {newKeyInput.trim() && !keyTestStatus.testing && !keyTestStatus.msg && (
                  <p className="text-xs text-[#888] mt-2">Detectat: <strong className="text-white">{detectKeyType(newKeyInput).label}</strong></p>
                )}
                {keyTestStatus.msg && (
                  <p className={`text-sm mt-2 flex items-center gap-1.5 ${keyTestStatus.ok ? 'text-[#00ff66]' : keyTestStatus.ok === false ? 'text-[#ff4466]' : 'text-[#888]'}`}>
                    {keyTestStatus.ok ? <Check size={14} /> : keyTestStatus.ok === false ? <AlertCircle size={14} /> : <Loader2 size={14} className="animate-spin" />}
                    {keyTestStatus.msg}
                  </p>
                )}
              </div>
              <div className="text-xs text-[#444] bg-[#0a0a12] rounded-xl p-3 border border-white/5">
                Cheile sunt stocate doar local in browserul tau. Nu sunt trimise pe niciun server.
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
