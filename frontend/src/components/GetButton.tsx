import { ActivityIndicator, View } from 'react-native';
import { useState } from 'react';
import { Btn, T } from '@/components/ui';
import { useTake } from '@/lib/take';
import { C } from '@/theme';

type Tool = { id: string; name: string; html: string };

/** App Store 받기 → 열기 pill. `big` = the blue filled button of a product page. */
export function GetButton({ tool, big, wide, onTake }: { tool: Tool; big?: boolean; /** full-width 받기 (always says 받기; opens it if already on the home) */ wide?: boolean; onTake?: () => void }) {
  const { mine, take, open } = useTake();
  const have = mine(tool.id);
  const [busy, setBusy] = useState(false);
  const press = () => {
    if (have) return open(have);
    setBusy(true);
    take(tool);
    onTake?.();
    setTimeout(() => setBusy(false), 450); // a beat so 받기 → 열기 reads as something happening
  };
  if (wide)
    return (
      <Btn accessibilityLabel={`${tool.name} 받기`} onPress={() => (have ? onTake?.() : press())} style={{ alignSelf: 'stretch', height: 50, borderRadius: 14, backgroundColor: C.point, alignItems: 'center', justifyContent: 'center' }}>
        {busy ? (
          <ActivityIndicator size="small" color={C.white} />
        ) : (
          <T w={600} s={16} c={C.white}>
            받기
          </T>
        )}
      </Btn>
    );
  const h = big ? 36 : 30;
  const filled = big && !have;
  return (
    <Btn
      accessibilityLabel={have ? `${tool.name} 열기` : `${tool.name} 받기`}
      onPress={press}
      hitSlop={10}
      style={{ minWidth: big ? 88 : 72, height: h, paddingHorizontal: 16, borderRadius: h / 2, backgroundColor: filled ? C.point : C.pill, alignItems: 'center', justifyContent: 'center' }}
    >
      {busy ? (
        <View style={{ height: 18, justifyContent: 'center' }}>
          <ActivityIndicator size="small" color={filled ? C.white : C.point} />
        </View>
      ) : (
        <T w={600} s={big ? 15 : 14} c={filled ? C.white : C.point}>
          {have ? '열기' : '받기'}
        </T>
      )}
    </Btn>
  );
}
