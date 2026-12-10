import { useState } from "react";

const toggledKeys = new Set<string>();

/** An on/off state, off at first, that outlives a row the list unmounts while it is scrolled away. */
export function useRememberedToggle(key: string): [boolean, () => void] {
  const [isOn, setOn] = useState(() => toggledKeys.has(key));
  const toggle = () => {
    if (isOn) toggledKeys.delete(key);
    else toggledKeys.add(key);
    setOn(!isOn);
  };
  return [isOn, toggle];
}
