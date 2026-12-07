export type AppLocale = "id" | "en";

export function normalizeLocale(raw: unknown): AppLocale {
  return raw === "en" ? "en" : "id";
}

export interface UiDictionary {
  locale: AppLocale;
  common: {
    back: string;
    save: string;
    saving: string;
    cancel: string;
    close: string;
    delete: string;
    retry: string;
    loading: string;
    printPdf: string;
    analytics: string;
    sandboxDemo: string;
    settings: string;
    signOut: string;
  };
  pinStatus: {
    open: string;
    in_progress: string;
    resolved: string;
  };
  pinCategory: {
    copy: string;
    layout: string;
    visual: string;
    bug: string;
    general: string;
  };
  workspace: {
    canvasMode: string;
    kanbanMode: string;
    noPinsKanban: string;
    upvoteLabel: string;
    designatedApproverPrefix: string;
    approverRestrictedHint: string;
    exportPdfButton: string;
    fixConfirmOk: string;
    fixConfirmReject: string;
    fixVerifiedLabel: string;
    fixRejectPlaceholder: string;
    fixRejectSend: string;
    fixSectionTitle: string;
    changeOrderApprove: string;
    changeOrderDecline: string;
    diffToggle: string;
    diffMismatch: string;
    diffClean: string;
  };
  certificate: {
    title: string;
    subtitle: string;
    projectLabel: string;
    studioLabel: string;
    clientLabel: string;
    versionLabel: string;
    approvedByLabel: string;
    approvedAtLabel: string;
    statementLabel: string;
    contractSummaryLabel: string;
    addendumsLabel: string;
    resolvedPinsLabel: string;
    verifiedFixesLabel: string;
    noResolvedPins: string;
    verifiedBadge: string;
    printCta: string;
  };
  analyticsPage: {
    title: string;
    subtitle: string;
    backToDashboard: string;
    totalProjects: string;
    approvedProjects: string;
    avgDaysToApproval: string;
    avgRevisionRounds: string;
    outOfScopeShare: string;
    contractTotal: string;
    topCategoriesTitle: string;
    noData: string;
    daysUnit: string;
    roundsUnit: string;
  };
  landing: {
    demoCta: string;
    loginCta: string;
    dashboardCta: string;
    heroTagline: string;
  };
  errorCodes: Record<string, string>;
}
