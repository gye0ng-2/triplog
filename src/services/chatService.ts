import type { Trip } from '../types';

export type ChatMessage = { role: 'user' | 'assistant'; text: string };

/** 다람쥐 챗봇 응답. API 키는 서버 함수(api/chat.ts)에만 있고, 브라우저는 /api/chat 만 부른다. */
export const chatService = {
  async reply(history: ChatMessage[], trip: Trip | null): Promise<string> {
    const res = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ history: history.slice(-20), trip }),
    });
    if (!res.ok) throw new Error(`chat ${res.status}`);
    const data = await res.json() as { text?: unknown };
    if (typeof data.text !== 'string') throw new Error('chat: 잘못된 응답');
    return data.text;
  },
};
