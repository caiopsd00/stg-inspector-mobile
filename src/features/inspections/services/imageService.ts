import * as ImagePicker from 'expo-image-picker';
import { alert } from '@/shared/components/app-dialog';

import { savePickedImageAsync } from '../storage/inspectionStorage';

type ImageSource = 'camera' | 'library';

function chooseImageSourceAsync() {
  return new Promise<ImageSource | undefined>((resolve) => {
    let settled = false;
    const settle = (source?: ImageSource) => {
      if (!settled) {
        settled = true;
        resolve(source);
      }
    };

    alert(
      'Adicionar imagem',
      'Escolha como adicionar a foto.',
      [
        { text: 'Câmera', icon: 'camera-outline', onPress: () => settle('camera') },
        { text: 'Galeria', icon: 'images-outline', onPress: () => settle('library') },
        { text: 'Cancelar', onPress: () => settle(undefined), style: 'cancel' },
      ],
      { cancelable: true, onDismiss: () => settle(undefined) },
    );
  });
}

async function requestCameraPermissionAsync() {
  const permission = await ImagePicker.requestCameraPermissionsAsync();

  if (!permission.granted) {
    throw new Error('Permissão para usar a câmera não concedida.');
  }
}

async function requestMediaLibraryPermissionAsync() {
  const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();

  if (!permission.granted) {
    throw new Error('Permissão para acessar imagens não concedida.');
  }
}

async function launchImagePickerAsync(source: ImageSource) {
  if (source === 'camera') {
    await requestCameraPermissionAsync();

    return ImagePicker.launchCameraAsync({
      mediaTypes: ['images'],
      quality: 0.8,
      allowsEditing: false,
    });
  }

  await requestMediaLibraryPermissionAsync();

  return ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    quality: 0.8,
    allowsEditing: false,
  });
}

export async function pickAndPersistInspectionImageAsync(inspectionId: string, itemId: string) {
  const source = await chooseImageSourceAsync();

  if (!source) {
    return undefined;
  }

  const result = await launchImagePickerAsync(source);

  if (result.canceled || !result.assets[0]) {
    return undefined;
  }

  const asset = result.assets[0];
  const savedImage = await savePickedImageAsync(asset.uri, inspectionId, itemId);

  return {
    ...savedImage,
    height: asset.height,
    width: asset.width,
  };
}
