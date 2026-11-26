import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';
import { AppButton } from '@/shared/components/AppButton';
import { ProgressBar } from '@/shared/components/ProgressBar';
import { FormHeader, FormPanel } from '@/shared/components/FormHeader';
import { Screen } from '@/shared/components/Screen';
import { useAppTheme } from '@/shared/theme/theme';
import { getStringParam } from '@/shared/utils/params';
import { useOperations } from '@/brlift/state';
import { useVisibleInspection } from '@/brlift/useVisibleInspection';
import { InspectionRecordActions } from '@/brlift/RecordActions';
import { InspectionIdentificationSection, InspectionFinalizationSection, InspectionQuestionFields, inspectionSectionTitles } from '@/brlift/InspectionFormSections';
import { InspectionSchedule } from '@/brlift/InspectionSchedule';
import { MobileAccordion, isAccordionPathOpen, useMobileAccordion } from '@/brlift/MobileAccordion';
import { ReportFold } from '@/brlift/ReportFold';
import { Field, Choice } from '@/brlift/Fields';
import { FormValidation } from '@/brlift/FormValidation';
import { inspectionIssues } from '@/brlift/inspectionValidation';
import type { Inspection } from '../domain/types';
import { InspectionStorageNotice } from '../components/InspectionStorageNotice';
import { ToggleRow } from '../components/ToggleRow';
import { getFirstPendingTarget, getInspectionProgress, getSectionProgress, isItemComplete } from '../services/progressService';
import { useInspectionStore } from '../storage/useInspectionStore';

export function InspectionSectionsScreen() {
  const params = useLocalSearchParams();
  const inspectionId = getStringParam(params.inspectionId);
  const reveal = getStringParam(params.reveal);
  const [attempted, setAttempted] = useState(false);
  const validate = attempted || getStringParam(params.validate) === '1';
  const [active, setActive] = useState<string[]>(reveal ? [reveal] : []);
  const inspection = useVisibleInspection(inspectionId);
  const meta = useOperations((state) => state.inspectionMeta[inspectionId || '']) || {};
  const theme = useAppTheme();
  if (!inspection || !inspectionId) return <Screen><Text style={{ color: theme.text }}>Inspeção não encontrada.</Text></Screen>;
  const allIssues = inspectionIssues(inspection, meta);
  const issues = validate ? allIssues : [];
  return <Screen keyboardAware footer={<InspectionRecordActions id={inspectionId} onInvalid={(section) => {
    setAttempted(true);
    setActive(allIssues[0]?.path || [section]);
  }} />}>
    <FormValidation issues={issues} onFieldFinished={() => undefined}>
      <MobileAccordion active={active} onChange={setActive}>
        <InspectionStorageNotice />
        <FormHeader eyebrow="Inspeção técnica" title={inspection.documentFields['000'] ? `Inspeção ${inspection.documentFields['000']}` : 'Nova inspeção'} description="Identificação, cronograma, checklist e assinaturas." />
        <FormPanel><Field label="O.S. OMIE" errorKey="000" value={inspection.documentFields['000'] || ''} onChange={(value) => useInspectionStore.getState().updateDocumentField(inspection.id, '000', value)} /></FormPanel>
        {inspectionSectionTitles.map(([id, title]) => <ReportFold key={id} id={id} title={title} errors={issues.filter((issue) => issue.section === id).length} status={allIssues.some((issue) => issue.section === id) ? 'pending' : 'complete'}>
          {id === 'A' ? <InspectionIdentificationSection inspection={inspection} /> : id === 'schedule' ? <InspectionSchedule inspection={inspection} onChange={(patch) => {
            const latest = useInspectionStore.getState().inspections.find((item) => item.id === inspection.id)!;
            useInspectionStore.getState().replaceInspection({ ...latest, ...patch, updatedAt: new Date().toISOString() });
          }} /> : id === 'B' ? <InspectionChecklist inspection={inspection} /> : <InspectionFinalizationSection inspection={inspection} />}
        </ReportFold>)}
      </MobileAccordion>
    </FormValidation>
  </Screen>;
}

function InspectionChecklist({ inspection }: { inspection: Inspection }) {
  const theme = useAppTheme();
  const accordion = useMobileAccordion()!;
  const [mode, setMode] = useState('');
  const [query, setQuery] = useState('');
  const pendingOnly = useInspectionStore((state) => !!state.pendingOnlyByInspection[inspection.id]);
  const progress = getInspectionProgress(inspection);
  const normalize = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();
  const normalized = normalize(query);
  const sections = inspection.sections.map((section) => ({ section, items: section.items.filter((item) => (!pendingOnly || !isItemComplete(item)) && (!normalized || normalize(`${item.code} ${item.name}`).includes(normalized))) })).filter((section) => section.items.length);
  function guided() {
    setMode('list');
    const pending = getFirstPendingTarget(inspection);
    const firstSection = inspection.sections[0];
    const target = pending || (firstSection?.items[0] ? { sectionId: firstSection.id, itemId: firstSection.items[0].id } : undefined);
    if (!target) return;
    if (!pending && pendingOnly) useInspectionStore.getState().setPendingOnly(inspection.id, false);
    router.push({ pathname: '/inspections/[inspectionId]/sections/[sectionId]/items/[itemId]', params: { inspectionId: inspection.id, guided: '1', ...target } });
  }
  return <>
    <Text style={{ color: theme.textMuted, fontSize: 12 }}>Progresso do checklist</Text>
    <ProgressBar {...progress} />
    <ToggleRow label="Somente pendentes" value={pendingOnly} onChange={(value) => useInspectionStore.getState().setPendingOnly(inspection.id, value)} />
    <Choice label="Como você prefere preencher o checklist?" inline value={mode} options={[{ value: 'list', label: 'Modo lista' }, { value: 'guided', label: 'Pergunta a pergunta' }]} onChange={(value) => { if (value === 'guided') guided(); else setMode(value); }} />
    {!mode && <Text style={{ color: theme.textMuted, fontSize: 12, lineHeight: 19 }}>Escolha um modo. Você pode alternar entre eles a qualquer momento.</Text>}
    {mode === 'list' && <>
      <Field label="Buscar item" value={query} onChange={setQuery} />
      <Text style={{ color: theme.textMuted, fontSize: 12, lineHeight: 19 }}>A — Em conformidade · B — Programar manutenção · C — Falha crítica · D — Não se aplica</Text>
      {!sections.length && <Text style={{ color: theme.textMuted }}>Nenhum item encontrado.</Text>}
      {sections.map(({ section, items }) => <ReportFold key={section.id} nested id={section.id} title={section.name} status={getSectionProgress(section).percent === 100 ? 'complete' : 'pending'}>
        {items.map((item) => <ReportFold key={item.id} id={item.id} nested title={`${item.code} — ${item.name}`} status={isItemComplete(item) ? 'complete' : 'pending'}>
          {isAccordionPathOpen(accordion.active, ['B', section.id, item.id]) && <InspectionQuestionFields inspection={inspection} sectionId={section.id} item={item} />}
        </ReportFold>)}
      </ReportFold>)}
    </>}
    {mode !== 'list' && !!mode && <View><AppButton variant="secondary" onPress={guided}>Pergunta a pergunta</AppButton></View>}
  </>;
}
