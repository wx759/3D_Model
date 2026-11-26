import type { CarPart } from './carState';

export type VoiceIntent = Readonly<{ part: CarPart; open: boolean }>;

const objects: ReadonlyArray<readonly [string, CarPart]> = [
  ['车窗', 'window'],
  ['驾驶位车窗', 'window'],
  ['车门', 'door'],
  ['驾驶位车门', 'door'],
  ['后备箱', 'trunk'],
  ['尾箱', 'trunk'],
];

export function parseVoiceCommand(text: string): VoiceIntent | null {
  const normalized = text.replace(/\s+/gu, '').replace(/[。.!！?？,，;；:：]+$/u, '');
  for (const [name, part] of objects) {
    for (const action of ['开', '打开', '开启']) {
      if (normalized === action + name) return { part, open: true };
    }
    for (const action of ['关', '关闭', '关上']) {
      if (normalized === action + name) return { part, open: false };
    }
  }
  if (normalized === '降下车窗' || normalized === '降下驾驶位车窗') return { part: 'window', open: true };
  if (normalized === '升起车窗' || normalized === '升起驾驶位车窗') return { part: 'window', open: false };
  return null;
}
