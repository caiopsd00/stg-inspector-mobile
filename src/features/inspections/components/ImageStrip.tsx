import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { useAppTheme } from '@/shared/theme/theme';

import { InspectionImage } from '../domain/types';

type ImageStripProps = {
  images: InspectionImage[];
  onRemove?: (imageId: string) => void;
};

export function ImageStrip({ images, onRemove }: ImageStripProps) {
  const theme = useAppTheme();

  if (!images.length) {
    return <Text style={[styles.empty, { color: theme.textMuted }]}>Nenhuma imagem adicionada.</Text>;
  }

  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false}>
      <View style={styles.row}>
        {images.map((image) => (
          <View key={image.id} style={[styles.frame, { borderColor: theme.border }]}>
            <Image source={{ uri: image.uri }} style={styles.image} />
            {onRemove ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => onRemove(image.id)}
                style={[styles.removeButton, { backgroundColor: theme.danger }]}>
                <Text style={styles.removeText}>Remover</Text>
              </Pressable>
            ) : null}
          </View>
        ))}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  empty: {
    fontSize: 14,
  },
  row: {
    flexDirection: 'row',
    gap: 12,
    paddingRight: 4,
  },
  frame: {
    borderRadius: 8,
    borderWidth: 1,
    overflow: 'hidden',
    width: 128,
  },
  image: {
    height: 96,
    width: '100%',
  },
  removeButton: {
    alignItems: 'center',
    minHeight: 36,
    justifyContent: 'center',
  },
  removeText: {
    color: '#ffffff',
    fontSize: 12,
    fontWeight: '800',
  },
});
