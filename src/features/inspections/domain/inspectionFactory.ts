import { createId } from '@/shared/utils/id';

import { createTemplateSections, documentFields } from './templateDefinitions';
import { Inspection } from './types';

export function createInitialDocumentFields() {
  const values = Object.fromEntries(
    documentFields.map((field) => [field.key, field.defaultValue || '']),
  );
  return values;
}

export function createInspection(name?: string): Inspection {
  const createdAt = new Date().toISOString();

  return {
    formRevision: 2,
    days: [],
    id: createId('inspection'),
    name: name || 'Inspeção BR LIFT',
    createdAt,
    updatedAt: createdAt,
    documentFields: createInitialDocumentFields(),
    documentImages: {},
    sections: createTemplateSections(),
  };
}

export function withInitialDocumentFields(saved: Record<string, string> = {}) {
  const separate = 'equipmentPlate' in saved || 'equipmentFleet' in saved;
  const defaults = Object.fromEntries(Object.entries(createInitialDocumentFields()).filter(([key]) => separate || !['equipmentPlate', 'equipmentFleet'].includes(key)));
  return { ...defaults, ...saved };
}
