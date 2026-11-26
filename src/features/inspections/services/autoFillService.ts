import { createId } from '@/shared/utils/id';

import { stgLogoDataUrl } from '../domain/stgLogo';
import { Inspection, InspectionItem } from '../domain/types';
import { saveBase64ImageAsync } from '../storage/inspectionStorage';

const AUTO_OBSERVATIONS = [
  'Equipamento inspecionado visualmente, sem anomalias aparentes no ponto avaliado.',
  'Recomenda-se manter acompanhamento periódico durante as próximas rotinas de manutenção.',
  'Componente limpo e acessível, com identificação preservada para rastreabilidade.',
  'Condição operacional compatível com o padrão esperado para o conjunto inspecionado.',
  'Sem evidência de vazamento, deformação ou dano relevante no momento da inspeção.',
  'Ponto verificado com atenção especial por histórico de uso contínuo.',
  'Fixações observadas em condição adequada, sem folgas perceptíveis.',
  'Área fotografada para registro técnico e conferência posterior no relatório.',
  'Leitura e condição registradas conforme evidência disponível em campo.',
  'Item validado para teste de preenchimento automático da inspeção STG.',
];

type FlatItem = {
  item: InspectionItem;
  sectionIndex: number;
  itemIndex: number;
};

function getFlatItems(inspection: Inspection) {
  return inspection.sections.flatMap((section, sectionIndex) =>
    section.items.map((item, itemIndex) => ({ item, sectionIndex, itemIndex })),
  );
}

function selectDistributedItems(items: FlatItem[], amount: number) {
  if (items.length === 0 || amount <= 0) {
    return [];
  }

  const selected = new Map<string, FlatItem>();
  const lastIndex = items.length - 1;
  const total = Math.min(amount, items.length);

  for (let index = 0; index < total; index += 1) {
    const targetIndex = total === 1 ? 0 : Math.round((index * lastIndex) / (total - 1));
    const target = items[targetIndex];

    if (target) {
      selected.set(target.item.id, target);
    }
  }

  return Array.from(selected.values());
}

export async function createAutoFilledInspection(inspection: Inspection) {
  const updatedAt = new Date().toISOString();
  const flatItems = getFlatItems(inspection);
  const observationTargets = selectDistributedItems(
    flatItems.filter((target) => !target.item.observation.trim()),
    10,
  );
  const imageTargets = selectDistributedItems(
    flatItems.filter((target) => target.item.images.length === 0),
    5,
  );
  const observationsByItemId = new Map(
    observationTargets.map((target, index) => [target.item.id, AUTO_OBSERVATIONS[index]]),
  );
  const imagesByItemId = new Map<string, InspectionItem['images'][number]>();

  await Promise.all(
    imageTargets.map(async (target, index) => {
      const image = await saveBase64ImageAsync(
        stgLogoDataUrl,
        inspection.id,
        target.item.id,
        `auto-${index + 1}`,
      );

      imagesByItemId.set(target.item.id, {
        ...image,
        id: createId('image'),
        createdAt: updatedAt,
      });
    }),
  );

  return {
    ...inspection,
    updatedAt,
    sections: inspection.sections.map((section) => ({
      ...section,
      items: section.items.map((item) => {
        const image = imagesByItemId.get(item.id);
        const observation = observationsByItemId.get(item.id);

        return {
          ...item,
          situation: item.situation || 'A',
          observation: item.observation || observation || '',
          images: image ? [...item.images, image] : item.images,
          updatedAt,
        };
      }),
    })),
  };
}
