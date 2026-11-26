import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { alert } from '@/shared/components/app-dialog';
import { AppDialogHost } from '@/shared/components/AppDialogHost';
import {
  Animated,
  Easing,
  Modal,
  PanResponder,
  ScrollView,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { AppButton } from '@/shared/components/AppButton';
import { Screen } from '@/shared/components/Screen';
import { useAppTheme } from '@/shared/theme/theme';
import { getStringParam } from '@/shared/utils/params';
import { useVisibleInspection } from '@/brlift/useVisibleInspection';
import { IconButton } from '@/brlift/home/controls';
import { FormHeader, FormPanel } from '@/shared/components/FormHeader';
import { InspectionDocumentPhotos } from '@/brlift/InspectionFormSections';
import { useFormScrollTarget } from '@/shared/components/AlignedScrollView';

import { ImageStrip } from '../components/ImageStrip';
import { InspectionStorageNotice } from '../components/InspectionStorageNotice';
import { SituationSelector } from '../components/SituationSelector';
import { ItemNavigationTarget, ItemSituation } from '../domain/types';
import { useInspectionItemDraft } from '../hooks/useInspectionItemDraft';
import { pickAndPersistInspectionImageAsync } from '../services/imageService';
import {
  getAdjacentTarget,
  getInspectionProgress,
  getItemById,
  getPendingItemTargets,
  getSectionById,
} from '../services/progressService';
import { useInspectionStore } from '../storage/useInspectionStore';

const SWIPE_DISTANCE_THRESHOLD = 72;
const SWIPE_VELOCITY_THRESHOLD = 0.35;
const SWIPE_DIRECTION_RATIO = 1.35;

export function InspectionItemScreen() {
  const params = useLocalSearchParams();
  const inspectionId = getStringParam(params.inspectionId);
  const guided = getStringParam(params.guided) === '1';
  const routeSectionId = getStringParam(params.sectionId);
  const routeItemId = getStringParam(params.itemId);
  const theme = useAppTheme();
  const itemTransition = useRef(new Animated.Value(0)).current;
  const routeTargetKey = routeSectionId && routeItemId ? `${routeSectionId}:${routeItemId}` : '';
  const routeTargetKeyRef = useRef(routeTargetKey);
  const [activeTarget, setActiveTarget] = useState<ItemNavigationTarget | undefined>(() =>
    routeSectionId && routeItemId ? { sectionId: routeSectionId, itemId: routeItemId } : undefined,
  );
  const [isAddingImage, setIsAddingImage] = useState(false);
  const [isTransitioning, setIsTransitioning] = useState(false);
  const [photosOpen, setPhotosOpen] = useState(false);

  const inspection = useVisibleInspection(inspectionId);
  const pendingOnly = useInspectionStore((state) =>
    inspectionId ? Boolean(state.pendingOnlyByInspection[inspectionId]) : false,
  );
  const updateItem = useInspectionStore((state) => state.updateItem);
  const addImageToItem = useInspectionStore((state) => state.addImageToItem);
  const removeImageFromItem = useInspectionStore((state) => state.removeImageFromItem);

  const moveRef = useRef<(direction: 'previous' | 'next') => void>(() => undefined);
  const section =
    inspection && activeTarget?.sectionId
      ? getSectionById(inspection, activeTarget.sectionId)
      : undefined;
  const item =
    section && activeTarget?.itemId ? getItemById(section, activeTarget.itemId) : undefined;
  const {
    draftObservation,
    flushObservation,
    hydrateDraftForTarget,
    setDraftObservation,
  } = useInspectionItemDraft({
    inspectionId,
    sectionId: activeTarget?.sectionId,
    itemId: activeTarget?.itemId,
    item,
  });

  useEffect(() => {
    if (!routeSectionId || !routeItemId || !routeTargetKey) {
      return;
    }

    if (routeTargetKeyRef.current === routeTargetKey) {
      return;
    }

    routeTargetKeyRef.current = routeTargetKey;
    setActiveTarget({ sectionId: routeSectionId, itemId: routeItemId });
  }, [routeItemId, routeSectionId, routeTargetKey]);

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_event, gesture) => {
          const horizontalDistance = Math.abs(gesture.dx);
          const verticalDistance = Math.abs(gesture.dy);

          return (
            horizontalDistance > 18 &&
            horizontalDistance > verticalDistance * SWIPE_DIRECTION_RATIO
          );
        },
        onPanResponderRelease: (_event, gesture) => {
          const horizontalDistance = Math.abs(gesture.dx);
          const verticalDistance = Math.abs(gesture.dy);
          const hasEnoughDistance = horizontalDistance >= SWIPE_DISTANCE_THRESHOLD;
          const hasEnoughVelocity = Math.abs(gesture.vx) >= SWIPE_VELOCITY_THRESHOLD;
          const isHorizontal = horizontalDistance > verticalDistance * SWIPE_DIRECTION_RATIO;

          if (!isHorizontal || (!hasEnoughDistance && !hasEnoughVelocity)) {
            return;
          }

          moveRef.current(gesture.dx < 0 ? 'next' : 'previous');
        },
      }),
    [],
  );

  const contentTranslateX = itemTransition.interpolate({
    inputRange: [-1, 0, 1],
    outputRange: [-36, 0, 36],
  });
  const contentOpacity = itemTransition.interpolate({
    inputRange: [-1, -0.35, 0, 0.35, 1],
    outputRange: [0, 0.72, 1, 0.72, 0],
  });
  const contentScale = itemTransition.interpolate({
    inputRange: [-1, 0, 1],
    outputRange: [0.985, 1, 0.985],
  });

  if (!inspection || !section || !item || !inspectionId || !activeTarget) {
    return (
      <Screen>
        <Text style={[styles.empty, { color: theme.text }]}>Item não encontrado.</Text>
      </Screen>
    );
  }

  const currentInspectionId = inspectionId;
  const currentSectionId = activeTarget.sectionId;
  const currentItemId = activeTarget.itemId;
  const currentSection = section;
  const currentItem = item;

  function saveSituation(value: ItemSituation) {
    updateItem(currentInspectionId, currentSectionId, currentItemId, { situation: currentItem.situation === value ? undefined : value });
  }

  function navigateTo(sectionTargetId: string, itemTargetId: string, direction: 'previous' | 'next') {
    if (isTransitioning) {
      return;
    }

    flushObservation();

    const exitValue = direction === 'next' ? -1 : 1;
    const entryValue = direction === 'next' ? 1 : -1;

    setIsTransitioning(true);
    Animated.timing(itemTransition, {
      duration: 110,
      easing: Easing.out(Easing.cubic),
      toValue: exitValue,
      useNativeDriver: true,
    }).start(({ finished }) => {
      if (!finished) {
        setIsTransitioning(false);
        itemTransition.setValue(0);
        return;
      }

      hydrateDraftForTarget(sectionTargetId, itemTargetId);
      routeTargetKeyRef.current = `${sectionTargetId}:${itemTargetId}`;
      setActiveTarget({ sectionId: sectionTargetId, itemId: itemTargetId });
      router.setParams({ itemId: itemTargetId, sectionId: sectionTargetId });
      itemTransition.setValue(entryValue);

      requestAnimationFrame(() => {
        Animated.timing(itemTransition, {
          duration: 170,
          easing: Easing.out(Easing.cubic),
          toValue: 0,
          useNativeDriver: true,
        }).start(() => setIsTransitioning(false));
      });
    });
  }

  function returnToSections(completedInspection: boolean) {
    flushObservation();
    router.dismissTo({
      pathname: '/inspections/[inspectionId]/sections',
      params: completedInspection
        ? { inspectionId: currentInspectionId, completed: '1' }
        : { inspectionId: currentInspectionId },
    });
  }

  function move(direction: 'previous' | 'next') {
    if (isTransitioning) {
      return;
    }

    const latestInspection = useInspectionStore
      .getState()
      .inspections.find((candidate) => candidate.id === currentInspectionId);

    if (!latestInspection) {
      return;
    }

    const target = getAdjacentTarget(latestInspection, currentItemId, direction, guided || pendingOnly);

    if (target) {
      navigateTo(target.sectionId, target.itemId, direction);
      return;
    }

    if (direction === 'next') {
      const progress = getInspectionProgress(latestInspection);
      const hasPending = getPendingItemTargets(latestInspection).length > 0;
      if (guided && hasPending) {
        const first = getPendingItemTargets(latestInspection).find((item) => item.itemId !== currentItemId);
        if (first) { navigateTo(first.sectionId, first.itemId, direction); return; }
      }
      returnToSections((guided || pendingOnly) && !hasPending && progress.completed === progress.total);
      return;
    }

    alert('Início da lista');
  }

  moveRef.current = move;

  async function addImage() {
    try {
      setIsAddingImage(true);
      const image = await pickAndPersistInspectionImageAsync(currentInspectionId, currentItemId);

      if (image) {
        addImageToItem(currentInspectionId, currentSectionId, currentItemId, image);
      }
    } catch (error) {
      alert(
        'Imagem indisponível',
        error instanceof Error ? error.message : 'Não foi possível adicionar a imagem.',
      );
    } finally {
      setIsAddingImage(false);
    }
  }

  const photoCount = item.images.length + (item.extraImageSlots || []).reduce((total, slot) => total + (inspection.documentImages[slot]?.length || 0), 0);
  const photoFields = <>
    <ImageStrip images={item.images} onRemove={(imageId) => removeImageFromItem(currentInspectionId, currentSectionId, currentItemId, imageId)} />
    <AppButton disabled={isTransitioning} loading={isAddingImage} onPress={addImage} variant="secondary">Adicionar fotos</AppButton>
    {(currentItem.extraImageSlots || []).map((slot) => <InspectionDocumentPhotos key={slot} inspection={inspection} slot={slot} label={`Registro complementar ${slot}`} />)}
  </>;

  return (
    <>
      <Stack.Screen
        options={{
          headerBackVisible: false,
          headerLeft: () => (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Voltar às seções"
              hitSlop={12}
              onPress={() => returnToSections(false)}
              style={styles.headerBackButton}>
              <Text style={[styles.headerBackText, { color: theme.text }]}>‹ Seções</Text>
            </Pressable>
          ),
          ...(guided ? { headerRight: () => <View style={styles.navigation}>
            <IconButton icon="chevron-back" label="Item anterior" disabled={isTransitioning || photosOpen} onPress={() => move('previous')} />
            <IconButton icon="chevron-forward" label="Próximo item" disabled={isTransitioning || photosOpen} onPress={() => move('next')} />
          </View> } : {}),
          title: 'Item',
        }}
      />
      <Screen scroll={!guided} keyboardAware contentStyle={styles.content}>
        {!guided && <InspectionStorageNotice />}
        <Animated.View
          style={[
            styles.swipeArea,
            guided && styles.guided,
            {
              opacity: contentOpacity,
              transform: [{ translateX: contentTranslateX }, { scale: contentScale }],
            },
          ]}
          {...panResponder.panHandlers}>
          {guided ? <>
            <View style={{ gap: 6 }}>
              <Text numberOfLines={1} style={{ color: theme.brandText, fontWeight: '800', fontSize: 12 }}>{currentSection.name}</Text>
              <Pressable accessibilityRole="button" accessibilityLabel={`Ler item ${currentItem.code}`} onPress={() => alert(currentItem.code, currentItem.name)}>
                <Text numberOfLines={3} style={{ color: theme.text, fontSize: 19, lineHeight: 23, fontWeight: '800' }}>{currentItem.code} · {currentItem.name}</Text>
              </Pressable>
            </View>
            <View style={{ gap: 6 }}>
              <SituationSelector onChange={saveSituation} value={currentItem.situation} />
              <Text style={{ color: theme.textMuted, fontSize: 11, lineHeight: 15 }}>A — Em conformidade · B — Programar manutenção · C — Falha crítica · D — Não se aplica</Text>
            </View>
            <AppButton variant="secondary" onPress={() => setPhotosOpen(true)}>{photoCount ? `Fotos do item (${photoCount})` : 'Adicionar fotos'}</AppButton>
            <View style={{ flex: 1, minHeight: 0, gap: 5 }}>
              <Text style={{ color: theme.text, fontSize: 13, fontWeight: '700' }}>Observações (opcional)</Text>
              <TextInput accessibilityLabel="Observações deste item (opcional)" multiline value={draftObservation} onChangeText={setDraftObservation} onBlur={flushObservation} placeholder="Digite a observação" placeholderTextColor={theme.textMuted} textAlignVertical="top"
                style={{ flex: 1, color: theme.text, backgroundColor: theme.input, borderColor: theme.border, borderWidth: 1, borderRadius: 12, padding: 10, fontSize: 14 }} />
            </View>
          </> : <>
          <FormHeader eyebrow={currentSection.name} title={`${currentItem.code} · ${currentItem.name}`} />

          <FormPanel title="Qual é a situação deste item?" hint="A — Em conformidade · B — Programar manutenção · C — Falha crítica · D — Não se aplica">
            <SituationSelector onChange={saveSituation} value={currentItem.situation} />
          </FormPanel>

          <InspectionObservationField value={draftObservation} onChange={setDraftObservation} />

          <FormPanel title="Fotos deste item">
            <ImageStrip
              images={item.images}
              onRemove={(imageId) =>
                removeImageFromItem(currentInspectionId, currentSectionId, currentItemId, imageId)
              }
            />
            <AppButton
              disabled={isTransitioning}
              loading={isAddingImage}
              onPress={addImage}
              variant="secondary">
              Adicionar fotos
            </AppButton>
          </FormPanel>
          {(currentItem.extraImageSlots || []).map((slot) => <FormPanel key={slot}><InspectionDocumentPhotos inspection={inspection} slot={slot} label={`Registro complementar ${slot}`} /></FormPanel>)}

          <View style={styles.footer}>
            <AppButton
              disabled={isTransitioning}
              onPress={() => move('previous')}
              style={styles.footerButton}
              variant="ghost">
              &lt; Anterior
            </AppButton>
            <AppButton
              disabled={isTransitioning}
              onPress={() => move('next')}
              style={styles.footerButton}>
              Próxima &gt;
            </AppButton>
          </View>
          </>}
        </Animated.View>
        <Modal visible={photosOpen} transparent animationType="fade" onRequestClose={() => setPhotosOpen(false)}>
          <View style={styles.photoOverlay}>
            <View accessibilityViewIsModal style={[styles.photoDialog, { backgroundColor: theme.surface, borderColor: theme.border }]}>
              <View style={styles.photoHeader}><Text style={{ color: theme.text, fontSize: 18, fontWeight: '800', flex: 1 }}>Fotos do item</Text>
                <IconButton icon="close" label="Fechar fotos" onPress={() => setPhotosOpen(false)} />
              </View>
              <ScrollView contentContainerStyle={{ gap: 12 }} keyboardShouldPersistTaps="handled">{photoFields}</ScrollView>
            </View>
          </View>
          {photosOpen && <AppDialogHost scoped />}
        </Modal>
      </Screen>
    </>
  );
}

function InspectionObservationField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const theme = useAppTheme();
  const target = useFormScrollTarget();
  return <View ref={target.ref} collapsable={false} testID="scroll-field-Observações deste item (opcional)">
    <FormPanel title="Observações deste item (opcional)">
      <TextInput accessibilityLabel="Observações deste item (opcional)" multiline value={value} onChangeText={onChange}
        onPressIn={target.align} onPointerDown={target.align} onFocus={target.align} onBlur={target.release}
        placeholder="Digite a observação" placeholderTextColor={theme.textMuted} textAlignVertical="top"
        style={[styles.input, { backgroundColor: theme.input, borderColor: theme.border, color: theme.text }]} />
    </FormPanel>
  </View>;
}

const styles = StyleSheet.create({
  content: {
    gap: 22,
  },
  swipeArea: {
    gap: 22,
  },
  guided: { flex: 1, padding: 12, gap: 10 },
  navigation: { flexDirection: 'row', gap: 4, paddingRight: 6 },
  photoOverlay: { flex: 1, backgroundColor: '#0009', justifyContent: 'center', padding: 20 },
  photoDialog: { width: '100%', maxWidth: 460, alignSelf: 'center', maxHeight: '82%', borderWidth: 1, borderRadius: 18, padding: 16, gap: 10 },
  photoHeader: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  header: {
    gap: 6,
  },
  headerBackButton: {
    minHeight: 48,
    justifyContent: 'center',
    paddingLeft: 12,
    paddingRight: 12,
  },
  headerBackText: {
    fontSize: 17,
    fontWeight: '700',
  },
  section: {
    fontSize: 14,
    fontWeight: '900',
    textTransform: 'uppercase',
  },
  title: {
    fontSize: 24,
    fontWeight: '900',
    lineHeight: 30,
  },
  field: {
    gap: 10,
  },
  label: {
    fontSize: 16,
    fontWeight: '900',
  },
  input: {
    borderRadius: 12,
    borderWidth: 1,
    fontSize: 16,
    minHeight: 132,
    padding: 14,
  },
  footer: {
    flexDirection: 'row',
    gap: 10,
  },
  footerButton: {
    flex: 1,
  },
  empty: {
    fontSize: 16,
    fontWeight: '700',
    textAlign: 'center',
  },
});
