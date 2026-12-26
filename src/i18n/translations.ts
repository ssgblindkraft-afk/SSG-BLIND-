import type { ShadeCategory } from '../types';
import type { AppLanguage } from '../utils/formatters';

export interface TranslationPack {
  // Brand & Language Toggle
  brandName: string;
  langEnIn: string;
  langGu: string;
  // Auth Gate
  authSubtitle: string;
  authBadge: string;
  authTitle: string;
  authDesc: string;
  authUniqueCode: string;
  authPassword: string;
  authShowPwd: string;
  authHidePwd: string;
  authSigningIn: string;
  authSignIn: string;
  authInvalidCreds: string;
  authPlantOpsPrompt: string;
  authAdminVerifying: string;
  authAdminSignIn: string;
  authAdminError: string;
  // Navigation & Top Bar
  navQuickOrder: string;
  navCatalogue: string;
  navConfigurator: string;
  navOrders: string;
  navAccount: string;
  navIncomingOrders: string;
  navCustomerAccounts: string;
  navActiveDispatches: string;
  navAdminMobiles: string;
  draftPoBtn: (itemsCount: number, totalUnits: number) => string;
  signOut: string;
  plantOperationsAdmin: string;
  dealerPortal: string;
  adminPanel: string;
  codePrefix: string;
  submittedBannerPrefix: string;
  submittedBannerSuffix: string;
  dismiss: string;
  footerLeft: string;
  footerRight: string;
  // Catalog
  catHeaderEyebrow: string;
  catHeaderTitle: string;
  catSearchPlaceholder: string;
  catAllBlinds: string;
  catNoMatchTitle: string;
  catNoMatchDesc: string;
  catResetFilters: string;
  catMaterialsLabel: string;
  catFabricCountSummary: (seriesCount: number, designs: number, shades: number) => string;
  catWholesaleRate: string;
  catRrpBadge: string;
  catPerSqFt: string;
  catMinOrderQty: string;
  catFromUnit: (n: number) => string;
  catSignInToOrder: string;
  catConfigureBtn: string;
  catOpenBracketCaption: string;
  catAwaitingPriceList: string;
  catRatePending: string;
  // Categories & Products
  categoryNames: Record<ShadeCategory, string>;
  productCopy: Record<
    string,
    {
      name: string;
      shortDesc: string;
      leadTimeDays: string;
      pelmetName: string;
      noPelmetLabel: string;
    }
  >;
  // Configurator & Schematic
  cfgBackToCatalogue: string;
  cfgTitle: string;
  cfgReviewDraftPo: (count: number) => string;
  cfgSchematicTitle: string;
  cfgPelmetBoxSvg: string;
  cfgMoqTitle: string;
  cfgMinUnits: (n: number) => string;
  cfgBaseMoqLabel: (cat: string) => string;
  cfgDimensionStandard: string;
  cfgDimensionMicro: string;
  cfgPelmetWithRule: string;
  cfgPelmetWithoutRule: string;
  cfgCalculatedMoqLabel: string;
  cfgUnitsWord: (n: number) => string;
  cfgBillableArea: string;
  cfgSqFt: string;
  cfgMaterialRate: string;
  cfgPelmetSelectionRow: (withPelmet: boolean) => string;
  cfgUnitWholesalePrice: string;
  cfgRrpDisclaimer: string;
  cfgWoodenRrpDisclaimer: string;
  cfgZebraRrpDisclaimer: string;
  cfgRollerRrpDisclaimer: string;
  cfgRomanRrpDisclaimer: string;
  cfgShadeSystem: string;
  cfgRoomTag: string;
  cfgRoomTagPlaceholder: string;
  cfgDimensionsTitle: string;
  cfgInchesBtn: string;
  cfgCmBtn: string;
  cfgWidthLabel: (unit: string) => string;
  cfgHeightLabel: (unit: string) => string;
  cfgRangeLabel: (min: number, max: number, unit: string) => string;
  cfgWidthError: (min: number, max: number, unit: string) => string;
  cfgHeightError: (min: number, max: number, unit: string) => string;
  cfgMaterialSelectionTitle: string;
  cfgAllSeries: (count: number) => string;
  cfgFabricSearchPlaceholder: string;
  cfgShadeCodesTitle: (designName: string, count: number) => string;
  cfgSelectedShadeLabel: string;
  cfgNoPriceListTitle: string;
  cfgNoPriceListDesc: string;
  cfgHeadrailFinishTitle: string;
  cfgHeadrailFinishDesc: string;
  cfgWithPelmet: string;
  cfgWithoutPelmet: string;
  cfgAvailableFromOne: string;
  cfgMountType: string;
  cfgInsideMount: string;
  cfgOutsideMount: string;
  cfgControlDrive: string;
  cfgManualDrive: string;
  cfgMechanismSide: string;
  cfgSideLeft: string;
  cfgSideRight: string;
  cfgRightChain: string;
  cfgLeftChain: string;
  cfgMotorisedWithPrice: (price: string) => string;
  cfgMotorised: string;
  cfgWholesaleQty: string;
  cfgMoqBelowError: (qty: number, moq: number) => string;
  cfgSetToMoq: (moq: number) => string;
  cfgLineSubtotal: string;
  cfgAddedToDraft: string;
  cfgAddToDraftPo: string;
  // Draft PO Drawer
  poScheduleTitle: string;
  poEmptyTitle: string;
  poEmptyDesc: string;
  poReturnWorkspace: string;
  poConfiguredItems: (count: number) => string;
  poTotalUnitsLabel: (units: number) => string;
  poQtyMoq: (qty: number, moq: number) => string;
  poRemove: string;
  poDetailsTitle: string;
  poNumberLabel: string;
  poProjectRefLabel: string;
  poProjectRefPlaceholder: string;
  poDeliveryDateLabel: string;
  poAddressLabel: string;
  poNotesLabel: string;
  poNotesPlaceholder: string;
  poNotApprovedWarning: (status: string) => string;
  poSubmitRequiredError: string;
  poSubmitGenericError: string;
  poTotalLabel: (units: number) => string;
  poSubmitting: string;
  poSubmitBtn: string;
  // Orders & Account
  accUniqueCodeLabel: (code: string) => string;
  accTitle: string;
  accStatusLabel: string;
  accTierTermsLabel: string;
  accProfileTitle: string;
  accCompanyName: string;
  accPrimaryContact: string;
  accPhone: string;
  accGstLicence: string;
  accFreightAddress: string;
  accSavedBanner: string;
  accManagedByAdminNote: string;
  accSaving: string;
  accSaveProfile: string;
  ordHistoryTitle: string;
  ordRefresh: string;
  ordConfigureNew: string;
  ordNotificationsTitle: string;
  ordUnreadCount: (n: number) => string;
  ordMarkRead: string;
  ordEmptyTitle: string;
  ordEmptyDesc: string;
  ordBrowseCatalogue: string;
  ordColOrderPo: string;
  ordColSummary: string;
  ordColStatus: string;
  ordColDispatch: string;
  ordColUnits: string;
  ordColTotal: string;
  ordColSubmitted: string;
  ordColInspect: string;
  ordStdSchedule: string;
  ordFreightFallback: string;
  ordEstPrefix: string;
  ordAwaitingSched: string;
  ordDetailsBtn: string;
  ordPrintBtn: string;
  ordPrintStickersBtn: string;
  ordSpecSheetTitle: (po: string) => string;
  ordPendingDispatch: string;
  ordPlantNotes: string;
  ordLineItemsTitle: (count: number) => string;
  ordSqFtLabel: string;
  ordQtyUnitsMoq: (qty: number, moq: number) => string;
  ordPoTotalLabel: string;
  ordCancelUnscheduled: string;
  // Admin Panel
  admKpiSubmitted: string;
  admKpiManufacturing: string;
  admKpiDispatches: string;
  admKpiPipeline: string;
  admOrdersTitle: string;
  admOrdersDesc: string;
  admOrdersSearchPlaceholder: string;
  admAllOrders: string;
  admNoOrdersMatch: string;
  admNoOrdersDesc: string;
  admColDealerAccount: string;
  admColSpecSummary: string;
  admColDate: string;
  admColManage: string;
  admUpdateBtn: string;
  admAccountsTitle: string;
  admAccountsDesc: string;
  admCreateCustomerCode: string;
  admNoDealers: string;
  admColUniqueCode: string;
  admColCompanyContact: string;
  admColAccountStatus: string;
  admColActions: string;
  admManageTermsPwd: string;
  admDispatchesTitle: string;
  admDispatchesDesc: string;
  admNoDispatchesTitle: string;
  admNoDispatchesDesc: string;
  admCarrier: string;
  admTrackingNo: string;
  admUnassigned: string;
  admPending: string;
  admCratesUnits: string;
  admEditTracking: string;
  admMarkDispatched: string;
  admMarkDelivered: string;
  admFulfillmentTitle: string;
  admMfgLineItems: (count: number) => string;
  admStatusLabel: string;
  admEstDispatchDate: string;
  admFreightCarrier: string;
  admFreightCarrierPlaceholder: string;
  admTrackingLrLabel: string;
  admTrackingLrPlaceholder: string;
  admCrateCount: string;
  admInternalNotes: string;
  admNotifyClient: (company: string) => string;
  admSavedNotified: string;
  admSaveNotifyBtn: string;
  admSaving: string;
  admEditTermsTitle: string;
  admTradeTier: string;
  admResetPwdLabel: string;
  admResetPwdPlaceholder: string;
  admCancel: string;
  admSaveTermsBtn: string;
  admCreateTitle: string;
  admCreateDesc: string;
  admCreateCodeLabel: string;
  admCreatePwdLabel: string;
  admCreatePwdPlaceholder: string;
  admCreateContactPlaceholder: string;
  admCreateCompanyPlaceholder: string;
  admCreateAddressLabel: string;
  admCreateAddressPlaceholder: string;
  admCreating: string;
  admCreateSubmitBtn: string;
  admStatusNotifyTemplates: Record<
    'submitted' | 'in_production' | 'quality_check' | 'dispatched' | 'delivered' | 'cancelled',
    string
  >;
  // Quick Single-Line Multi-Blind Order Sheet
  qoEyebrow: string;
  qoTitle: string;
  qoSubtitle: string;
  qoDefaultUnit: string;
  qoApplyUnitAll: string;
  qoClearAll: string;
  qoColNo: string;
  qoColShade: string;
  qoColTypePelmet: string;
  qoColDimensions: string;
  qoColDriveQty: string;
  qoColSqFtPrice: string;
  qoShadePlaceholder: string;
  qoSearchingShade: string;
  qoNoShadeFound: string;
  qoSelectMatchHint: string;
  qoPelmetWith: string;
  qoPelmetWithout: string;
  qoPelmetNotRequired: (family: string) => string;
  qoWidthShort: string;
  qoHeightShort: string;
  qoManualShort: string;
  qoMotorShort: string;
  qoRoomOptionalPlaceholder: string;
  qoMin12Badge: string;
  qoSqFtUnit: string;
  qoPerBlindLabel: string;
  qoAddOneLine: string;
  qoAddFiveLines: string;
  qoAddTenLines: string;
  qoLinesLimitCount: (current: number, max: number) => string;
  qoReadyLinesSummary: (validCount: number, totalUnits: number, totalSqFt: string) => string;
  qoEstimatedTotal: string;
  qoSubmitToPoBtn: (validCount: number) => string;
  qoDuplicateRow: string;
  qoRemoveRow: string;
  qoBlindFamilies: Record<'Roller' | 'Zebra' | 'Wooden' | 'Roman', string>;
  // RRP Trade Discount Labels
  discountBadgeShort: (pct: number) => string;
  rrpStrikePrefix: string;
  netRateLabel: string;
  cfgNetWholesalePrice: string;
  cfgTradeDiscountRow: (pct: number) => string;
  cfgNetLineSubtotal: string;
  qoColSqFtNetPrice: string;
  qoEstimatedNetTotal: string;
  admColDiscount: string;
  admDiscountFieldLabel: string;
  admDiscountRuleHint: string;
  accRrpDiscountLabel: string;
  // Mobile + OTP + Firm Auth & Team & Admin Allowlist
  authMobileLabel: string;
  authMobilePlaceholder: string;
  authSendOtp: string;
  authSendingOtp: string;
  authEnterOtpLabel: string;
  authVerifyOtpBtn: string;
  authVerifyingOtp: string;
  authChangeMobile: string;
  authResendOtp: string;
  authPreviewOtpNote: (otp: string) => string;
  authFirmStepBadge: string;
  authFirmStepTitle: string;
  authFirmStepDesc: string;
  authFirmNameLabel: string;
  authFirmNamePlaceholder: string;
  authCompleteFirmLogin: string;
  authAdminMobileBtn: string;
  authAdminMobileTitle: string;
  authAdminMobileDesc: string;
  authBackToCustomer: string;
  authOneTimeLoginNote: string;
  teamSectionTitle: string;
  teamSectionDesc: string;
  teamPhonePlaceholder: string;
  teamNamePlaceholder: string;
  teamAddBtn: string;
  teamAdding: string;
  teamPrimaryBadge: string;
  teamMemberBadge: string;
  teamRemoveBtn: string;
  admMobilesTitle: string;
  admMobilesDesc: string;
  admMobilePhoneLabel: string;
  admMobileLabelField: string;
  admAddAllowedMobileBtn: string;
  admEnvProtectedBadge: string;
  admPanelAddedBadge: string;
  admNoAllowedMobiles: string;
  admInitialPhoneLabel: string;
  // Email OTP & Email Allowlist
  authChannelMobileTab: string;
  authChannelEmailTab: string;
  authEmailLabel: string;
  authEmailPlaceholder: string;
  authSendEmailOtp: string;
  authChangeEmail: string;
  authPreviewEmailOtpNote: (otp: string) => string;
  authEmailSentNotice: (email: string) => string;
  authFirmEmailStepDesc: string;
  authAdminLoginBtn: string;
  authAdminTitle: string;
  authAdminEmailDesc: string;
  teamEmailSectionTitle: string;
  teamEmailSectionDesc: string;
  teamEmailPlaceholder: string;
  teamAddEmailBtn: string;
  admEmailsTitle: string;
  admEmailsDesc: string;
  admEmailFieldLabel: string;
  admAddAllowedEmailBtn: string;
  admPrimaryOwnerBadge: string;
  admNoAllowedEmails: string;
  authTabSignIn: string;
  authTabRegister: string;
  authIdentifierLabel: string;
  authIdentifierPlaceholder: string;
  authIdentifierHint: string;
  authRegisterHint: string;
  authSendOtpToEmail: string;
  authMobileNeedsEmailNotice: (phone: string) => string;
  authEmailOtpSentMaskedNotice: (maskedEmail: string, phone?: string) => string;
  authChangeLoginInput: string;
  admInitialEmailLabel: string;
  // Blind Weights & Transport Rules
  wtEstWeightLabel: string;
  wtUnitKg: string;
  wtBilledKgShort: (kg: number) => string;
  wtGramsPerSqFtShort: (g: number) => string;
  wtEstTransportLabel: string;
  wtTransportPendingRateNote: string;
  admFreightRulesTitle: string;
  admFreightRulesDesc: string;
  admWtWoodenLabel: string;
  admWtRomanLabel: string;
  admWtRollerLabel: string;
  admWtZebraLabel: string;
  admTransportRatePerKgLabel: string;
  admTransportMinChargeLabel: string;
  admSaveFreightRulesBtn: string;
  admFreightSavedFlash: string;
  // GST Slab Labels
  gstTaxLabel: string;
  gstSlabBadge: (rate: number) => string;
  gstSplitMotorBadge: (blindRate: number) => string;
  gstTaxableSubtotalLabel: string;
  gstTotalAmountLabel: string;
  gstGrandTotalInclLabel: string;
  gstSlab5Summary: (taxable: string, gst: string) => string;
  gstSlab18Summary: (taxable: string, gst: string) => string;
  admGstRulesTitle: string;
  admGstRuleWooden: string;
  admGstRuleStandard: string;
  admGstRuleMotor: string;
  qoLeftShort: string;
  qoRightShort: string;
  qoPartsLabel: string;
  qoTotalPiecesShort: (pcs: number) => string;
  cfgPartsLabel: string;
  cfgPartOption: (parts: number) => string;
  cfgTotalPiecesBadge: (pcs: number) => string;
  cfgPerPartWidthNote: (partWidth: string, unit: string, parts: number) => string;
  cfgRemoteLabel: string;
  cfgRemoteNone: string;
  cfgRemoteSingle: string;
  cfgRemoteDual: string;
  cfgRemoteMulti: string;
  qoRemoteNone: string;
  qoRemoteSingle: string;
  qoRemoteDual: string;
  qoRemoteMulti: string;
  // Wide Blind Split Advisory
  cfgSplitAdvisory: (parts: number) => string;
  cfgSplitAdvisoryHint: string;
  qoSplitAdvisoryHint: (parts: number) => string;
  // GST Slab 9% and Selector
  gstSlab9Summary: (taxable: string, gst: string) => string;
  gstSlabSelectorLabel: string;
  gstSlabOptionAuto: string;
  gstSlabOption18: string;
  gstSlabOption9: string;
  gstSlabOption5: string;
  // Additional Discount Request & Approval
  poRequestDiscountTitle: string;
  poRequestDiscountHint: string;
  poRequestDiscountPctLabel: string;
  poRequestDiscountNoteLabel: string;
  poRequestDiscountNotePlaceholder: string;
  poEstimatedAfterDiscountNotice: (pct: number) => string;
  poRequestedDiscountBanner: (pct: number, note?: string) => string;
  poApprovedDiscountRow: (pct: number) => string;
  poTaxableAfterDiscountLabel: string;
  admOrderRequestedDiscountBadge: (pct: number, note?: string) => string;
  admOrderAdditionalDiscountLabel: string;
  admOrderDiscountPreview: (discountAmt: string, finalTotal: string) => string;
  admDeleteAccountBtn: string;
  admDeleteAccountConfirmBtn: string;
  admDeleteAccountWarning: string;
}

const enIN: TranslationPack = {
  brandName: 'SSG Window Blinds',
  langEnIn: 'EN (IN)',
  langGu: 'ગુજરાતી',
  authSubtitle:
    'SSG Window Blinds — Satisfies Your Taste. Premium Blinds including Roller Ready (With & Without Pelmet), Zebra Blinds, Wooden Blinds, and Roman Blinds.',
  authBadge: 'SSG Window Blinds · Partner Login',
  authTitle: 'Sign In',
  authDesc: 'Enter your unique customer code and password to access SSG Window Blinds ordering.',
  authUniqueCode: 'Unique Code',
  authPassword: 'Password',
  authShowPwd: 'Show password',
  authHidePwd: 'Hide password',
  authSigningIn: 'Signing In...',
  authSignIn: 'Sign In',
  authInvalidCreds: 'Invalid unique code or password.',
  authPlantOpsPrompt: 'SSG Admin?',
  authAdminVerifying: 'Verifying...',
  authAdminSignIn: 'Admin Sign In (Google)',
  authAdminError: 'Unable to sign in as Admin.',
  navQuickOrder: 'Quick Order Sheet',
  navCatalogue: 'Product Catalogue',
  navConfigurator: 'Configurator',
  navOrders: 'Order History',
  navAccount: 'Account Status',
  navIncomingOrders: 'Incoming Orders',
  navCustomerAccounts: 'Customer Accounts',
  navActiveDispatches: 'Active Dispatches',
  navAdminMobiles: 'Admin Access',
  draftPoBtn: (itemsCount, totalUnits) => `Draft PO (${itemsCount} · ${totalUnits}u)`,
  signOut: 'Sign Out',
  plantOperationsAdmin: 'SSG Operations Admin',
  dealerPortal: 'Partner Portal',
  adminPanel: 'Admin Panel',
  codePrefix: 'Code',
  submittedBannerPrefix: 'Purchase Order',
  submittedBannerSuffix: 'submitted successfully. Track order progress below.',
  dismiss: 'Dismiss',
  footerLeft: 'SSG Window Blinds — Satisfies Your Taste',
  footerRight: 'Premium Blinds · Custom Made Window Blinds',
  catHeaderEyebrow: 'SSG Window Blinds Catalogue · Premium Blinds',
  catHeaderTitle: 'Product Catalogue by Blind Type',
  catSearchPlaceholder: 'Search blind type, fabric, or code...',
  catAllBlinds: 'All Blinds',
  catNoMatchTitle: 'No matching blind systems found',
  catNoMatchDesc: 'Adjust your category filter or search query.',
  catResetFilters: 'Reset Catalogue Filters',
  catMaterialsLabel: 'Materials:',
  catFabricCountSummary: (seriesCount, designs, shades) =>
    `${seriesCount} Series · ${designs} Fabric Designs · ${shades} Shade Codes`,
  catWholesaleRate: 'Published RRP Range',
  catRrpBadge: 'RRP',
  catPerSqFt: '/ sq ft',
  catMinOrderQty: 'Minimum Order Qty',
  catFromUnit: (n) => `From ${n} ${n === 1 ? 'unit' : 'units'}`,
  catSignInToOrder: 'Sign In to Configure Order',
  catConfigureBtn: 'Select Fabric, Shade & Dimensions',
  catOpenBracketCaption: 'OPEN ROLLER BRACKET · WITHOUT PELMET',
  catAwaitingPriceList: 'Catalogue cleared — awaiting updated fabric & RRP price list',
  catRatePending: 'Awaiting price list',
  categoryNames: {
    'Roller Ready (With Pelmet)': 'Roller Ready (With Pelmet)',
    'Roller Ready (Without Pelmet)': 'Roller Ready (Without Pelmet)',
    'Zebra Blind': 'Zebra Blind',
    'Wooden Blind': 'Wooden Blind',
    'Roman Blind': 'Roman Blind',
  },
  productCopy: {
    'roller-ready-with-pelmet': {
      name: 'Roller Ready Blind — With Pelmet',
      shortDesc:
        'Roller Basic & Souvenir 1.0–4.0 series (56 designs) supplied complete with an anodised aluminium pelmet fascia box (+₹60/sq ft RRP).',
      leadTimeDays: '5–7 working days',
      pelmetName: '4" Anodised Aluminium Pelmet Fascia Box',
      noPelmetLabel: 'Exposed Roll & Steel Brackets',
    },
    'roller-ready-without-pelmet': {
      name: 'Roller Ready Blind — Without Pelmet',
      shortDesc:
        'Minimalist open-roll Roller Basic & Souvenir 1.0–4.0 blinds (56 designs · ₹100–₹260/sq ft RRP); with or without pelmet.',
      leadTimeDays: '4–6 working days',
      pelmetName: '4" Anodised Aluminium Pelmet Fascia Box',
      noPelmetLabel: 'Open Roll & Heavy-Duty Steel Brackets',
    },
    'zebra-blind': {
      name: 'Zebra Blind',
      shortDesc:
        'Zebra Ready (Xera), Jacquard Zebra & Third Wave series (59 designs · 288+ shade codes); available with or without pelmet.',
      leadTimeDays: '6–8 working days',
      pelmetName: 'Colour-Matched Aluminium Pelmet Cassette',
      noPelmetLabel: 'Open Dual-Roller Bracket Channel',
    },
    'wooden-blind': {
      name: 'Wooden Blind',
      shortDesc:
        '50mm Wooden Ready Blinds across Faux Wood, Embossed Wood, Hand Scrubbed & Painted Wood (SSG 8001–8035).',
      leadTimeDays: '8–11 working days',
      pelmetName: '50mm Timber Pelmet Valance (Motor Pelmet ₹650/running ft width)',
      noPelmetLabel: 'Exposed Steel Trapezoid Headrail',
    },
    'roman-blind': {
      name: 'Roman Blind',
      shortDesc:
        'Tailored flat-fold Roman blind across Souvenir Roller & Souvenir 2.0 Black Out series (24 designs · ₹280–₹310/sq ft RRP).',
      leadTimeDays: '9–12 working days',
      pelmetName: 'Fabric-Wrapped Hardwood Pelmet Box',
      noPelmetLabel: 'Direct Velcro Header Track',
    },
  },
  cfgBackToCatalogue: 'Back to Catalogue',
  cfgTitle: 'SSG Window Blinds Configurator',
  cfgReviewDraftPo: (count) => `Review Draft PO (${count} line ${count === 1 ? 'item' : 'items'})`,
  cfgSchematicTitle: 'Live Elevation Schematic',
  cfgPelmetBoxSvg: 'PELMET FASCIA BOX',
  cfgMoqTitle: 'Minimum Order Qty (MOQ)',
  cfgMinUnits: (n) => `Min ${n} ${n === 1 ? 'unit' : 'units'}`,
  cfgBaseMoqLabel: (cat) => `Base Category MOQ (${cat})`,
  cfgDimensionStandard: 'Standard Custom Span (≥4 sq ft)',
  cfgDimensionMicro: 'Micro-Cut Batch (<4 sq ft)',
  cfgPelmetWithRule: 'With Pelmet (single-unit custom fascia)',
  cfgPelmetWithoutRule: 'Without Pelmet (open bracket)',
  cfgCalculatedMoqLabel: 'Calculated Minimum Order Quantity',
  cfgUnitsWord: (n) => (n === 1 ? 'unit' : 'units'),
  cfgBillableArea: 'Chargeable Area',
  cfgSqFt: 'sq ft',
  cfgMaterialRate: 'Fabric RRP Rate',
  cfgPelmetSelectionRow: (withPelmet) =>
    `Pelmet Selection (${withPelmet ? 'With Pelmet' : 'Without Pelmet'})`,
  cfgUnitWholesalePrice: 'Unit RRP Estimate',
  cfgRrpDisclaimer:
    'Minimum chargeable size is 12 sq ft per blind. Rates and applicable trade discounts will calculate once the updated catalogue is uploaded.',
  cfgWoodenRrpDisclaimer:
    'Wooden Ready Blinds Price List w.e.f. 01.05.2026 (RRP). Min 12 sq ft/blind; Step-control motor ₹16,000/pc; Wooden motor pelmet ₹650/running ft width; Measurement & fitting ₹600/blind; Motorised fitting ₹1,000/pc; Packing, forwarding, remote & GST extra. Trade discounts to be applied later.',
  cfgZebraRrpDisclaimer:
    'Zebra Ready / Jacquard / Third Wave Price List w.e.f. 01.05.2026 (RRP). Min 12 sq ft/blind; Zebra motor (SSG35RL-6/28) ₹12,000/pc; Measurement & fitting ₹400/blind; Motorised fitting ₹1,000/pc; Packing, forwarding, remote & GST extra. Trade discounts to be applied later.',
  cfgRollerRrpDisclaimer:
    'Roller Basic & Souvenir 1.0–4.0 Price List w.e.f. 01.05.2026 (RRP). Min 12 sq ft/blind; Roller pelmet +₹60/sq ft; Bottom fabric pasting ₹10+/sq ft (soft compatible fabrics); Roller motor (SSG35RL-6/28) ₹12,000/pc; Measurement & fitting ₹400/blind; Motorised fitting ₹1,000/pc; Packing, remote & GST extra.',
  cfgRomanRrpDisclaimer:
    'Roman (Souvenir Roller & Souvenir 2.0 Black Out) Price List w.e.f. 01.05.2026 (RRP). Min 12 sq ft/blind; Motor ₹12,000/pc; Measurement & fitting ₹400/blind; Motorised fitting ₹1,000/pc; Packing, remote & GST extra. Trade discounts to be applied later.',
  cfgShadeSystem: 'Blind System',
  cfgRoomTag: 'Blind Location (Optional)',
  cfgRoomTagPlaceholder: 'e.g., Bedroom, Hall, Near Stairs (optional)',
  cfgDimensionsTitle: 'Custom Window Dimensions',
  cfgInchesBtn: 'Inches (in)',
  cfgCmBtn: 'Centimetres (cm)',
  cfgWidthLabel: (unit) => `Width (${unit}) *`,
  cfgHeightLabel: (unit) => `Height / Drop (${unit}) *`,
  cfgRangeLabel: (min, max, unit) => (min <= 0 ? `No min–${max} ${unit}` : `Range: ${min}–${max} ${unit}`),
  cfgWidthError: (min, max, unit) => `Width must be between ${min} and ${max} ${unit}`,
  cfgHeightError: (min, max, unit) =>
    min <= 0 ? `Height must be > 0 and up to ${max} ${unit}` : `Height must be between ${min} and ${max} ${unit}`,
  cfgMaterialSelectionTitle: 'Fabric Series, Design & Shade Code (RRP)',
  cfgAllSeries: (count) => `All Series (${count})`,
  cfgFabricSearchPlaceholder: 'Search series, design, or shade code...',
  cfgShadeCodesTitle: (designName, count) => `Select Shade Code — ${designName} (${count} codes)`,
  cfgSelectedShadeLabel: 'Selected Shade:',
  cfgNoPriceListTitle: 'No fabric catalogue uploaded for this blind category yet',
  cfgNoPriceListDesc:
    'Previous price lists and fabric sheets have been deleted. Upload your updated price list to populate series, shade numbers, and RRP rates here.',
  cfgHeadrailFinishTitle: 'Headrail Finish — Pelmet Selection *',
  cfgHeadrailFinishDesc:
    'Select whether this blind line item ships with a custom-milled pelmet housing or exposed hardware brackets.',
  cfgWithPelmet: 'With Pelmet',
  cfgWithoutPelmet: 'Without Pelmet',
  cfgAvailableFromOne: 'Available from 1 unit',
  cfgMountType: 'Mount Type',
  cfgInsideMount: 'Inside Mount',
  cfgOutsideMount: 'Outside Mount',
  cfgControlDrive: 'Control Drive',
  cfgManualDrive: 'Manual (Chain / Wand)',
  cfgMechanismSide: 'Mechanism / Wire Side',
  cfgSideLeft: 'Left Side',
  cfgSideRight: 'Right Side',
  cfgRightChain: 'Right Chain / Wand',
  cfgLeftChain: 'Left Chain / Wand',
  cfgMotorisedWithPrice: (price) => `Motorised (+${price}/unit)`,
  cfgMotorised: 'Motorised',
  cfgWholesaleQty: 'Order Qty *',
  cfgMoqBelowError: (qty, moq) =>
    `Quantity (${qty}) is below the minimum order quantity of ${moq} ${moq === 1 ? 'unit' : 'units'} for these dimensions and pelmet option.`,
  cfgSetToMoq: (moq) => `Set to ${moq}`,
  cfgLineSubtotal: 'Line Item RRP Subtotal',
  cfgAddedToDraft: 'Added to Draft PO',
  cfgAddToDraftPo: 'Add to Draft PO',
  poScheduleTitle: 'Purchase Order Schedule',
  poEmptyTitle: 'No configured blinds in your draft PO',
  poEmptyDesc:
    'Configure window dimensions, shade fabric, and pelmet selection from the catalogue to build an order.',
  poReturnWorkspace: 'Return to Workspace',
  poConfiguredItems: (count) => `Configured Line Items (${count})`,
  poTotalUnitsLabel: (units) => `${units} Total ${units === 1 ? 'Unit' : 'Units'}`,
  poQtyMoq: (qty, moq) => `Qty ${qty} (MOQ ${moq})`,
  poRemove: 'Remove',
  poDetailsTitle: 'Purchase Order Details',
  poNumberLabel: 'Dealer PO Number *',
  poProjectRefLabel: 'Project / Job Reference',
  poProjectRefPlaceholder: 'SG Highway Commercial Fitout',
  poDeliveryDateLabel: 'Requested Delivery Date',
  poAddressLabel: 'Delivery Godown / Warehouse Address *',
  poNotesLabel: 'Order & Packing Instructions',
  poNotesPlaceholder: 'Pack pelmet boxes separately; call godown 24h prior...',
  poNotApprovedWarning: (status) =>
    `Your account status is currently "${status}". Only approved accounts can submit new purchase orders.`,
  poSubmitRequiredError: 'Dealer PO number and delivery address are required.',
  poSubmitGenericError: 'Unable to submit purchase order.',
  poTotalLabel: (units) => `Order Net Total (${units} ${units === 1 ? 'unit' : 'units'})`,
  poSubmitting: 'Submitting PO...',
  poSubmitBtn: 'Submit Purchase Order',
  accUniqueCodeLabel: (code) => `Unique Dealer Code · ${code}`,
  accTitle: 'Account Status & Trade Credentials',
  accStatusLabel: 'Account Status',
  accTierTermsLabel: 'Trade Tier & RRP Discount',
  accProfileTitle: 'Company & Receiving Godown Profile',
  accCompanyName: 'Company Name',
  accPrimaryContact: 'Primary Trade Contact',
  accPhone: 'Mobile / Phone',
  accGstLicence: 'GSTIN / Trade Licence No.',
  accFreightAddress: 'Default Freight Receiving Address',
  accSavedBanner: 'Account details updated',
  accManagedByAdminNote:
    'Unique code and trade discount are managed by plant administration.',
  accSaving: 'Saving...',
  accSaveProfile: 'Save Profile',
  ordHistoryTitle: 'Order History & Dispatch Updates',
  ordRefresh: 'Refresh',
  ordConfigureNew: 'Configure New Order',
  ordNotificationsTitle: 'SSG Order & Dispatch Notifications',
  ordUnreadCount: (n) => `${n} unread`,
  ordMarkRead: 'Mark Read',
  ordEmptyTitle: 'No orders submitted yet',
  ordEmptyDesc:
    'Select a blind type from the catalogue, specify custom dimensions and pelmet preference, and submit a purchase order.',
  ordBrowseCatalogue: 'Browse Product Catalogue',
  ordColOrderPo: 'Order / PO',
  ordColSummary: 'Summary',
  ordColStatus: 'Status',
  ordColDispatch: 'Dispatch / LR Tracking',
  ordColUnits: 'Units',
  ordColTotal: 'Net Total',
  ordColSubmitted: 'Submitted',
  ordColInspect: 'Inspect',
  ordStdSchedule: 'Standard Delivery Schedule',
  ordFreightFallback: 'Transport',
  ordEstPrefix: 'Est.',
  ordAwaitingSched: 'Awaiting scheduling',
  ordDetailsBtn: 'Details',
  ordPrintBtn: 'Print',
  ordPrintStickersBtn: 'Size Sticker',
  ordSpecSheetTitle: (po) => `PO ${po} Specification Sheet`,
  ordPendingDispatch: 'Pending Dispatch',
  ordPlantNotes: 'Order Notes',
  ordLineItemsTitle: (count) => `Configured Blind Line Items (${count})`,
  ordSqFtLabel: 'sq ft',
  ordQtyUnitsMoq: (qty, moq) => `Qty: ${qty} units (MOQ ${moq})`,
  ordPoTotalLabel: 'Order Net Total',
  ordCancelUnscheduled: 'Cancel Unscheduled PO',
  admKpiSubmitted: 'Submitted / Pending',
  admKpiManufacturing: 'In Production',
  admKpiDispatches: 'Active Dispatches',
  admKpiPipeline: 'Active Order Pipeline',
  admOrdersTitle: 'Incoming Customer Purchase Orders',
  admOrdersDesc:
    'Review customer specifications, send additional discount quotes, advance production stages, and notify clients.',
  admOrdersSearchPlaceholder: 'Search order #, PO #, code...',
  admAllOrders: 'All Orders',
  admNoOrdersMatch: 'No orders match this filter',
  admNoOrdersDesc: 'Orders submitted from the Partner Portal appear here immediately.',
  admColDealerAccount: 'Customer Code & Account',
  admColSpecSummary: 'Specification Summary',
  admColDate: 'Date',
  admColManage: 'Manage',
  admUpdateBtn: 'Update',
  admAccountsTitle: 'Customer Accounts & Unique Codes',
  admAccountsDesc:
    'Issue unique customer codes (customers link their Firm Name & Mobile via OTP) and adjust trade discounts and GST slabs.',
  admCreateCustomerCode: 'Create Customer Code',
  admNoDealers: 'No registered customer accounts yet',
  admColUniqueCode: 'Unique Code',
  admColCompanyContact: 'Company & Contact',
  admColAccountStatus: 'Account Status',
  admColActions: 'Actions',
  admManageTermsPwd: 'Edit Account / Discount',
  admDispatchesTitle: 'Active Dispatches & Transport Tracking',
  admDispatchesDesc:
    'Track orders staged in quality check, active transit transport, and confirmed godown deliveries.',
  admNoDispatchesTitle: 'No orders in staging or transit',
  admNoDispatchesDesc:
    'Advance orders from Incoming Orders to Quality Check or Dispatched to track transport here.',
  admCarrier: 'Transport / Carrier',
  admTrackingNo: 'LR / Tracking #',
  admUnassigned: 'Unassigned',
  admPending: 'Pending',
  admCratesUnits: 'Crates / Units',
  admEditTracking: 'Edit Tracking',
  admMarkDispatched: 'Mark Dispatched & Notify',
  admMarkDelivered: 'Mark Delivered & Notify',
  admFulfillmentTitle: 'Order Fulfilment & Client Notification',
  admMfgLineItems: (count) => `Order Line Items (${count})`,
  admStatusLabel: 'Production / Dispatch Status',
  admEstDispatchDate: 'Estimated Dispatch Date',
  admFreightCarrier: 'Transport Carrier',
  admFreightCarrierPlaceholder: 'VRL / Gati Logistics',
  admTrackingLrLabel: 'LR / Tracking No.',
  admTrackingLrPlaceholder: 'VRL-9948210',
  admCrateCount: 'Crate / Bundle Count',
  admInternalNotes: 'Internal / Challan Notes',
  admNotifyClient: (company) => `Send Live Status Notification to ${company}`,
  admSavedNotified: 'Order status saved & client notified',
  admSaveNotifyBtn: 'Save Status & Notify Client',
  admSaving: 'Saving...',
  admEditTermsTitle: 'Manage Account & RRP Discount',
  admTradeTier: 'Trade Tier',
  admResetPwdLabel: 'Reset Login Password (Optional)',
  admResetPwdPlaceholder: 'Leave blank to keep existing password',
  admCancel: 'Cancel',
  admSaveTermsBtn: 'Save Account Changes',
  admCreateTitle: 'Create Customer Unique Code',
  admCreateDesc: 'Issue a unique code for a partner customer. They log in via Google or Email/Mobile OTP.',
  admCreateCodeLabel: 'Unique Code *',
  admCreatePwdLabel: 'Password *',
  admCreatePwdPlaceholder: 'Minimum 4 chars',
  admCreateCompanyPlaceholder: 'Optional (customer enters on 1st login)',
  admCreateContactPlaceholder: 'Rohan Patel',
  admCreateAddressLabel: 'Godown / Warehouse Shipping Address',
  admCreateAddressPlaceholder: 'Plot 42, GIDC Phase 2, Surat',
  admCreating: 'Creating...',
  admCreateSubmitBtn: 'Create Customer Account',
  admStatusNotifyTemplates: {
    submitted: 'Your purchase order has been logged for scheduling.',
    in_production: 'Fabric cutting and hardware preparation has started on your custom blinds.',
    quality_check: 'Blinds have completed assembly and entered tolerance & drop testing.',
    dispatched: 'Your consignment has departed via transport carrier.',
    delivered: 'Consignment confirmed delivered at your receiving address.',
    cancelled: 'This purchase order has been marked cancelled by administration.',
  },
  qoEyebrow: 'Fast Single-Line Multi-Blind Order Builder · Supports 200+ Mixed Blinds per PO',
  qoTitle: 'Quick Mixed-Blind Order Sheet',
  qoSubtitle:
    'Enter shade numbers (e.g. 2052, DM501, 8001, 1501BO) — blind category auto-detects. Pelmet options appear only for Roller blinds; enter width & height for instant sq ft and price.',
  qoDefaultUnit: 'Default Unit:',
  qoApplyUnitAll: 'Apply to all lines',
  qoClearAll: 'Reset Sheet',
  qoColNo: '#',
  qoColShade: 'Shade # (Auto-Detect)',
  qoColTypePelmet: 'Blind Type & Pelmet',
  qoColDimensions: 'Unit · Width × Height · Location',
  qoColDriveQty: 'Drive · Side · Qty',
  qoColSqFtPrice: 'Sq Ft & Price (RRP)',
  qoShadePlaceholder: 'Type shade # (e.g. 2052, 8001, DM501)',
  qoSearchingShade: 'Type shade # to detect blind type',
  qoNoShadeFound: 'No matching shade # in catalogue',
  qoSelectMatchHint: 'Multiple blind types match — tap to switch:',
  qoPelmetWith: 'With Pelmet (+₹60)',
  qoPelmetWithout: 'Without Pelmet',
  qoPelmetNotRequired: (family) => `${family} · Standard included`,
  qoWidthShort: 'W',
  qoHeightShort: 'H',
  qoManualShort: 'Manual',
  qoMotorShort: 'Motor',
  qoRoomOptionalPlaceholder: 'Location (e.g. Hall)',
  qoMin12Badge: 'Min 12 sf',
  qoSqFtUnit: 'sq ft',
  qoPerBlindLabel: '/ blind',
  qoAddOneLine: 'Add Another Blind',
  qoAddFiveLines: '+5 Lines',
  qoAddTenLines: '+10 Lines',
  qoLinesLimitCount: (current, max) => `${current} / ${max} lines`,
  qoReadyLinesSummary: (validCount, totalUnits, totalSqFt) =>
    `${validCount} ${validCount === 1 ? 'line' : 'lines'} ready · ${totalUnits} ${
      totalUnits === 1 ? 'unit' : 'units'
    } · ${totalSqFt} sq ft`,
  qoEstimatedTotal: 'Total Order RRP Estimate',
  qoSubmitToPoBtn: (validCount) =>
    validCount > 0 ? `Proceed to Submit PO (${validCount})` : 'Enter shade & size to continue',
  qoDuplicateRow: 'Duplicate line',
  qoRemoveRow: 'Remove line',
  qoBlindFamilies: {
    Roller: 'Roller',
    Zebra: 'Zebra',
    Wooden: 'Wooden',
    Roman: 'Roman',
  },
  discountBadgeShort: (pct) => `${pct}% RRP Discount`,
  rrpStrikePrefix: 'RRP',
  netRateLabel: 'Net Trade',
  cfgNetWholesalePrice: 'Net Partner Unit Price',
  cfgTradeDiscountRow: (pct) => `Trade Discount (${pct}% off RRP)`,
  cfgNetLineSubtotal: 'Net Line Subtotal',
  qoColSqFtNetPrice: 'Sq Ft & Net Price',
  qoEstimatedNetTotal: 'Net Order Total',
  admColDiscount: 'RRP Discount',
  admDiscountFieldLabel: 'Trade Discount on RRP (%)',
  admDiscountRuleHint: 'AMD1–700 defaults to 50% · AMD800–1000 defaults to 40% · Custom % (e.g. 45%) allowed',
  accRrpDiscountLabel: 'RRP Trade Discount',
  authMobileLabel: 'Mobile Number (+91)',
  authMobilePlaceholder: '10-digit mobile number',
  authSendOtp: 'Send OTP',
  authSendingOtp: 'Sending OTP...',
  authEnterOtpLabel: 'Enter 6-Digit OTP',
  authVerifyOtpBtn: 'Verify OTP',
  authVerifyingOtp: 'Verifying OTP...',
  authChangeMobile: 'Change Number',
  authResendOtp: 'Resend OTP',
  authPreviewOtpNote: (otp) => `Test OTP (SMS gateway not yet linked): ${otp}`,
  authFirmStepBadge: 'Step 2 · Link Firm Account',
  authFirmStepTitle: 'Enter Unique Code & Firm Name',
  authFirmStepDesc:
    'Enter your SSG Unique Code and Firm Name once. Both your Email and Mobile stay connected for future Email OTP logins.',
  authFirmNameLabel: 'Firm Name *',
  authFirmNamePlaceholder: 'e.g. Apex Decorators Pvt Ltd',
  authCompleteFirmLogin: 'Verify & Enter Firm Portal',
  authAdminMobileBtn: 'Admin Mobile OTP',
  authAdminMobileTitle: 'Admin Mobile Login',
  authAdminMobileDesc: 'Only pre-authorized Admin email addresses can receive an OTP and sign in.',
  authBackToCustomer: 'Back to Customer Login',
  authOneTimeLoginNote: 'Sign in with Email or linked Mobile — verification OTP is sent to your Email only.',
  teamSectionTitle: 'Team Mobile Numbers (Same Firm Access)',
  teamSectionDesc:
    'Add colleague or staff mobile numbers here. When they sign in with their mobile number, the OTP will be sent to your firm email.',
  teamPhonePlaceholder: '10-digit mobile number',
  teamNamePlaceholder: 'Name / Role (e.g. Site Manager)',
  teamAddBtn: 'Add Mobile Number',
  teamAdding: 'Adding...',
  teamPrimaryBadge: 'Primary',
  teamMemberBadge: 'Team',
  teamRemoveBtn: 'Remove',
  admMobilesTitle: 'Authorized Admin Email Addresses',
  admMobilesDesc:
    'Only the Admin email addresses below are permitted to sign in via Email OTP.',
  admMobilePhoneLabel: '10-Digit Mobile Number *',
  admMobileLabelField: 'Admin Name / Note',
  admAddAllowedMobileBtn: 'Authorize Admin Mobile',
  admEnvProtectedBadge: 'Secret Env',
  admPanelAddedBadge: 'Authorized',
  admNoAllowedMobiles: 'No Admin mobile numbers added yet. Add a number above to enable Admin OTP login.',
  admInitialPhoneLabel: 'Customer Mobile (Optional)',
  authChannelMobileTab: 'Mobile OTP',
  authChannelEmailTab: 'Email OTP',
  authEmailLabel: 'Email Address',
  authEmailPlaceholder: 'name@company.com',
  authSendEmailOtp: 'Send Email OTP',
  authChangeEmail: 'Change Email',
  authPreviewEmailOtpNote: (otp) => `Test Email OTP (Email API/SMTP not yet configured): ${otp}`,
  authEmailSentNotice: (email) => `A 6-digit verification code was sent to ${email}.`,
  authFirmEmailStepDesc:
    'Enter your SSG Unique Code and Firm Name once. Both your Email and Mobile stay connected to this firm automatically.',
  authAdminLoginBtn: 'Admin Email OTP Login',
  authAdminTitle: 'Admin Portal Login',
  authAdminEmailDesc: 'Only pre-authorized Admin email addresses can receive an Email OTP and sign in.',
  teamEmailSectionTitle: 'Team Email Addresses (Same Firm Access)',
  teamEmailSectionDesc:
    'Add colleague or staff email addresses here. Anyone added below can log in with Email OTP directly into this same Firm Name.',
  teamEmailPlaceholder: 'colleague@company.com',
  teamAddEmailBtn: 'Add Email Address',
  admEmailsTitle: 'Authorized Admin Email Addresses',
  admEmailsDesc:
    'Only the email addresses listed below are permitted to sign in to the Admin Panel via Email OTP. All other emails are blocked.',
  admEmailFieldLabel: 'Admin Email Address *',
  admAddAllowedEmailBtn: 'Authorize Admin Email',
  admPrimaryOwnerBadge: 'Primary Owner',
  admNoAllowedEmails: 'No additional Admin emails added yet.',
  authTabSignIn: 'Sign In',
  authTabRegister: 'Create / Link Account',
  authIdentifierLabel: 'Mobile Number (+91) or Email Address *',
  authIdentifierPlaceholder: '9876543210 or name@company.com',
  authIdentifierHint:
    'Returning customer? Enter your Mobile Number or Email — OTP is sent automatically to your linked Email.',
  authRegisterHint:
    'First-time login? Enter both Mobile Number and Email once. OTP goes to Email and connects both permanently.',
  authSendOtpToEmail: 'Send OTP to Email',
  authMobileNeedsEmailNotice: (phone) =>
    `Mobile +91 ${phone} is not linked to an account yet. Enter your Email Address below to receive OTP on Email and link both together.`,
  authEmailOtpSentMaskedNotice: (maskedEmail, phone) =>
    phone
      ? `6-digit OTP sent to registered email ${maskedEmail} (for +91 ${phone}).`
      : `6-digit OTP sent to ${maskedEmail}.`,
  authChangeLoginInput: 'Change',
  admInitialEmailLabel: 'Customer Email (Optional)',
  wtEstWeightLabel: 'Est. Consignment Weight',
  wtUnitKg: 'kg',
  wtBilledKgShort: (kg) => `${kg} kg billed`,
  wtGramsPerSqFtShort: (g) => `${g} g/sq ft`,
  wtEstTransportLabel: 'Est. Transport Charge',
  wtTransportPendingRateNote: 'Weight-based freight (rate set by Admin)',
  admFreightRulesTitle: 'Blind Weight & Transport Charge Rules',
  admFreightRulesDesc:
    'Weights per sq ft: Wooden 288g, Roman 230g, Roller 144g. Total weight always rounds up to the next whole kg (e.g. 1.25 kg → 2 kg) at ₹30/kg default.',
  admWtWoodenLabel: 'Wooden (g / sq ft)',
  admWtRomanLabel: 'Roman (g / sq ft)',
  admWtRollerLabel: 'Roller (g / sq ft)',
  admWtZebraLabel: 'Zebra (g / sq ft)',
  admTransportRatePerKgLabel: 'Transport Rate (₹ / kg)',
  admTransportMinChargeLabel: 'Min Transport Charge (₹)',
  admSaveFreightRulesBtn: 'Save Freight Rules',
  admFreightSavedFlash: 'Weight & transport rules saved',
  gstTaxLabel: 'GST',
  gstSlabBadge: (rate) => `${rate}% GST`,
  gstSplitMotorBadge: (blindRate) => `${blindRate}% Blind + 18% Motor GST`,
  gstTaxableSubtotalLabel: 'Taxable Subtotal (Ex-GST)',
  gstTotalAmountLabel: 'Total GST',
  gstGrandTotalInclLabel: 'Grand Total (Incl. GST)',
  gstSlab5Summary: (taxable, gst) => `5% GST (${taxable}): ${gst}`,
  gstSlab18Summary: (taxable, gst) => `18% GST (${taxable}): ${gst}`,
  admGstRulesTitle: 'Active GST Slab List',
  admGstRuleWooden: 'Wooden Blinds: Always 5% GST',
  admGstRuleStandard: 'Roller, Roman & Zebra Blinds: 5% up to ₹2,380 · 18% from ₹2,381 to ₹50,000',
  admGstRuleMotor: 'Motorized Components (Motor, Remote, Electronics): Always 18% GST',
  qoLeftShort: 'Left',
  qoRightShort: 'Right',
  qoPartsLabel: 'Parts',
  qoTotalPiecesShort: (pcs) => `${pcs} ${pcs === 1 ? 'Pc' : 'Pcs'}`,
  cfgPartsLabel: 'Blind Parts (Split)',
  cfgPartOption: (parts) => (parts === 1 ? '1 Part' : `${parts} Parts`),
  cfgTotalPiecesBadge: (pcs) => `${pcs} ${pcs === 1 ? 'Piece' : 'Pieces'}`,
  cfgPerPartWidthNote: (partWidth, unit, parts) => `${partWidth} ${unit} × ${parts} parts`,
  cfgRemoteLabel: 'Remote Control Option',
  cfgRemoteNone: 'No Remote',
  cfgRemoteSingle: 'Single Channel',
  cfgRemoteDual: 'Dual Channel',
  cfgRemoteMulti: 'Multi-Channel',
  qoRemoteNone: 'No Remote',
  qoRemoteSingle: 'Single Ch Remote',
  qoRemoteDual: 'Dual Ch Remote',
  qoRemoteMulti: 'Multi Ch Remote',
  cfgSplitAdvisory: (parts) =>
    `Extra-wide blind (>120"). Single piece cannot ship safely — recommend splitting into ${parts} parts:`,
  cfgSplitAdvisoryHint:
    'Single piece blind over 120" cannot be transported or fitted safely. Tap a split option to make 2, 3, or 4 equal pieces.',
  qoSplitAdvisoryHint: (parts) => `Wide span (>120"): suggest ${parts} parts for safe delivery`,
  gstSlab9Summary: (taxable, gst) => `9% GST (${taxable}): ${gst}`,
  gstSlabSelectorLabel: 'Customer GST Slab',
  gstSlabOptionAuto: 'Auto (5% / 18% Rules)',
  gstSlabOption18: '18% GST Billing (All Items)',
  gstSlabOption9: '9% Cash Work (All Items)',
  gstSlabOption5: '5% Fixed (Blinds at 5%)',
  poRequestDiscountTitle: 'Request Additional Discount (Optional)',
  poRequestDiscountHint:
    'Need a special project or repeat client rate? Request an additional discount % for SSG Admin review before production.',
  poRequestDiscountPctLabel: 'Requested Additional Discount (%)',
  poRequestDiscountNoteLabel: 'Reason / Note for Plant Admin',
  poRequestDiscountNotePlaceholder: 'e.g. 50+ blind bulk site, competitor quote match, hotel fitout...',
  poEstimatedAfterDiscountNotice: (pct) =>
    `Estimated PO total if ${pct}% discount is approved by Admin (current PO submits at verified rate):`,
  poRequestedDiscountBanner: (pct, note) =>
    `Additional Discount Requested: -${pct}%${note ? ` ("${note}")` : ''} · Pending Plant Admin review`,
  poApprovedDiscountRow: (pct) => `Additional Discount (-${pct}%)`,
  poTaxableAfterDiscountLabel: 'Taxable Subtotal (After Disc.)',
  admOrderRequestedDiscountBadge: (pct, note) =>
    `Client requested ${pct}% additional discount${note ? ` — "${note}"` : ''}`,
  admOrderAdditionalDiscountLabel: 'Additional Discount % (Admin Approved)',
  admOrderDiscountPreview: (discountAmt, finalTotal) =>
    `Deduction: -${discountAmt} · New Grand Total: ${finalTotal}`,
  admDeleteAccountBtn: 'Delete Account',
  admDeleteAccountConfirmBtn: 'Confirm Delete',
  admDeleteAccountWarning:
    'Are you sure you want to delete this customer account? All credentials and linked login access will be removed.',
};

const gu: TranslationPack = {
  brandName: 'SSG વિન્ડો બ્લાઇન્ડ્સ',
  langEnIn: 'EN (IN)',
  langGu: 'ગુજરાતી',
  authSubtitle:
    'SSG વિન્ડો બ્લાઇન્ડ્સ — સેટિસ્ફાય યોર ટેસ્ટ. પ્રીમિયમ બ્લાઇન્ડ્સ: રોલર રેડી બ્લાઇન્ડ્સ (પેલમેટ સાથે અને પેલમેટ વગર), ઝેબ્રા બ્લાઇન્ડ્સ, વુડન બ્લાઇન્ડ્સ અને રોમન બ્લાઇન્ડ્સ.',
  authBadge: 'SSG વિન્ડો બ્લાઇન્ડ્સ · પાર્ટનર લોગિન',
  authTitle: 'લૉગ ઇન કરો',
  authDesc: 'SSG વિન્ડો બ્લાઇન્ડ્સ ઓર્ડર પોર્ટલ ખોલવા માટે તમારો યુનિક કોડ અને પાસવર્ડ દાખલ કરો.',
  authUniqueCode: 'યુનિક કોડ (Unique Code)',
  authPassword: 'પાસવર્ડ (Password)',
  authShowPwd: 'પાસવર્ડ બતાવો',
  authHidePwd: 'પાસવર્ડ છુપાવો',
  authSigningIn: 'લૉગ ઇન થઈ રહ્યું છે...',
  authSignIn: 'લૉગ ઇન કરો',
  authInvalidCreds: 'અમાન્ય યુનિક કોડ અથવા પાસવર્ડ.',
  authPlantOpsPrompt: 'SSG એડમિન છો?',
  authAdminVerifying: 'ચકાસણી ચાલુ...',
  authAdminSignIn: 'એડમિન સાઇન ઇન (Google)',
  authAdminError: 'એડમિન તરીકે સાઇન ઇન થઈ શક્યું નથી.',
  navQuickOrder: 'ઝડપી ઓર્ડર શીટ',
  navCatalogue: 'પ્રોડક્ટ કેટલોગ',
  navConfigurator: 'કન્ફિગ્યુરેટર',
  navOrders: 'ઓર્ડર ઇતિહાસ',
  navAccount: 'એકાઉન્ટ સ્ટેટસ',
  navIncomingOrders: 'આવતા ઓર્ડર્સ',
  navCustomerAccounts: 'કસ્ટમર એકાઉન્ટ્સ',
  navActiveDispatches: 'એક્ટિવ ડિસ્પેચ',
  navAdminMobiles: 'એડમિન એક્સેસ',
  draftPoBtn: (itemsCount, totalUnits) => `ડ્રાફ્ટ PO (${itemsCount} · ${totalUnits} નંગ)`,
  signOut: 'લૉગ આઉટ',
  plantOperationsAdmin: 'SSG ઓપરેશન્સ એડમિન',
  dealerPortal: 'પાર્ટનર પોર્ટલ',
  adminPanel: 'એડમિન પેનલ',
  codePrefix: 'કોડ',
  submittedBannerPrefix: 'પર્ચેઝ ઓર્ડર',
  submittedBannerSuffix: 'સફળતાપૂર્વક સબમિટ થઈ ગયો છે. નીચે સ્ટેટસ ટ્રેક કરો.',
  dismiss: 'બંધ કરો',
  footerLeft: 'SSG વિન્ડો બ્લાઇન્ડ્સ — સેટિસ્ફાય યોર ટેસ્ટ',
  footerRight: 'પ્રીમિયમ બ્લાઇન્ડ્સ · કસ્ટમ વિન્ડો બ્લાઇન્ડ્સ',
  catHeaderEyebrow: 'SSG વિન્ડો બ્લાઇન્ડ્સ કેટલોગ · પ્રીમિયમ બ્લાઇન્ડ્સ',
  catHeaderTitle: 'બ્લાઇન્ડના પ્રકાર મુજબ પ્રોડક્ટ કેટલોગ',
  catSearchPlaceholder: 'બ્લાઇન્ડનો પ્રકાર, ફેબ્રિક અથવા કોડ શોધો...',
  catAllBlinds: 'તમામ બ્લાઇન્ડ્સ',
  catNoMatchTitle: 'કોઈ મેળ ખાતા બ્લાઇન્ડ્સ મળ્યા નથી',
  catNoMatchDesc: 'કૃપા કરીને કેટેગરી ફિલ્ટર અથવા શોધ શબ્દ બદલો.',
  catResetFilters: 'ફિલ્ટર રીસેટ કરો',
  catMaterialsLabel: 'મટિરિયલ્સ:',
  catFabricCountSummary: (seriesCount, designs, shades) =>
    `${seriesCount} સિરીઝ · ${designs} ફેબ્રિક ડિઝાઇન · ${shades} શેડ કોડ્સ`,
  catWholesaleRate: 'પ્રકાશિત RRP રેન્જ',
  catRrpBadge: 'RRP',
  catPerSqFt: '/ ચો. ફૂટ',
  catMinOrderQty: 'ન્યૂનતમ ઓર્ડર (MOQ)',
  catFromUnit: (n) => `${n} નંગથી શરૂ`,
  catSignInToOrder: 'ઓર્ડર માટે લૉગ ઇન કરો',
  catConfigureBtn: 'ફેબ્રિક, શેડ અને માપ પસંદ કરો',
  catOpenBracketCaption: 'ઓપન રોલર બ્રેકેટ · પેલમેટ વગર',
  catAwaitingPriceList: 'કેટલોગ ખાલી કરેલ છે — નવી ફેબ્રિક અને RRP પ્રાઇસ લિસ્ટની રાહમાં',
  catRatePending: 'નવી પ્રાઇસ લિસ્ટ બાકી',
  categoryNames: {
    'Roller Ready (With Pelmet)': 'રોલર રેડી (પેલમેટ સાથે)',
    'Roller Ready (Without Pelmet)': 'રોલર રેડી (પેલમેટ વગર)',
    'Zebra Blind': 'ઝેબ્રા બ્લાઇન્ડ',
    'Wooden Blind': 'વુડન બ્લાઇન્ડ',
    'Roman Blind': 'રોમન બ્લાઇન્ડ',
  },
  productCopy: {
    'roller-ready-with-pelmet': {
      name: 'રોલર રેડી બ્લાઇન્ડ — પેલમેટ સાથે',
      shortDesc:
        'રોલર બેઝિક અને સુવેનિયર 1.0–4.0 સિરીઝ (56 ડિઝાઇન), એનોડાઇઝ્ડ એલ્યુમિનિયમ પેલમેટ બોક્સ સાથે (+₹60/ચો. ફૂટ RRP).',
      leadTimeDays: '5–7 કામકાજના દિવસો',
      pelmetName: '4" એનોડાઇઝ્ડ એલ્યુમિનિયમ પેલમેટ ફેસિયા બોક્સ',
      noPelmetLabel: 'ખુલ્લું રોલ અને સ્ટીલ બ્રેકેટ્સ',
    },
    'roller-ready-without-pelmet': {
      name: 'રોલર રેડી બ્લાઇન્ડ — પેલમેટ વગર',
      shortDesc:
        'ઓપન-રોલ રોલર બેઝિક અને સુવેનિયર 1.0–4.0 બ્લાઇન્ડ્સ (56 ડિઝાઇન · ₹100–₹260/ચો. ફૂટ RRP); પેલમેટ સાથે કે વગર.',
      leadTimeDays: '4–6 કામકાજના દિવસો',
      pelmetName: '4" એનોડાઇઝ્ડ એલ્યુમિનિયમ પેલમેટ ફેસિયા બોક્સ',
      noPelmetLabel: 'ઓપન રોલ અને હેવી-ડ્યુટી સ્ટીલ બ્રેકેટ્સ',
    },
    'zebra-blind': {
      name: 'ઝેબ્રા બ્લાઇન્ડ',
      shortDesc:
        'ઝેબ્રા રેડી (Xera), જેકાર્ડ ઝેબ્રા અને થર્ડ વેવ સિરીઝ (59 ડિઝાઇન); પેલમેટ સાથે કે વગર ઉપલબ્ધ.',
      leadTimeDays: '6–8 કામકાજના દિવસો',
      pelmetName: 'કલર-મેચ્ડ એલ્યુમિનિયમ પેલમેટ કેસેટ',
      noPelmetLabel: 'ઓપન ડ્યુઅલ-રોલર બ્રેકેટ ચેનલ',
    },
    'wooden-blind': {
      name: 'વુડન બ્લાઇન્ડ',
      shortDesc:
        '50mm વુડન રેડી બ્લાઇન્ડ્સ: ફોક્સ વુડ, એમ્બોસ્ડ વુડ, હેન્ડ સ્ક્રબ્ડ અને પેઇન્ટેડ વુડ (SSG 8001–8035).',
      leadTimeDays: '8–11 કામકાજના દિવસો',
      pelmetName: '50mm ટિમ્બર પેલમેટ (મોટર પેલમેટ ₹650/રનિંગ ફૂટ પહોળાઈ)',
      noPelmetLabel: 'ખુલ્લું સ્ટીલ ટ્રેપેઝોઇડ હેડરેલ',
    },
    'roman-blind': {
      name: 'રોમન બ્લાઇન્ડ',
      shortDesc:
        'સુવેનિયર રોલર અને સુવેનિયર 2.0 બ્લેક આઉટ સિરીઝમાં રોમન બ્લાઇન્ડ (24 ડિઝાઇન · ₹280–₹310/ચો. ફૂટ RRP).',
      leadTimeDays: '9–12 કામકાજના દિવસો',
      pelmetName: 'ફેબ્રિક-રેપ્ડ હાર્ડવુડ પેલમેટ બોક્સ',
      noPelmetLabel: 'ડાયરેક્ટ વેલ્ક્રો હેડર ટ્રેક',
    },
  },
  cfgBackToCatalogue: 'કેટલોગ પર પાછા જાઓ',
  cfgTitle: 'કસ્ટમ હોલસેલ બ્લાઇન્ડ કન્ફિગ્યુરેટર',
  cfgReviewDraftPo: (count) => `ડ્રાફ્ટ PO જુઓ (${count} આઇટમ)`,
  cfgSchematicTitle: 'લાઇવ એલિવેશન ડાયાગ્રામ',
  cfgPelmetBoxSvg: 'પેલમેટ ફેસિયા બોક્સ',
  cfgMoqTitle: 'હોલસેલ MOQ ગણતરી',
  cfgMinUnits: (n) => `ઓછામાં ઓછા ${n} નંગ`,
  cfgBaseMoqLabel: (cat) => `મૂળ કેટેગરી MOQ (${cat})`,
  cfgDimensionStandard: 'સ્ટાન્ડર્ડ કસ્ટમ સાઇઝ (≥4 ચો. ફૂટ)',
  cfgDimensionMicro: 'નાનું માપ / માઇક્રો-કટ (<4 ચો. ફૂટ)',
  cfgPelmetWithRule: 'પેલમેટ સાથે (સિંગલ-યુનિટ કસ્ટમ ફેસિયા)',
  cfgPelmetWithoutRule: 'પેલમેટ વગર (ઓપન બ્રેકેટ)',
  cfgCalculatedMoqLabel: 'ગણતરી કરેલ ન્યૂનતમ ઓર્ડર જથ્થો (MOQ)',
  cfgUnitsWord: () => 'નંગ',
  cfgBillableArea: 'બિલેબલ વિસ્તાર',
  cfgSqFt: 'ચો. ફૂટ',
  cfgMaterialRate: 'ફેબ્રિક RRP દર',
  cfgPelmetSelectionRow: (withPelmet) =>
    `પેલમેટ પસંદગી (${withPelmet ? 'પેલમેટ સાથે' : 'પેલમેટ વગર'})`,
  cfgUnitWholesalePrice: 'પ્રતિ નંગ RRP અંદાજ',
  cfgRrpDisclaimer:
    'દરેક બ્લાઇન્ડ માટે ન્યૂનતમ બિલેબલ સાઇઝ 12 ચો. ફૂટ છે. નવું કેટલોગ અપલોડ થતાં જ દરો અને ડિસ્કાઉન્ટની ગણતરી શરૂ થશે.',
  cfgWoodenRrpDisclaimer:
    'વુડન રેડી બ્લાઇન્ડ્સ પ્રાઇસ લિસ્ટ (તા. 01.05.2026 થી, RRP). ન્યૂનતમ 12 ચો. ફૂટ/બ્લાઇન્ડ; સ્ટેપ-કંટ્રોલ મોટર ₹16,000; વુડન મોટર પેલમેટ ₹650/રનિંગ ફૂટ; માપ અને ફિટિંગ ₹600/બ્લાઇન્ડ; મોટરાઇઝ્ડ ફિટિંગ ₹1,000; પેકિંગ, રિમોટ અને GST અલગ.',
  cfgZebraRrpDisclaimer:
    'ઝેબ્રા રેડી / જેકાર્ડ / થર્ડ વેવ પ્રાઇસ લિસ્ટ (તા. 01.05.2026 થી, RRP). ન્યૂનતમ 12 ચો. ફૂટ/બ્લાઇન્ડ; ઝેબ્રા મોટર (SSG35RL-6/28) ₹12,000; માપ અને ફિટિંગ ₹400/બ્લાઇન્ડ; મોટરાઇઝ્ડ ફિટિંગ ₹1,000; પેકિંગ, રિમોટ અને GST અલગ.',
  cfgRollerRrpDisclaimer:
    'રોલર બેઝિક અને સુવેનિયર 1.0–4.0 પ્રાઇસ લિસ્ટ (તા. 01.05.2026 થી, RRP). ન્યૂનતમ 12 ચો. ફૂટ/બ્લાઇન્ડ; રોલર પેલમેટ +₹60/ચો. ફૂટ; બોટમ પેસ્ટિંગ ₹10+/ચો. ફૂટ; રોલર મોટર (SSG35RL-6/28) ₹12,000; માપ અને ફિટિંગ ₹400/બ્લાઇન્ડ; મોટરાઇઝ્ડ ફિટિંગ ₹1,000; પેકિંગ, રિમોટ અને GST અલગ.',
  cfgRomanRrpDisclaimer:
    'રોમન (સુવેનિયર રોલર અને સુવેનિયર 2.0 બ્લેક આઉટ) પ્રાઇસ લિસ્ટ (તા. 01.05.2026 થી, RRP). ન્યૂનતમ 12 ચો. ફૂટ/બ્લાઇન્ડ; મોટર ₹12,000; માપ અને ફિટિંગ ₹400/બ્લાઇન્ડ; મોટરાઇઝ્ડ ફિટિંગ ₹1,000; પેકિંગ, રિમોટ અને GST અલગ.',
  cfgShadeSystem: 'બ્લાઇન્ડ સિસ્ટમ',
  cfgRoomTag: 'બ્લાઇન્ડ લોકેશન (વૈકલ્પિક)',
  cfgRoomTagPlaceholder: 'દા.ત., બેડરૂમ, હોલ, સીડી પાસે (વૈકલ્પિક)',
  cfgDimensionsTitle: 'કસ્ટમ બારીનું માપ',
  cfgInchesBtn: 'ઇંચ (in)',
  cfgCmBtn: 'સેન્ટીમીટર (cm)',
  cfgWidthLabel: (unit) => `પહોળાઈ / Width (${unit}) *`,
  cfgHeightLabel: (unit) => `ઊંચાઈ / Height (${unit}) *`,
  cfgRangeLabel: (min, max, unit) => (min <= 0 ? `કોઈ ન્યૂનતમ નહીં–${max} ${unit}` : `મર્યાદા: ${min}–${max} ${unit}`),
  cfgWidthError: (min, max, unit) => `પહોળાઈ ${min} અને ${max} ${unit} ની વચ્ચે હોવી જોઈએ`,
  cfgHeightError: (min, max, unit) =>
    min <= 0 ? `ઊંચાઈ > 0 અને ${max} ${unit} સુધી હોવી જોઈએ` : `ઊંચાઈ ${min} અને ${max} ${unit} ની વચ્ચે હોવી જોઈએ`,
  cfgMaterialSelectionTitle: 'ફેબ્રિક સિરીઝ, ડિઝાઇન અને શેડ કોડ પસંદ કરો (RRP)',
  cfgAllSeries: (count) => `તમામ સિરીઝ (${count})`,
  cfgFabricSearchPlaceholder: 'સિરીઝ, ડિઝાઇન અથવા શેડ કોડ શોધો...',
  cfgShadeCodesTitle: (designName, count) => `શેડ નંબર પસંદ કરો — ${designName} (${count} વિકલ્પ)`,
  cfgSelectedShadeLabel: 'પસંદ કરેલ શેડ:',
  cfgNoPriceListTitle: 'આ બ્લાઇન્ડ કેટેગરી માટે હજી કોઈ ફેબ્રિક કેટલોગ અપલોડ નથી',
  cfgNoPriceListDesc:
    'જૂની પ્રાઇસ લિસ્ટ અને ફેબ્રિક શીટ્સ ડિલીટ કરવામાં આવી છે. સિરીઝ, શેડ નંબર અને RRP દરો ઉમેરવા માટે નવી પ્રાઇસ લિસ્ટ અપલોડ કરો.',
  cfgHeadrailFinishTitle: 'હેડરેલ ફિનિશ — પેલમેટ પસંદગી *',
  cfgHeadrailFinishDesc:
    'આ બ્લાઇન્ડ કસ્ટમ પેલમેટ બોક્સ સાથે મોકલવું કે ખુલ્લા બ્રેકેટ સાથે તે પસંદ કરો.',
  cfgWithPelmet: 'પેલમેટ સાથે (With Pelmet)',
  cfgWithoutPelmet: 'પેલમેટ વગર (Without Pelmet)',
  cfgAvailableFromOne: '1 નંગથી ઉપલબ્ધ',
  cfgMountType: 'માઉન્ટ પ્રકાર',
  cfgInsideMount: 'અંદરનું ફિટિંગ (Inside)',
  cfgOutsideMount: 'બહારનું ફિટિંગ (Outside)',
  cfgControlDrive: 'ઓપરેશન કંટ્રોલ',
  cfgManualDrive: 'મેન્યુઅલ (ચેઇન / દોરી)',
  cfgMechanismSide: 'મિકેનિઝમ / વાયર બાજુ',
  cfgSideLeft: 'ડાબી બાજુ (Left)',
  cfgSideRight: 'જમણી બાજુ (Right)',
  cfgRightChain: 'જમણી બાજુ ચેઇન / દોરી',
  cfgLeftChain: 'ડાબી બાજુ ચેઇન / દોરી',
  cfgMotorisedWithPrice: (price) => `મોટરાઇઝ્ડ (+${price}/નંગ)`,
  cfgMotorised: 'મોટરાઇઝ્ડ',
  cfgWholesaleQty: 'ઓર્ડર જથ્થો (Qty) *',
  cfgMoqBelowError: (qty, moq) =>
    `તમારી સંખ્યા (${qty}) આ માપ અને પેલમેટ વિકલ્પ માટેના ન્યૂનતમ જથ્થા (${moq} નંગ) કરતાં ઓછી છે.`,
  cfgSetToMoq: (moq) => `${moq} સેટ કરો`,
  cfgLineSubtotal: 'આ આઇટમની કુલ RRP રકમ',
  cfgAddedToDraft: 'ડ્રાફ્ટ PO માં ઉમેરાયું',
  cfgAddToDraftPo: 'ડ્રાફ્ટ PO માં ઉમેરો',
  poScheduleTitle: 'હોલસેલ પર્ચેઝ ઓર્ડર શિડ્યુલ',
  poEmptyTitle: 'તમારા ડ્રાફ્ટ PO માં કોઈ બ્લાઇન્ડ ઉમેરેલ નથી',
  poEmptyDesc:
    'ઓર્ડર બનાવવા માટે કેટલોગમાંથી બારીનું માપ, ફેબ્રિક અને પેલમેટ પસંદગી ઉમેરો.',
  poReturnWorkspace: 'કેટલોગ પર પાછા જાઓ',
  poConfiguredItems: (count) => `પસંદ કરેલ આઇટમ્સ (${count})`,
  poTotalUnitsLabel: (units) => `કુલ ${units} નંગ`,
  poQtyMoq: (qty, moq) => `જથ્થો ${qty} (MOQ ${moq})`,
  poRemove: 'દૂર કરો',
  poDetailsTitle: 'પર્ચેઝ ઓર્ડર વિગતો',
  poNumberLabel: 'ડીલર PO નંબર *',
  poProjectRefLabel: 'પ્રોજેક્ટ / સાઇટ રેફરન્સ',
  poProjectRefPlaceholder: 'SG હાઇવે કોમર્શિયલ પ્રોજેક્ટ',
  poDeliveryDateLabel: 'અપેક્ષિત ડિલિવરી તારીખ',
  poAddressLabel: 'ડિલિવરી ગોડાઉન / વેરહાઉસ સરનામું *',
  poNotesLabel: 'ફેક્ટરી અને પેકિંગ સૂચનાઓ',
  poNotesPlaceholder: 'પેલમેટ બોક્સ અલગ પેક કરવા; ડિસ્પેચ પહેલાં જાણ કરવી...',
  poNotApprovedWarning: (status) =>
    `તમારા એકાઉન્ટનું સ્ટેટસ હાલમાં "${status}" છે. માત્ર મંજૂર એકાઉન્ટ જ નવા ઓર્ડર સબમિટ કરી શકે છે.`,
  poSubmitRequiredError: 'ડીલર PO નંબર અને ડિલિવરી સરનામું જરૂરી છે.',
  poSubmitGenericError: 'પર્ચેઝ ઓર્ડર સબમિટ કરી શકાયો નથી.',
  poTotalLabel: (units) => `હોલસેલ PO કુલ (${units} નંગ)`,
  poSubmitting: 'PO સબમિટ થઈ રહ્યો છે...',
  poSubmitBtn: 'હોલસેલ PO સબમિટ કરો',
  accUniqueCodeLabel: (code) => `યુનિક ડીલર કોડ · ${code}`,
  accTitle: 'એકાઉન્ટ સ્ટેટસ અને ટ્રેડ વિગતો',
  accStatusLabel: 'એકાઉન્ટ સ્ટેટસ',
  accTierTermsLabel: 'ટ્રેડ ટિયર અને RRP ડિસ્કાઉન્ટ',
  accProfileTitle: 'કંપની અને ડિલિવરી ગોડાઉન પ્રોફાઇલ',
  accCompanyName: 'કંપનીનું નામ',
  accPrimaryContact: 'મુખ્ય સંપર્ક વ્યક્તિ',
  accPhone: 'મોબાઇલ / ફોન',
  accGstLicence: 'GSTIN / ટ્રેડ લાઇસન્સ નં.',
  accFreightAddress: 'ડિફોલ્ટ માલ ડિલિવરી સરનામું',
  accSavedBanner: 'એકાઉન્ટ વિગતો અપડેટ થઈ ગઈ',
  accManagedByAdminNote:
    'યુનિક કોડ અને ટ્રેડ ડિસ્કાઉન્ટ ફેક્ટરી એડમિન દ્વારા સંચાલિત થાય છે.',
  accSaving: 'સેવ થઈ રહ્યું છે...',
  accSaveProfile: 'પ્રોફાઇલ સેવ કરો',
  ordHistoryTitle: 'ઓર્ડર ઇતિહાસ અને ડિસ્પેચ અપડેટ્સ',
  ordRefresh: 'રીફ્રેશ કરો',
  ordConfigureNew: 'નવો ઓર્ડર બનાવો',
  ordNotificationsTitle: 'ફેક્ટરી અને ડિસ્પેચ નોટિફિકેશન્સ',
  ordUnreadCount: (n) => `${n} વણવાંચેલ`,
  ordMarkRead: 'વાંચેલ માર્ક કરો',
  ordEmptyTitle: 'હજી સુધી કોઈ હોલસેલ ઓર્ડર સબમિટ થયા નથી',
  ordEmptyDesc:
    'કેટલોગમાંથી બ્લાઇન્ડનો પ્રકાર પસંદ કરો, કસ્ટમ માપ અને પેલમેટ ઉમેરો અને PO સબમિટ કરો.',
  ordBrowseCatalogue: 'પ્રોડક્ટ કેટલોગ જુઓ',
  ordColOrderPo: 'ઓર્ડર / PO',
  ordColSummary: 'સારાંશ',
  ordColStatus: 'સ્ટેટસ',
  ordColDispatch: 'ડિસ્પેચ / LR ટ્રેકિંગ',
  ordColUnits: 'નંગ',
  ordColTotal: 'હોલસેલ રકમ',
  ordColSubmitted: 'તારીખ',
  ordColInspect: 'વિગત',
  ordStdSchedule: 'સ્ટાન્ડર્ડ હોલસેલ શિડ્યુલ',
  ordFreightFallback: 'ટ્રાન્સપોર્ટ',
  ordEstPrefix: 'અંદાજિત',
  ordAwaitingSched: 'શિડ્યુલની રાહમાં',
  ordDetailsBtn: 'વિગત જુઓ',
  ordPrintBtn: 'પ્રિન્ટ',
  ordPrintStickersBtn: 'સાઇઝ સ્ટીકર',
  ordSpecSheetTitle: (po) => `PO ${po} સ્પેસિફિકેશન શીટ`,
  ordPendingDispatch: 'ડિસ્પેચ બાકી',
  ordPlantNotes: 'ફેક્ટરી નોંધ',
  ordLineItemsTitle: (count) => `ઓર્ડર કરેલ બ્લાઇન્ડ આઇટમ્સ (${count})`,
  ordSqFtLabel: 'ચો. ફૂટ',
  ordQtyUnitsMoq: (qty, moq) => `જથ્થો: ${qty} નંગ (MOQ ${moq})`,
  ordPoTotalLabel: 'કુલ PO રકમ',
  ordCancelUnscheduled: 'અનશિડ્યુલ્ડ PO રદ કરો',
  admKpiSubmitted: 'સબમિટ / પેન્ડિંગ',
  admKpiManufacturing: 'પ્રોડક્શનમાં ચાલુ',
  admKpiDispatches: 'એક્ટિવ ડિસ્પેચ',
  admKpiPipeline: 'કુલ હોલસેલ પાઇપલાઇન',
  admOrdersTitle: 'આવતા હોલસેલ પર્ચેઝ ઓર્ડર્સ',
  admOrdersDesc:
    'ડીલરના માપ તપાસો, પ્રોડક્શન સ્ટેજ અપડેટ કરો અને કસ્ટમરને લાઇવ નોટિફિકેશન મોકલો.',
  admOrdersSearchPlaceholder: 'ઓર્ડર #, PO #, કોડ શોધો...',
  admAllOrders: 'તમામ ઓર્ડર્સ',
  admNoOrdersMatch: 'આ ફિલ્ટર મુજબ કોઈ ઓર્ડર નથી',
  admNoOrdersDesc: 'ડીલર પોર્ટલ પરથી સબમિટ થયેલ ઓર્ડર્સ અહીં તરત દેખાશે.',
  admColDealerAccount: 'ડીલર કોડ અને કંપની',
  admColSpecSummary: 'માપ અને વિગત સારાંશ',
  admColDate: 'તારીખ',
  admColManage: 'સંચાલન',
  admUpdateBtn: 'અપડેટ કરો',
  admAccountsTitle: 'ડીલર કસ્ટમર એકાઉન્ટ્સ અને યુનિક કોડ્સ',
  admAccountsDesc:
    'કસ્ટમર્સ માટે નવા યુનિક કોડ બનાવો (પ્રથમ લોગિન વખતે કસ્ટમર મોબાઇલ OTP અને ફર્મનું નામ દાખલ કરશે) અને ટ્રેડ ડિસ્કાઉન્ટ સેટ કરો.',
  admCreateCustomerCode: 'નવો કસ્ટમર કોડ બનાવો',
  admNoDealers: 'હજી કોઈ ડીલર એકાઉન્ટ નથી',
  admColUniqueCode: 'યુનિક કોડ',
  admColCompanyContact: 'કંપની અને સંપર્ક',
  admColAccountStatus: 'એકાઉન્ટ સ્ટેટસ',
  admColActions: 'કાર્યવાહી',
  admManageTermsPwd: 'એકાઉન્ટ / ડિસ્કાઉન્ટ બદલો',
  admDispatchesTitle: 'એક્ટિવ પ્લાન્ટ ડિસ્પેચ અને ટ્રાન્સપોર્ટ ટ્રેકિંગ',
  admDispatchesDesc:
    'ક્વોલિટી ચેકમાં રહેલા ઓર્ડર્સ, ટ્રાન્ઝિટ ટ્રાન્સપોર્ટ અને ગોડાઉન ડિલિવરી ટ્રેક કરો.',
  admNoDispatchesTitle: 'હાલમાં કોઈ ઓર્ડર ડિસ્પેચ સ્ટેજમાં નથી',
  admNoDispatchesDesc:
    'ટ્રાન્સપોર્ટ ટ્રેક કરવા માટે ઓર્ડરને ક્વોલિટી ચેક અથવા ડિસ્પેચ સ્ટેજ પર લઈ જાઓ.',
  admCarrier: 'ટ્રાન્સપોર્ટ',
  admTrackingNo: 'LR / ટ્રેકિંગ #',
  admUnassigned: 'ફાળવેલ નથી',
  admPending: 'બાકી',
  admCratesUnits: 'બંડલ / નંગ',
  admEditTracking: 'ટ્રેકિંગ બદલો',
  admMarkDispatched: 'ડિસ્પેચ માર્ક કરી જાણ કરો',
  admMarkDelivered: 'ડિલિવર્ડ માર્ક કરી જાણ કરો',
  admFulfillmentTitle: 'ઓર્ડર ફુલફિલમેન્ટ અને કસ્ટમર નોટિફિકેશન',
  admMfgLineItems: (count) => `ઉત્પાદન આઇટમ્સ (${count})`,
  admStatusLabel: 'પ્રોડક્શન / ડિસ્પેચ સ્ટેટસ',
  admEstDispatchDate: 'અંદાજિત ડિસ્પેચ તારીખ',
  admFreightCarrier: 'ટ્રાન્સપોર્ટ કંપની',
  admFreightCarrierPlaceholder: 'VRL / Gati લોજિસ્ટિક્સ',
  admTrackingLrLabel: 'LR / ટ્રેકિંગ નંબર',
  admTrackingLrPlaceholder: 'VRL-9948210',
  admCrateCount: 'ક્રેટ / બંડલ સંખ્યા',
  admInternalNotes: 'આંતરિક / ચલણ નોંધ',
  admNotifyClient: (company) => `${company} ને લાઇવ સ્ટેટસ નોટિફિકેશન મોકલો`,
  admSavedNotified: 'સ્ટેટસ સેવ થયું અને ડીલરને જાણ કરાઈ',
  admSaveNotifyBtn: 'સ્ટેટસ સેવ કરો અને જાણ કરો',
  admSaving: 'સેવ થઈ રહ્યું છે...',
  admEditTermsTitle: 'એકાઉન્ટ અને RRP ડિસ્કાઉન્ટ મેનેજ કરો',
  admTradeTier: 'ટ્રેડ ટિયર',
  admResetPwdLabel: 'લોગિન પાસવર્ડ રીસેટ (વૈકલ્પિક)',
  admResetPwdPlaceholder: 'જૂનો પાસવર્ડ ચાલુ રાખવા ખાલી છોડો',
  admCancel: 'રદ કરો',
  admSaveTermsBtn: 'ફેરફારો સેવ કરો',
  admCreateTitle: 'નવો કસ્ટમર યુનિક કોડ બનાવો',
  admCreateDesc: 'નવા પાર્ટનર કસ્ટમર માટે યુનિક કોડ બનાવો. તેઓ Google અથવા ઈમેલ/મોબાઇલ OTP થી લૉગ ઇન કરશે.',
  admCreateCodeLabel: 'યુનિક કોડ *',
  admCreatePwdLabel: 'પાસવર્ડ *',
  admCreatePwdPlaceholder: 'ઓછામાં ઓછા 4 અક્ષર',
  admCreateCompanyPlaceholder: 'વૈકલ્પિક (કસ્ટમર પ્રથમ લોગિન પર નાખશે)',
  admCreateContactPlaceholder: 'રોહન પટેલ',
  admCreateAddressLabel: 'ગોડાઉન / વેરહાઉસ ડિલિવરી સરનામું',
  admCreateAddressPlaceholder: 'પ્લોટ 42, GIDC ફેઝ 2, સુરત',
  admCreating: 'બની રહ્યું છે...',
  admCreateSubmitBtn: 'કસ્ટમર એકાઉન્ટ બનાવો',
  admStatusNotifyTemplates: {
    submitted: 'તમારો હોલસેલ પર્ચેઝ ઓર્ડર ફેક્ટરી શેડ્યુલ માટે નોંધાઈ ગયો છે.',
    in_production: 'તમારા કસ્ટમ બ્લાઇન્ડ્સ માટે ફેબ્રિક કટિંગ અને હાર્ડવેરનું કામ શરૂ થઈ ગયું છે.',
    quality_check: 'બ્લાઇન્ડ્સ એસેમ્બલ થઈ ગયા છે અને ક્વોલિટી તથા માપ તપાસમાં છે.',
    dispatched: 'તમારો હોલસેલ માલ ફેક્ટરીથી ટ્રાન્સપોર્ટ દ્વારા રવાના થઈ ગયો છે.',
    delivered: 'માલ તમારા ગોડાઉન પર સુરક્ષિત પહોંચી ગયો છે.',
    cancelled: 'ફેક્ટરી એડમિન દ્વારા આ પર્ચેઝ ઓર્ડર રદ કરવામાં આવ્યો છે.',
  },
  qoEyebrow: 'ઝડપી સિંગલ-લાઇન મલ્ટી-બ્લાઇન્ડ ઓર્ડર · એક સાથે 200+ બ્લાઇન્ડ્સ ઉમેરો',
  qoTitle: 'ઝડપી મિક્સ્ડ-બ્લાઇન્ડ ઓર્ડર શીટ',
  qoSubtitle:
    'ફક્ત શેડ નંબર લખો (દા.ત. 2052, DM501, 8001, 1501BO) — બ્લાઇન્ડનો પ્રકાર ઓટોમેટિક ઓળખાઈ જશે. પેલમેટ વિકલ્પ માત્ર રોલર માટે જ દેખાશે; પહોળાઈ અને ઊંચાઈ નાખતાં તરત ચો. ફૂટ અને કિંમત દેખાશે.',
  qoDefaultUnit: 'ડિફોલ્ટ માપ:',
  qoApplyUnitAll: 'બધી લાઇન પર લાગુ કરો',
  qoClearAll: 'શીટ ખાલી કરો',
  qoColNo: '#',
  qoColShade: 'શેડ નંબર (ઓટો-સર્ચ)',
  qoColTypePelmet: 'બ્લાઇન્ડ પ્રકાર અને પેલમેટ',
  qoColDimensions: 'યુનિટ · પહોળાઈ × ઊંચાઈ · લોકેશન',
  qoColDriveQty: 'ડ્રાઇવ · બાજુ · જથ્થો',
  qoColSqFtPrice: 'ચો. ફૂટ અને કિંમત (RRP)',
  qoShadePlaceholder: 'શેડ નં. લખો (2052, 8001, DM501)',
  qoSearchingShade: 'બ્લાઇન્ડ પ્રકાર જાણવા શેડ નંબર લખો',
  qoNoShadeFound: 'કેટલોગમાં આ શેડ નંબર મળ્યો નથી',
  qoSelectMatchHint: 'એકથી વધુ વિકલ્પ મળ્યા — બદલવા ક્લિક કરો:',
  qoPelmetWith: 'પેલમેટ સાથે (+₹60)',
  qoPelmetWithout: 'પેલમેટ વગર',
  qoPelmetNotRequired: (family) => `${family} · સ્ટાન્ડર્ડ સમાવિષ્ટ`,
  qoWidthShort: 'પહોળાઈ',
  qoHeightShort: 'ઊંચાઈ',
  qoManualShort: 'મેન્યુઅલ',
  qoMotorShort: 'મોટર',
  qoRoomOptionalPlaceholder: 'લોકેશન (દા.ત. હોલ)',
  qoMin12Badge: 'મિનિ. 12 sf',
  qoSqFtUnit: 'ચો. ફૂટ',
  qoPerBlindLabel: '/ બ્લાઇન્ડ',
  qoAddOneLine: 'બીજું બ્લાઇન્ડ ઉમેરો',
  qoAddFiveLines: '+5 લાઇન',
  qoAddTenLines: '+10 લાઇન',
  qoLinesLimitCount: (current, max) => `${current} / ${max} લાઇન`,
  qoReadyLinesSummary: (validCount, totalUnits, totalSqFt) =>
    `${validCount} લાઇન તૈયાર · ${totalUnits} નંગ · ${totalSqFt} ચો. ફૂટ`,
  qoEstimatedTotal: 'કુલ ઓર્ડર RRP અંદાજ',
  qoSubmitToPoBtn: (validCount) =>
    validCount > 0 ? `PO સબમિટ કરવા આગળ વધો (${validCount})` : 'આગળ વધવા શેડ અને માપ નાખો',
  qoDuplicateRow: 'લાઇન ડુપ્લિકેટ કરો',
  qoRemoveRow: 'લાઇન દૂર કરો',
  qoBlindFamilies: {
    Roller: 'રોલર',
    Zebra: 'ઝેબ્રા',
    Wooden: 'વુડન',
    Roman: 'રોમન',
  },
  discountBadgeShort: (pct) => `${pct}% RRP ડિસ્કાઉન્ટ`,
  rrpStrikePrefix: 'RRP',
  netRateLabel: 'નેટ ટ્રેડ',
  cfgNetWholesalePrice: 'નેટ હોલસેલ પ્રતિ નંગ ભાવ',
  cfgTradeDiscountRow: (pct) => `ટ્રેડ ડિસ્કાઉન્ટ (RRP પર ${pct}% બાદ)`,
  cfgNetLineSubtotal: 'નેટ હોલસેલ કુલ રકમ',
  qoColSqFtNetPrice: 'ચો. ફૂટ અને નેટ કિંમત',
  qoEstimatedNetTotal: 'કુલ નેટ હોલસેલ PO રકમ',
  admColDiscount: 'RRP ડિસ્કાઉન્ટ',
  admDiscountFieldLabel: 'RRP પર ટ્રેડ ડિસ્કાઉન્ટ (%)',
  admDiscountRuleHint: 'AMD1–700 માટે 50% · AMD800–1000 માટે 40% · કસ્ટમ % (દા.ત. 45%) સેટ કરી શકાય',
  accRrpDiscountLabel: 'RRP ટ્રેડ ડિસ્કાઉન્ટ',
  authMobileLabel: 'મોબાઇલ નંબર (+91)',
  authMobilePlaceholder: '10 અંકનો મોબાઇલ નંબર',
  authSendOtp: 'OTP મોકલો',
  authSendingOtp: 'OTP મોકલાઈ રહ્યો છે...',
  authEnterOtpLabel: '6 અંકનો OTP દાખલ કરો',
  authVerifyOtpBtn: 'OTP ચકાસો',
  authVerifyingOtp: 'ચકાસણી ચાલુ...',
  authChangeMobile: 'નંબર બદલો',
  authResendOtp: 'ફરી OTP મોકલો',
  authPreviewOtpNote: (otp) => `ટેસ્ટ OTP (SMS ગેટવે બાકી છે): ${otp}`,
  authFirmStepBadge: 'સ્ટેપ 2 · ફર્મ લિંક કરો',
  authFirmStepTitle: 'યુનિક કોડ અને ફર્મનું નામ દાખલ કરો',
  authFirmStepDesc:
    'ફક્ત એક વાર તમારો યુનિક કોડ અને ફર્મનું નામ નાખો. તમારો ઈમેલ અને મોબાઇલ બંને હંમેશા માટે લિંક રહેશે.',
  authFirmNameLabel: 'ફર્મનું નામ (Firm Name) *',
  authFirmNamePlaceholder: 'દા.ત. એપેક્સ ડેકોરેટર્સ પ્રા. લિ.',
  authCompleteFirmLogin: 'ચકાસો અને ફર્મ પોર્ટલ ખોલો',
  authAdminMobileBtn: 'એડમિન મોબાઇલ OTP',
  authAdminMobileTitle: 'એડમિન મોબાઇલ લોગિન',
  authAdminMobileDesc: 'માત્ર અહીં મંજૂર કરેલ એડમિન ઈમેલ સરનામાં પર જ OTP દ્વારા લોગિન થઈ શકશે.',
  authBackToCustomer: 'કસ્ટમર લોગિન પર પાછા જાઓ',
  authOneTimeLoginNote: 'મોબાઇલ નંબર અથવા ઈમેલથી લોગિન કરો — OTP ફક્ત તમારા ઈમેલ પર આવશે.',
  teamSectionTitle: 'ટીમ મોબાઇલ નંબર (સમાન ફર્મ એક્સેસ)',
  teamSectionDesc:
    'તમારી ફર્મના અન્ય સભ્યનો મોબાઇલ નંબર અહીં ઉમેરો. તેઓ મોબાઇલ નંબરથી લોગિન કરશે ત્યારે OTP ફર્મના ઈમેલ પર આવશે.',
  teamPhonePlaceholder: '10 અંકનો મોબાઇલ નંબર',
  teamNamePlaceholder: 'નામ / હોદ્દો (દા.ત. સાઇટ મેનેજર)',
  teamAddBtn: 'મોબાઇલ નંબર ઉમેરો',
  teamAdding: 'ઉમેરાઈ રહ્યું છે...',
  teamPrimaryBadge: 'મુખ્ય',
  teamMemberBadge: 'ટીમ',
  teamRemoveBtn: 'દૂર કરો',
  admMobilesTitle: 'મંજૂર એડમિન ઈમેલ સરનામાં',
  admMobilesDesc:
    'ફક્ત નીચે આપેલા ઈમેલ સરનામાંથી જ એડમિન પેનલમાં ઈમેલ OTP લોગિન થઈ શકશે.',
  admMobilePhoneLabel: '10 અંકનો મોબાઇલ નંબર *',
  admMobileLabelField: 'એડમિનનું નામ / નોંધ',
  admAddAllowedMobileBtn: 'એડમિન મોબાઇલ ઉમેરો',
  admEnvProtectedBadge: 'Secret Env',
  admPanelAddedBadge: 'મંજૂર',
  admNoAllowedMobiles: 'હજી કોઈ એડમિન મોબાઇલ નંબર ઉમેરેલ નથી. OTP લોગિન માટે ઉપર નંબર ઉમેરો.',
  admInitialPhoneLabel: 'કસ્ટમર મોબાઇલ (વૈકલ્પિક)',
  authChannelMobileTab: 'મોબાઇલ OTP',
  authChannelEmailTab: 'ઈમેલ OTP',
  authEmailLabel: 'ઈમેલ સરનામું (Email)',
  authEmailPlaceholder: 'name@company.com',
  authSendEmailOtp: 'ઈમેલ OTP મોકલો',
  authChangeEmail: 'ઈમેલ બદલો',
  authPreviewEmailOtpNote: (otp) => `ટેસ્ટ ઈમેલ OTP (ઈમેલ API/SMTP સેટઅપ બાકી છે): ${otp}`,
  authEmailSentNotice: (email) => `${email} પર 6 અંકનો OTP કોડ મોકલવામાં આવ્યો છે.`,
  authFirmEmailStepDesc:
    'ફક્ત એક વાર તમારો યુનિક કોડ અને ફર્મનું નામ નાખો. પછી ઈમેલ અને મોબાઇલ આ ફર્મ સાથે આપમેળે લિંક રહેશે.',
  authAdminLoginBtn: 'એડમિન ઈમેલ OTP લોગિન',
  authAdminTitle: 'એડમિન પોર્ટલ લોગિન',
  authAdminEmailDesc: 'માત્ર અહીં મંજૂર કરેલ એડમિન ઈમેલ સરનામાં પર જ ઈમેલ OTP દ્વારા લોગિન થઈ શકશે.',
  teamEmailSectionTitle: 'ટીમ ઈમેલ સરનામાં (સમાન ફર્મ એક્સેસ)',
  teamEmailSectionDesc:
    'તમારી ફર્મના અન્ય સભ્યનું ઈમેલ અહીં ઉમેરો. તે વ્યક્તિ પણ ઈમેલ OTP વડે આ જ ફર્મના નામે લોગિન કરી શકશે.',
  teamEmailPlaceholder: 'colleague@company.com',
  teamAddEmailBtn: 'ઈમેલ ઉમેરો',
  admEmailsTitle: 'મંજૂર એડમિન ઈમેલ સરનામાં',
  admEmailsDesc:
    'ફક્ત નીચે આપેલા ઈમેલ સરનામાંથી જ એડમિન પેનલમાં ઈમેલ OTP લોગિન થઈ શકશે. બીજા કોઈ ઈમેલથી લોગિન નહીં થાય.',
  admEmailFieldLabel: 'એડમિન ઈમેલ સરનામું *',
  admAddAllowedEmailBtn: 'એડમિન ઈમેલ ઉમેરો',
  admPrimaryOwnerBadge: 'મુખ્ય એડમિન',
  admNoAllowedEmails: 'હજી કોઈ વધારાનો એડમિન ઈમેલ ઉમેરેલ નથી.',
  authTabSignIn: 'લૉગ ઇન',
  authTabRegister: 'નવું એકાઉન્ટ / લિંક',
  authIdentifierLabel: 'મોબાઇલ નંબર (+91) અથવા ઈમેલ સરનામું *',
  authIdentifierPlaceholder: '9876543210 અથવા name@company.com',
  authIdentifierHint:
    'પહેલાથી રજિસ્ટર છો? ફક્ત મોબાઇલ નંબર અથવા ઈમેલ નાખો — OTP તમારા લિંક કરેલ ઈમેલ પર આવશે.',
  authRegisterHint:
    'પ્રથમ વખત લોગિન? એક વાર મોબાઇલ નંબર અને ઈમેલ બંને નાખો. OTP ઈમેલ પર આવશે અને બંને કાયમ માટે લિંક થઈ જશે.',
  authSendOtpToEmail: 'ઈમેલ પર OTP મોકલો',
  authMobileNeedsEmailNotice: (phone) =>
    `મોબાઇલ +91 ${phone} હજી કોઈ એકાઉન્ટ સાથે લિંક નથી. ઈમેલ પર OTP મેળવવા અને એકાઉન્ટ જોડવા નીચે તમારું ઈમેલ દાખલ કરો.`,
  authEmailOtpSentMaskedNotice: (maskedEmail, phone) =>
    phone
      ? `+91 ${phone} સાથે જોડાયેલ ઈમેલ ${maskedEmail} પર 6 અંકનો OTP મોકલવામાં આવ્યો છે.`
      : `${maskedEmail} પર 6 અંકનો OTP મોકલવામાં આવ્યો છે.`,
  authChangeLoginInput: 'બદલો',
  admInitialEmailLabel: 'કસ્ટમર ઈમેલ (વૈકલ્પિક)',
  wtEstWeightLabel: 'અંદાજિત વજન',
  wtUnitKg: 'કિગ્રા',
  wtBilledKgShort: (kg) => `${kg} કિગ્રા બિલ`,
  wtGramsPerSqFtShort: (g) => `${g} ગ્રામ/ચો. ફૂટ`,
  wtEstTransportLabel: 'અંદાજિત ટ્રાન્સપોર્ટ ચાર્જ',
  wtTransportPendingRateNote: 'વજન મુજબ ટ્રાન્સપોર્ટ (દર એડમિન દ્વારા સેટ)',
  admFreightRulesTitle: 'બ્લાઇન્ડ વજન અને ટ્રાન્સપોર્ટ ચાર્જ નિયમો',
  admFreightRulesDesc:
    'પ્રતિ ચો. ફૂટ વજન: વુડન 288g, રોમન 230g, રોલર 144g. ટ્રાન્સપોર્ટ માટે વજન હંમેશા આગલા પૂર્ણ કિગ્રામાં રાઉન્ડ થાય છે (દા.ત. 1.25 kg → 2 kg) · ડિફોલ્ટ ₹30/કિગ્રા.',
  admWtWoodenLabel: 'વુડન (ગ્રામ / ચો. ફૂટ)',
  admWtRomanLabel: 'રોમન (ગ્રામ / ચો. ફૂટ)',
  admWtRollerLabel: 'રોલર (ગ્રામ / ચો. ફૂટ)',
  admWtZebraLabel: 'ઝેબ્રા (ગ્રામ / ચો. ફૂટ)',
  admTransportRatePerKgLabel: 'ટ્રાન્સપોર્ટ દર (₹ / કિગ્રા)',
  admTransportMinChargeLabel: 'ન્યૂનતમ ટ્રાન્સપોર્ટ ચાર્જ (₹)',
  admSaveFreightRulesBtn: 'ટ્રાન્સપોર્ટ નિયમો સેવ કરો',
  admFreightSavedFlash: 'વજન અને ટ્રાન્સપોર્ટ નિયમો સેવ થયા',
  gstTaxLabel: 'GST',
  gstSlabBadge: (rate) => `${rate}% GST`,
  gstSplitMotorBadge: (blindRate) => `${blindRate}% બ્લાઇન્ડ + 18% મોટર GST`,
  gstTaxableSubtotalLabel: 'કરપાત્ર રકમ (GST વગર)',
  gstTotalAmountLabel: 'કુલ GST',
  gstGrandTotalInclLabel: 'કુલ રકમ (GST સાથે)',
  gstSlab5Summary: (taxable, gst) => `5% GST (${taxable}): ${gst}`,
  gstSlab18Summary: (taxable, gst) => `18% GST (${taxable}): ${gst}`,
  admGstRulesTitle: 'સક્રિય GST સ્લેબ લિસ્ટ',
  admGstRuleWooden: 'વુડન બ્લાઇન્ડ્સ: હંમેશા 5% GST',
  admGstRuleStandard: 'રોલર, રોમન અને ઝેબ્રા બ્લાઇન્ડ્સ: ₹2,380 સુધી 5% · ₹2,381 થી ₹50,000 સુધી 18% GST',
  admGstRuleMotor: 'મોટરાઇઝ્ડ કંપોનન્ટ્સ (મોટર, રિમોટ, ઇલેક્ટ્રોનિક્સ): હંમેશા 18% GST',
  qoLeftShort: 'ડાબે',
  qoRightShort: 'જમણે',
  qoPartsLabel: 'પાર્ટ',
  qoTotalPiecesShort: (pcs) => `${pcs} પીસ`,
  cfgPartsLabel: 'બ્લાઇન્ડ પાર્ટ્સ (ભાગ)',
  cfgPartOption: (parts) => (parts === 1 ? '1 પાર્ટ' : `${parts} પાર્ટ`),
  cfgTotalPiecesBadge: (pcs) => `કુલ ${pcs} પીસ બનશે`,
  cfgPerPartWidthNote: (partWidth, unit, parts) => `દરેક ભાગ ${partWidth} ${unit} × ${parts} પાર્ટ`,
  cfgRemoteLabel: 'રિમોટ કંટ્રોલ વિકલ્પ',
  cfgRemoteNone: 'રિમોટ વગર',
  cfgRemoteSingle: 'સિંગલ ચેનલ',
  cfgRemoteDual: 'ડુઅલ ચેનલ',
  cfgRemoteMulti: 'મલ્ટી-ચેનલ',
  qoRemoteNone: 'રિમોટ વગર',
  qoRemoteSingle: 'સિંગલ ચે. રિમોટ',
  qoRemoteDual: 'ડુઅલ ચે. રિમોટ',
  qoRemoteMulti: 'મલ્ટી ચે. રિમોટ',
  cfgSplitAdvisory: (parts) =>
    `ખૂબ પહોળું બ્લાઇન્ડ (>120"). સિંગલ પીસ મોકલવું સલામત નથી — ${parts} ભાગમાં વિભાજિત કરવાની ભલામણ છે:`,
  cfgSplitAdvisoryHint:
    '120" થી વધુ પહોળું સિંગલ બ્લાઇન્ડ ટ્રાન્સપોર્ટ કે ફિટિંગમાં મુશ્કેલી કરી શકે છે. તેને 2, 3 કે 4 સરખા ભાગમાં વહેંચવા નીચે વિકલ્પ પસંદ કરો.',
  qoSplitAdvisoryHint: (parts) => `મોટી પહોળાઈ (>120"): સલામત ડિલિવરી માટે ${parts} ભાગ બનાવવાની સલાહ`,
  gstSlab9Summary: (taxable, gst) => `9% GST (${taxable}): ${gst}`,
  gstSlabSelectorLabel: 'ગ્રાહક GST સ્લેબ',
  gstSlabOptionAuto: 'ઓટો (5% / 18% નિયમ)',
  gstSlabOption18: '18% GST બિલિંગ (તમામ આઇટમ્સ)',
  gstSlabOption9: '9% કેશ કામ (તમામ આઇટમ્સ)',
  gstSlabOption5: '5% ફિક્સ (બ્લાઇન્ડ 5%)',
  poRequestDiscountTitle: 'વધારાનું ડિસ્કાઉન્ટ માંગો (વૈકલ્પિક)',
  poRequestDiscountHint:
    'કોઈ વિશેષ પ્રોજેક્ટ કે મોટા ઓર્ડર માટે વધારાનું ડિસ્કાઉન્ટ % માંગવું હોય તો અહીં વિનંતી લખો, જે એડમિન મંજૂર કરી શકશે.',
  poRequestDiscountPctLabel: 'વિનંતી કરેલ વધારાનું ડિસ્કાઉન્ટ (%)',
  poRequestDiscountNoteLabel: 'એડમિન માટે નોંધ / કારણ',
  poRequestDiscountNotePlaceholder: 'દા.ત. 50+ બ્લાઇન્ડનો મોટો સાઇટ ઓર્ડર, સ્પર્ધકનો ભાવ મેળવવો...',
  poEstimatedAfterDiscountNotice: (pct) =>
    `જો એડમિન ${pct}% ડિસ્કાઉન્ટ મંજૂર કરશે તો અંદાજિત રકમ (હાલનો PO માન્ય ભાવે સબમિટ થશે):`,
  poRequestedDiscountBanner: (pct, note) =>
    `વધારાના ડિસ્કાઉન્ટની વિનંતી: -${pct}%${note ? ` ("${note}")` : ''} · એડમિન મંજૂરી બાકી`,
  poApprovedDiscountRow: (pct) => `વધારાનું ડિસ્કાઉન્ટ (-${pct}%)`,
  poTaxableAfterDiscountLabel: 'ડિસ્કાઉન્ટ બાદ કરપાત્ર રકમ',
  admOrderRequestedDiscountBadge: (pct, note) =>
    `ગ્રાહકે ${pct}% વધારાના ડિસ્કાઉન્ટની વિનંતી કરી છે${note ? ` — "${note}"` : ''}`,
  admOrderAdditionalDiscountLabel: 'વધારાનું ડિસ્કાઉન્ટ % (એડમિન મંજૂર)',
  admOrderDiscountPreview: (discountAmt, finalTotal) =>
    `બાદ રકમ: -${discountAmt} · નવી કુલ રકમ: ${finalTotal}`,
  admDeleteAccountBtn: 'એકાઉન્ટ ડિલીટ કરો',
  admDeleteAccountConfirmBtn: 'ડિલીટ કરવાની ખાતરી કરો',
  admDeleteAccountWarning:
    'શું તમે આ ગ્રાહક એકાઉન્ટ કાયમ માટે ડિલીટ કરવા માંગો છો? તમામ લોગિન વિગતો દૂર થઈ જશે.',
};

export const TRANSLATIONS: Record<AppLanguage, TranslationPack> = {
  'en-IN': enIN,
  gu,
};
