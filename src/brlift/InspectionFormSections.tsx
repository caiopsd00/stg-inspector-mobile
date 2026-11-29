import { useState } from 'react';
import { alert } from '@/shared/components/app-dialog';
import { Image, Text, View } from 'react-native';
import { router } from 'expo-router';
import { documentFields, documentImageSlots, normalizeInspectionResult } from '@/contracts/inspection-template';
import type { Inspection, InspectionItem } from '@/features/inspections/domain/types';
import { useInspectionStore } from '@/features/inspections/storage/useInspectionStore';
import { pickAndPersistInspectionImageAsync } from '@/features/inspections/services/imageService';
import { ImageStrip } from '@/features/inspections/components/ImageStrip';
import { SituationSelector } from '@/features/inspections/components/SituationSelector';
import { AppButton } from '@/shared/components/AppButton';
import { useAppTheme } from '@/shared/theme/theme';
import { ApplicableField, Choice, Field, SignatureTile, Title } from './Fields';
import { CatalogField } from './CatalogField';
import { DateField } from './DateField';
import { ReportFold } from './ReportFold';
import { useOperations } from './state';
import { updateInspectionMeta } from './inspectionMetaActions';
import { useFieldError, ErrorText } from './FormValidation';

export const inspectionSectionTitles = [
  ['A', 'Identificação e dados do equipamento'], ['schedule', 'Cronograma de atendimento'], ['B', 'Checklist técnico'], ['C', 'Assinatura e finalização'],
] as const;
export const inspectionReadingFields = [['007', 'KM'], ['006', 'Hor. Inferior'], ['hourmeterUpper', 'Hor. Superior']] as const;

export function InspectionIdentificationSection({ inspection }: { inspection: Inspection }) {
  const theme = useAppTheme();
  const meta = useOperations((state) => state.inspectionMeta[inspection.id]) || {};
  const field = useInspectionStore((state) => state.updateDocumentField);
  const keys = ['001', '002', '003', '004', '005', '008', 'equipmentBrand', 'equipmentPlate', 'equipmentFleet'];
  const separate = 'equipmentPlate' in inspection.documentFields || 'equipmentFleet' in inspection.documentFields;
  return <>
    <CatalogField kind="clients" errorKey="clientId" value={meta.clientId || null} onChange={(clientId) => updateInspectionMeta(inspection.id, { clientId })} />
    <CatalogField kind="vehicles" value={meta.vehicleId || null} onChange={(vehicleId) => updateInspectionMeta(inspection.id, { vehicleId })} />
    <CatalogField kind="technicians" label="Inspeção realizada por" errorKey="technicianId" value={meta.technicianId || null} onChange={(technicianId) => updateInspectionMeta(inspection.id, { technicianId })} />
    <CatalogField kind="equipment" errorKey="equipmentId" value={meta.equipmentId || null} clientId={meta.clientId} onChange={(equipmentId) => updateInspectionMeta(inspection.id, { equipmentId })} />
    <Title>Dados do equipamento</Title>
    {documentFields.filter((item) => keys.includes(item.key)).filter((item) => item.key === '008' ? !separate : ['equipmentPlate', 'equipmentFleet'].includes(item.key) ? separate : true).map((item) => <Field key={item.key} label={item.label} readOnly value={inspection.documentFields[item.key] || ''} onChange={() => undefined} />)}
    <Text style={{ color: theme.textMuted, fontSize: 12, lineHeight: 19 }}>Dados do cadastro. Para criar ou alterar, use os botões do equipamento acima.</Text>
    <Title>Horímetro e quilometragem</Title>
    {inspectionReadingFields.map(([key, label]) => <ApplicableField key={key} label={label} numeric errorKey={key} value={inspection.documentFields[key] || ''} onChange={(value) => field(inspection.id, key, value)} />)}
    {documentFields.filter((item) => ['010', '012'].includes(item.key)).map((item) => <DateField key={item.key} label={item.label} errorKey={item.key} displayFormat="br" value={inspection.documentFields[item.key] || ''} onChange={(value) => field(inspection.id, item.key, value)} />)}
    <ReportFold id="A-imagens" nested title="Imagens do documento" status={documentImageSlots.some((slot) => inspection.documentImages[slot.key]?.length) ? 'complete' : 'empty'} hint="Imagens do equipamento e dos dados técnicos são opcionais">
      {documentImageSlots.map((slot) => <InspectionDocumentPhotos key={slot.key} inspection={inspection} slot={slot.key} label={slot.label} />)}
    </ReportFold>
  </>;
}

export function InspectionDocumentPhotos({ inspection, slot, label }: { inspection: Inspection; slot: string; label: string }) {
  const theme = useAppTheme();
  const [busy, setBusy] = useState(false);
  async function addImage() {
    setBusy(true);
    try {
      const image = await pickAndPersistInspectionImageAsync(inspection.id, slot);
      if (image) useInspectionStore.getState().addDocumentImage(inspection.id, slot, image);
    } catch (error) { alert('Imagem indisponível', error instanceof Error ? error.message : 'Não foi possível salvar a imagem.'); }
    finally { setBusy(false); }
  }
  return <View style={{ gap: 12 }}><Text style={{ color: theme.text, fontSize: 14, fontWeight: '700' }}>{label}</Text><ImageStrip title={label} images={inspection.documentImages[slot] || []} onRemove={(imageId) => useInspectionStore.getState().removeDocumentImage(inspection.id, slot, imageId)} /><AppButton variant="secondary" loading={busy} onPress={addImage}>Adicionar fotos</AppButton></View>;
}

export function InspectionFinalizationSection({ inspection }: { inspection: Inspection }) {
  const theme = useAppTheme();
  const catalog = useOperations((state) => state.catalog);
  const meta = useOperations((state) => state.inspectionMeta[inspection.id]) || {};
  return <>
    <Choice label="RESULTADO DA VISTORIA" errorKey="011" value={normalizeInspectionResult(inspection.documentFields['011'] || '')} options={[{ value: 'Aprovada', label: 'Aprovada' }, { value: 'Rejeitada', label: 'Rejeitada' }]} onChange={(value) => useInspectionStore.getState().updateDocumentField(inspection.id, '011', value)} />
    <CatalogField kind="technicians" label="Inspeção aprovada por" value={inspection.approvedByTechnicianId || null} onChange={(approvedByTechnicianId, item) => {
      const current = useInspectionStore.getState().inspections.find((i) => i.id === inspection.id)!;
      useInspectionStore.getState().replaceInspection({ ...current, approvedByTechnicianId, documentFields: { ...current.documentFields, '165': item?.name || '' }, updatedAt: new Date().toISOString() });
    }} />
    {!inspection.approvedByTechnicianId && !!inspection.documentFields['165'] && <Text style={{ color: theme.textMuted }}>Aprovação anterior: {inspection.documentFields['165']}. Selecione o cadastro correspondente para vincular.</Text>}
    {(['technician', 'client'] as const).map((role) => {
      const savedSignature = role === 'technician'
        ? inspection.technicianSignature
        : inspection.clientSignature === undefined
          ? inspection.signature || (inspection.signatureUri ? { uri: inspection.signatureUri } : undefined)
          : inspection.clientSignature;
      const uri = savedSignature?.uri;
      const title = role === 'technician' ? 'Assinatura do técnico' : 'Assinatura do cliente';
      const entity = catalog.find((item) => item.id === (role === 'technician' ? meta.technicianId : meta.clientId));
      const signerName = savedSignature?.signerName ?? (entity?.name || (role === 'technician' ? inspection.documentFields['164'] : inspection.clientSnapshot?.name) || '');
      const capture = () => router.push({ pathname: '/inspections/[inspectionId]/signature', params: { inspectionId: inspection.id, role } });
      function updateSignerName(name: string) {
        const current = useInspectionStore.getState().inspections.find((item) => item.id === inspection.id);
        if (!current) return;
        const updatedAt = new Date().toISOString();
        if (role === 'technician' && current.technicianSignature?.uri) {
          useInspectionStore.getState().replaceInspection({ ...current, technicianSignature: { ...current.technicianSignature, signerName: name }, updatedAt });
        } else if (role === 'client' && current.clientSignature !== null) {
          const clientSignature = current.clientSignature || current.signature ||
            (current.signatureUri ? { uri: current.signatureUri } : undefined);
          if (!clientSignature) return;
          useInspectionStore.getState().replaceInspection({ ...current, clientSignature: { ...clientSignature, signerName: name }, updatedAt });
        }
      }
      return <View key={role} style={{ gap: 12, paddingTop: 16, borderTopWidth: 1, borderColor: theme.border }}><Text style={{ color: theme.text, fontWeight: '800', fontSize: 15 }}>{title}</Text>
        {!!uri && <Field label="Nome de quem assinou" value={signerName} onChange={updateSignerName} />}
        {!!uri && <Image accessibilityLabel={title} resizeMode="contain" source={{ uri }} style={{ height: 110, width: '100%', backgroundColor: '#fff', borderRadius: 12 }} />}
        {uri ? <>
          <Text style={{ color: theme.textMuted, fontSize: 12 }}>{entity?.name || 'Nome pendente'} · {entity?.identifier || 'Documento pendente'}</Text>
          <AppButton variant="secondary" onPress={capture}>Assinar novamente</AppButton>
          <AppButton variant="ghost" onPress={() => useInspectionStore.getState().clearSignature(inspection.id, role)}>Limpar assinatura</AppButton>
        </> : <SignatureTile label={title} onPress={capture} />}
        <ErrorText fieldKey={role === 'technician' ? 'technicianSignature' : 'clientSignature'} />
      </View>;
    })}
    <Text style={{ color: theme.textMuted, fontSize: 12, lineHeight: 19 }}>A finalização exige todos os itens, resultado da vistoria e as duas assinaturas.</Text>
  </>;
}

export function InspectionQuestionFields({ inspection, sectionId, item }: { inspection: Inspection; sectionId: string; item: InspectionItem }) {
  const [busy, setBusy] = useState(false);
  const error = useFieldError(`item.${item.id}`);
  const theme = useAppTheme();
  async function addImage() {
    setBusy(true);
    try {
      const image = await pickAndPersistInspectionImageAsync(inspection.id, item.id);
      if (image) useInspectionStore.getState().addImageToItem(inspection.id, sectionId, item.id, image);
    } catch (error) { alert('Imagem indisponível', error instanceof Error ? error.message : 'Não foi possível salvar a imagem.'); }
    finally { setBusy(false); }
  }
  return <>
    <SituationSelector value={item.situation} onChange={(situation) => useInspectionStore.getState().updateItem(inspection.id, sectionId, item.id, { situation: item.situation === situation ? undefined : situation })} />
    {!!error && <Text accessibilityRole="alert" style={{ color: theme.danger }}>{error}</Text>}
    <Field label="Observações do item" multiline value={item.observation} onChange={(observation) => useInspectionStore.getState().updateItem(inspection.id, sectionId, item.id, { observation })} />
    <ImageStrip images={item.images} onRemove={(imageId) => useInspectionStore.getState().removeImageFromItem(inspection.id, sectionId, item.id, imageId)} />
    <AppButton variant="secondary" loading={busy} onPress={addImage}>Adicionar fotos</AppButton>
    {(item.extraImageSlots || []).map((slot) => <InspectionDocumentPhotos key={slot} inspection={inspection} slot={slot} label={`Registro complementar ${slot}`} />)}
  </>;
}
