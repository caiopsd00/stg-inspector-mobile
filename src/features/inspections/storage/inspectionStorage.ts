import * as FileSystem from 'expo-file-system/legacy';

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

export async function readFileAsBase64DataUrlAsync(uri: string) {
  const base64 = await FileSystem.readAsStringAsync(uri, {
    encoding: FileSystem.EncodingType.Base64,
  });
  const extension = getFileExtension(uri, 'png');
  const mimeType = extension === 'jpg' || extension === 'jpeg' ? 'image/jpeg' : `image/${extension}`;

  return `data:${mimeType};base64,${base64}`;
}
