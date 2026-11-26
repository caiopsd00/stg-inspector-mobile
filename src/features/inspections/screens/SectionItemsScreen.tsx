import { router, useLocalSearchParams } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import { ProgressBar } from '@/shared/components/ProgressBar';
import { Screen } from '@/shared/components/Screen';
import { useAppTheme } from '@/shared/theme/theme';
import { getStringParam } from '@/shared/utils/params';
import { useVisibleInspection } from '@/brlift/useVisibleInspection';
import { InspectionRecordActions } from '@/brlift/RecordActions';
import { FormHeader } from '@/shared/components/FormHeader';

import { ItemRow } from '../components/ItemRow';
import { getSectionById, getSectionProgress, isItemComplete } from '../services/progressService';
import { useInspectionStore } from '../storage/useInspectionStore';

export function SectionItemsScreen() {
  const params = useLocalSearchParams();
  const inspectionId = getStringParam(params.inspectionId);
  const sectionId = getStringParam(params.sectionId);
  const theme = useAppTheme();

  const inspection = useVisibleInspection(inspectionId);
  const pendingOnly = useInspectionStore((state) =>
    inspectionId ? Boolean(state.pendingOnlyByInspection[inspectionId]) : false,
  );

  if (!inspection || !inspectionId || !sectionId) {
    return (
      <Screen>
        <Text style={[styles.empty, { color: theme.text }]}>Seção não encontrada.</Text>
      </Screen>
    );
  }

  const currentInspectionId = inspectionId;
  const currentSectionId = sectionId;
  const section = getSectionById(inspection, currentSectionId);

  if (!section) {
    return (
      <Screen>
        <Text style={[styles.empty, { color: theme.text }]}>Seção não encontrada.</Text>
      </Screen>
    );
  }

  const progress = getSectionProgress(section);
  const visibleItems = pendingOnly ? section.items.filter((item) => !isItemComplete(item)) : section.items;

  function openItem(itemId: string) {
    router.push({
      pathname: '/inspections/[inspectionId]/sections/[sectionId]/items/[itemId]',
      params: { inspectionId: currentInspectionId, sectionId: currentSectionId, itemId },
    });
  }

  return (
    <Screen footer={<InspectionRecordActions id={currentInspectionId} />}>
      <FormHeader eyebrow="Checklist · seção" title={section.name}>
        <ProgressBar {...progress} />
      </FormHeader>

      <View style={styles.list}>
        {visibleItems.length ? (
          visibleItems.map((item) => <ItemRow item={item} key={item.id} onPress={() => openItem(item.id)} />)
        ) : (
          <Text style={[styles.empty, { color: theme.textMuted }]}>Sem itens pendentes nesta seção.</Text>
        )}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  summary: {
    borderRadius: 8,
    borderWidth: 1,
    gap: 12,
    padding: 16,
  },
  kicker: {
    fontSize: 13,
    fontWeight: '900',
    textTransform: 'uppercase',
  },
  title: {
    fontSize: 24,
    fontWeight: '900',
  },
  list: {
    gap: 12,
  },
  empty: {
    fontSize: 16,
    fontWeight: '700',
    textAlign: 'center',
  },
});
