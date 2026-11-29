import { useRef, useState } from "react";
import { FlatList, Image, Modal, Text, View, useWindowDimensions } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { AppButton } from "./AppButton";
import { useAppTheme } from "../theme/theme";

type Photo = { uri: string; name?: string };

export function PhotoViewer({ photos, start, title = "Fotos", onClose }: {
  photos: readonly Photo[]; start: number; title?: string; onClose: () => void;
}) {
  const theme = useAppTheme();
  const { width } = useWindowDimensions();
  const [index, setIndex] = useState(start);
  const list = useRef<FlatList<Photo>>(null);
  const go = (next: number) => {
    if (next < 0 || next >= photos.length) return;
    list.current?.scrollToIndex({ index: next, animated: true });
    setIndex(next);
  };

  return <Modal visible animationType="fade" onRequestClose={onClose}>
    <SafeAreaView edges={["top", "bottom"]} style={{ flex: 1, backgroundColor: theme.background }}>
      <View style={{ flexDirection: "row", alignItems: "center", padding: 16, gap: 12 }}>
        <View style={{ flex: 1, gap: 4 }}>
          <Text accessibilityRole="header" style={{ color: theme.text, fontWeight: "800", fontSize: 17 }}>{title}</Text>
          <Text accessibilityLiveRegion="polite" style={{ color: theme.textMuted }}>{index + 1} de {photos.length}</Text>
        </View>
        <AppButton variant="secondary" onPress={onClose}>Fechar</AppButton>
      </View>
      <FlatList
        key={width}
        ref={list}
        data={photos}
        horizontal
        pagingEnabled
        initialScrollIndex={index}
        initialNumToRender={1}
        windowSize={3}
        showsHorizontalScrollIndicator={false}
        getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
        keyExtractor={(photo, i) => photo.uri + ":" + i}
        onMomentumScrollEnd={({ nativeEvent }) => setIndex(Math.max(0, Math.min(photos.length - 1, Math.round(nativeEvent.contentOffset.x / width))))}
        renderItem={({ item, index: i }) => (
          <View style={{ width, justifyContent: "center", padding: 12 }}>
            <Image accessible accessibilityLabel={item.name || `Foto ${i + 1}`} source={{ uri: item.uri }}
              resizeMode="contain" style={{ width: "100%", height: "100%" }} />
          </View>
        )}
      />
      {photos.length > 1 && <View style={{ flexDirection: "row", gap: 12, padding: 16 }}>
        <AppButton variant="secondary" style={{ flex: 1 }} disabled={index === 0} onPress={() => go(index - 1)}>Anterior</AppButton>
        <AppButton variant="secondary" style={{ flex: 1 }} disabled={index === photos.length - 1} onPress={() => go(index + 1)}>Próxima</AppButton>
      </View>}
    </SafeAreaView>
  </Modal>;
}
