import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, View } from 'react-native';
import { ToolRow } from '@/components/MarketCard';
import { Btn, Icon, Screen, T, useLayout } from '@/components/ui';
import { api, type MarketItem } from '@/lib/api';
import { C } from '@/theme';

/** 인기 도구 순위: every 마켓 tool, most used first (App Store top charts) */
export default function Ranking() {
  const { width, gutter } = useLayout();
  const pad = Math.max(gutter, 20);
  const inner = Math.min(width - pad * 2, 760);
  const [items, setItems] = useState<MarketItem[] | null>(null);
  useEffect(() => {
    api
      .market()
      .then((x) => setItems([...x].sort((a, b) => b.copies - a.copies)))
      .catch(() => setItems([]));
  }, []);
  const back = () => (router.canGoBack() ? router.back() : router.replace('/market'));
  return (
    <Screen bg={C.white}>
      <View style={{ height: 52, justifyContent: 'center', paddingHorizontal: pad - 10 }}>
        <Btn accessibilityLabel="마켓으로" onPress={back} style={{ flexDirection: 'row', alignItems: 'center', gap: 2, alignSelf: 'flex-start', padding: 6 }}>
          <Icon name="back" size={20} color={C.point} stroke={2} />
          <T s={16} c={C.point}>
            마켓
          </T>
        </Btn>
      </View>
      <ScrollView contentContainerStyle={{ paddingBottom: 48 }}>
        <View style={{ width: inner, alignSelf: 'center', gap: 4 }}>
          <T w={600} s={30} ls={-0.03} accessibilityRole="header">
            인기 도구
          </T>
          <T s={14} c={C.muted} style={{ marginBottom: 10 }}>
            사람들이 가장 많이 쓰는 순서예요
          </T>
          {!items ? (
            <ActivityIndicator color={C.muted} style={{ padding: 40 }} />
          ) : (
            items.map((it, i) => <ToolRow key={it.id} item={it} rank={i + 1} line={i < items.length - 1} />)
          )}
        </View>
      </ScrollView>
    </Screen>
  );
}
