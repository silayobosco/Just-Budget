import React, { useRef } from 'react';
import {
  Animated,
  PanResponder,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { M3Shape } from '../theme';

interface SwipeableRowProps {
  children: React.ReactNode;
  onEdit: () => void;
  onDelete: () => void;
  isOpen?: boolean;
  onOpen?: () => void;
  onClose?: () => void;
  onSwipeStart?: () => void;
  onSwipeEnd?: () => void;
  theme: any;
  borderRadius?: number;
}

const TRIGGER_THRESHOLD = 68;
const MAX_SWIPE = 110;

export const SwipeableRow: React.FC<SwipeableRowProps> = ({
  children,
  onEdit,
  onDelete,
  onSwipeStart,
  onSwipeEnd,
  theme,
  borderRadius = M3Shape.medium,
}) => {
  const translateX = useRef(new Animated.Value(0)).current;
  const callbacksRef = useRef({
    onEdit,
    onDelete,
    onSwipeStart,
    onSwipeEnd,
  });
  callbacksRef.current = {
    onEdit,
    onDelete,
    onSwipeStart,
    onSwipeEnd,
  };

  const springClosed = () => {
    Animated.spring(translateX, {
      toValue: 0,
      useNativeDriver: true,
      bounciness: 4,
      speed: 20,
    }).start();
  };

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => false,
      onStartShouldSetPanResponderCapture: () => false,
      onMoveShouldSetPanResponder: (_, gs) =>
        Math.abs(gs.dx) > 6 && Math.abs(gs.dx) > Math.abs(gs.dy) * 1.2,
      onMoveShouldSetPanResponderCapture: (_, gs) =>
        Math.abs(gs.dx) > 6 && Math.abs(gs.dx) > Math.abs(gs.dy) * 1.2,
      onPanResponderTerminationRequest: () => false,
      onShouldBlockNativeResponder: () => true,
      onPanResponderGrant: () => {
        callbacksRef.current.onSwipeStart?.();
        translateX.stopAnimation();
      },
      onPanResponderMove: (_, gs) => {
        const clamped = Math.max(-MAX_SWIPE, Math.min(MAX_SWIPE, gs.dx));
        translateX.setValue(clamped);
      },
      onPanResponderRelease: (_, gs) => {
        callbacksRef.current.onSwipeEnd?.();
        springClosed();
        if (gs.dx >= TRIGGER_THRESHOLD || gs.vx > 0.5) {
          callbacksRef.current.onEdit();
        } else if (gs.dx <= -TRIGGER_THRESHOLD || gs.vx < -0.5) {
          callbacksRef.current.onDelete();
        }
      },
      onPanResponderTerminate: () => {
        callbacksRef.current.onSwipeEnd?.();
        springClosed();
      },
    })
  ).current;

  const leftOpacity = translateX.interpolate({
    inputRange: [0, 20, TRIGGER_THRESHOLD],
    outputRange: [0, 0.5, 1],
    extrapolate: 'clamp',
  });

  const rightOpacity = translateX.interpolate({
    inputRange: [-TRIGGER_THRESHOLD, -20, 0],
    outputRange: [1, 0.5, 0],
    extrapolate: 'clamp',
  });

  return (
    <View style={[styles.wrapper, { borderRadius }]}>
      {/* Left reveal (Swipe Right -> Edit) */}
      <Animated.View
        style={[
          styles.actionBackdrop,
          styles.leftReveal,
          { backgroundColor: theme.primary, borderRadius, opacity: leftOpacity },
        ]}
        pointerEvents="none"
      >
        <MaterialCommunityIcons name="pencil-outline" size={18} color="#FFFFFF" />
        <Text style={styles.actionLabel}>Edit</Text>
      </Animated.View>

      {/* Right reveal (Swipe Left -> Delete confirmation) */}
      <Animated.View
        style={[
          styles.actionBackdrop,
          styles.rightReveal,
          { backgroundColor: theme.error, borderRadius, opacity: rightOpacity },
        ]}
        pointerEvents="none"
      >
        <Text style={styles.actionLabel}>Delete</Text>
        <MaterialCommunityIcons name="trash-can-outline" size={18} color="#FFFFFF" />
      </Animated.View>

      {/* Foreground swipeable card */}
      <Animated.View
        style={{ transform: [{ translateX }] }}
        {...panResponder.panHandlers}
      >
        {children}
      </Animated.View>
    </View>
  );
};

const styles = StyleSheet.create({
  wrapper: {
    position: 'relative',
    overflow: 'hidden',
  },
  actionBackdrop: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  leftReveal: {
    justifyContent: 'flex-start',
    paddingLeft: 18,
  },
  rightReveal: {
    justifyContent: 'flex-end',
    paddingRight: 18,
  },
  actionLabel: {
    color: '#FFFFFF',
    fontSize: 12.5,
    fontWeight: '800',
  },
});
