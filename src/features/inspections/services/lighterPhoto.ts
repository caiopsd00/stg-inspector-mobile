import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

// The API stores photos with at most this many pixels on the longest side.
// Sending them already in that size gives the same photo with a shorter upload.
const MAX_SIDE = 3200;
const QUALITY = 0.75;

type Photo = { uri: string; width: number; height: number };

export async function lighterPhotoAsync(photo: Photo): Promise<Photo> {
  // PNG files can be transparent, and JPEG would fill them with black.
  if (Math.max(photo.width, photo.height) <= MAX_SIDE || /\.png$/i.test(photo.uri)) return photo;

  try {
    const context = ImageManipulator.manipulate(photo.uri, { maxWidth: MAX_SIDE, maxHeight: MAX_SIDE });
    try {
      const image = await context.renderAsync();
      try {
        const { uri, width, height } = await image.saveAsync({ format: SaveFormat.JPEG, compress: QUALITY });
        return { uri, width, height };
      } finally {
        image.release();
      }
    } finally {
      context.release();
    }
  } catch {
    // A heavier photo is better than a lost one: the API also reduces it.
    return photo;
  }
}
