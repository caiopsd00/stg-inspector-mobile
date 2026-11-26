import { useCallback, useEffect, useRef, useState } from "react";
import { useFocusEffect } from "@react-navigation/native";

import type { InspectionItem } from "../domain/types";
import { getItemById, getSectionById } from "../services/progressService";
import { useInspectionStore } from "../storage/useInspectionStore";

type Props = {
  inspectionId?: string;
  sectionId?: string;
  itemId?: string;
  item?: InspectionItem;
};

export function useInspectionItemDraft({
  inspectionId,
  sectionId,
  itemId,
  item,
}: Props) {
  const updateItem = useInspectionStore((state) => state.updateItem);
  const snapshotItemId = useRef<string | undefined>(undefined);
  const persistedObservation = useRef("");
  const latestDraftObservation = useRef("");
  const observationTarget = useRef({
    inspectionId: "",
    itemId: "",
    sectionId: "",
  });
  const [draftObservation, setObservation] = useState("");
  const setDraftObservation = useCallback((value: string) => {
    latestDraftObservation.current = value;
    setObservation(value);
  }, []);

  useEffect(() => {
    if (!item || snapshotItemId.current === item.id) return;
    snapshotItemId.current = item.id;
    persistedObservation.current = item.observation;
    setDraftObservation(item.observation);
  }, [item, setDraftObservation]);

  useEffect(() => {
    if (inspectionId && sectionId && itemId) {
      observationTarget.current = { inspectionId, itemId, sectionId };
    }
  }, [inspectionId, itemId, sectionId]);

  useEffect(() => {
    if (
      !inspectionId ||
      !sectionId ||
      !itemId ||
      !item ||
      snapshotItemId.current !== item.id ||
      draftObservation === persistedObservation.current
    ) {
      return undefined;
    }

    const timeout = setTimeout(() => {
      updateItem(inspectionId, sectionId, itemId, {
        observation: draftObservation,
      });
      persistedObservation.current = draftObservation;
    }, 350);
    return () => clearTimeout(timeout);
  }, [draftObservation, inspectionId, item, itemId, sectionId, updateItem]);

  const flushObservation = useCallback(() => {
    const target = observationTarget.current;
    const draft = latestDraftObservation.current;
    if (
      !target.inspectionId ||
      !target.sectionId ||
      !target.itemId ||
      draft === persistedObservation.current
    ) {
      return;
    }
    updateItem(target.inspectionId, target.sectionId, target.itemId, {
      observation: draft,
    });
    persistedObservation.current = draft;
  }, [updateItem]);
  useFocusEffect(useCallback(() => flushObservation, [flushObservation]));

  function hydrateDraftForTarget(targetSectionId: string, targetItemId: string) {
    if (!inspectionId) return;
    const latestInspection = useInspectionStore
      .getState()
      .inspections.find((candidate) => candidate.id === inspectionId);
    const targetSection = latestInspection
      ? getSectionById(latestInspection, targetSectionId)
      : undefined;
    const targetItem = targetSection
      ? getItemById(targetSection, targetItemId)
      : undefined;
    if (!targetItem) return;

    snapshotItemId.current = targetItem.id;
    persistedObservation.current = targetItem.observation;
    observationTarget.current = {
      inspectionId,
      itemId: targetItemId,
      sectionId: targetSectionId,
    };
    setDraftObservation(targetItem.observation);
  }

  return {
    draftObservation,
    flushObservation,
    hydrateDraftForTarget,
    setDraftObservation,
  };
}
