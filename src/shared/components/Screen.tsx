import { useFocusEffect } from 'expo-router';
import { PropsWithChildren, ReactNode, RefObject, useCallback, useRef } from 'react';
import {
  Animated,
  Easing,
  KeyboardAvoidingView,
  Platform,
  type ScrollViewInstance,
  StyleProp,
  StyleSheet,
  ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useAppTheme } from '../theme/theme';
import { AlignedScrollView } from './AlignedScrollView';

type ScreenProps = PropsWithChildren<{
  contentStyle?: StyleProp<ViewStyle>;
  keyboardAware?: boolean;
  scroll?: boolean;
  scrollViewRef?: RefObject<ScrollViewInstance | null>;
  transition?: boolean;
  footer?: ReactNode;
}>;

export function Screen({
  children,
  contentStyle,
  keyboardAware = false,
  scroll = true,
  scrollViewRef,
  transition = true,
  footer,
}: ScreenProps) {
  const theme = useAppTheme();
  const focusProgress = useRef(new Animated.Value(1)).current;

  useFocusEffect(
    useCallback(() => {
      if (!transition) {
        focusProgress.setValue(1);
        return undefined;
      }

      focusProgress.setValue(0);
      Animated.timing(focusProgress, {
        duration: 190,
        easing: Easing.out(Easing.cubic),
        toValue: 1,
        useNativeDriver: true,
      }).start();

      return undefined;
    }, [focusProgress, transition]),
  );

  const transitionStyle = transition
    ? {
        opacity: focusProgress,
        transform: [
          {
            translateY: focusProgress.interpolate({
              inputRange: [0, 1],
              outputRange: [10, 0],
            }),
          },
        ],
      }
    : undefined;

  function renderTransitionContent(content: ReactNode) {
    return (
      <Animated.View style={[styles.safeArea, transitionStyle]}>
        {content}
      </Animated.View>
    );
  }

  if (!scroll) {
    const content = <>{children}{footer}</>;
    return (
      <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]}>
        {renderTransitionContent(keyboardAware
          ? <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.safeArea}>{content}</KeyboardAvoidingView>
          : content)}
      </SafeAreaView>
    );
  }

  const scrollContent = (
    <AlignedScrollView
      scrollViewRef={scrollViewRef}
      adjustKeyboardInsets={keyboardAware && Platform.OS === 'ios'}
      contentStyle={[styles.content, keyboardAware && !footer && styles.keyboardContent, contentStyle]}
      keyboardAware={keyboardAware}>
      {children}
    </AlignedScrollView>
  );

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]}>
      {renderTransitionContent(
        keyboardAware ? (
          <KeyboardAvoidingView
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
            style={styles.safeArea}>
            {scrollContent}
            {footer}
          </KeyboardAvoidingView>
        ) : (
          <>{scrollContent}{footer}</>
        ),
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  content: {
    gap: 16,
    padding: 16,
    paddingBottom: 32,
    width: '100%',
    maxWidth: 800,
    alignSelf: 'center',
  },
  keyboardContent: {
    paddingBottom: 220,
  },
});
