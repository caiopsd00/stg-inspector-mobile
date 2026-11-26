import {
  Inspection,
  InspectionItem,
  InspectionProgress,
  InspectionSection,
  ItemNavigationTarget,
} from '../domain/types';

export function isItemComplete(item: InspectionItem) {
  return ['A', 'B', 'C', 'D'].includes(item.situation || '');
}

export function getSectionProgress(section: InspectionSection): InspectionProgress {
  const total = section.items.length;
  const completed = section.items.filter(isItemComplete).length;

  return {
    completed,
    total,
    percent: total === 0 ? 0 : Math.round((completed / total) * 100),
  };
}

export function getInspectionProgress(inspection: Inspection): InspectionProgress {
  const sections = inspection.sections;
  const total = sections.reduce((sum, section) => sum + section.items.length, 0);
  const completed = sections.reduce(
    (sum, section) => sum + section.items.filter(isItemComplete).length,
    0,
  );

  return {
    completed,
    total,
    percent: total === 0 ? 0 : Math.round((completed / total) * 100),
  };
}

export function getSectionById(inspection: Inspection, sectionId: string) {
  return inspection.sections.find((section) => section.id === sectionId);
}

export function getItemById(section: InspectionSection, itemId: string) {
  return section.items.find((item) => item.id === itemId);
}

export function getOrderedItemTargets(inspection: Inspection): ItemNavigationTarget[] {
  return inspection.sections.flatMap((section) =>
    section.items.map((item) => ({ sectionId: section.id, itemId: item.id })),
  );
}

export function getPendingItemTargets(inspection: Inspection): ItemNavigationTarget[] {
  return inspection.sections.flatMap((section) =>
    section.items
      .filter((item) => !isItemComplete(item))
      .map((item) => ({ sectionId: section.id, itemId: item.id })),
  );
}

export function getFirstPendingTarget(inspection: Inspection) {
  return getPendingItemTargets(inspection)[0];
}

export function getAdjacentTarget(
  inspection: Inspection,
  currentItemId: string,
  direction: 'previous' | 'next',
  pendingOnly: boolean,
) {
  const allTargets = getOrderedItemTargets(inspection);
  const currentIndex = allTargets.findIndex((target) => target.itemId === currentItemId);

  if (currentIndex < 0) {
    return undefined;
  }

  if (!pendingOnly) {
    return allTargets[currentIndex + (direction === 'next' ? 1 : -1)];
  }

  const scan = direction === 'next' ? 1 : -1;
  for (let index = currentIndex + scan; index >= 0 && index < allTargets.length; index += scan) {
    const target = allTargets[index];
    const section = getSectionById(inspection, target.sectionId);
    const item = section ? getItemById(section, target.itemId) : undefined;

    if (item && !isItemComplete(item)) {
      return target;
    }
  }

  return undefined;
}
