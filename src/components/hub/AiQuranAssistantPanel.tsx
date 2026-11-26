/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * ODILJON QORI — Live Server-Side AI Quran Study Assistant (@google/genai)
 * Grounded in Uzbek/Arabic Quranic study. Never fabricates answers when offline/unconfigured.
 */

import React, { useState, useEffect, useRef } from 'react';
import {
  Send,
  Sparkles,
  AlertCircle,
  BookOpen,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import {
  fetchAiAssistantStatus,
  askAiQuranAssistant,
  type AiChatTurn,
  type AiStatusResponse,
} from '../../services/cmsService';
import { INITIAL_SURAHS_CATALOG } from '../../data/surahsCatalog';
import { SurfaceCard } from '../ui/DesignPrimitives';

const PRESET_QUESTIONS = [
  "Fotiha surasining asosiy ma'nolari va fazilati haqida tushuntiring.",
  "Izhor, Idg'om, Iqlob va Ixfo qoidalari orasidagi farqni misollar bilan tushuntiring.",
  "30-juz suralarini samarali yodlash va muroja'a qilish uchun kunlik reja tuzib bering.",
  "Mulk surasini kechasi o'qishning fazilati va asosiy mavzulari nimalardan iborat?",
];

export const AiQuranAssistantPanel: React.FC = () => {
  const [status, setStatus] = useState<AiStatusResponse | null>(null);
  const [messages, setMessages] = useState<Array<AiChatTurn & { disclaimer?: string }>>([]);
  const [input, setInput] = useState('');
  const [selectedSurahNum, setSelectedSurahNum] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    fetchAiAssistantStatus().then(setStatus);
  }, []);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, loading]);

  const handleSend = async (promptText?: string) => {
    const cleanPrompt = (promptText ?? input).trim();
    if (!cleanPrompt || loading) return;

    setError(null);
    setInput('');
    const nextHistory = [...messages, { role: 'user' as const, text: cleanPrompt }];
    setMessages(nextHistory);
    setLoading(true);

    const surahObj = selectedSurahNum
      ? INITIAL_SURAHS_CATALOG.find((s) => s.number === Number(selectedSurahNum))
      : undefined;
    const surahContext = surahObj
      ? `${surahObj.number}-sura: ${surahObj.nameUzbek} (${surahObj.nameArabic}), ${surahObj.ayahCount} oyat, ${surahObj.revelationType === 'Makkah' ? 'Makkiy' : 'Madaniy'}`
      : undefined;

    const result = await askAiQuranAssistant({
      prompt: cleanPrompt,
      surahContext,
      history: messages.slice(-6).map((m) => ({ role: m.role, text: m.text })),
    });

    setLoading(false);

    if (result.ok && result.reply) {
      setMessages((prev) => [
        ...prev,
        { role: 'model', text: result.reply!, disclaimer: result.disclaimer },
      ]);
    } else {
      setError(result.error || "Javob olishda xatolik yuz berdi.");
    }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-5">
      <SurfaceCard elevated padding="md" className="space-y-4">
        {/* Header */}
        <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-[var(--border-subtle)]">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-2xl bg-[var(--accent-primary-soft)] text-[var(--text-accent)] flex items-center justify-center shrink-0">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <p className="text-xs font-semibold text-[var(--text-accent)]">
                Ilmiy-ma&apos;rifiy Qur&apos;on yordamchisi
              </p>
              <h2 className="text-lg sm:text-xl font-bold text-[var(--text-primary)]">
                AI Qur&apos;on Yordamchisi
              </h2>
              <p className="text-xs text-[var(--text-muted)] mt-0.5">
                Sura ma&apos;nolari, tajvid qoidalari va hifz uslubiyati bo&apos;yicha savol-javob
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1.5">
              <BookOpen className="w-3.5 h-3.5 text-[var(--text-muted)]" />
              <select
                aria-label="Sura kontekstini tanlash"
                value={selectedSurahNum}
                onChange={(e) => setSelectedSurahNum(e.target.value)}
                className="min-h-[36px] px-2.5 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
              >
                <option value="">Umumiy savol</option>
                {INITIAL_SURAHS_CATALOG.map((s) => (
                  <option key={s.number} value={s.number} className="bg-[var(--bg-surface-elevated)]">
                    {s.number}. {s.nameUzbek}
                  </option>
                ))}
              </select>
            </div>

            {messages.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setMessages([]);
                  setError(null);
                }}
                aria-label="Suhbatni tozalash"
                className="min-h-[36px] px-2.5 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-subtle)] text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] inline-flex items-center gap-1"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Tozalash</span>
              </button>
            )}
          </div>
        </div>

        {/* Honest Server Availability Banner if GEMINI_API_KEY is not configured */}
        {status && !status.available && (
          <div className="p-3.5 rounded-xl bg-[var(--state-warning-bg)] border border-[var(--state-warning)]/40 text-xs text-[var(--state-warning)] flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{status.message}</span>
          </div>
        )}

        {/* Chat Stream */}
        <div
          ref={scrollRef}
          className="min-h-[260px] max-h-[440px] overflow-y-auto space-y-4 pr-1"
        >
          {messages.length === 0 ? (
            <div className="py-4 space-y-4">
              <p className="text-xs text-[var(--text-muted)]">
                Quyidagi mavzulardan birini tanlang yoki o&apos;z savolingizni yozing:
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {PRESET_QUESTIONS.map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => handleSend(q)}
                    disabled={loading}
                    className="p-3.5 rounded-xl bg-[var(--bg-surface-muted)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] text-left text-xs sm:text-sm text-[var(--text-primary)] leading-relaxed transition-colors"
                  >
                    {q}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((msg, idx) => (
              <div
                key={idx}
                className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[88%] rounded-2xl px-4 py-3 text-sm leading-relaxed space-y-2 whitespace-pre-wrap ${
                    msg.role === 'user'
                      ? 'bg-[var(--accent-primary)] text-[var(--text-on-accent)] font-medium'
                      : 'bg-[var(--bg-surface-muted)] border border-[var(--border-subtle)] text-[var(--text-primary)]'
                  }`}
                >
                  <div>{msg.text}</div>
                  {msg.disclaimer && (
                    <p className="text-[11px] text-[var(--text-muted)] pt-2 border-t border-[var(--border-subtle)]">
                      {msg.disclaimer}
                    </p>
                  )}
                </div>
              </div>
            ))
          )}

          {loading && (
            <div className="flex items-center gap-2 text-xs text-[var(--text-accent)] py-2">
              <RefreshCw className="w-4 h-4 animate-spin" />
              <span>Manbalar asosida javob tayyorlanmoqda...</span>
            </div>
          )}
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-[var(--state-danger-bg)] border border-[var(--state-danger)]/40 text-xs text-[var(--state-danger)] flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {/* Prompt Input Form */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSend();
          }}
          className="flex items-center gap-2 pt-2 border-t border-[var(--border-subtle)]"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            maxLength={1500}
            placeholder="Qur'on surasi, tajvid qoidasi yoki hifz bo'yicha savol yozing..."
            className="flex-1 min-h-[44px] px-4 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-default)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--border-strong)]"
          />
          <button
            type="submit"
            disabled={loading || !input.trim()}
            aria-label="Savol yuborish"
            className="min-w-[44px] min-h-[44px] px-4 rounded-xl bg-[var(--accent-primary)] text-[var(--text-on-accent)] text-xs font-bold inline-flex items-center justify-center gap-1.5 tactile-press disabled:opacity-50"
          >
            <Send className="w-4 h-4" />
            <span className="hidden sm:inline">Yuborish</span>
          </button>
        </form>
      </SurfaceCard>
    </div>
  );
};
