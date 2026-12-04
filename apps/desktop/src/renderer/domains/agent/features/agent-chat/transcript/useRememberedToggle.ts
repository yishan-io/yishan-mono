import { useState } from "react";

const toggledKeys = new Set<string>();

/** An on/off state, off at first, that outlives the unmounting of rows scrolled out of the virtual list. */
export function useRememberedToggle(key: string): [boolean, () => void] {
  const [isOn, setIsOn] = useState(() => toggledKeys.has(key));

  const toggle = () => {
    if (isOn) toggledKeys.delete(key);
    else toggledKeys.add(key);
    setIsOn(!isOn);
  };

  return [isOn, toggle];
}
