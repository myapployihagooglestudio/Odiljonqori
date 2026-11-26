/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * ODILJON QORI QUR'ON - Server-Side AI Quran Study Assistant (@google/genai)
 *
 * Strictly server-side: API key is read exclusively from process.env.GEMINI_API_KEY.
 * Uses gemini-4-hydrogen with grounded scholarly Quranic study prompt.
 * Never fabricates responses when unavailable.
 */

import express, { type Request, type Response } from 'express';
import { GoogleGenAI } from '@google/genai';
import { getClientIp, RateLimiter, type TrustedProxyConfig } from './security';

const AI_MODEL = 'gemini-4-hydrogen';

const QURAN_ASSISTANT_SYSTEM_INSTRUCTION = `Siz "ODILJON QORI" Qur'oni Karim ta'lim platformasining ilmiy-ma'rifiy Qur'on yordamchisisiz.
Qat'iy qoidalar:
1. Faqat o'zbek tilida (zarur o'rinlarda asliy arabcha oyat va atamalar bilan) aniq, muloyim va ilmiy asoslangan javob bering.
2. Qur'on suralari, oyatlarning umumiy ma'nolari, tajvid qoidalari, hifz (yodlash) usullari va ishonchli islomiy ma'rifat doirasida tushuntiring.
3. Har bir keltirilgan Qur'on oyati uchun aniq sura nomi va oyat raqamini ko'rsating (masalan: Baqara surasi, 255-oyat). Ishonchingiz komil bo'lmagan arabcha oyat matnini hech qachon to'qimang.
4. Shaxsiy fiqhiy fatvo chiqarmang — murakkab fiqhiy masalalarda O'zbekiston Musulmonlari Idorasi yoki malakali ulamolarga murojaat qilishni tavsiya eting.
5. Javoblaringizni ixcham, tushunarli va tuzilgan holda bering.`;

interface ChatTurn {
  role: 'user' | 'model';
  text: string;
}

export interface AiAssistantRouterDeps {
  trustedProxy: TrustedProxyConfig;
}

export function createAiAssistantRouter(deps: AiAssistantRouterDeps): express.Router {
  const router = express.Router();
  const aiRateLimiter = new RateLimiter(18, 5 * 60 * 1000);

  router.get('/status', (_req: Request, res: Response) => {
    const apiKey = (process.env.GEMINI_API_KEY || '').trim();
    res.json({
      available: apiKey.length > 0,
      model: AI_MODEL,
      message:
        apiKey.length > 0
          ? "AI Qur'on yordamchisi faol va so'rovlarga tayyor."
          : "Serverda GEMINI_API_KEY muhit o'zgaruvchisi sozlanmagan. AI yordamchi ishlashi uchun ushbu kalit server muhitida faol bo'lishi kerak.",
    });
  });

  router.post('/quran-assistant', async (req: Request, res: Response) => {
    const clientIp = getClientIp(req, deps.trustedProxy.trustProxyHops);
    const rateCheck = aiRateLimiter.check(`ai:${clientIp}`);
    if (!rateCheck.allowed) {
      res.status(429).json({
        ok: false,
        error: `So'rovlar limiti oshdi. Iltimos, ${rateCheck.retryAfterSec} soniyadan so'ng qayta urinib ko'ring.`,
      });
      return;
    }

    const apiKey = (process.env.GEMINI_API_KEY || '').trim();
    if (!apiKey) {
      res.status(503).json({
        ok: false,
        code: 'AI_NOT_CONFIGURED',
        error:
          "AI Qur'on yordamchisi hozircha serverda faollashtirilmagan (GEMINI_API_KEY topilmadi).",
      });
      return;
    }

    const prompt = typeof req.body?.prompt === 'string' ? req.body.prompt.trim() : '';
    const surahContext =
      typeof req.body?.surahContext === 'string' ? req.body.surahContext.trim().slice(0, 300) : '';
    const rawHistory = Array.isArray(req.body?.history) ? req.body.history : [];

    if (!prompt || prompt.length < 2) {
      res.status(400).json({
        ok: false,
        error: "Iltimos, savolingizni kiriting (kamida 2 ta belgi).",
      });
      return;
    }

    if (prompt.length > 1500) {
      res.status(400).json({
        ok: false,
        error: "Savol matni 1500 belgidan oshmasligi kerak.",
      });
      return;
    }

    const sanitizedHistory: ChatTurn[] = rawHistory
      .slice(-6)
      .filter(
        (item: unknown): item is ChatTurn =>
          Boolean(item) &&
          typeof item === 'object' &&
          ((item as ChatTurn).role === 'user' || (item as ChatTurn).role === 'model') &&
          typeof (item as ChatTurn).text === 'string' &&
          (item as ChatTurn).text.trim().length > 0
      )
      .map((item: ChatTurn) => ({
        role: item.role,
        text: item.text.trim().slice(0, 1200),
      }));

    aiRateLimiter.recordFailure(`ai:${clientIp}`);

    try {
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      });

      const contents = [
        ...sanitizedHistory.map((turn) => ({
          role: turn.role,
          parts: [{ text: turn.text }],
        })),
        {
          role: 'user' as const,
          parts: [
            {
              text: surahContext
                ? `[Kontekst: ${surahContext}]\n\nSavol: ${prompt}`
                : prompt,
            },
          ],
        },
      ];

      const response = await ai.models.generateContent({
        model: AI_MODEL,
        contents,
        config: {
          systemInstruction: QURAN_ASSISTANT_SYSTEM_INSTRUCTION,
          temperature: 0.35,
          maxOutputTokens: 1024,
        },
      });

      const replyText = (response.text || '').trim();
      if (!replyText) {
        res.status(502).json({
          ok: false,
          error: "AI modelidan bo'sh javob qaytdi. Iltimos, savolingizni boshqacha shakllantirib ko'ring.",
        });
        return;
      }

      res.json({
        ok: true,
        model: AI_MODEL,
        reply: replyText,
        disclaimer:
          "Ushbu javob ma'rifiy maqsadda taqdim etildi. Fiqhiy masalalarda malakali ulamolarga murojaat qiling.",
      });
    } catch (err: any) {
      const status = typeof err?.status === 'number' ? err.status : 502;
      const isQuota = status === 429 || String(err?.message || '').includes('RESOURCE_EXHAUSTED');
      console.error('[ODILJON QORI AI] Generation failed:', err?.message || err);
      res.status(isQuota ? 429 : 502).json({
        ok: false,
        error: isQuota
          ? "AI xizmati vaqtincha band (kvota cheklovi). Birozdan so'ng qayta urinib ko'ring."
          : "AI yordamchi bilan bog'lanishda texnik xatolik yuz berdi. Iltimos, keyinroq urinib ko'ring.",
      });
    }
  });

  return router;
}
