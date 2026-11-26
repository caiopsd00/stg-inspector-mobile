import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { inspectionDocumentLines } from './documentSchedule';

import { stgLogoDataUrl } from '../domain/stgLogo';
import { documentFields, documentImageSlots } from '../domain/templateDefinitions';
import { Inspection, InspectionImage, InspectionItem } from '../domain/types';
import { getInspectionProgress, getSectionProgress } from './progressService';
import { readFileAsBase64DataUrlAsync, savePdfFileAsync } from '../storage/inspectionStorage';

function escapeHtml(value: string) {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(value));
}

async function imageToHtml(image: InspectionImage) {
  try {
    const dataUrl = await readFileAsBase64DataUrlAsync(image.uri);
    return `<img src="${dataUrl}" alt="${escapeHtml(image.name)}" />`;
  } catch {
    return `<span class="muted">Imagem indisponível: ${escapeHtml(image.name)}</span>`;
  }
}

async function itemToHtml(item: InspectionItem) {
  const images = await Promise.all(item.images.map(imageToHtml));
  const observation = item.observation.trim();

  return `
    <tr>
      <td class="code">${escapeHtml(item.code)}</td>
      <td>
        <strong>${escapeHtml(item.name)}</strong>
        ${observation ? `<p>${escapeHtml(observation)}</p>` : ''}
        ${images.length ? `<div class="images">${images.join('')}</div>` : ''}
      </td>
      <td class="situation">${item.situation || '-'}</td>
    </tr>
  `;
}

function getField(inspection: Inspection, key: string) {
  return inspection.documentFields[key]?.trim() || '';
}

function getAllItems(inspection: Inspection) {
  return inspection.sections.flatMap((section) =>
    section.items.map((item) => ({
      sectionName: section.name,
      item,
    })),
  );
}

function getComputedInspectionResult(inspection: Inspection) {
  const items = getAllItems(inspection);

  if (items.some(({ item }) => item.situation === 'C')) {
    return 'Não aprovado';
  }

  if (items.some(({ item }) => item.situation === 'B')) {
    return 'Aprovado com recomendações';
  }

  return 'Aprovado';
}

function getDisplayField(inspection: Inspection, key: string) {
  const value = getField(inspection, key);

  if (key === '011' && (!value || value === 'Em andamento')) {
    return getComputedInspectionResult(inspection);
  }

  return value || '-';
}

function nonConformityList(items: { sectionName: string; item: InspectionItem }[]) {
  if (!items.length) {
    return '<p class="muted">Nenhum item registrado.</p>';
  }

  return `
    <ul>
      ${items
        .map(
          ({ sectionName, item }) =>
            `<li><strong>${escapeHtml(item.code)} - ${escapeHtml(item.name)}</strong><br /><span>${escapeHtml(sectionName)}</span>${item.observation ? `<br />${escapeHtml(item.observation)}` : ''}</li>`,
        )
        .join('')}
    </ul>
  `;
}

async function buildInspectionHtmlAsync(inspection: Inspection) {
  const progress = getInspectionProgress(inspection);
  const allItems = getAllItems(inspection);
  const criticalItems = allItems.filter(({ item }) => item.situation === 'C');
  const maintenanceItems = allItems.filter(({ item }) => item.situation === 'B');
  const sections = await Promise.all(
    inspection.sections.map(async (section) => {
      const sectionProgress = getSectionProgress(section);
      const rows = await Promise.all(section.items.map(itemToHtml));

      return `
        <section>
          <h2>${escapeHtml(section.name)}</h2>
          <p class="muted">${sectionProgress.completed}/${sectionProgress.total} itens preenchidos (${sectionProgress.percent}%)</p>
          <table>
            <thead>
              <tr>
                <th>Código</th>
                <th>Item</th>
                <th>Situação</th>
              </tr>
            </thead>
            <tbody>${rows.join('')}</tbody>
          </table>
        </section>
      `;
    }),
  );
  const fieldRows = documentFields
    .filter((field) => field.key !== '000' && field.key !== '001')
    .map(
      (field) => `
        <tr>
          <th>${escapeHtml(field.label)}</th>
          <td>${escapeHtml(getDisplayField(inspection, field.key))}</td>
        </tr>
      `,
    )
    .join('');
  const documentImages = await Promise.all(
    documentImageSlots.map(async (slot) => {
      const images = await Promise.all((inspection.documentImages[slot.key] || []).map(imageToHtml));

      return `
        <section class="image-section">
          <h2>${escapeHtml(slot.label.toUpperCase())}</h2>
          ${images.length ? `<div class="images large">${images.join('')}</div>` : '<div class="image-placeholder">Imagem não informada</div>'}
        </section>
      `;
    }),
  );
  const equipmentName = getDisplayField(inspection, '002');
  const fleet = getDisplayField(inspection, '008');
  const serial = getDisplayField(inspection, '003');
  const suitability = criticalItems.length ? 'não está apto' : 'está apto';
  const recommendation = criticalItems.length
    ? 'As falhas críticas listadas devem ser corrigidas antes da liberação operacional.'
    : maintenanceItems.length
      ? 'Os itens classificados como B devem entrar na programação de manutenção e reparo.'
      : 'Não foram identificadas não conformidades impeditivas no momento da inspeção.';
  const opinion = `O equipamento ${equipmentName} / ${fleet}, com número de série ${serial}, ${suitability} para atividades de içamento e movimentação de cargas. ${recommendation}`;

  const signatureDataUrl =
    inspection.signatureDataUrl ||
    (inspection.signatureUri
      ? await readFileAsBase64DataUrlAsync(inspection.signatureUri)
      : undefined);
  const signature = signatureDataUrl
    ? `<img class="signature" src="${signatureDataUrl}" alt="Assinatura" />`
    : '<p class="muted">Assinatura não registrada.</p>';

  return `
    <!doctype html>
    <html lang="pt-BR">
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1.0" />
        <style>
          body {
            color: #1f2937;
            font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
            margin: 28px;
          }
          header {
            border-bottom: 3px solid #cae211;
            display: flex;
            gap: 18px;
            margin-bottom: 24px;
            padding-bottom: 16px;
          }
          .logo {
            height: 68px;
            object-fit: contain;
            width: 86px;
          }
          .header-copy {
            flex: 1;
          }
          h1 {
            color: #111827;
            font-size: 28px;
            margin: 0 0 8px;
            text-transform: uppercase;
          }
          h2 {
            color: #111827;
            font-size: 18px;
            margin: 28px 0 4px;
            text-transform: uppercase;
          }
          table {
            border-collapse: collapse;
            margin-top: 12px;
            width: 100%;
          }
          th,
          td {
            border: 1px solid #9ca3af;
            font-size: 11px;
            padding: 8px;
            text-align: left;
            vertical-align: top;
          }
          th {
            background: #e5e7eb;
            color: #111827;
            font-weight: 800;
          }
          p {
            margin: 4px 0 0;
          }
          .code,
          .situation {
            font-weight: 700;
            text-align: center;
            width: 72px;
          }
          .muted {
            color: #6b7280;
            font-size: 12px;
          }
          .meta {
            max-width: 620px;
          }
          .image-section {
            page-break-inside: avoid;
          }
          .image-placeholder {
            align-items: center;
            border: 1px dashed #9ca3af;
            color: #6b7280;
            display: flex;
            font-size: 12px;
            height: 130px;
            justify-content: center;
            margin-top: 12px;
          }
          .images {
            display: flex;
            flex-wrap: wrap;
            gap: 8px;
            margin-top: 8px;
          }
          .images img {
            border: 1px solid #d1d5db;
            height: 90px;
            object-fit: cover;
            width: 120px;
          }
          .images.large img {
            height: 180px;
            width: 260px;
          }
          .summary-grid {
            display: grid;
            grid-template-columns: 1fr 1fr;
            gap: 16px;
          }
          .summary-box {
            border: 1px solid #9ca3af;
            padding: 12px;
          }
          li {
            font-size: 11px;
            margin-bottom: 8px;
          }
          .signature {
            border: 1px solid #d1d5db;
            height: 120px;
            object-fit: contain;
            width: 320px;
          }
        </style>
      </head>
      <body>
        <header>
          <img class="logo" src="${stgLogoDataUrl}" alt="BR LIFT" />
          <div class="header-copy">
            <h1>INSPEÇÃO NÚMERO – ${escapeHtml(getDisplayField(inspection, '000'))}</h1>
            <p><strong>GUINDASTE – ${escapeHtml(getDisplayField(inspection, '001'))}</strong></p>
            <p>Documento gerado em ${formatDate(new Date().toISOString())}</p>
            <p>Progresso: ${progress.completed}/${progress.total} (${progress.percent}%)</p>
            ${inspection.finalizedAt ? `<p>Finalizada em: ${formatDate(inspection.finalizedAt)}</p>` : ''}
          </div>
        </header>

        <section>
          <h2>Dados do equipamento</h2>
          <table class="meta">
            <tbody>${fieldRows}</tbody>
          </table>
        </section>

        ${documentImages.join('')}
        <section>${inspectionDocumentLines(inspection).map((line) => '<p>' + escapeHtml(line) + '</p>').join('')}</section>
        ${sections.join('')}

        <section>
          <h2>Itens não conformes – C – Falha crítica para manutenção e reparo</h2>
          ${nonConformityList(criticalItems)}
        </section>

        <section>
          <h2>Itens não conformes – B – Programar manutenção e reparo</h2>
          ${nonConformityList(maintenanceItems)}
        </section>

        <section>
          <h2>Parecer</h2>
          <p>${escapeHtml(opinion)}</p>
        </section>

        <section>
          <h2>Assinatura</h2>
          ${signature}
        </section>
      </body>
    </html>
  `;
}

export async function createInspectionPdfAsync(inspection: Inspection) {
  const html = await buildInspectionHtmlAsync(inspection);
  const result = await Print.printToFileAsync({ html });
  return savePdfFileAsync(result.uri, inspection.id);
}

export async function sharePdfAsync(uri: string) {
  const canShare = await Sharing.isAvailableAsync();

  if (!canShare) {
    throw new Error('Compartilhamento de arquivos indisponível neste dispositivo.');
  }

  await Sharing.shareAsync(uri, {
    UTI: 'com.adobe.pdf',
    mimeType: 'application/pdf',
    dialogTitle: 'Baixar PDF da inspeção',
  });
}
