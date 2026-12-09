import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Animated, Pressable } from 'react-native';
import { LoadingMark } from '@/components/AppMark';
import { T, useLayout } from '@/components/ui';
import { useStore } from '@/store';
import { C } from '@/theme';

/** 01 · 스플래시 */
export default function Splash() {
  const { loggedIn, guest, ready } = useStore();
  const { width, height } = useLayout();
  const fade = useState(() => new Animated.Value(0))[0];
  const done = useRef(false);
  /** the splash has shown long enough (or was tapped) */
  const [shown, setShown] = useState(false);

  useEffect(() => {
    Animated.timing(fade, { toValue: 1, duration: 600, useNativeDriver: true }).start();
    const t = setTimeout(() => setShown(true), 1800);
    return () => clearTimeout(t);
  }, [fade]);

  // leave once both the splash has shown and the saved login has been checked
  useEffect(() => {
    if (!shown || !ready || done.current) return;
    done.current = true;
    router.replace(loggedIn || guest ? '/home' : '/start');
  }, [shown, ready, loggedIn, guest]);
  const go = () => setShown(true);

  const art = Math.min(300, width * 0.5, height * 0.4);

  return (
    <Pressable accessibilityLabel="seyo 시작하기" onPress={go} style={{ flex: 1, backgroundColor: C.white, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
      <Animated.View style={{ alignItems: 'center', opacity: fade }}>
        <LoadingMark size={art} />
      </Animated.View>
      <Animated.View style={{ position: 'absolute', left: 0, right: 0, bottom: Math.max(28, height * 0.045), alignItems: 'center', opacity: fade }}>
        <T s={12.5} c={C.muted} ls={0.02}>
          © {new Date().getFullYear()} sayitseyo
        </T>
      </Animated.View>
    </Pressable>
  );
}
