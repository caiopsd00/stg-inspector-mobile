import * as FileSystem from "expo-file-system/legacy";
import * as Sharing from "expo-sharing";
import JSZip from "jszip";

import { cleanInspectionTemplateXml } from "@/contracts/inspection-template-cleanup";
import type { Inspection } from "../domain/types";
import { useOperations } from "@/brlift/state";
import { saveDocxFileAsync } from "../storage/inspectionStorage";
import {
  appendImageRelationship,
  buildImageReplacements,
  createImageParagraph,
  dataUrlToBase64,
  getNextRelationshipId,
  removeImageBlock,
  removeTemplateImageParagraphs,
  replaceImageBlock,
} from "./docx/imageService";
import { buildTextValues, replaceTextPlaceholders } from "./docx/textValues";
import { stgLogoDataUrl } from "../domain/stgLogo";
import { brandHeaderXml, brandHeaderNamespaces } from "@/shared/brand/document-brand";
import { inspectionDocumentLines } from "./documentSchedule";
import { currentInspectionIdentity } from "@/brlift/current-identity";
import { signatureDateTime } from "@/contracts/domain";
import { documentFilename } from "@/brlift/document-filename";

const DOCUMENT_XML_PATH = "word/document.xml";
const DOCUMENT_RELS_PATH = "word/_rels/document.xml.rels";

function escapeXml(value: string) {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
function signatureParagraph(value: string, spacing = 0, bold = false, keepNext = false) {
  return `<w:p><w:pPr>${keepNext ? "<w:keepNext/>" : ""}<w:keepLines/><w:spacing w:before="${spacing}" w:after="120"/></w:pPr><w:r><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial"/><w:sz w:val="20"/>${bold ? "<w:b/>" : ""}</w:rPr><w:t>${escapeXml(value)}</w:t></w:r></w:p>`;
}
function signatureSectionXml(inspection: Inspection, images: Map<string, string[]>) {
  const operations = useOperations.getState();
  const meta = operations.inspectionMeta[inspection.id] || {};
  const technician = operations.catalog.find((item) => item.id === meta.technicianId);
  const client = operations.catalog.find((item) => item.id === meta.clientId);
  return [
    signatureParagraph("ASSINATURAS DA INSPEÇÃO", 0, true, true),
    signatureParagraph("Resultado da vistoria: " + (buildTextValues(inspection)["011"] || "Não informado"), 0, false, true),
    signatureParagraph("Inspeção realizada por: " + (technician?.name || inspection.documentFields["164"] || "Não informado"), 0, false, true),
    signatureParagraph("Inspeção aprovada por: " + (inspection.documentFields["165"] || "Não informado"), 0, false, true),
    signatureParagraph("Assinatura do técnico", 240, true, true),
    images.get("img_technician_signature")?.join("") || signatureParagraph("Assinatura pendente"),
    signatureParagraph(`Nome: ${inspection.technicianSignature?.signerName || technician?.name || inspection.documentFields["164"] || "Não informado"}`, 0, false, true),
    signatureParagraph(signatureDateTime(inspection.technicianSignature?.createdAt)),
    signatureParagraph("Assinatura do cliente", 620, true, true),
    images.get("img_customer_signature")?.join("") || signatureParagraph("Assinatura pendente"),
    signatureParagraph(`Nome: ${inspection.clientSignature?.signerName || client?.name || "Não informado"}`, 0, false, true),
    signatureParagraph(signatureDateTime(inspection.clientSignature?.createdAt)),
  ].join("");
}

async function loadTemplateZip(templateUri?: string) {
  if (!templateUri) throw new Error("Para obter o documento oficial, use Gerar PDF.");
  const base64 = await FileSystem.readAsStringAsync(templateUri, {
    encoding: FileSystem.EncodingType.Base64,
  });
  return JSZip.loadAsync(base64, { base64: true });
}

export async function createInspectionDocxAsync(inspection: Inspection, templateUri?: string) {
  const operations = useOperations.getState();
  inspection = currentInspectionIdentity(inspection, operations.inspectionMeta[inspection.id] || {}, operations.catalog);
  const zip = await loadTemplateZip(templateUri);
  const contentTypes = await zip.file("[Content_Types].xml")!.async("string");
  if (!/Extension="png"/i.test(contentTypes))
    zip.file("[Content_Types].xml", contentTypes.replace("</Types>", '<Default Extension="png" ContentType="image/png"/></Types>'));
  zip.file("word/media/brlift-brand.png", dataUrlToBase64(stgLogoDataUrl), { base64: true });
  for (const name of Object.keys(zip.files).filter((path) => /^word\/(header|footer)\d+\.xml$/.test(path))) {
    const header = name.includes("header");
    const tag = header ? "hdr" : "ftr";
    const content = header
      ? brandHeaderXml("INSPEÇÃO E VISTORIA DE EQUIPAMENTO")
      : '<w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:r><w:rPr><w:sz w:val="14"/></w:rPr><w:t>A - Em conformidade | B - Programar manutenção | C - Falha crítica | D - Não se aplica</w:t></w:r></w:p><w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:r><w:rPr><w:sz w:val="14"/></w:rPr><w:t xml:space="preserve">BR LIFT - Página </w:t></w:r><w:fldSimple w:instr="PAGE"/><w:r><w:t xml:space="preserve"> de </w:t></w:r><w:fldSimple w:instr="NUMPAGES"/></w:p>';
    zip.file(name, `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:${tag} ${brandHeaderNamespaces}>${content}</w:${tag}>`);
    if (header) {
      const filename = name.split("/").pop();
      zip.file(`word/_rels/${filename}.rels`, '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rIdBRLiftBrand" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/brlift-brand.png"/></Relationships>');
    }
  }
  const documentFile = zip.file(DOCUMENT_XML_PATH);
  const relationshipsFile = zip.file(DOCUMENT_RELS_PATH);
  if (!documentFile || !relationshipsFile) {
    throw new Error("Template DOCX inválido.");
  }

  let documentXml = cleanInspectionTemplateXml(
    await documentFile.async("string"),
  );
  // Append current identification/schedule at the existing checklist boundary.
  // Keep the native template, image renderer and original field layout intact.
  const checklist = documentXml.indexOf("{{o_015}}");
  const table = checklist < 0 ? -1 : documentXml.lastIndexOf("<w:tbl>", checklist);
  const schedule = inspectionDocumentLines(inspection).map((line) => {
    const heading = /^(CRONOGRAMA|RESUMO|Dia \d)/.test(line);
    const keepNext = heading || /^(Deslocamento|Trabalho \d|KM inicial|Cliente:)/.test(line);
    return signatureParagraph(line, heading ? 180 : 0, heading, keepNext);
  }).join("");
  if (table >= 0) documentXml = documentXml.slice(0, table) + schedule + documentXml.slice(table);
  documentXml = documentXml.replace("QUILOMETRAGEM*", "QUILOMETRAGEM");
  // The real logo needs a protected header area, just as in server documents.
  documentXml = documentXml.replace(/<w:pgMar\b[^>]*\/>/g, (margins) =>
    margins.replace(/w:top="\d+"/, 'w:top="1620"').replace(/w:bottom="\d+"/, 'w:bottom="1440"'),
  );
  documentXml = documentXml.replace(/<w:document\b[^>]*>/, (root) => {
    for (const [prefix, uri] of Object.entries({
      a: "http://schemas.openxmlformats.org/drawingml/2006/main",
      pic: "http://schemas.openxmlformats.org/drawingml/2006/picture",
      wp: "http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing",
    })) {
      if (!root.includes("xmlns:" + prefix + "=")) {
        root = root.slice(0, -1) + " xmlns:" + prefix + '="' + uri + '">';
      }
    }
    return root;
  });

  let relationshipsXml = await relationshipsFile.async("string");
  documentXml = replaceTextPlaceholders(
    documentXml,
    buildTextValues(inspection),
  );
  const replacements = await buildImageReplacements(inspection);
  let nextRelationshipId = getNextRelationshipId(relationshipsXml);
  const paragraphsByKey = new Map<string, string[]>();

  for (const replacement of replacements) {
    const fileName =
      "stg-" +
      replacement.key +
      "-" +
      Date.now() +
      "-" +
      nextRelationshipId +
      "." +
      replacement.extension;
    const relationshipId = "rId" + nextRelationshipId;
    zip.file(
      "word/media/" + fileName,
      dataUrlToBase64(replacement.dataUrl),
      { base64: true },
    );
    relationshipsXml = appendImageRelationship(
      relationshipsXml,
      relationshipId,
      "media/" + fileName,
    );
    paragraphsByKey.set(replacement.key, [
      ...(paragraphsByKey.get(replacement.key) || []),
      createImageParagraph(
        relationshipId,
        replacement.widthInches,
        replacement.heightInches,
      ).replace("<w:pPr>", "<w:pPr><w:keepNext/><w:keepLines/>"),
    ]);
    nextRelationshipId++;
  }

  for (const [key, paragraphs] of paragraphsByKey) {
    if (key === "img_customer_signature" || key === "img_technician_signature") continue;
    documentXml = replaceImageBlock(documentXml, key, paragraphs.join(""));
  }
  documentXml = replaceImageBlock(documentXml, "img_customer_signature", signatureSectionXml(inspection, paragraphsByKey));

  documentXml = documentXml.replace(/\{\{([^}]+)\}\}/g, "");
  documentXml = removeTemplateImageParagraphs(documentXml);
  documentXml = documentXml.replace(
    /\{#(img_[^}]+)\}[\s\S]*?\{%image\}[\s\S]*?\{\/\1\}/g,
    "",
  );
  documentXml = documentXml.replace(/\{#(img_[^}]+)\}/g, "");
  documentXml = documentXml.replace(/\{%image\}/g, "");
  documentXml = documentXml.replace(/\{\/(img_[^}]+)\}/g, "");

  const remainingImageKeys = [
    ...new Set(
      [...documentXml.matchAll(/\{#(img_[^}]+)\}/g)].map((match) => match[1]),
    ),
  ];
  for (const key of remainingImageKeys) {
    documentXml = removeImageBlock(documentXml, key);
  }

  zip.file(DOCUMENT_XML_PATH, documentXml);
  zip.file(DOCUMENT_RELS_PATH, relationshipsXml);
  const outputBase64 = await zip.generateAsync({
    compression: "DEFLATE",
    type: "base64",
  });
  return saveDocxFileAsync(outputBase64, inspection.id, documentFilename(inspection.clientSnapshot?.name, inspection.documentFields["000"], "docx"));
}

export async function shareDocxAsync(uri: string) {
  if (!(await Sharing.isAvailableAsync())) {
    throw new Error("Compartilhamento de arquivos indisponível neste dispositivo.");
  }
  await Sharing.shareAsync(uri, {
    UTI: "org.openxmlformats.wordprocessingml.document",
    mimeType:
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    dialogTitle: "Exportar DOCX da inspeção",
  });
}
