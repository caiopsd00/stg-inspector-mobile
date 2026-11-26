export type ItemSituation = 'A' | 'B' | 'C' | 'D';

export type InspectionImage = {
  id: string;
  uri: string;
  name: string;
  createdAt: string;
  height?: number;
  width?: number;
};

export type InspectionItem = {
  id: string;
  code: string;
  name: string;
  situation?: ItemSituation;
  observation: string;
  images: InspectionImage[];
  extraImageSlots?: string[];
  updatedAt?: string;
};

export type InspectionSection = {
  id: string;
  name: string;
  items: InspectionItem[];
};

export type Inspection = {
  formRevision?: 2;
  days?: import("@/contracts/domain").Day[];
  clientSnapshot?: { id?: string; name: string; identifier?: string | null } | null;
  vehicleSnapshot?: { plate?: string; model?: string; color?: string; rentalCompany?: string } | null;
  signature?: Partial<import("@/contracts/domain").Media> & { uri: string };
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  documentFields: Record<string, string>;
  documentImages: Record<string, InspectionImage[]>;
  sections: InspectionSection[];
  signatureUri?: string;
  signatureDataUrl?: string;
  technicianSignature?: Partial<import("@/contracts/domain").Media> & { uri: string } | null;
  clientSignature?: Partial<import("@/contracts/domain").Media> & { uri: string } | null;
  approvedByTechnicianId?: string | null;
  finalizedAt?: string;
  finalJsonUri?: string;
};

export type InspectionProgress = {
  completed: number;
  total: number;
  percent: number;
};

export type ItemNavigationTarget = {
  sectionId: string;
  itemId: string;
};
