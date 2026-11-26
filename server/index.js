import express from 'express';

export function createApp({ apiKey = process.env.DeepSeek_API_KEY, fetcher = fetch } = {}) {
  const app = express();
  app.get('/api/health', (_req, res) => res.json({ ok: true }));
  app.post('/api/transcribe', express.raw({ type: 'audio/wav', limit: '8mb' }), async (req, res) => {
    if (!Buffer.isBuffer(req.body) || req.body.length < 44 || req.body.toString('ascii', 0, 4) !== 'RIFF' || req.body.toString('ascii', 8, 12) !== 'WAVE') return res.status(400).json({ error: '需要 PCM WAV 音频' });
    const rate = req.body.readUInt32LE(24);
    const channels = req.body.readUInt16LE(22);
    const byteRate = req.body.readUInt32LE(28);
    if (req.body.readUInt16LE(20) !== 1 || req.body.readUInt16LE(34) !== 16 || ![8000, 16000, 22050, 24000, 32000, 44100, 48000].includes(rate) || ![1, 2].includes(channels) || byteRate !== rate * channels * 2 || (req.body.length - 44) / byteRate > 120) return res.status(400).json({ error: '音频格式或时长不符合要求' });
    if (!apiKey) return res.status(503).json({ error: '语音服务未配置' });
    try {
      const form = new FormData();
      form.set('file', new Blob([req.body], { type: 'audio/wav' }), 'speech.wav');
      const upstream = await fetcher('https://api.deepseek.com/v1/tools/asr', { method: 'POST', headers: { Authorization: `Bearer ${apiKey}` }, body: form, signal: AbortSignal.timeout(30000) });
      if (!upstream.ok) return res.status(502).json({ error: `语音服务失败（${upstream.status}）` });
      const data = await upstream.json();
      return res.json({ text: typeof data.text === 'string' ? data.text : '' });
    } catch { return res.status(502).json({ error: '语音服务暂不可用' }); }
  });
  app.use((error, _req, res, _next) => res.status(error.status || 500).json({ error: error.status === 413 ? '音频文件过大' : '请求失败' }));
  return app;
}

if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) createApp().listen(3001, '127.0.0.1', () => console.log('P0 server listening on 127.0.0.1:3001'));
