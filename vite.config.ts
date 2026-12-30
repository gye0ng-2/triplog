import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

/** npm run dev 에서도 Vercel처럼 /api/chat 이 동작하게 한다 */
function devApi(): Plugin {
  return {
    name: 'dev-api',
    apply: 'serve',
    configureServer(server) {
      // 이름에 VITE_ 를 붙이지 않아야 키가 브라우저 코드에 들어가지 않는다
      const key = loadEnv(server.config.mode, server.config.envDir || process.cwd(), 'GEMINI_').GEMINI_API_KEY;
      if (key) process.env.GEMINI_API_KEY = key;

      server.middlewares.use('/api/chat', async (req, res) => {
        try {
          if (req.method !== 'POST') { res.statusCode = 405; res.end(); return; }
          const chunks: Buffer[] = [];
          for await (const chunk of req) chunks.push(chunk as Buffer);
          const { POST } = await server.ssrLoadModule('/api/chat.ts') as typeof import('./api/chat');
          const response = await POST(new Request('http://localhost/api/chat', { method: 'POST', body: Buffer.concat(chunks).toString('utf8') }));
          res.statusCode = response.status;
          response.headers.forEach((value, name) => res.setHeader(name, value));
          res.end(await response.text());
        } catch (error) {
          console.error('[dev-api]', error);
          res.statusCode = 500;
          res.end();
        }
      });
    },
  };
}

export default defineConfig({ plugins: [react(), tailwindcss(), devApi()] });
