import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { alert } from '@/shared/components/app-dialog';
import { StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import SignatureCanvas, { SignatureViewRef } from 'react-native-signature-canvas';
import * as ScreenOrientation from 'expo-screen-orientation';

import { AppButton } from '@/shared/components/AppButton';
import { Screen } from '@/shared/components/Screen';
import { useAppTheme } from '@/shared/theme/theme';
import { getStringParam } from '@/shared/utils/params';
import { useVisibleInspection } from '@/brlift/useVisibleInspection';
import { useOperations } from '@/brlift/state';

import {
  readFileAsBase64DataUrlAsync,
  saveSignatureImageAsync,
} from '../storage/inspectionStorage';
import { useInspectionStore } from '../storage/useInspectionStore';

const signatureWebStyle = `
  .m-signature-pad {
    box-shadow: none;
    border: 0;
    height: 100%;
  }
  .m-signature-pad--body {
    border: 0;
    height: 100%;
  }
  .m-signature-pad--footer {
    display: none;
  }
  body,
  html {
    background: #ffffff;
    height: 100%;
    margin: 0;
    overflow: hidden;
  }
`;

export function SignatureScreen() {
  const params = useLocalSearchParams();
  const inspectionId = getStringParam(params.inspectionId);
  const role = getStringParam(params.role) === 'technician' ? 'technician' : 'client';
  const theme = useAppTheme();
  const { width, height } = useWindowDimensions();
  const landscape = width > height;
  const signatureRef = useRef<SignatureViewRef>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [signatureDataUrl, setSignatureDataUrl] = useState<string>();
  const [signerName, setSignerName] = useState('');
  const initializedName = useRef('');

  useEffect(() => {
    ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.LANDSCAPE).catch(() => undefined);
    return () => {
      ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT).catch(
        () => undefined,
      );
    };
  }, []);

  const inspection = useVisibleInspection(inspectionId);
  useEffect(() => {
    if (!inspection || initializedName.current === `${inspection.id}:${role}`) return;
    initializedName.current = `${inspection.id}:${role}`;
    const state = useOperations.getState();
    const meta = state.inspectionMeta[inspection.id] || {};
    const entity = state.catalog.find((item) => item.id === (role === 'technician' ? meta.technicianId : meta.clientId));
    setSignerName((role === 'technician' ? inspection.technicianSignature?.signerName : inspection.clientSignature?.signerName) || entity?.name || (role === 'technician' ? inspection.documentFields['164'] : inspection.clientSnapshot?.name) || '');
  }, [inspection, role]);
  const saveSignature = useInspectionStore((state) => state.saveSignature);
  const signatureUri = role === 'technician'
    ? inspection?.technicianSignature?.uri
    : inspection?.clientSignature?.uri || inspection?.signatureUri;

  useEffect(() => {
    let cancelled = false;
    if (!signatureUri) {
      setSignatureDataUrl(undefined);
      return;
    }
    readFileAsBase64DataUrlAsync(signatureUri)
      .then((dataUrl) => {
        if (!cancelled) setSignatureDataUrl(dataUrl);
      })
      .catch(() => {
        if (!cancelled) setSignatureDataUrl(undefined);
      });
    return () => {
      cancelled = true;
    };
  }, [signatureUri]);

  if (!inspection || !inspectionId) {
    return (
      <Screen>
        <Text style={[styles.empty, { color: theme.text }]}>Inspeção não encontrada.</Text>
      </Screen>
    );
  }

  const currentInspectionId = inspectionId;

  async function handleSignature(dataUrl: string) {
    try {
      const uri = await saveSignatureImageAsync(dataUrl, currentInspectionId);
      saveSignature(currentInspectionId, uri, role, signerName.trim());
      setSignatureDataUrl(dataUrl);
      router.back();
    } catch (error) {
      alert(
        'Assinatura indisponível',
        error instanceof Error ? error.message : 'Não foi possível salvar a assinatura.',
      );
    } finally {
      setIsSaving(false);
    }
  }

  function handleSave() {
    setIsSaving(true);
    signatureRef.current?.readSignature();
  }

  return (
    <>
      <Stack.Screen options={{ headerShown: false, orientation: 'landscape' }} />
      <Screen scroll={false}>
        <View style={[styles.content, { backgroundColor: theme.background }]}>
          <View
            style={[
              styles.canvasFrame,
              { borderColor: theme.border, minHeight: landscape ? 120 : 240 },
            ]}
          >
            <SignatureCanvas
              backgroundColor="#ffffff"
              dataURL={signatureDataUrl}
              imageType="image/png"
              onEmpty={() => {
                setIsSaving(false);
                alert('Assinatura vazia');
              }}
              onOK={handleSignature}
              penColor="#111827"
              ref={signatureRef}
              style={styles.canvas}
              webStyle={signatureWebStyle}
            />
          </View>

          <View style={[styles.actions, landscape && styles.actionsLandscape]}>
            <AppButton
              loading={isSaving}
              onPress={handleSave}
              style={landscape ? styles.actionButton : undefined}
            >
              Salvar
            </AppButton>
            <AppButton
              disabled={isSaving}
              onPress={() => signatureRef.current?.clearSignature()}
              variant="secondary"
              style={landscape ? styles.actionButton : undefined}
            >
              Limpar
            </AppButton>
            <AppButton
              disabled={isSaving}
              onPress={() => router.back()}
              variant="ghost"
              style={landscape ? styles.actionButton : undefined}
            >
              Cancelar
            </AppButton>
          </View>
        </View>
      </Screen>
    </>
  );
}

const styles = StyleSheet.create({
  content: {
    flex: 1,
    gap: 12,
    padding: 14,
  },
  canvasFrame: {
    backgroundColor: '#ffffff',
    borderRadius: 8,
    borderWidth: 1,
    flex: 1,
    minHeight: 120,
    overflow: 'hidden',
  },
  canvas: {
    flex: 1,
  },
  actions: {
    gap: 10,
    flexShrink: 0,
  },
  actionsLandscape: {
    flexDirection: 'row',
  },
  actionButton: {
    flex: 1,
    paddingHorizontal: 8,
  },
  empty: {
    fontSize: 16,
    fontWeight: '700',
    textAlign: 'center',
  },
});
