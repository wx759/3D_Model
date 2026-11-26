export type CarPart = 'window' | 'door' | 'trunk';
export type CarStatus = Readonly<Record<CarPart, boolean>>;

export function createCarState() {
  let status: CarStatus = { window: false, door: false, trunk: false };
  const listeners = new Set<(status: CarStatus) => void>();

  const set = (part: CarPart, open: boolean) => {
    if (status[part] === open) return;
    status = { ...status, [part]: open };
    listeners.forEach(listener => listener(status));
  };

  return {
    getState: () => status,
    set,
    toggle: (part: CarPart) => set(part, !status[part]),
    subscribe(listener: (status: CarStatus) => void) {
      listeners.add(listener);
      listener(status);
      return () => listeners.delete(listener);
    },
  };
}

export type CarState = ReturnType<typeof createCarState>;
