import { Image, useWindowDimensions, View } from 'react-native';
import { C } from '@/theme';
import { Wordmark } from './ui';

/**
 * seyo 정체성 (Figma SEYO세요 · Page 3 "인스타 한 장짜리"): the dotted script "Say it,", the gray
 * seyo.. logo, and the sky-blue halftone star behind them. Positions are the Figma frame's
 * (1080 wide), scaled to `width`. Covers only (splash, start, market): page bodies stay minimal.
 */
const FRAME = { w: 1080, h: 1010 };
const STAR = { x: 56, y: 148, w: 964, h: 902 };
const SAY = { x: 107, y: 361, w: 745, h: 394 };
const LOGO = { x: 534, y: 699, w: 456, h: 146 };
/** the art starts at the star's top: drop the empty band above it */
const TOP = STAR.y - 10;

export function BrandLockup({ width, star = true }: { width: number; star?: boolean }) {
  const k = width / FRAME.w;
  const box = (r: { x: number; y: number; w: number; h: number }) => ({ position: 'absolute' as const, left: r.x * k, top: (r.y - TOP) * k, width: r.w * k, height: r.h * k });
  return (
    <View accessible accessibilityRole="image" accessibilityLabel="Say it, seyo.." style={{ width, height: (FRAME.h - TOP) * k }}>
      {star && <Image source={require('../../assets/brand/star-dots.png')} style={box(STAR)} resizeMode="contain" />}
      <Image source={require('../../assets/brand/sayit-dots.png')} style={box(SAY)} resizeMode="contain" />
      <View style={box(LOGO)}>
        <Wordmark height={LOGO.h * k} color={C.brandGray} />
      </View>
    </View>
  );
}

/** Just the halftone star, for small cover marks (empty states, invites). */
export function DotStar({ size }: { size: number }) {
  return <Image accessibilityElementsHidden importantForAccessibility="no" source={require('../../assets/brand/star-dots.png')} style={{ width: size, height: (size * STAR.h) / STAR.w }} resizeMode="contain" />;
}

/** the dotted "Say it," script on its own (for banners) */
export function SayIt({ width }: { width: number }) {
  return <Image accessibilityElementsHidden importantForAccessibility="no" source={require('../../assets/brand/sayit-dots.png')} style={{ width, height: (width * SAY.h) / SAY.w }} resizeMode="contain" />;
}

/**
 * The home screen's mood for any screen: a soft off-white with seyo's dotted star, large and faint,
 * low on the right. Sits behind the content (absolute).
 */
export function StarWall() {
  const { width, height } = useWindowDimensions();
  const size = Math.max(width, height) * 0.62;
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0, right: 0, bottom: 0, backgroundColor: '#F7F8FB', overflow: 'hidden' }}>
      <View style={{ position: 'absolute', right: -size * 0.18, bottom: -size * 0.2, opacity: 0.5 }}>
        <DotStar size={size} />
      </View>
    </View>
  );
}
