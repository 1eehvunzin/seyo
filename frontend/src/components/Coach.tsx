import { useEffect, useState } from 'react';
import { Animated, View } from 'react-native';
import { Btn, Icon, T } from '@/components/ui';
import { endTour, SHOWN, Step, stepNo, useTour } from '@/lib/tour';
import { C } from '@/theme';

/**
 * The tour's caption: a dark capsule (like a subtitle in a product film) with where you are
 * (1/7), what to do, and an optional action. Shown only while `step` is the tour's step.
 */
export function Coach({ step, text, action, bottom = 28, top }: { step: Step | Step[]; text: string; action?: { label: string; onPress: () => void }; bottom?: number; top?: number }) {
  const cur = useTour();
  const on = !!cur && (Array.isArray(step) ? step.includes(cur) : cur === step);
  const [a] = useState(() => new Animated.Value(0));
  useEffect(() => {
    a.setValue(0);
    if (on) Animated.spring(a, { toValue: 1, useNativeDriver: true, friction: 8, tension: 70 }).start();
  }, [on, cur, a]);
  if (!on || !cur) return null;
  return (
    <Animated.View
      pointerEvents="box-none"
      style={{ position: 'absolute', left: 0, right: 0, ...(top !== undefined ? { top } : { bottom }), alignItems: 'center', opacity: a, transform: [{ translateY: a.interpolate({ inputRange: [0, 1], outputRange: [top !== undefined ? -14 : 14, 0] }) }], zIndex: 50 }}
    >
      <View accessibilityLiveRegion="polite" style={{ maxWidth: 640, marginHorizontal: 20, flexDirection: 'row', alignItems: 'center', gap: 14, paddingLeft: 18, paddingRight: 8, paddingVertical: 8, borderRadius: 26, backgroundColor: 'rgba(29,29,31,0.92)', shadowColor: '#000', shadowOpacity: 0.18, shadowRadius: 18, shadowOffset: { width: 0, height: 8 } }}>
        <T w={600} s={12.5} c="rgba(255,255,255,0.55)">
          {stepNo(cur)}/{SHOWN}
        </T>
        <T w={500} s={15} c={C.white} style={{ flexShrink: 1, paddingVertical: 6 }}>
          {text}
        </T>
        {action && (
          <Btn onPress={action.onPress} accessibilityLabel={action.label} style={{ height: 36, paddingHorizontal: 16, borderRadius: 18, backgroundColor: C.white, justifyContent: 'center' }}>
            <T w={600} s={14} c={C.ink}>
              {action.label}
            </T>
          </Btn>
        )}
        <Btn onPress={endTour} accessibilityLabel="둘러보기 그만" hitSlop={8} style={{ width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="close" size={14} color="rgba(255,255,255,0.6)" stroke={2.2} />
        </Btn>
      </View>
    </Animated.View>
  );
}
