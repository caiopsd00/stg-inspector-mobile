import { router } from 'expo-router';
import { useState } from 'react';
import { alert } from '@/shared/components/app-dialog';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { AppButton } from '@/shared/components/AppButton';
import { Screen } from '@/shared/components/Screen';
import { useAppTheme } from '@/shared/theme/theme';

import { InspectionCard } from '../components/InspectionCard';
import { Inspection } from '../domain/types';
import { createInspectionDocxAsync, shareDocxAsync } from '../services/docxTemplateService';
import { useInspectionStore } from '../storage/useInspectionStore';

export function InspectionsListScreen() {
  const theme = useAppTheme();
  const hasHydrated = useInspectionStore((state) => state.hasHydrated);
  const inspections = useInspectionStore((state) => state.inspections);
  const createInspection = useInspectionStore((state) => state.createInspection);
  const [downloadingId, setDownloadingId] = useState<string>();

  function openInspection(inspectionId: string) {
    router.push({
      pathname: '/inspections/[inspectionId]/sections',
      params: { inspectionId },
    });
  }

  function handleCreateInspection() {
    const inspectionId = createInspection();
    openInspection(inspectionId);
  }

  async function handleDownloadDocx(inspection: Inspection) {
    try {
      setDownloadingId(inspection.id);
      const uri = await createInspectionDocxAsync(inspection);
      await shareDocxAsync(uri);
    } catch (error) {
      alert('DOCX indisponível', error instanceof Error ? error.message : 'Não foi possível gerar o DOCX.');
    } finally {
      setDownloadingId(undefined);
    }
  }

  if (!hasHydrated) {
    return (
      <Screen scroll={false}>
        <View style={styles.loading}>
          <ActivityIndicator color={theme.primary} />
        </View>
      </Screen>
    );
  }

  return (
    <Screen>
      <View style={styles.header}>
        <Text style={[styles.title, { color: theme.text }]}>Inspeções</Text>
        <AppButton onPress={handleCreateInspection}>Criar nova inspeção</AppButton>
      </View>

      <View style={styles.list}>
        {inspections.map((inspection) => (
          <InspectionCard
            downloading={downloadingId === inspection.id}
            inspection={inspection}
            key={inspection.id}
            onDownloadDocx={() => handleDownloadDocx(inspection)}
            onOpen={() => openInspection(inspection.id)}
          />
        ))}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  loading: {
    alignItems: 'center',
    flex: 1,
    justifyContent: 'center',
  },
  header: {
    gap: 14,
  },
  title: {
    fontSize: 32,
    fontWeight: '900',
  },
  list: {
    gap: 12,
  },
});
