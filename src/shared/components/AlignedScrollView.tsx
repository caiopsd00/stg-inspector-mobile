import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import { Keyboard, ScrollView, View, type ScrollViewInstance, type StyleProp, type ViewInstance, type ViewStyle } from 'react-native';
import { scrollAlignment, shouldReplaceScrollTarget } from './scroll-alignment';

type Target = { ref: RefObject<ViewInstance | null>; priority: number };
type Alignment = {
  request: (target: Target) => void;
  release: (ref: Target['ref']) => void;
  cancel: (resetSpace?: boolean) => void;
  registerDisclosure: (ref: Target['ref'], close: () => void) => () => void;
};
const Context = createContext<Alignment | null>(null);
export const useFormScrollAlignment = () => useContext(Context);

export function ScrollAlignmentBoundary({ children }: { children: ReactNode }) {
  return <Context.Provider value={null}>{children}</Context.Provider>;
}

export function useFormScrollTarget(priority = 1000) {
  const alignment = useFormScrollAlignment();
  const ref = useRef<ViewInstance>(null);
  const align = useCallback(() => alignment?.request({ ref, priority }), [alignment, priority]);
  const release = useCallback(() => alignment?.release(ref), [alignment]);
  const registerDisclosure = useCallback((close: () => void) => alignment?.registerDisclosure(ref, close), [alignment]);
  useEffect(() => release, [release]);
  return { ref, align, release, registerDisclosure };
}

export function AlignedScrollView({ children, style, contentStyle, scrollViewRef, keyboardAware = false, adjustKeyboardInsets = false, alignmentReady = true }: {
  children: ReactNode; style?: StyleProp<ViewStyle>; contentStyle?: StyleProp<ViewStyle>; scrollViewRef?: RefObject<ScrollViewInstance | null>; keyboardAware?: boolean; adjustKeyboardInsets?: boolean; alignmentReady?: boolean;
}) {
  const internalRef = useRef<ScrollViewInstance>(null);
  const scroll = scrollViewRef || internalRef;
  const body = useRef<ViewInstance>(null);
  const viewportHeight = useRef(0);
  const bodyHeight = useRef(0);
  const padding = useRef(0);
  const [extraBottom, setExtraBottom] = useState(0);
  const pending = useRef<Target | null>(null);
  const current = useRef<Target | null>(null);
  const disclosure = useRef<{ ref: Target['ref']; close: () => void } | null>(null);
  const frame = useRef<number | null>(null);
  const generation = useRef(0);
  const settlingUntil = useRef(0);
  const flush = useRef<() => void>(() => undefined);

  const schedule = useCallback(() => {
    if (frame.current !== null) return;
    // Let React close the previous branch and native layout finish first.
    frame.current = requestAnimationFrame(() => {
      frame.current = requestAnimationFrame(() => { frame.current = null; flush.current(); });
    });
  }, []);

  const remeasure = useCallback(() => {
    if (pending.current || !current.current) return;
    pending.current = current.current;
    generation.current++;
    schedule();
  }, [schedule]);

  const cancel = useCallback((resetSpace = false) => {
    generation.current++;
    pending.current = null; current.current = null; settlingUntil.current = 0;
    if (frame.current !== null) cancelAnimationFrame(frame.current);
    frame.current = null;
    if (resetSpace) {
      const active = disclosure.current;
      disclosure.current = null;
      active?.close();
      padding.current = 0;
      setExtraBottom(0);
    }
  }, []);

  const registerDisclosure = useCallback((ref: Target['ref'], close: () => void) => {
    disclosure.current?.close();
    const active = { ref, close };
    disclosure.current = active;
    return () => { if (disclosure.current === active) disclosure.current = null; };
  }, []);

  const request = useCallback((target: Target) => {
    if (!shouldReplaceScrollTarget(pending.current?.priority, target.priority)) return;
    if (disclosure.current && disclosure.current.ref !== target.ref) {
      const active = disclosure.current;
      disclosure.current = null;
      active.close();
    }
    generation.current++;
    pending.current = target;
    settlingUntil.current = Date.now() + 500;
    schedule();
  }, [schedule]);

  const release = useCallback((ref: Target['ref']) => {
    if (current.current?.ref === ref) current.current = null;
    if (pending.current?.ref === ref) { pending.current = null; generation.current++; }
  }, []);

  flush.current = () => {
    const target = pending.current;
    pending.current = null;
    if (!target?.ref.current || !body.current) return;
    current.current = target;
    if (!alignmentReady || !viewportHeight.current || !bodyHeight.current) return;
    const version = generation.current;
    target.ref.current.measureLayout(body.current, (_x, y, width, height) => {
      if (version !== generation.current || !width || !height || !Number.isFinite(y)) return;
      const next = scrollAlignment(y, viewportHeight.current, bodyHeight.current);
      if (Math.abs(next.extraBottom - padding.current) > 1) {
        padding.current = next.extraBottom;
        setExtraBottom(next.extraBottom);
        return; // Scroll only after the extra space has been committed.
      }
      scroll.current?.scrollTo({ y: next.top, animated: false });
    }, () => undefined);
  };

  // Modal fields may receive focus before their opening animation finishes.
  useEffect(() => { if (alignmentReady) remeasure(); }, [alignmentReady, remeasure]);
  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', remeasure);
    const hide = Keyboard.addListener('keyboardDidHide', remeasure);
    return () => { show.remove(); hide.remove(); cancel(); };
  }, [cancel, remeasure]);

  const value = useMemo(() => ({ request, release, cancel, registerDisclosure }), [request, release, cancel, registerDisclosure]);
  return <Context.Provider value={value}>
    <ScrollView ref={scroll} testID="form-scroll-viewport" style={[{ flex: 1 }, style]}
      automaticallyAdjustKeyboardInsets={adjustKeyboardInsets}
      keyboardShouldPersistTaps={keyboardAware ? 'handled' : 'never'}
      showsVerticalScrollIndicator={false}
      onScrollBeginDrag={() => cancel()}
      onContentSizeChange={remeasure}
      onLayout={(event) => { viewportHeight.current = event.nativeEvent.layout.height; remeasure(); }}>
      <View ref={body} collapsable={false} testID="form-scroll-content" style={contentStyle}
        onLayout={(event) => { bodyHeight.current = event.nativeEvent.layout.height; if (Date.now() < settlingUntil.current) remeasure(); }}>
        {children}
      </View>
      <View testID="form-scroll-tail" collapsable={false} style={{ height: extraBottom }} onLayout={remeasure} />
    </ScrollView>
  </Context.Provider>;
}
