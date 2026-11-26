import { Image as ReactNativeImage } from "react-native";

import type { Inspection, InspectionImage } from "../../domain/types";
import { readFileAsBase64DataUrlAsync } from "../../storage/inspectionStorage";

const EMU_PER_INCH = 914400;

export type ImageReplacement = {
  dataUrl: string;
  extension: "jpg" | "png";
  heightInches: number;
  key: string;
  widthInches: number;
};

type ImageBounds = {
  heightInches: number;
  widthInches: number;
};

type PixelSize = {
  height: number;
  width: number;
};

export function dataUrlToBase64(dataUrl: string) {
  return dataUrl.includes(",") ? dataUrl.split(",")[1] : dataUrl;
}

function getImageExtension(dataUrl: string): "jpg" | "png" {
  return dataUrl.includes("image/jpeg") || dataUrl.includes("image/jpg")
    ? "jpg"
    : "png";
}

function fitImageWithinBounds(size: PixelSize | undefined, bounds: ImageBounds) {
  if (!size?.width || !size.height) return bounds;

  const ratio = size.width / size.height;
  let widthInches = bounds.widthInches;
  let heightInches = widthInches / ratio;
  if (heightInches > bounds.heightInches) {
    heightInches = bounds.heightInches;
    widthInches = heightInches * ratio;
  }
  return { heightInches, widthInches };
}

function getImagePixelSizeAsync(image: InspectionImage) {
  if (image.width && image.height) {
    return Promise.resolve({ height: image.height, width: image.width });
  }
  return new Promise<PixelSize | undefined>((resolve) => {
    ReactNativeImage.getSize(
      image.uri,
      (width, height) => resolve({ height, width }),
      () => resolve(undefined),
    );
  });
}

async function imageToReplacement(
  key: string,
  image: InspectionImage | undefined,
  bounds: ImageBounds,
) {
  if (!image) return undefined;
  const dataUrl = await readFileAsBase64DataUrlAsync(image.uri);
  const dimensions = fitImageWithinBounds(
    await getImagePixelSizeAsync(image),
    bounds,
  );
  return {
    dataUrl,
    extension: getImageExtension(dataUrl),
    heightInches: dimensions.heightInches,
    key,
    widthInches: dimensions.widthInches,
  } satisfies ImageReplacement;
}

export async function buildImageReplacements(inspection: Inspection) {
  const replacements: ImageReplacement[] = [];
  const addImageReplacements = async (
    key: string,
    images: InspectionImage[] | undefined,
    bounds: ImageBounds,
  ) => {
    for (const image of images || []) {
      const replacement = await imageToReplacement(key, image, bounds);
      if (replacement) replacements.push(replacement);
    }
  };

  await addImageReplacements("img_013", inspection.documentImages["013"], {
    widthInches: 5.8,
    heightInches: 3.2,
  });
  await addImageReplacements("img_014", inspection.documentImages["014"], {
    widthInches: 5.8,
    heightInches: 3.2,
  });

  for (const section of inspection.sections) {
    for (const item of section.items) {
      const slots = [
        `img_${item.code}`,
        ...(item.extraImageSlots || []).map((slot) => `img_${slot}`),
      ];
      for (const [index, image] of item.images.entries()) {
        const slotIndex = Math.min(index, slots.length - 1);
        const replacement = await imageToReplacement(
          slots[slotIndex],
          image,
          {
            widthInches: slotIndex === 0 ? 2.4 : 5.2,
            heightInches: slotIndex === 0 ? 1.6 : 3.2,
          },
        );
        if (replacement) replacements.push(replacement);
      }
    }
  }

  if (inspection.technicianSignature?.uri) {
    const dataUrl = await readFileAsBase64DataUrlAsync(inspection.technicianSignature.uri);
    replacements.push({ dataUrl, extension: getImageExtension(dataUrl), heightInches: 1.2, key: "img_technician_signature", widthInches: 3.6 });
  }
  if (inspection.clientSignature?.uri || inspection.signatureUri || inspection.signatureDataUrl) {
    const signatureDataUrl = inspection.clientSignature?.uri
      ? await readFileAsBase64DataUrlAsync(inspection.clientSignature.uri)
      : inspection.signatureDataUrl || await readFileAsBase64DataUrlAsync(inspection.signatureUri!);
    replacements.push({
      dataUrl: signatureDataUrl,
      extension: getImageExtension(signatureDataUrl),
      heightInches: 1.2,
      key: "img_customer_signature",
      widthInches: 3.6,
    });
  }
  return replacements;
}

export function getNextRelationshipId(relsXml: string) {
  const ids = [...relsXml.matchAll(/Id="rId(\d+)"/g)].map((match) =>
    Number(match[1]),
  );
  return Math.max(0, ...ids) + 1;
}

export function appendImageRelationship(
  relsXml: string,
  relationshipId: string,
  target: string,
) {
  const relationship = `<Relationship Id="${relationshipId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="${target}"/>`;
  return relsXml.replace("</Relationships>", `${relationship}</Relationships>`);
}

export function createImageParagraph(
  relationshipId: string,
  widthInches: number,
  heightInches: number,
) {
  const cx = Math.round(widthInches * EMU_PER_INCH);
  const cy = Math.round(heightInches * EMU_PER_INCH);
  const docPrId = Math.floor(Date.now() % 100000) + Math.floor(Math.random() * 1000);
  return `<w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:effectExtent l="0" t="0" r="0" b="0"/><wp:docPr id="${docPrId}" name="Imagem STG"/><wp:cNvGraphicFramePr><a:graphicFrameLocks noChangeAspect="1"/></wp:cNvGraphicFramePr><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="0" name="Imagem STG"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${relationshipId}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`;
}

function paragraphWithText(textPattern: string) {
  return `<w:p\\b(?:(?!<\\/w:p>)[\\s\\S])*?<w:t[^>]*>\\s*${textPattern}\\s*<\\/w:t>(?:(?!<\\/w:p>)[\\s\\S])*?<\\/w:p>`;
}

export function removeImageBlock(xml: string, key: string) {
  const escapedKey = key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = new RegExp(
    `${paragraphWithText(`\\{#${escapedKey}\\}`)}\\s*${paragraphWithText("\\{%image\\}")}\\s*${paragraphWithText(`\\{\\/${escapedKey}\\}`)}`,
    "g",
  );
  return xml.replace(pattern, "<w:p><w:r/></w:p>");
}

export function removeTemplateImageParagraphs(xml: string) {
  const tokenParagraph =
    "<w:p\\b(?:(?!<\\/w:p>)[\\s\\S])*?<w:t[^>]*>\\s*(?:\\{#img_[^}]+\\}|\\{%image\\}|\\{\\/img_[^}]+\\})\\s*<\\/w:t>(?:(?!<\\/w:p>)[\\s\\S])*?<\\/w:p>";
  return xml.replace(new RegExp(tokenParagraph, "g"), "<w:p><w:r/></w:p>");
}

export function replaceImageBlock(xml: string, key: string, paragraphXml: string) {
  const escapedKey = key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = new RegExp(
    `${paragraphWithText(`\\{#${escapedKey}\\}`)}\\s*${paragraphWithText("\\{%image\\}")}\\s*${paragraphWithText(`\\{\\/${escapedKey}\\}`)}`,
    "g",
  );
  return xml.replace(pattern, paragraphXml);
}
