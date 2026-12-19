import { useState } from 'react';
import { alert } from '@/shared/components/app-dialog';
import { Text, View } from 'react-native';
import { documentFields, documentImageSlots, normalizeInspectionResult } from '@/contracts/shared/inspection-template';
import type { Inspection, InspectionItem } from '@/features/inspections/domain/types';
import { useInspectionStore } from '@/features/inspections/storage/useInspectionStore';
import { pickAndPersistInspectionImagesAsync } from '@/features/inspections/services/imageService';
import { ImageStrip } from '@/features/inspections/components/ImageStrip';
import { SituationSelector } from '@/features/inspections/components/SituationSelector';
import { AppButton } from '@/shared/components/AppButton';
import { useAppTheme } from '@/shared/theme/theme';
import { ApplicableField, Choice, Field, Signature, Title } from './Fields';
import { CatalogField } from './CatalogField';
import { DateField } from './DateField';
import { ReportFold } from './ReportFold';
import { useOperations } from './state';
import { updateInspectionMeta } from './inspectionMetaActions';
import { useFieldError } from './FormValidation';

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
      const images = await pickAndPersistInspectionImagesAsync(inspection.id, slot);
      for (const image of images) useInspectionStore.getState().addDocumentImage(inspection.id, slot, image);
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
      const title = role === 'technician' ? 'Assinatura do técnico' : 'Assinatura do cliente';
      const entity = catalog.find((item) => item.id === (role === 'technician' ? meta.technicianId : meta.clientId));
      return <Signature key={role} recordId={inspection.id} label={title}
        defaultName={entity?.name || (role === 'technician' ? inspection.documentFields['164'] : inspection.clientSnapshot?.name)}
        value={savedSignature?.uri ? { ...savedSignature, name: savedSignature.name || 'assinatura.png' } : undefined}
        errorKey={role === 'technician' ? 'technicianSignature' : 'clientSignature'}
        onChange={(signature) => {
          const store = useInspectionStore.getState();
          const current = store.inspections.find((item) => item.id === inspection.id);
          if (!current) return;
          if (!signature) { store.clearSignature(inspection.id, role); return; }
          store.replaceInspection({
            ...current,
            ...(role === 'technician' ? { technicianSignature: signature }
              : { clientSignature: signature, signature: undefined, signatureDataUrl: undefined, signatureUri: signature.uri }),
            updatedAt: new Date().toISOString(),
          });
        }} />;
    })}
  </>;
}

export function InspectionQuestionFields({ inspection, sectionId, item }: { inspection: Inspection; sectionId: string; item: InspectionItem }) {
  const [busy, setBusy] = useState(false);
  const error = useFieldError(`item.${item.id}`);
  const theme = useAppTheme();
  async function addImage() {
    setBusy(true);
    try {
      const images = await pickAndPersistInspectionImagesAsync(inspection.id, item.id);
      for (const image of images) useInspectionStore.getState().addImageToItem(inspection.id, sectionId, item.id, image);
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
