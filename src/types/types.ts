export type TrackType = 'basic' | 'final';

export type BasicStep =
  | 'tourist-data'
  | 'activity-selection'
  | 'proposed-hotels'
  | 'concierge-config'
  | 'prepare-basic';

export type PrepareBasicSubStep =
  | 'ai-builder'
  | 'share-tourist';

export type FinalStep =
  | 'element-selection'
  | 'po-creation'
  | 'hotel-selection'
  | 'activity-provider'
  | 'restaurant-selection'
  | 'transport-provider'
  | 'security-service'
  | 'guide-selection'
  | 'driver-selection'
  | 'quote-request'
  | 'po-submission'
  | 'final-cost'
  | 'payment-receive'
  | 'invoice-receive'
  | 'payment-supplier'
  | 'finance-controlling'
  | 'profit-loss';

const TRAVEL_STYLES_ARRAY = ['Luxury', 'Ultra VIP', 'Premium', 'Regular', 'Mixed'] as const;
export const TRAVEL_STYLES = Object.assign(
  ['Luxury', 'Ultra VIP', 'Premium', 'Regular', 'Mixed'] as const,
  {
    LUXURY: 'Luxury' as const,
    ULTRA_VIP: 'Ultra VIP' as const,
    PREMIUM: 'Premium' as const,
    REGULAR: 'Regular' as const,
    MIXED: 'Mixed' as const
  }
);
export type TravelStyle = typeof TRAVEL_STYLES_ARRAY[number];

export const TravelStylePolicyKeys: Record<Exclude<TravelStyle, 'Mixed'>, string> = {
  'Regular': 'policy_regular',
  'Premium': 'policy_premium',
  'Luxury': 'policy_luxury',
  'Ultra VIP': 'policy_ultra_vip'
};

export const TravelStyleSettingKeys: Record<Exclude<TravelStyle, 'Mixed'>, string> = {
  'Regular': 'regular',
  'Premium': 'premium',
  'Luxury': 'luxury',
  'Ultra VIP': 'ultra_vip'
};


export const GENDERS = ['Male', 'Female', 'Other'] as const;
export type Gender = typeof GENDERS[number];

export const REQUEST_TYPES = ['package', 'custom-plan', 'inquiry', 'ultra-vip'] as const;
export type RequestType = typeof REQUEST_TYPES[number];

export const REQUEST_STATUSES = ['Pending', 'Assigned', 'Active', 'Completed', 'Cancelled'] as const;
export type RequestStatus = typeof REQUEST_STATUSES[number];

export type ServiceScope =
  | 'Book International Flights'
  | 'Plan Activities & Experiences'
  | 'Visa Assistance';

export type TripStatus =
  | 'Draft'
  | 'Proposal Sent'
  | 'Client Reviewing'
  | 'Approved'
  | 'Booking In Progress'
  | 'Fully Confirmed'
  | 'Documents Sent'
  | 'Completed'
  | 'Archived';

export const ITINERARY_BLOCK_TYPES = ['activity', 'travel', 'meal', 'sleep', 'train', 'buffer', 'wait', 'guide', 'custom'] as const;
export type ItineraryBlockType = typeof ITINERARY_BLOCK_TYPES[number];

export const BINDABLE_BLOCK_TYPES = ['sleep', 'activity', 'meal', 'travel', 'guide'] as const;
export type BindableBlockType = typeof BINDABLE_BLOCK_TYPES[number];

export const ItineraryBlockTypes = {
  ACTIVITY: 'activity',
  TRAVEL: 'travel',
  MEAL: 'meal',
  SLEEP: 'sleep',
  TRAIN: 'train',
  BUFFER: 'buffer',
  WAIT: 'wait',
  GUIDE: 'guide',
  CUSTOM: 'custom'
} as const;

export const TierSettingDefinitions = {
  LUNCH_COST: { key: 'lunch_cost', defaultValue: 15 },
  VEHICLE_KM_RATE: { key: 'vehicle_km_rate', defaultValue: 0.50 },
  CONCIERGE_COST: { key: 'concierge_cost', defaultValue: 40 },
  SERVICE_FEE: { key: 'service_fee', defaultValue: 10 }
} as const;

export const GUIDE_RATE_KEYS = {
  NATIONAL: 'guide_national_day_rate',
  REGULAR: 'guide_regular_day_rate',
  LOCATION: 'guide_location_day_rate'
} as const;
export const Settings = {
  Room_Markup: 'room_markup',
  Diver_Markup: 'diver_markup',
  Driver_Markup: 'driver_markup',
  Restaurant_Markup: 'restaurant_markup',
  Tour_Guide_Markup: 'tour_guide_markup',
  Vendor_Activity_Markup: 'vendor_activity_markup',
  Transport_Markup: 'transport_markup',
  Regular_Vehicle_Km_Rate: 'regular_vehicle_km_rate',
  Premium_Vehicle_Km_Rate: 'premium_vehicle_km_rate',
  Luxury_Vehicle_Km_Rate: 'luxury_vehicle_km_rate',
  Ultra_Vip_Vehicle_Km_Rate: 'ultra_vip_vehicle_km_rate',
  Regular_Vehicle_Day_Rate: 'regular_vehicle_day_rate',
  Premium_Vehicle_Day_Rate: 'premium_vehicle_day_rate',
  Luxury_Vehicle_Day_Rate: 'luxury_vehicle_day_rate',
  Ultra_Vip_Vehicle_Day_Rate: 'ultra_vip_vehicle_day_rate',
  Regular_Chauffeur_Day_Rate: 'regular_chauffeur_day_rate',
  Premium_Chauffeur_Day_Rate: 'premium_chauffeur_day_rate',
  Luxury_Chauffeur_Day_Rate: 'luxury_chauffeur_day_rate',
  Ultra_Vip_Chauffeur_Day_Rate: 'ultra_vip_chauffeur_day_rate',
  Guide_National_Day_Rate: 'guide_national_day_rate',
  Guide_Regular_Day_Rate: 'guide_regular_day_rate',
  Guide_Location_Day_Rate: 'guide_location_day_rate',
  Activity_Travel_Prep_Time: 'activity_travel_prep_time',
  Daily_Activity_Hours_Limit: 'daily_activity_hours_limit',
  Activity_Average_Speed_Km: 'activity_average_speed_km',
  Regular_Breakfast_Cost: 'regular_breakfast_cost',
  Premium_Breakfast_Cost: 'premium_breakfast_cost',
  Luxury_Breakfast_Cost: 'luxury_breakfast_cost',
  Ultra_Vip_Breakfast_Cost: 'ultra_vip_breakfast_cost',
  Regular_Lunch_Cost: 'regular_lunch_cost',
  Premium_Lunch_Cost: 'premium_lunch_cost',
  Luxury_Lunch_Cost: 'luxury_lunch_cost',
  Ultra_Vip_Lunch_Cost: 'ultra_vip_lunch_cost',
  Regular_Dinner_Cost: 'regular_dinner_cost',
  Premium_Dinner_Cost: 'premium_dinner_cost',
  Luxury_Dinner_Cost: 'luxury_dinner_cost',
  Ultra_Vip_Dinner_Cost: 'ultra_vip_dinner_cost',
  Regular_Service_Fee: 'regular_service_fee',
  Premium_Service_Fee: 'premium_service_fee',
  Luxury_Service_Fee: 'luxury_service_fee',
  Ultra_Vip_Service_Fee: 'ultra_vip_service_fee',
  Regular_Concierge_Cost: 'regular_concierge_cost',
  Premium_Concierge_Cost: 'premium_concierge_cost',
  Luxury_Concierge_Cost: 'luxury_concierge_cost',
  Ultra_Vip_Concierge_Cost: 'ultra_vip_concierge_cost',
  Policy_Generic: 'policy_generic',
  Policy_Regular: 'policy_regular',
  Policy_Premium: 'policy_premium',
  Policy_Luxury: 'policy_luxury',
  Policy_Ultra_Vip: 'policy_ultra_vip',
  Policy_Draft: 'policy_draft',
  Address: 'address',
  Company_Logo: 'company_logo',
  Bank_Details_Usd: 'bank_details_usd',
  Bank_Details_Lkr: 'bank_details_lkr',
  Transport_Partner_Onboarding_Code: 'transport_partner_onboarding_code',
  Tour_Guide_Onboarding_Code: 'tour_guide_onboarding_code',
  Company_Expense_Categories: 'company_expense_categories',
  Company_Payment_Receive_Categories: 'company_payment_receive_categories'
} as const;

export type RoomSizeName = 'single_room' | 'double_room' | 'twin_room' | 'triple_room' | 'family_room';

export const VENDOR_EMAIL_STATUSES = {
  PENDING: 'Pending',
  SENT: 'Sent',
  REPLIED: 'Replied',
  DECLINED: 'Declined',
  EXPIRED: 'Expired',
  SELECTED: 'Selected',
  CONFIRMED: 'Confirmed',
  CANCELLED: 'Cancelled',
} as const;
export type VendorEmailStatus = typeof VENDOR_EMAIL_STATUSES[keyof typeof VENDOR_EMAIL_STATUSES];

export const TOUR_EXPENSE_CATEGORIES = ['Fuel', 'Parking & Tolls', 'Tips', 'Entry Fees', 'Stationery', 'Gifts', 'Additional Transport', 'Other'] as const;
export type TourExpenseCategory = typeof TOUR_EXPENSE_CATEGORIES[number];

export const COMPANY_EXPENSE_CATEGORIES = [
  'Admin',
  'Stationery',
  'Laptop & Equipment Rent',
  'Building Rent',
  'Marketing Expense',
  'Sales Expenses',
  'Entertainment',
  'Repair & Maintenance',
  'Official Travel',
  'Meeting Room Cost',
  'Refreshment',
  'Office Welfare',
  'Utilities (Electricity / Water / Internet)',
  'Software & Subscriptions',
  'Legal, Accounting & Professional Fees',
  'Bank Charges & Fees',
  'Insurance',
  'Courier & Postage',
  'Cleaning & Security',
  'Other',
] as const;
export type CompanyExpenseCategory = string;

export const COMPANY_EXPENSE_PAYMENT_METHODS = [
  'Bank Transfer',
  'Cash',
  'Corporate Card',
  'Cheque',
  'Petty Cash',
  'Online Payment',
] as const;
export type CompanyExpensePaymentMethod = typeof COMPANY_EXPENSE_PAYMENT_METHODS[number];

export const COMPANY_PAYMENT_RECEIVE_CATEGORIES = [
  'Tour Customer Payment',
  'Advance / Deposit',
  'Balance Settlement',
  'Partner / Agent Commission Received',
  'Supplier Refund / Rebate',
  'Capital / Shareholder Injection',
  'Bank Interest / FX Gain',
  'Miscellaneous Income',
  'Other',
] as const;
export type CompanyPaymentReceiveCategory = string;

export const COMPANY_PAYMENT_RECEIVE_METHODS = [
  'Bank Transfer',
  'Wire / SWIFT',
  'Cash',
  'Credit / Debit Card',
  'Online Payment Link',
  'Cheque',
] as const;
export type CompanyPaymentReceiveMethod = typeof COMPANY_PAYMENT_RECEIVE_METHODS[number];

export type PoSettlementMode = 'invoice' | 'direct';

export interface TourConciergeItem {
  id?: string;
  tour_id: string;
  tour_itinerary_id?: string | null;
  concierge_cost_item_id: string;
  quantity: number;
  cost: number | null;
  created_at?: string;
  updated_at?: string;
  cost_item?: {
    cost_code: string;
    title: string;
    details?: string | null;
    category: string;
    default_cost: number;
    currency: string;
    costing_basis: string;
  };
}

export type { ActivityBookingItem, ActivityBookingStatus } from './activity-booking.type';
export type { ActivityBooking as CustomerActivityBooking } from './activity-booking.type';
export {
  AI_AGENT_AUTHORITY_LABELS,
  AI_MODEL_OPTIONS,
  AI_AGENT_AVAILABLE_TOOLS,
} from './ai-workforce.type';
export type {
  AiAgentAuthorityLevel,
  AiModelProvider,
  AiAgentRunStatus,
} from './ai-workforce.type';

// ---- Task management ----
export type TaskStatus = 'pending' | 'in_progress' | 'on_hold' | 'in_review' | 'completed' | 'cancelled';
export type TaskPriority = 'low' | 'medium' | 'high' | 'urgent';
export type TaskDueBasis = 'creation' | 'tour_start';
export type TaskStepKey =
  | 'ai-builder' | 'concierge-config' | 'hotel-selection' | 'activity' | 'restaurant'
  | 'transport' | 'guide' | 'driver' | 'po-creation' | 'payment-receive'
  | 'finance-controlling' | 'profit-loss' | 'general';

export const TASK_STEPS: { key: TaskStepKey; label: string }[] = [
  { key: 'ai-builder', label: 'AI Builder' },
  { key: 'concierge-config', label: 'Concierge Config' },
  { key: 'hotel-selection', label: 'Hotel Selection' },
  { key: 'activity', label: 'Activity' },
  { key: 'restaurant', label: 'Restaurant' },
  { key: 'transport', label: 'Transport Provider' },
  { key: 'guide', label: 'Guide' },
  { key: 'driver', label: 'Driver' },
  { key: 'po-creation', label: 'PO Creation' },
  { key: 'payment-receive', label: 'Customer Payment' },
  { key: 'finance-controlling', label: 'Finance Controlling' },
  { key: 'profit-loss', label: 'Profit & Loss' },
  { key: 'general', label: 'General' },
];

export const PLANNER_STEP_TO_TASK_STEP: Record<string, TaskStepKey> = {
  'tourist-data': 'general', 'activity-selection': 'activity', 'proposed-hotels': 'hotel-selection', 'ai-builder': 'ai-builder',
  'concierge-config': 'concierge-config', 'share-tourist': 'general', 'element-selection': 'general',
  'po-creation': 'po-creation', 'hotel-selection': 'hotel-selection', 'activity-provider': 'activity',
  'restaurant-selection': 'restaurant', 'transport-provider': 'transport', 'security-service': 'general',
  'guide-selection': 'guide', 'driver-selection': 'driver', 'payment-receive': 'payment-receive',
  'finance-controlling': 'finance-controlling', 'profit-loss': 'profit-loss',
};

// --- Employee Hierarchy & Tour Commission Types ---
export type CommissionStatus =
  | 'Not Eligible'
  | 'Calculated'
  | 'Pending Approval'
  | 'Approved'
  | 'Paid'
  | 'Disputed'
  | 'Cancelled';

export type PerformanceRatingTier = 'below' | 'meets' | 'exceeds' | 'exceptional';

export type MultiplierCapMode = 'RESERVE_NORMALIZED' | 'BASE_WITH_CEILING';

export type CommissionAllocationType =
  | 'DIRECT'
  | 'LEADERSHIP_TIER_1'
  | 'LEADERSHIP_TIER_2'
  | 'LEADERSHIP_TIER_3'
  | 'TEAM_DEVELOPMENT';

export type SimulationOrgPresetKey =
  | 'solo_agent'
  | 'agent_under_senior'
  | 'senior_with_junior'
  | 'exec_multi_team'
  | 'multi_supervisor_chain';

export type CommissionAdjustmentActionType =
  | 'CALCULATED'
  | 'STATUS_CHANGE'
  | 'DECLARED_GP_UPDATE'
  | 'MANUAL_ADJUSTMENT'
  | 'CAP_OVERRIDE'
  | 'PAID';

// --- Office HR & Employee Management Types ---
export type EmployeeEmploymentType = 'Full-Time' | 'Part-Time' | 'Probation' | 'Contract';

export type EmployeeEmploymentStatus = 'Active' | 'Probation' | 'On Leave' | 'Suspended' | 'Resigned';

export type EmployeeLeaveType = 'Annual' | 'Casual' | 'Sick';

export type EmployeeLeaveStatus = 'Pending' | 'Approved' | 'Rejected' | 'Cancelled';

export type EmployeeHalfDayPeriod = 'Morning' | 'Afternoon';

export type SalaryPaymentMethod = 'Bank Transfer' | 'Cash' | 'Cheque';




