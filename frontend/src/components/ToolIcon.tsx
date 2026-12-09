import { View } from 'react-native';
import { T } from '@/components/ui';

/** seyo pastels (브랜딩: sky star, queen pink, floral white…) for tool icons */
const TINTS = ['#CFE2F6', '#F5D3DE', '#F6F1E7', '#E8F2B4', '#E3DDF5', '#D6EFE6'];

const EMOJI = /\p{Extended_Pictographic}/u;

/** A tool's glyph: <meta name="seyo:icon" content="🧳">, else an emoji in its <title>, else its first letter. */
export function glyphOf(name: string, html?: string): string {
  const meta = html?.match(/<meta[^>]+name=["']seyo:icon["'][^>]+content=["']([^"']+)["']/i)?.[1];
  if (meta) return [...meta.trim()][0] ?? '';
  const title = html?.match(/<title>([^<]*)<\/title>/i)?.[1] ?? '';
  const e = [...`${name} ${title}`].find((ch) => EMOJI.test(ch));
  if (e) return e;
  return [...name.trim()][0] ?? '·';
}

function tintOf(name: string) {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return TINTS[h % TINTS.length];
}

/** iOS-style app icon (continuous-ish rounded square) for a tool. */
export function ToolIcon({ name, html, size }: { name: string; html?: string; size: number }) {
  const g = glyphOf(name, html);
  const emoji = EMOJI.test(g);
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ width: size, height: size, borderRadius: size * 0.225, backgroundColor: tintOf(name), alignItems: 'center', justifyContent: 'center', borderWidth: 0.5, borderColor: 'rgba(0,0,0,0.06)' }}
    >
      <T w={emoji ? 400 : 600} s={size * (emoji ? 0.5 : 0.42)} ls={-0.02} style={{ lineHeight: size * 0.62 }}>
        {g}
      </T>
    </View>
  );
}
