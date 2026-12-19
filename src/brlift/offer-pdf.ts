import { Platform } from 'react-native';
import { alert } from '@/shared/components/app-dialog';
import { savePreparedPdf, sharePreparedPdf, type PreparedPdf } from './api';

export function offerPdf(pdf: PreparedPdf, setNotice: (notice: string) => void) {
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
}
