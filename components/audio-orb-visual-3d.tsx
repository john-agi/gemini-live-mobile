import React, { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withSpring,
  withTiming,
  withRepeat,
  Easing,
  interpolate,
  interpolateColor,
} from 'react-native-reanimated';

interface AudioOrbVisual3DProps {
  inputLevel: number;
  outputLevel: number;
}

export function AudioOrbVisual3D({ inputLevel, outputLevel }: AudioOrbVisual3DProps) {
  const scale = useSharedValue(1);
  const rotation = useSharedValue(0);
  const glow = useSharedValue(0.5);

  useEffect(() => {
    // Continuous rotation
    rotation.value = withRepeat(
      withTiming(360, {
        duration: 10000,
        easing: Easing.linear,
      }),
      -1,
      false
    );

    // Continuous gentle pulsing
    glow.value = withRepeat(
      withTiming(0.8, {
        duration: 2000,
        easing: Easing.inOut(Easing.ease),
      }),
      -1,
      true
    );
  }, [rotation, glow]);

  useEffect(() => {
    // React to audio level changes
    // Total amplitude for scaling (inputLevel and outputLevel are already 0-1 range)
    const totalAmplitude = Math.max(inputLevel, outputLevel);

    // Scale based on audio (1.0 to 1.5)
    const targetScale = 1.0 + totalAmplitude * 0.5;

    // Animate scale with spring physics
    scale.value = withSpring(targetScale, {
      damping: 8,
      stiffness: 40,
    });

    // Animate glow intensity
    const targetGlow = 0.5 + totalAmplitude * 0.5;
    glow.value = withTiming(targetGlow, {
      duration: 100,
    });
  }, [inputLevel, outputLevel, scale, glow]);

  // Animated styles for outer ring
  const outerRingStyle = useAnimatedStyle(() => ({
    transform: [
      { scale: scale.value },
      { rotate: `${rotation.value}deg` },
    ],
    opacity: interpolate(glow.value, [0, 1], [0.3, 0.8]),
  }));

  // Animated styles for middle ring
  const middleRingStyle = useAnimatedStyle(() => ({
    transform: [
      { scale: scale.value },
      { rotate: `${rotation.value}deg` },
    ],
    opacity: interpolate(glow.value, [0, 1], [0.3, 0.8]),
  }));

  // Animated styles for main orb
  const orbStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
    backgroundColor: interpolateColor(
      glow.value,
      [0, 1],
      ['rgba(58, 123, 213, 0.3)', 'rgba(74, 144, 226, 0.8)']
    ),
    shadowOpacity: interpolate(glow.value, [0, 1], [0.3, 0.8]),
  }));

  // Animated styles for inner glow
  const innerGlowStyle = useAnimatedStyle(() => ({
    opacity: glow.value,
  }));

  // Animated styles for particles
  const particleStyle = useAnimatedStyle(() => ({
    transform: [
      { rotate: `${rotation.value}deg` },
      { scale: scale.value },
    ],
    opacity: interpolate(glow.value, [0, 1], [0.3, 0.8]),
  }));

  return (
    <View style={styles.container}>
      {/* Outer glow rings */}
      <Animated.View style={[styles.glowRing, styles.outerRing, outerRingStyle]} />
      <Animated.View style={[styles.glowRing, styles.middleRing, middleRingStyle]} />

      {/* Main orb */}
      <Animated.View style={[styles.orb, orbStyle]}>
        {/* Inner glow */}
        <Animated.View style={[styles.innerGlow, innerGlowStyle]} />
      </Animated.View>

      {/* Decorative particles */}
      <Animated.View style={[styles.particle, styles.particle1, particleStyle]} />
      <Animated.View style={[styles.particle, styles.particle2, particleStyle]} />
      <Animated.View style={[styles.particle, styles.particle3, particleStyle]} />
    </View>
  );
}

const ORB_SIZE = 200;

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#100c14',
    justifyContent: 'center',
    alignItems: 'center',
  },
  orb: {
    width: ORB_SIZE,
    height: ORB_SIZE,
    borderRadius: ORB_SIZE / 2,
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#4a90e2',
    shadowOffset: { width: 0, height: 0 },
    shadowRadius: 30,
    elevation: 10,
  },
  innerGlow: {
    width: ORB_SIZE * 0.7,
    height: ORB_SIZE * 0.7,
    borderRadius: (ORB_SIZE * 0.7) / 2,
    backgroundColor: '#ffffff',
  },
  glowRing: {
    position: 'absolute',
    borderWidth: 2,
    borderRadius: 1000,
  },
  outerRing: {
    width: ORB_SIZE * 1.8,
    height: ORB_SIZE * 1.8,
    borderColor: 'rgba(74, 144, 226, 0.3)',
  },
  middleRing: {
    width: ORB_SIZE * 1.4,
    height: ORB_SIZE * 1.4,
    borderColor: 'rgba(74, 144, 226, 0.5)',
  },
  particle: {
    position: 'absolute',
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#6ab7ff',
  },
  particle1: {
    top: '30%',
    left: '20%',
  },
  particle2: {
    top: '60%',
    right: '25%',
  },
  particle3: {
    bottom: '35%',
    left: '30%',
  },
});
