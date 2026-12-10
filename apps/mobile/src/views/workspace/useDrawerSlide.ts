import { useEffect, useRef, useState } from "react";
import { Animated, Easing } from "react-native";

const OPEN_MS = 240;
const CLOSE_MS = 200;

/**
 * Slides a drawer of the given width in from the left while its scrim fades in, and back out on close. The modal
 * stays mounted until the slide out ends, so `isMounted` is what to pass as its visibility.
 */
export function useDrawerSlide(isOpen: boolean, width: number) {
  const progress = useRef(new Animated.Value(0)).current;
  const [isMounted, setMounted] = useState(isOpen);

  useEffect(() => {
    if (isOpen) setMounted(true);
    const animation = Animated.timing(progress, {
      toValue: isOpen ? 1 : 0,
      duration: isOpen ? OPEN_MS : CLOSE_MS,
      easing: isOpen ? Easing.out(Easing.cubic) : Easing.in(Easing.cubic),
      useNativeDriver: true,
    });
    animation.start(({ finished }) => {
      if (finished && !isOpen) setMounted(false);
    });
    return () => animation.stop();
  }, [isOpen, progress]);

  return {
    isMounted,
    panelStyle: { transform: [{ translateX: progress.interpolate({ inputRange: [0, 1], outputRange: [-width, 0] }) }] },
    scrimStyle: { opacity: progress },
  };
}
