import { Image, View } from 'react-native';
import { T } from '@/components/ui';
import type { Person } from '@/lib/page';

/** a person's face: their profile photo, else the first letter on their color */
export function Avatar({ p, size }: { p: Pick<Person, 'photo' | 'initial' | 'bg'>; size: number }) {
  if (p.photo) return <Image accessibilityIgnoresInvertColors source={{ uri: p.photo }} style={{ width: size, height: size, borderRadius: size / 2 }} />;
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: p.bg, alignItems: 'center', justifyContent: 'center' }}>
      <T w={500} s={size * 0.44}>
        {p.initial}
      </T>
    </View>
  );
}
