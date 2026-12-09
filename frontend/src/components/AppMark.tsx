import { useEffect, useState, useId } from 'react';
import { Animated, Easing, View } from 'react-native';
import Svg, { Defs, FeGaussianBlur, Filter, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { T, Wordmark } from '@/components/ui';

/** Figma AppIcon star (1024 artboard), sky blue */
const STAR = 'M472 219.6L564.8 430.8L792 450L619.2 600.4L673.6 824.4L472 702.8L270.4 824.4L324.8 600.4L152 450L379.2 430.8L472 219.6Z';
const STAR_BLUE = '#CFE2F6';
const INK = '#1D1D1F';

/**
 * Logo = AppIcon A (Figma 98:98): the sky star behind the seyo.. wordmark, drawn on the icon's
 * 1024 artboard and cropped to the wordmark's width. `width` is the wordmark width.
 */
export function AppMark({ width }: { width: number }) {
  const k = width / 700; // wordmark is 700 wide on the artboard
  // star on the artboard: x 322, y 297.49, 380 × 359.1 ; wordmark: x 162, y 398.79, 700 × 226.43
  const top = 297.49;
  const h = (Math.max(297.49 + 359.1, 398.79 + 226.43) - top) * k;
  const s = 380 / 640;
  return (
    <View accessibilityLabel="seyo.." style={{ width, height: h }}>
      <Svg width={width} height={h} viewBox={`162 ${top} 700 ${h / k}`} style={{ position: 'absolute' }}>
        <Path d={STAR} fill={STAR_BLUE} transform={`translate(${322 - 152 * s} ${top - 219.6 * s}) scale(${s})`} />
      </Svg>
      <View style={{ position: 'absolute', left: 0, top: (398.79 - top) * k }}>
        <Wordmark height={226.43 * k} color={INK} />
      </View>
    </View>
  );
}

/**
 * Loading mark = AppIcon C (Figma 98:105): the star with seyo..'s two dots, which hop one after
 * the other while something loads. `size` is the icon artboard size.
 */
export function LoadingMark({ size }: { size: number }) {
  const k = size / 1024;
  const [a] = useState(() => [new Animated.Value(0), new Animated.Value(0)]);
  useEffect(() => {
    const hop = (v: Animated.Value) =>
      Animated.sequence([
        Animated.timing(v, { toValue: 1, duration: 260, easing: Easing.out(Easing.quad), useNativeDriver: true }),
        Animated.timing(v, { toValue: 0, duration: 260, easing: Easing.in(Easing.quad), useNativeDriver: true }),
      ]);
    const loop = Animated.loop(Animated.sequence([hop(a[0]), hop(a[1]), Animated.delay(380)]));
    loop.start();
    return () => loop.stop();
  }, [a]);
  const r = 30 * k;
  return (
    <View accessibilityRole="progressbar" accessibilityLabel="불러오는 중" style={{ width: size, height: size }}>
      <Svg width={size} height={size} viewBox="0 0 1024 1024" style={{ position: 'absolute' }}>
        <Path d={STAR} fill={STAR_BLUE} />
      </Svg>
      {[694, 780].map((cx, i) => (
        <Animated.View
          key={cx}
          style={{
            position: 'absolute',
            left: cx * k - r,
            top: 776.4 * k - r,
            width: r * 2,
            height: r * 2,
            borderRadius: r,
            backgroundColor: INK,
            transform: [{ translateY: a[i].interpolate({ inputRange: [0, 1], outputRange: [0, -46 * k] }) }],
          }}
        />
      ))}
    </View>
  );
}

/** the plain sky star (no dots), e.g. the 마켓 app icon in the dock */
export function SolidStar({ size }: { size: number }) {
  return (
    <Svg width={size} height={(size * 604.8) / 640} viewBox="152 219.6 640 604.8">
      <Path d={STAR} fill={STAR_BLUE} />
    </Svg>
  );
}

/** 마켓 app icon: an iOS-style tile, seyo sky gradient, a clean white bag with the star punched in */
export function MarketBag({ size }: { size: number }) {
  // its own gradient id: on web a shared id can point at a copy on a hidden screen, and the tile goes clear
  const id = `mk-bg-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  return (
    <Svg width={size} height={size} viewBox="0 0 60 60">
      <Defs>
        <LinearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#8EC0F5" />
          <Stop offset="1" stopColor="#3F8EF0" />
        </LinearGradient>
      </Defs>
      <Rect width={60} height={60} rx={14} fill={`url(#${id})`} />
      <Path d="M23.5 23v-2.2a6.5 6.5 0 0 1 13 0V23" fill="none" stroke="#FFFFFF" strokeWidth={2.6} strokeLinecap="round" />
      <Path d="M17.2 23h25.6a1.6 1.6 0 0 1 1.6 1.75l-1.5 17.4a3 3 0 0 1-3 2.75H20.1a3 3 0 0 1-3-2.75l-1.5-17.4A1.6 1.6 0 0 1 17.2 23Z" fill="#FFFFFF" />
      <Path d="M30 28.6l1.75 3.85 4.2.36-3.18 2.78.95 4.1L30 37.5l-3.72 2.2.95-4.1-3.18-2.78 4.2-.36L30 28.6Z" fill="#5A9EF2" />
    </Svg>
  );
}

/**
 * "세요" set as the brand's signature: the word in ink with a soft, blurred sky star glowing behind
 * it. Only for the few 세요 worth the accent (말하세요, 올려 주세요) — not every sentence ending.
 */
export function SeyoWord({ size, color = INK, w = 600 }: { size: number; color?: string; w?: 400 | 500 | 600 }) {
  const star = size * 1.9;
  const blur = `seyo-blur-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  return (
    <View style={{ alignSelf: 'flex-start' }}>
      <View pointerEvents="none" style={{ position: 'absolute', left: (size * 2 - star) / 2 + size * 0.55, top: (size * 1.3 - star) / 2 - size * 0.4, width: star, height: star }}>
        <Svg width={star} height={star} viewBox="100 170 740 700">
          <Defs>
            <Filter id={blur} x="-30%" y="-30%" width="160%" height="160%">
              <FeGaussianBlur stdDeviation="20" />
            </Filter>
          </Defs>
          <Path d={STAR} fill="#B9D4F1" filter={`url(#${blur})`} />
        </Svg>
      </View>
      <SeyoText size={size} color={color} w={w} />
    </View>
  );
}

function SeyoText({ size, color, w }: { size: number; color: string; w: 400 | 500 | 600 }) {
  return (
    <T w={w} s={size} c={color} ls={-0.02} style={{ lineHeight: size * 1.3 }}>
      세요
    </T>
  );
}
