export type WorkflowStepKey =
    | 'po-creation'
    | 'hotel-selection'
    | 'restaurant-selection'
    | 'vendor-selection'
    | 'transport-provider'
    | 'guide-selection'
    | 'driver-selection'
    | 'finance-controlling'
    | 'payment-receive'
    | 'profit-loss'
    | 'booking-summary';

export type WorkflowAlertSeverity = 'info' | 'warning' | 'urgent' | 'refund';

export interface WorkflowNotificationRuleConfigDTO {
    ruleKey: string;
    stepId: WorkflowStepKey;
    stepLabel: string;
    name: string;
    description: string;
    enabled: boolean;
    defaultEnabled: boolean;
    hasThresholdDays: boolean;
    thresholdDays: number | null;
    defaultThresholdDays: number | null;
    severityLabel: string;
    updatedAt?: string | null;
}

export interface WorkflowAlertItemDetail {
    label: string;
    subtext?: string;
}

export interface WorkflowAlertResultDTO {
    ruleKey: string;
    stepId: WorkflowStepKey;
    severity: WorkflowAlertSeverity;
    title: string;
    message: string;
    count?: number;
    details?: WorkflowAlertItemDetail[];
    /** ISO timestamp of the newest underlying item triggering this alert; if newer than a dismissal's dismissedAt, the alert automatically re-surfaces. */
    latestItemAt?: string | null;
}

export interface TourWorkflowAlertDismissalDTO {
    tourId: string;
    ruleKey: string;
    reason: string | null;
    dismissedBy: string | null;
    dismissedByName: string | null;
    dismissedAt: string;
}

export interface WorkflowAlertEvalContext {
    todayStr: string;
    startDateStr: string;
    endDateStr: string;
    customerInvoices: any[];
    customerAdvancePayments: any[];
    purchaseOrders: any[];
    poBlocks: any[];
    dbActivities: any[];
    rfqEmails: any[];
    rfpEmails: any[];
    tourExpenses?: any[];
    touristData?: any;
    activeUsdLkrRate: number;
    getPaymentAmountInUSD: (payment: any) => number;
}

export interface WorkflowAlertRuleDefinition {
    ruleKey: string;
    stepId: WorkflowStepKey;
    stepLabel: string;
    name: string;
    description: string;
    defaultEnabled: boolean;
    hasThresholdDays?: boolean;
    defaultThresholdDays?: number | null;
    severityLabel: string;
    evaluate: (ctx: WorkflowAlertEvalContext, thresholdDays: number | null) => WorkflowAlertResultDTO | null;
}
