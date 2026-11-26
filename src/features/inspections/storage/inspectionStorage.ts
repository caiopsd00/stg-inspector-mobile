import * as FileSystem from 'expo-file-system/legacy';

import { Inspection } from '../domain/types';

const ROOT_DIRECTORY = 'stg-inspector';

function getBaseDirectory() {
  const baseDirectory = FileSystem.documentDirectory;

  if (!baseDirectory) {
    throw new Error('Diretório local indisponível neste dispositivo.');
  }

  return `${baseDirectory}${ROOT_DIRECTORY}/`;
}

function getFileExtension(uri: string, fallback = 'jpg') {
  const cleanUri = uri.split('?')[0] || uri;
  const extension = cleanUri.split('.').pop()?.toLowerCase();

  if (!extension || extension.length > 5 || extension.includes('/')) {
    return fallback;
  }

  return extension;
}

function getDataUrlExtension(dataUrl: string) {
  const mimeType = dataUrl.match(/^data:([^;]+);base64,/)?.[1];

  if (mimeType === 'image/jpeg' || mimeType === 'image/jpg') {
    return 'jpg';
  }

  return mimeType?.split('/')[1]?.replace('+xml', '') || 'png';
}

async function ensureDirectoryAsync(uri: string) {
  await FileSystem.makeDirectoryAsync(uri, { intermediates: true }).catch((error: unknown) => {
    if (error instanceof Error && error.message.includes('already exists')) {
      return;
    }

    throw error;
  });
}

export async function getInspectionDirectoryAsync(inspectionId: string) {
  const inspectionDirectory = `${getBaseDirectory()}inspections/${inspectionId}/`;
  await ensureDirectoryAsync(inspectionDirectory);
  return inspectionDirectory;
}

export async function savePickedImageAsync(sourceUri: string, inspectionId: string, itemId: string) {
  const directory = `${await getInspectionDirectoryAsync(inspectionId)}images/`;
  await ensureDirectoryAsync(directory);

  const extension = getFileExtension(sourceUri);
  const fileName = `${itemId}-${Date.now()}.${extension}`;
  const destinationUri = `${directory}${fileName}`;

  await FileSystem.copyAsync({ from: sourceUri, to: destinationUri });

  return {
    uri: destinationUri,
    name: fileName,
  };
}

export async function saveBase64ImageAsync(
  dataUrl: string,
  inspectionId: string,
  itemId: string,
  label = 'auto-fill',
) {
  const directory = `${await getInspectionDirectoryAsync(inspectionId)}images/`;
  await ensureDirectoryAsync(directory);

  const base64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
  const extension = getDataUrlExtension(dataUrl);
  const fileName = `${itemId}-${label}-${Date.now()}.${extension}`;
  const uri = `${directory}${fileName}`;

  await FileSystem.writeAsStringAsync(uri, base64, {
    encoding: FileSystem.EncodingType.Base64,
  });

  return {
    uri,
    name: fileName,
  };
}

export async function saveSignatureImageAsync(dataUrl: string, inspectionId: string) {
  const directory = `${await getInspectionDirectoryAsync(inspectionId)}signature/`;
  await ensureDirectoryAsync(directory);

  const base64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
  const fileName = `signature-${Date.now()}.png`;
  const uri = `${directory}${fileName}`;

  await FileSystem.writeAsStringAsync(uri, base64, {
    encoding: FileSystem.EncodingType.Base64,
  });

  return uri;
}

export async function saveInspectionJsonFileAsync(inspection: Inspection) {
  const directory = `${await getInspectionDirectoryAsync(inspection.id)}exports/`;
  await ensureDirectoryAsync(directory);

  const uri = `${directory}inspection-${inspection.id}.json`;
  await FileSystem.writeAsStringAsync(uri, JSON.stringify(inspection, null, 2), {
    encoding: FileSystem.EncodingType.UTF8,
  });

  return uri;
}

export async function savePdfFileAsync(sourceUri: string, inspectionId: string) {
  const directory = `${await getInspectionDirectoryAsync(inspectionId)}pdf/`;
  await ensureDirectoryAsync(directory);

  const destinationUri = `${directory}inspection-${inspectionId}-${Date.now()}.pdf`;
  await FileSystem.copyAsync({ from: sourceUri, to: destinationUri });

  return destinationUri;
}

export async function saveDocxFileAsync(base64: string, inspectionId: string, filename?: string) {
  const directory = `${await getInspectionDirectoryAsync(inspectionId)}docx/${filename ? Date.now() + "/" : ""}`;
  await ensureDirectoryAsync(directory);

  const uri = `${directory}${filename || `inspecao-final-assinatura-${inspectionId}-${Date.now()}.docx`}`;
  await FileSystem.writeAsStringAsync(uri, base64, {
    encoding: FileSystem.EncodingType.Base64,
  });

  return uri;
}

export async function readFileAsBase64DataUrlAsync(uri: string) {
  const base64 = await FileSystem.readAsStringAsync(uri, {
    encoding: FileSystem.EncodingType.Base64,
  });
  const extension = getFileExtension(uri, 'png');
  const mimeType = extension === 'jpg' || extension === 'jpeg' ? 'image/jpeg' : `image/${extension}`;

  return `data:${mimeType};base64,${base64}`;
}
