export type AccountStatus = 'approved' | 'review' | 'suspended';
export type PaymentTerms = 'Prepaid' | 'Net-60';
export type DealerTier = 'Trade Standard' | 'Trade Preferred' | 'Commercial Partner';
export type GstSlab = 'auto' | '5' | '9' | '18';

export type OrderStatus =
  | 'submitted'
  | 'in_production'
  | 'quality_check'
  | 'dispatched'
  | 'delivered'
  | 'cancelled';

export type UnitSystem = 'in' | 'cm';
export type MountType = 'Inside Mount' | 'Outside Mount';
export type ControlSide = 'Left' | 'Right' | 'Motorized';
export type MechanismSide = 'Left' | 'Right';
export type DriveType = 'Manual' | 'Motorized';
export type RemoteType = 'none' | 'single' | 'dual' | 'multi';
export type MotorType = '3_wire' | '4_wire' | '5_wire' | '5_wire_wifi' | '3_wire_step';
export type WoodenSlatSize = '50mm';
export type BracketClampType = 'Ceiling Clamp' | 'Wall Clamp';
export type SplitParts = 1 | 2 | 3 | 4;

export interface DealerPhoneMember {
  phone: string;
  name: string;
  role: 'primary' | 'team';
  addedAt: string;
}

export interface DealerEmailMember {
  email: string;
  name: string;
  role: 'primary' | 'team';
  addedAt: string;
}

export interface SavedDeliveryAddress {
  id: string;
  label: string;
  address: string;
  addedAt: string;
}

export interface AdminPhoneEntry {
  phone: string;
  label: string;
  source: 'env' | 'panel';
  addedAt: string;
}

export interface AdminEmailEntry {
  email: string;
  label: string;
  source: 'bootstrap' | 'env' | 'panel';
  addedAt: string;
}

export interface TransportSettings {
  woodenGramsPerSqFt: number;
  romanGramsPerSqFt: number;
  rollerGramsPerSqFt: number;
  zebraGramsPerSqFt: number;
  ratePerKg: number;
  outOfGujaratRatePerKg?: number;
  minimumCharge: number;
}

export interface DealerAccount {
  uid: string;
  dealerCode: string;
  companyName: string;
  contactName: string;
  email: string;
  phone: string;
  authorizedPhones: DealerPhoneMember[];
  authorizedEmails?: DealerEmailMember[];
  tradeLicenseId: string;
  shippingAddress: string;
  savedAddresses?: SavedDeliveryAddress[];
  accountStatus: AccountStatus;
  paymentTerms: PaymentTerms;
  creditLimit: number;
  committedBalance: number;
  tier: DealerTier;
  discountPercent: number;
  gstSlab?: GstSlab;
  defaultCourierCharge?: number;
  allowedCatalogs?: string[];
  approvedAt?: string;
  approvedBy?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ShadeMaterial {
  code: string;
  name: string;
  collection: string;
  composition: string;
  opacityLabel: string;
  swatchHex: string;
  ratePerSqFt: number;
  shadeCodes: string[];
}

export interface ShadeProduct {
  id: string;
  category: ShadeCategory;
  name: string;
  seriesCode: string;
  shortDesc: string;
  leadTimeDays: string;
  imageUrl?: string;
  minWidthIn: number;
  maxWidthIn: number;
  minHeightIn: number;
  maxHeightIn: number;
  baseMoq: number;
  defaultWithPelmet: boolean;
  pelmetName: string;
  pelmetPricePerUnit: number;
  pelmetRatePerSqFt?: number;
  pelmetRatePerRunningFtWidth?: number;
  minChargeableSqFt?: number;
  motorPricePerUnit: number;
  noPelmetLabel: string;
  materials: ShadeMaterial[];
}

export type ShadeCategory =
  | 'Roller Ready (With Pelmet)'
  | 'Roller Ready (Without Pelmet)'
  | 'Zebra Blind'
  | 'Wooden Blind'
  | 'Roman Blind';

export type QuoteStatus = 'none' | 'pending_customer' | 'accepted' | 'rejected';
export type AttachmentStatus = 'none' | 'pending' | 'confirmed' | 'unclear';

export interface CustomProductFieldOption {
  label: string;
  extraPrice: number;
}

export type CustomProductFieldType = 'number' | 'select' | 'toggle' | 'text' | 'photo' | 'link';

export interface CustomProductField {
  id: string;
  label: string;
  type: CustomProductFieldType;
  required?: boolean;
  unitLabel?: string;
  pricePerUnit?: number;
  priceMode?: 'flat' | 'per_sqft' | 'per_running_ft';
  defaultValue?: string;
  options?: CustomProductFieldOption[];
}

export interface CustomProductDefinition {
  id: string;
  code: string;
  name: string;
  categoryLabel: string;
  description: string;
  pricingModel: 'per_sqft' | 'per_running_ft' | 'per_unit';
  basePrice: number;
  minChargeableSqFt: number;
  minWidthIn: number;
  maxWidthIn: number;
  minHeightIn: number;
  maxHeightIn: number;
  allowHeightZero: boolean;
  gstRate: 5 | 9 | 18;
  moq: number;
  active: boolean;
  fields: CustomProductField[];
  createdAt: string;
  updatedAt: string;
}

export interface OrderAttachmentRecord {
  orderId: string;
  dealerId: string;
  imageDataUrl: string;
  fileName: string;
  status: AttachmentStatus;
  adminNote?: string;
  updatedAt: string;
}

export interface ConfiguredLineItem {
  localId: string;
  roomTag: string;
  shadeType: ShadeCategory;
  productId: string;
  productName: string;
  materialName: string;
  materialCode: string;
  swatchHex: string;
  unitSystem: UnitSystem;
  width: number;
  height: number;
  widthInches: number;
  heightInches: number;
  areaSqFt: number;
  withPelmet: boolean;
  pelmetType: string;
  mountType: MountType;
  controlSide: ControlSide;
  mechanismSide?: MechanismSide;
  calculatedMoq: number;
  moqBreakdown: MoqBreakdown;
  quantity: number;
  rrpUnitPrice?: number;
  discountPercent?: number;
  unitWholesalePrice: number;
  lineTotal: number;
  blindGstRate?: number;
  blindGstAmount?: number;
  motorUnitPrice?: number;
  motorGstAmount?: number;
  gstAmount?: number;
  lineTotalWithGst?: number;
  unitWeightGrams?: number;
  lineWeightKg?: number;
  splitParts?: SplitParts;
  windowQuantity?: number;
  windowWidth?: number;
  windowWidthInches?: number;
  remoteType?: RemoteType;
  motorType?: MotorType;
  motorRrpPrice?: number;
  woodenSlatSize?: WoodenSlatSize;
  bracketType?: BracketClampType;
  customSpecsText?: string;
  customDesignLink?: string;
  customDesignPhotoDataUrl?: string;
  customDesignPhotoName?: string;
  customDesignPendingFileId?: string;
  customDesignFileSizeBytes?: number;
}

export interface OrderArtworkFileRecord {
  id: string;
  orderId: string;
  dealerId: string;
  fileName: string;
  ext: string;
  mime: string;
  originalSizeBytes: number;
  storedSizeBytes: number;
  isGzipped: boolean;
  isImage: boolean;
  compressedAt?: string;
  uploadedAt: string;
  downloadUrl: string;
}

export interface MoqBreakdown {
  baseCategoryMoq: number;
  dimensionAdjustment: number;
  dimensionRuleLabel: string;
  pelmetAdjustment: number;
  pelmetRuleLabel: string;
  finalMoq: number;
}

export interface OrderRecord {
  id: string;
  orderNumber: string;
  dealerId: string;
  dealerCode?: string;
  dealerCompany: string;
  dealerEmail: string;
  poNumber: string;
  projectRef: string;
  requestedDeliveryDate: string;
  paymentTerms: PaymentTerms;
  paymentDeferred: boolean;
  status: OrderStatus;
  itemCount: number;
  totalUnits: number;
  totalSqFt?: number;
  shadeSummary?: string;
  wholesaleTotal: number;
  gstSlab?: GstSlab;
  requestedAdditionalDiscountPercent?: number;
  requestedAdditionalDiscountNote?: string;
  additionalDiscountPercent?: number;
  additionalDiscountAmount?: number;
  quoteStatus?: QuoteStatus;
  quoteAdditionalDiscountPercent?: number;
  quoteMessage?: string;
  quoteSentAt?: string;
  quoteRespondedAt?: string;
  hasAttachmentPhoto?: boolean;
  attachmentStatus?: AttachmentStatus;
  attachmentAdminNote?: string;
  gst5Taxable?: number;
  gst5Amount?: number;
  gst9Taxable?: number;
  gst9Amount?: number;
  gst18Taxable?: number;
  gst18Amount?: number;
  gstTotal?: number;
  grandTotal?: number;
  summaryPreview: string;
  shippingAddress: string;
  notes: string;
  dispatchCarrier: string;
  trackingNumber: string;
  estimatedDispatchDate: string;
  crateCount: number;
  totalWeightKg?: number;
  chargeableWeightKg?: number;
  transportCharge?: number;
  manualCourierCharge?: number;
  revisionNumber?: number;
  revisedAt?: string;
  hasDispatchPhoto?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface OrderItemRecord {
  id: string;
  dealerId: string;
  roomTag: string;
  shadeType: string;
  productId?: string;
  productName: string;
  materialName: string;
  materialCode: string;
  swatchHex: string;
  unitSystem: UnitSystem;
  width: number;
  height: number;
  widthInches: number;
  heightInches: number;
  areaSqFt: number;
  withPelmet: boolean;
  pelmetType: string;
  mountType: MountType;
  controlSide: ControlSide;
  mechanismSide?: MechanismSide;
  calculatedMoq: number;
  quantity: number;
  rrpUnitPrice?: number;
  discountPercent?: number;
  unitWholesalePrice: number;
  lineTotal: number;
  blindGstRate?: number;
  blindGstAmount?: number;
  motorUnitPrice?: number;
  motorGstAmount?: number;
  gstAmount?: number;
  lineTotalWithGst?: number;
  unitWeightGrams?: number;
  lineWeightKg?: number;
  splitParts?: SplitParts;
  windowQuantity?: number;
  windowWidth?: number;
  windowWidthInches?: number;
  remoteType?: RemoteType;
  motorType?: MotorType;
  motorRrpPrice?: number;
  woodenSlatSize?: WoodenSlatSize;
  bracketType?: BracketClampType;
  customSpecsText?: string;
  customDesignLink?: string;
  createdAt: string;
}

export interface NotificationRecord {
  id: string;
  dealerId: string;
  orderId: string;
  orderNumber: string;
  status: OrderStatus;
  title: string;
  message: string;
  read: boolean;
  createdAt: string;
}

export interface DispatchPhotoRecord {
  orderId: string;
  dealerId: string;
  imageDataUrl: string;
  fileName: string;
  note?: string;
  updatedAt: string;
}

export type CustomerLeadSource = 'otp' | 'google' | 'firm_setup';
export type CustomerLeadStatus = 'new' | 'contacted' | 'registered';

export interface CustomerLead {
  id: string;
  uid?: string;
  email: string;
  phone: string;
  contactName: string;
  companyName: string;
  dealerCode: string;
  source: CustomerLeadSource;
  status: CustomerLeadStatus;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

