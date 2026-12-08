import { useEffect, useState } from 'react';

const KEY = 'tft-toolkit:fx';

export function useFx(): [boolean, (on: boolean) => void] {
  const [on, setOn] = useState(() => localStorage.getItem(KEY) !== 'off');
  useEffect(() => {
    document.documentElement.dataset.fx = on ? 'on' : 'off';
    localStorage.setItem(KEY, on ? 'on' : 'off');
  }, [on]);
  return [on, setOn];
}
