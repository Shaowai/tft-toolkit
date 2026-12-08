import { useEffect, useState } from 'react';

export interface OverlayState {
  visible: boolean;
  clickThrough: boolean;
  opacity: number;
  layout: 'h' | 'v';
  expanded: boolean;
  keys: { toggle: string; through: string };
  keysOk: { toggle: boolean; through: boolean };
}

export interface DesktopBridge {
  overlay?: {
    state: () => Promise<OverlayState>;
    show: (show?: boolean) => Promise<OverlayState>;
    clickThrough: (on?: boolean) => Promise<OverlayState>;
    opacity: (v: number) => Promise<OverlayState>;
    layout: (l: 'h' | 'v') => Promise<OverlayState>;
    expand: (on?: boolean) => Promise<OverlayState>;
    onState: (cb: (s: OverlayState) => void) => () => void;
  };
  focusMain?: (hash?: string) => Promise<boolean>;
  copy?: (text: string) => Promise<boolean>;
}

export const desktop: DesktopBridge | undefined = (window as unknown as { tftDesktop?: DesktopBridge }).tftDesktop;

export function useOverlayState(): OverlayState | null {
  const [s, setS] = useState<OverlayState | null>(null);
  useEffect(() => {
    const o = desktop?.overlay;
    if (!o) return;
    o.state().then(setS);
    return o.onState(setS);
  }, []);
  return s;
}

export const OVERLAY_COMP_KEY = 'tft-toolkit:overlay-comp';

export const DOWNLOAD_URL = 'https://github.com/tft-toolkit/tft-toolkit.github.io/releases/latest';
