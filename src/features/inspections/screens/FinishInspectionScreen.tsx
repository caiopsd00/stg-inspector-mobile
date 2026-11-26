import { Redirect, useLocalSearchParams } from 'expo-router';
import { getStringParam } from '@/shared/utils/params';

export function FinishInspectionScreen() {
  const { inspectionId } = useLocalSearchParams();
  const id = getStringParam(inspectionId);
  if (!id) return <Redirect href="/" />;
  return <Redirect href={{ pathname: '/inspections/[inspectionId]/sections', params: { inspectionId: id } }} />;
}
