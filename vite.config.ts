import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig, loadEnv, type Plugin } from 'vite';
import aiHandler from './api/ai-agent.js';

function localAiApiPlugin(): Plugin {
  return {
    name: 'local-ai-api',
    configureServer(server) {
      server.middlewares.use('/api/ai-agent', (req, res) => {
        let raw = '';
        req.on('data', (chunk) => {
          raw += chunk;
        });
        req.on('end', () => {
          const mockRes = {
            statusCode: 200,
            setHeader: (k: string, v: string) => res.setHeader(k, v),
            status(code: number) {
              res.statusCode = code;
              return this;
            },
            json(data: unknown) {
              res.end(JSON.stringify(data));
            },
          };
          void aiHandler({ method: req.method, body: raw }, mockRes);
        });
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  if (env.NVIDIA_API_KEY && !process.env.NVIDIA_API_KEY) {
    process.env.NVIDIA_API_KEY = env.NVIDIA_API_KEY;
  }
  if (env.NVIDIA_MODEL && !process.env.NVIDIA_MODEL) {
    process.env.NVIDIA_MODEL = env.NVIDIA_MODEL;
  }

  return {
    plugins: [react(), tailwindcss(), localAiApiPlugin()],
    server: {
      allowedHosts: true,
      proxy: {
        '/ws': {
          target: 'ws://localhost:3001',
          ws: true,
        },
      },
    },
  };
});
