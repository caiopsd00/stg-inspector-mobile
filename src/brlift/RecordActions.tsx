import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Keyboard, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import type { Kind } from '@/contracts/domain';
import { useInspectionStore } from '@/features/inspections/storage/useInspectionStore';
import { useAppTheme } from '@/shared/theme/theme';
import { alert } from '@/shared/components/app-dialog';
import { useOperations } from './state';
import { preparePdf, savePreparedPdf, sharePreparedPdf } from './api';
import { authorizedLocalRecord, saveLocalRecord } from './localRecordActions';
import { hasRecordConflict, isServerRecordRevision, loadConflictReview, saveAndSendRecord } from './recordSync';
import { assertCurrentSession, getSessionScope, sessionIsCurrent } from './session-scope';
import { inspectionIssues } from './inspectionValidation';
import { Icon, type IconName } from './home/controls';
import { permitMobileFeature } from './mobile-update-state';

type Action = 'save' | 'finish' | 'pdf';
type Props = {
  kind: Kind; id: string; disabled?: boolean;
  validate: () => boolean;
  finalize: () => void | Promise<void>;
};

export function RecordActions({ kind, id, disabled, validate, finalize }: Props) {
  const theme = useAppTheme();
  const [active, setActive] = useState<Action | 'review' | null>(null);
  const [notice, setNotice] = useState('');
  const [conflict, setConflict] = useState(false);
  const pending = useRef(false);
  const reportUpdated = useOperations((state) => kind === 'reports' ? state.reports.find((item) => item.id === id)?.updatedAt : undefined);
  const inspectionUpdated = useInspectionStore((state) => kind === 'inspections' ? state.inspections.find((item) => item.id === id)?.updatedAt : undefined);
  useEffect(() => {
    setNotice('');
    let cancelled = false;
    void hasRecordConflict({ kind, id }).then((value) => {
      if (!cancelled) setConflict(value);
    }, () => undefined);
    return () => { cancelled = true; };
  }, [kind, id, reportUpdated, inspectionUpdated]);
  const busy = !!active || disabled;

  async function reviewVersions() {
    if (pending.current || disabled) return;
    pending.current = true;
    setActive('review');
    Keyboard.dismiss();
    try {
      const { remote, scope } = await loadConflictReview({ kind, id });
      assertCurrentSession(scope);
      const local = authorizedLocalRecord(kind, id);
      const describe = (record: Pick<typeof local, 'number' | 'status' | 'updatedAt'>) => {
        const updated = new Date(record.updatedAt);
        const when = Number.isFinite(updated.getTime()) ? updated.toLocaleString('pt-BR') : '';
        return [record.number || 'O.S. sem número', record.status === 'finalized' ? 'Finalizado' : 'Rascunho', when].filter(Boolean).join(' · ');
      };
      alert('Duas versões do registro',
        `Neste aparelho\n${describe(local)}\n\nNo servidor\n${describe(remote)}\n\nNenhuma versão foi substituída. Sua edição continua guardada neste aparelho.`,
        [{ text: 'Voltar ao formulário', primary: true }]);
    } catch (error) {
      alert('Não foi possível consultar a versão online', error instanceof Error ? error.message : 'Tente novamente quando estiver conectado.');
    } finally {
      pending.current = false;
      setActive(null);
    }
  }

  async function run(action: Action) {
    if (pending.current || disabled) return;
    if (action !== 'save' && !permitMobileFeature(action === 'pdf' ? 'pdf' : 'finalize')) return;
    pending.current = true;
    setActive(action);
    setNotice('');
    Keyboard.dismiss();
    const session = getSessionScope();
    try {
      authorizedLocalRecord(kind, id);
      if (action !== 'save') {
        const blocked = await hasRecordConflict({ kind, id });
        assertCurrentSession(session);
        if (blocked) {
          setConflict(true);
          setNotice('Há uma versão mais recente no servidor.');
          return;
        }
        // The existing server version already has its own validation at the
        // document endpoint. Do not resubmit signed evidence just to print it.
        if (!(action === 'pdf' && isServerRecordRevision(authorizedLocalRecord(kind, id))) && !validate()) return;
      }
      if (action === 'finish') await finalize();
      assertCurrentSession(session);
      const snapshot = authorizedLocalRecord(kind, id);
      const getDelivery = async () => {
        if (action === 'pdf' && isServerRecordRevision(snapshot)) return { sent: true } as const;
        await saveLocalRecord(kind, id);
        assertCurrentSession(session);
        return saveAndSendRecord(snapshot, { saveIntent: action === 'finish' ? 'finalize' : snapshot.status === 'draft' ? 'draft' : 'save' });
      };
      const delivery = await getDelivery();
      const blocked = await hasRecordConflict({ kind, id }).catch(() => false);
      assertCurrentSession(session);
      setConflict(blocked);
      const state = useOperations.getState();
      const record = kind === 'reports' ? state.reports.find((item) => item.id === id) : state.inspectionMeta[id];
      if (delivery.sent && record?.accessRevoked) {
        alert('Salvo para a equipe', 'A equipe deste registro já pode acessá-lo.');
        router.replace('/');
        return;
      }
      if (action === 'pdf') {
        if (!delivery.sent) {
          alert('PDF ainda não disponível', delivery.reason || 'A versão está salva neste aparelho. Quando estiver conectado, toque em Gerar PDF novamente.');
          return;
        }
        const pdf = await preparePdf(authorizedLocalRecord(kind, id));
        assertCurrentSession(session);
        alert('PDF pronto', Platform.OS === 'ios'
          ? 'Escolha como usar o arquivo. Para baixar, selecione Salvar em Arquivos na próxima tela.'
          : 'Escolha o que fazer com o arquivo.', [
          { text: 'Baixar PDF', icon: 'download-outline', primary: true, onPress: () => {
            // On iOS the system sheet offers Save to Files and reports no save receipt.
            if (Platform.OS !== 'android') {
              void sharePreparedPdf(pdf, 'Salvar PDF').catch(() => alert('Não foi possível salvar o PDF', 'Tente novamente.'));
              return;
            }
            void savePreparedPdf(pdf).then((result) => {
              if (result === 'downloads') setNotice('PDF salvo em Downloads.');
              if (result === 'folder') setNotice('PDF salvo na pasta escolhida.');
            }).catch(() => alert('Não foi possível baixar o PDF', 'Tente novamente.'));
          } },
          { text: 'Compartilhar PDF', icon: 'share-social-outline', onPress: () => {
            void sharePreparedPdf(pdf).catch((error: Error) => alert('Não foi possível compartilhar o PDF', error.message));
          } },
          { text: 'Cancelar', style: 'cancel' },
        ]);
        return;
      }
      setNotice(delivery.sent
        ? action === 'finish' ? 'Registro finalizado.' : 'Versão salva.'
        : delivery.reason || (action === 'finish' ? 'Finalizado neste aparelho. O envio é automático.' : 'Salvo neste aparelho. O envio é automático.'));
    } catch (error) {
      if (sessionIsCurrent(session))
        alert(action === 'pdf' ? 'Não foi possível gerar o PDF' : 'Não foi possível concluir', error instanceof Error ? error.message : 'Tente novamente.');
    } finally {
      pending.current = false;
      setActive(null);
    }
  }

  const actions: { action: Action; label: string; icon: IconName; primary?: boolean }[] = [
    { action: 'save', label: 'Salvar versão', icon: 'save-outline' },
    { action: 'finish', label: kind === 'reports' ? 'Finalizar atendimento' : 'Finalizar inspeção', icon: 'checkmark-done-outline', primary: true },
    { action: 'pdf', label: 'Gerar PDF', icon: 'document-text-outline' },
  ];
  return <View style={[styles.footer, { backgroundColor: theme.surface, borderTopColor: theme.primary }]}>
    <View style={styles.inner}>
      {!!notice && !active && <Text accessibilityLiveRegion="polite" style={{ color: theme.textMuted, fontSize: 12, paddingBottom: 8 }}>{notice}</Text>}
      {conflict && <Pressable accessibilityRole="button" disabled={busy} onPress={() => void reviewVersions()}
        style={styles.review}>
        {active === 'review' ? <ActivityIndicator size="small" color={theme.brandText} /> : <Icon name="git-compare-outline" size={17} color={theme.brandText} />}
        <Text style={{ color: theme.brandText, fontSize: 13, fontWeight: '700' }}>Revisar versões</Text>
      </Pressable>}
      <View style={styles.buttons}>{actions.map(({ action, icon, label, primary }) => {
        const color = primary ? theme.primaryText : theme.text;
        return <Pressable key={action} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: !!busy, busy: active === action }} disabled={busy} onPress={() => void run(action)}
          style={({ pressed }) => [styles.button, { backgroundColor: primary ? theme.primary : theme.surfaceAlt, opacity: busy && active !== action ? 0.55 : pressed ? 0.75 : 1 }]}>
          {active === action ? <ActivityIndicator size="small" color={color} /> : <Icon name={icon} size={21} color={color} />}
          <Text style={{ color, fontSize: 11, fontWeight: '800', textAlign: 'center', lineHeight: 14 }}>{label}</Text>
        </Pressable>;
      })}</View>
    </View>
  </View>;
}

export function InspectionRecordActions({ id, onInvalid }: { id: string; onInvalid?: (section: string) => void }) {
  const current = () => useInspectionStore.getState().inspections.find((item) => item.id === id);
  return <RecordActions kind="inspections" id={id}
    validate={() => {
      const inspection = current();
      if (!inspection) return false;
      const first = inspectionIssues(inspection, useOperations.getState().inspectionMeta[id] || {})[0];
      if (!first) return true;
      if (onInvalid) onInvalid(first.section);
      else router.navigate({ pathname: '/inspections/[inspectionId]/sections', params: { inspectionId: id, validate: '1', reveal: first.section } });
      return false;
    }}
    finalize={() => {
      const inspection = current();
      if (!inspection || inspection.finalizedAt) return;
      const finalizedAt = new Date().toISOString();
      useInspectionStore.getState().replaceInspection({ ...inspection, finalizedAt, updatedAt: finalizedAt });
    }} />;
}

const styles = StyleSheet.create({
  footer: { borderTopWidth: 1, paddingHorizontal: 12, paddingVertical: 10 },
  inner: { width: '100%', maxWidth: 768, alignSelf: 'center' },
  review: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 8, minHeight: 44, paddingHorizontal: 8 },
  buttons: { flexDirection: 'row', gap: 12 },
  button: { flex: 1, minHeight: 64, borderRadius: 13, alignItems: 'center', justifyContent: 'center', paddingVertical: 9, paddingHorizontal: 4, gap: 5 },
});
