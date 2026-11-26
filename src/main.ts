import './style.css';
import { createCarScene } from './carScene';
import { createCarState } from './carState';
import { parseVoiceCommand } from './voiceCommand';

const carState = createCarState();
createCarScene(document.querySelector<HTMLElement>('#car-view')!, document.querySelector<HTMLButtonElement>('#reset-view')!, carState);
carState.subscribe(state => {
  document.querySelector<HTMLElement>('[data-car-part="window"]')!.textContent = state.window ? '打开' : '关闭';
  document.querySelector<HTMLElement>('[data-car-part="door"]')!.textContent = state.door ? '打开' : '关闭';
  document.querySelector<HTMLElement>('[data-car-part="trunk"]')!.textContent = state.trunk ? '打开' : '关闭';
});

const button = document.querySelector<HTMLButtonElement>('#record')!;
const status = document.querySelector<HTMLElement>('#status')!;
const info = document.querySelector<HTMLElement>('#audio-info')!;
const transcript = document.querySelector<HTMLElement>('#transcript')!;
const intentResult = document.querySelector<HTMLElement>('#intent-result')!;
const partNames = { window: '驾驶位车窗', door: '驾驶位车门', trunk: '后备箱' } as const;
const canvas = document.createElement('canvas');
document.querySelector<HTMLElement>('#webgl')!.textContent = canvas.getContext('webgl2') || canvas.getContext('webgl') ? 'WebGL 可用' : 'WebGL 不可用';

let stream: MediaStream | null = null;
let recorder: MediaRecorder | null = null;
let chunks: Blob[] = [];
let phase: 'idle' | 'starting' | 'recording' | 'processing' = 'idle';

function errorMessage(error: unknown): string {
  if (error instanceof DOMException && error.name === 'NotAllowedError') return '麦克风权限被拒绝';
  if (error instanceof DOMException && error.name === 'NotFoundError') return '未找到麦克风';
  return error instanceof Error ? error.message : '录音失败';
}

async function toWav(blob: Blob): Promise<Blob> {
  const context = new AudioContext();
  try {
    const decoded = await context.decodeAudioData(await blob.arrayBuffer());
    const length = Math.ceil(decoded.duration * 16000);
    const offline = new OfflineAudioContext(1, length, 16000);
    const source = offline.createBufferSource();
    source.buffer = decoded;
    source.connect(offline.destination);
    source.start();
    const audio = await offline.startRendering();
    const samples = audio.getChannelData(0);
    const bytes = new ArrayBuffer(44 + samples.length * 2);
    const view = new DataView(bytes);
    const write = (offset: number, value: string) => { for (let i = 0; i < value.length; i++) view.setUint8(offset + i, value.charCodeAt(i)); };
    write(0, 'RIFF'); view.setUint32(4, bytes.byteLength - 8, true); write(8, 'WAVE'); write(12, 'fmt ');
    view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
    view.setUint32(24, 16000, true); view.setUint32(28, 32000, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true);
    write(36, 'data'); view.setUint32(40, samples.length * 2, true);
    for (let i = 0; i < samples.length; i++) view.setInt16(44 + i * 2, Math.max(-1, Math.min(1, samples[i])) * 32767, true);
    return new Blob([bytes], { type: 'audio/wav' });
  } finally { await context.close(); }
}

async function transcribe(blob: Blob) {
  status.textContent = '识别中…';
  const wav = await toWav(blob);
  info.textContent = `WAV / PCM 16-bit / mono / 16000 Hz / ${wav.size} bytes`;
  const response = await fetch('/api/transcribe', { method: 'POST', headers: { 'Content-Type': 'audio/wav' }, body: wav });
  const result = await response.json() as { text?: string; error?: string };
  if (!response.ok) throw new Error(result.error || '转写失败');
  transcript.textContent = `转写文本：${result.text || '（空）'}`;
  if (!result.text?.trim()) {
    status.textContent = '未识别到语音';
    intentResult.textContent = '';
    return;
  }
  const intent = parseVoiceCommand(result.text);
  if (intent) {
    const alreadyAtTarget = carState.getState()[intent.part] === intent.open;
    carState.set(intent.part, intent.open);
    intentResult.textContent = `控制意图：${partNames[intent.part]} → ${intent.open ? '打开' : '关闭'}${alreadyAtTarget ? '（已处于该状态）' : '（已执行）'}`;
  } else {
    intentResult.textContent = '不支持此指令';
  }
  status.textContent = '识别完成';
}

button.addEventListener('click', async () => {
  if (phase === 'recording') {
    phase = 'processing';
    button.disabled = true;
    button.textContent = '正在识别…';
    recorder?.stop();
    return;
  }
  if (phase !== 'idle') return;
  phase = 'starting';
  button.disabled = true;
  status.textContent = '正在请求麦克风…';
  transcript.textContent = '';
  info.textContent = '';
  intentResult.textContent = '';
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    chunks = [];
    recorder = new MediaRecorder(stream);
    recorder.addEventListener('dataavailable', e => { if (e.data.size) chunks.push(e.data); });
    recorder.addEventListener('stop', () => {
      stream?.getTracks().forEach(track => track.stop()); stream = null;
      const blob = new Blob(chunks, { type: recorder?.mimeType || 'audio/webm' });
      if (!blob.size) { status.textContent = '未录到音频'; phase = 'idle'; button.disabled = false; button.textContent = '点击开始录音'; return; }
      void transcribe(blob).catch(e => { status.textContent = errorMessage(e); intentResult.textContent = ''; }).finally(() => { phase = 'idle'; button.disabled = false; button.textContent = '点击开始录音'; });
    }, { once: true });
    recorder.start();
    phase = 'recording';
    button.disabled = false;
    button.textContent = '点击结束并识别';
    status.textContent = '正在聆听…';
  } catch (error) { stream?.getTracks().forEach(track => track.stop()); stream = null; phase = 'idle'; button.disabled = false; button.textContent = '点击开始录音'; status.textContent = errorMessage(error); }
});
