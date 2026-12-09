import { router } from 'expo-router';
import { StyleProp, View, ViewStyle } from 'react-native';
import { AppFrame } from '@/components/AppFrame';
import { GetButton } from '@/components/GetButton';
import { ToolIcon } from '@/components/ToolIcon';
import { Btn, T } from '@/components/ui';
import { MarketItem } from '@/lib/api';
import { withImportMark } from '@/lib/vibecode';
import { C } from '@/theme';

const openTool = (id: string) => router.push({ pathname: '/get/[id]', params: { id } });

/** Live, shrunk, untouchable preview of a tool (an App Store screenshot). */
export function ToolShot({ html, width, height, state, radius = 14 }: { html: string; width: number; height: number; state?: Record<string, unknown>; radius?: number }) {
  // drawn at iPad-ish width and scaled down
  const W = Math.max(720, width);
  const k = width / W;
  const H = height / k;
  return (
    <View style={{ width, height, borderRadius: radius, overflow: 'hidden', backgroundColor: C.white, borderWidth: 0.5, borderColor: 'rgba(0,0,0,0.1)' }}>
      <View pointerEvents="none" style={{ width: W, height: H, transform: [{ translateX: -(W * (1 - k)) / 2 }, { translateY: -(H * (1 - k)) / 2 }, { scale: k }] }}>
        <AppFrame html={withImportMark(html)} state={state ?? {}} />
      </View>
      {/* the preview is a picture: this layer takes the tap */}
      <View style={{ position: 'absolute', left: 0, top: 0, right: 0, bottom: 0 }} />
    </View>
  );
}

/** App Store list row: icon · name / maker · 받기. */
/** 사용자 수: how many people use the tool (took it onto their home) */
export const users = (n: number) => (n ? `${n.toLocaleString()}명이 써요` : '새로 나왔어요');

export function ToolRow({ item, rank, line = true }: { item: MarketItem; rank?: number; line?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, height: 84 }}>
      <Btn accessibilityLabel={`${item.name}, ${item.owner.name}`} onPress={() => openTool(item.id)} style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
        <ToolIcon name={item.name} html={item.html} size={60} />
        {rank !== undefined && (
          <T w={600} s={17} style={{ width: 18 }}>
            {rank}
          </T>
        )}
      </Btn>
      <View style={{ flex: 1, alignSelf: 'stretch', flexDirection: 'row', alignItems: 'center', gap: 12, borderBottomWidth: line ? 0.5 : 0, borderColor: C.line }}>
        <Btn accessibilityElementsHidden onPress={() => openTool(item.id)} style={{ flex: 1, gap: 2, alignSelf: 'stretch', justifyContent: 'center' }}>
          <T w={500} s={16} numberOfLines={1}>
            {item.name}
          </T>
          <T s={13} c={C.muted} numberOfLines={1}>
            {item.owner.name}
          </T>
          <T s={12} c={C.sub} numberOfLines={1}>
            {users(item.copies)}
          </T>
        </Btn>
        <GetButton tool={item} />
      </View>
    </View>
  );
}

/** App Store card: screenshot on top, icon · name · 받기 under it. */
export function MarketCard({ item, width, style }: { item: MarketItem; width: number; compact?: boolean; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[{ width, gap: 12 }, style]}>
      <Btn accessibilityLabel={`${item.name}, ${item.owner.name}`} onPress={() => openTool(item.id)}>
        <ToolShot html={item.html} width={width} height={Math.round(width * 0.66)} />
      </Btn>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <ToolIcon name={item.name} html={item.html} size={44} />
        <Btn accessibilityElementsHidden onPress={() => openTool(item.id)} style={{ flex: 1, gap: 1 }}>
          <T w={500} s={15} numberOfLines={1}>
            {item.name}
          </T>
          <T s={12.5} c={C.muted} numberOfLines={1}>
            {item.owner.name} · {users(item.copies)}
          </T>
        </Btn>
        <GetButton tool={item} />
      </View>
    </View>
  );
}
