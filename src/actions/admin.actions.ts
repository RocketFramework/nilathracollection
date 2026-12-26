"use server";
import sharp from "sharp";

import { revalidatePath, unstable_cache } from "next/cache";
import { AdminService, UserService, HIERARCHY_ROLE_RANK } from "@/services/user.service";
import { TourService } from "@/services/tour.service";
import { TouristService } from "@/services/tourist.service";
import { HotelService, Hotel } from "@/services/hotel.service";
import { MasterDataService, Restaurant, TransportProvider, Vendor, Driver, TourGuide, SeamlessConciergeCostItem } from "@/services/master-data.service";
import { createAdminClient } from "@/utils/supabase/admin";
import { CreateUserDTO } from "@/dtos/user-vendor.dto";
import { FinanceService } from "@/services/finance.service";
import { EmailTemplateService, EmailTemplate } from "@/services/email-template.service";
import { CurrencyService } from "@/services/currency.service";
import { DBPurchaseOrder, DBPurchaseOrderItem, DBSupplierInvoice, DBSupplierPayment } from "@/app/admin/(authenticated)/planner/types";
import { createClient } from "@/utils/supabase/server";
import { RequestService } from "@/services/request.service";
import { emailService } from "@/services/email.service";
import { AIService } from "@/services/ai.service";
import { AIRule } from "@/types/ai";
import { CreateRequestDTO, UpdateRequestDTO } from '../dtos/request.dto';
import { QuotationService } from "@/services/quotation.service";
import { CreateQuotationRequestDTO, UpdateQuotationDTO } from "../dtos/quotation.dto";
import { VendorBookingService } from "@/services/vendor-booking.service";
import { CreateVendorBookingDTO, UpdateBookingStatusDTO } from "../dtos/vendor-booking.dto";
import { ItineraryDraftService } from "@/services/itinerary-draft.service";
import { DraftItineraryVersion, ItineraryLock, InternalItineraryBlock } from "@/other/interfaces";
import { TourSharedEmailService } from "@/services/tour-shared-email.service";
import { VendorEmailHistoryService } from "@/services/vendor-email-history.service";
import { POBlockService } from "@/services/po-block.service";
import { enforcePermission } from "@/utils/auth-enforcer";
import { AppSettingsService } from "@/services/app-settings.service";
import { CustomerInvoiceService } from "@/services/customer-invoice.service";
import { Settings, COMPANY_EXPENSE_CATEGORIES, COMPANY_PAYMENT_RECEIVE_CATEGORIES } from "@/types/types";
import { TourDailyDriverService } from "@/services/tour-daily-driver.service";
import { TourConciergeService } from "@/services/tour-concierge.service";
import { SaveTourConciergeItemDTO } from "@/dtos/tour-concierge.dto";
import { TourDailyDriverDTO } from "@/dtos/tour-daily-driver.dto";
import { TourDailyTransportService } from "@/services/tour-daily-transport.service";
import { TourDailyTransportDTO } from "@/dtos/tour-daily-transport.dto";
import { TourDailyVehicleService } from "@/services/tour-daily-vehicle.service";
import { TourDailyVehicleDTO } from "@/dtos/tour-daily-vehicle.dto";
import { TourExpenseService } from "@/services/tour-expense.service";
import { PoNumberService } from "@/services/po-number.service";
import { TourExpenseDTO } from "@/dtos/tour-expense.dto";


export async function getDashboardRequestsAction(filters: any, currentPage: number = 1, pageSize: number = 10) {
    try {
        const supabase = await createClient();
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) return { success: false, error: "Not authenticated" };

        const adminSupabase = createAdminClient();
        const userRoles = await UserService.resolveUserRoles(user.id);
        const effectiveRole = await UserService.resolveUserEffectiveRole(user.id);
        const isAdmin = userRoles.includes('admin') || effectiveRole === 'admin';

        let apiFilters = { ...filters };

        if (!isAdmin) {
            apiFilters.adminAssignedToIds = await AdminService.getUserAndSubordinateIds(user.id);
        }

        const { data, count } = await RequestService.getRequestsWithFilters(apiFilters, currentPage, pageSize, adminSupabase);

        return {
            success: true,
            data,
            count,
            role: isAdmin ? 'admin' : 'agent',
            actualRole: effectiveRole,
            roles: userRoles,
            hasFinanceAccess: isAdmin || userRoles.includes('finance'),
            userId: user.id
        };
    } catch (error: any) {
        console.error("Error fetching dashboard requests:", error);
        return { success: false, error: error.message };
    }
}

export async function getUserRoleAction() {
    try {
        const supabase = await createClient();
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) return { success: true, role: 'guest', roles: [] as string[], hasFinanceAccess: false, id: null };

        const userRoles = await UserService.resolveUserRoles(user.id);
        const effectiveRole = await UserService.resolveUserEffectiveRole(user.id);
        const isAdmin = userRoles.includes('admin') || effectiveRole === 'admin';
        const hasFinanceAccess = isAdmin || userRoles.includes('finance');

        if (isAdmin) {
            return { success: true, role: 'admin', actualRole: effectiveRole, roles: userRoles, hasFinanceAccess, id: user.id };
        }

        if (effectiveRole === 'tourist' && !userRoles.some(r => r !== 'tourist')) {
            return { success: true, role: 'tourist', actualRole: 'tourist', roles: ['tourist'], hasFinanceAccess: false, id: user.id };
        }

        return { success: true, role: 'agent', actualRole: effectiveRole, roles: userRoles, hasFinanceAccess, id: user.id };
    } catch (error: any) {
        console.error("Error fetching user role:", error);
        return { success: false, role: 'agent', roles: [] as string[], hasFinanceAccess: false, id: null };
    }
}

export async function createAgentAction(formData: FormData) {
    try {
        const dto: CreateUserDTO = {
            first_name: formData.get("first_name") as string,
            last_name: formData.get("last_name") as string,
            email: formData.get("email") as string,
            phone: formData.get("phone") as string,
            password: formData.get("password") as string,
            role: "agent"
        };

        if (!dto.first_name || !dto.last_name || !dto.email || !dto.password) {
            return { error: "First Name, Last Name, Email, and Password are required." };
        }

        // Delegate business logic to the proper service class
        await AdminService.createUser(dto);

        // Revalidate admin pages that might show the list of agents
        revalidatePath("/admin/user-management");

        return { success: true, message: `Successfully created Agent account for ${dto.first_name} ${dto.last_name}` };
    } catch (error: any) {
        console.error("Unexpected error in createAgentAction:", error);
        return { error: error.message || "An unexpected error occurred while creating the agent." };
    }
}

export async function getAgentsAction(overrideRole?: string) {
    try {
        const supabase = await createClient();
        const { data: { user } } = await supabase.auth.getUser();
        let callerRole = overrideRole;
        if (!callerRole && user) {
            callerRole = await UserService.resolveUserEffectiveRole(user.id);
        }
        const agents = await AdminService.getAllAgents(callerRole);
        return { success: true, agents, currentUserRole: callerRole || 'admin' };
    } catch (error: any) {
        console.error("Error fetching agents:", error);
        return { error: error.message || "Failed to fetch agents." };
    }
}

export async function assignAgentAction(requestId: string, agentId: string) {
    try {
        await AdminService.assignAgentToRequest(requestId, agentId);
        revalidatePath(`/admin/requests/${requestId}`);
        revalidatePath(`/admin/requests`);
        revalidatePath(`/admin/tasks`);
        return { success: true };
    } catch (error: any) {
        console.error("Error assigning agent:", error);
        return { error: error.message || "Failed to assign agent." };
    }
}

export async function updateRequestStatusAction(requestId: string, status: UpdateRequestDTO['status']) {
    try {
        await RequestService.updateRequestStatus(requestId, { status });

        revalidatePath(`/admin/requests/${requestId}`);
        revalidatePath(`/admin/requests`);
        revalidatePath(`/admin/tasks`);
        return { success: true };
    } catch (error: any) {
        console.error("Error updating request status:", error);
        return { error: error.message || "Failed to update request status." };
    }
}


export async function createTourAction(requestId: string) {
    try {
        const newTourId = await TourService.createTourFromRequest(requestId);
        return { success: true, tourId: newTourId };
    } catch (error: any) {
        console.error("Error creating tour:", error);
        return { error: error.message || "Failed to create tour." };
    }
}

export async function getTourDataAction(tourId: string) {
    try {
        const data = await TourService.getTourData(tourId);
        return { success: true, data };
    } catch (error: any) {
        console.error("Error fetching tour data:", error);
        return { error: error.message || "Failed to load tour data." };
    }
}

export async function saveTourAction(tourId: string, tripData: any) {
    try {
        const summary = tripData?.accommodations?.map((a: any) => ({ night: a.nightIndex, hotelId: a.hotelId, hotelName: a.hotelName })) || [];
        const itinSummary = tripData?.itinerary?.filter((b: any) => b.type === 'sleep').map((b: any) => ({ day: b.dayNumber, hotelId: b.hotelId, name: b.name })) || [];
        await TourService.saveTour(tourId, tripData);
        try {
            revalidatePath(`/admin-new`);
        } catch (revErr) {
            console.warn("revalidatePath warning in saveTourAction:", revErr);
        }
        return { success: true };
    } catch (error: any) {
        console.error("Error saving tour data:", error);
        return { success: false, error: typeof error === 'string' ? error : (error?.message || String(error) || "Failed to save tour data.") };
    }
}

export async function savePlannerDataAction(tourId: string, tripData: any) {
    try {
        const adminSupabase = createAdminClient();
        const { error } = await adminSupabase
            .from('tours')
            .update({ planner_data: tripData })
            .eq('id', tourId);
        if (error) throw error;
        // Force revalidation of any cached planner data views
        revalidatePath(`/admin-new`);
        return { success: true };
    } catch (error: any) {
        console.error("Error saving planner JSON data:", error);
        return { success: false, error: error.message || "Failed to save planner data." };
    }
}

export async function getTouristDataAction(tourId: string) {
    try {
        const data = await TouristService.getTouristData(tourId);
        return { success: true, data };
    } catch (error: any) {
        console.error("Error fetching tourist DTO data:", error);
        return { error: error.message || "Failed to load tourist data." };
    }
}

export async function saveTouristDataAction(tourId: string, data: any) {
    try {
        await TouristService.saveTouristData(tourId, data);
        try {
            revalidatePath(`/admin-new`);
        } catch (revErr) {
            console.warn("revalidatePath warning in saveTouristDataAction:", revErr);
        }
        return { success: true };
    } catch (error: any) {
        console.error("Error saving tourist DTO data:", error);
        return { success: false, error: typeof error === 'string' ? error : (error?.message || String(error) || "Failed to save tourist data.") };
    }
}

export async function getHotelsListAction() {
    try {
        const supabase = createAdminClient();
        const { data: hotels } = await HotelService.getHotels({ client: supabase });
        return { success: true, hotels };
    } catch (error: any) {
        console.error("Error fetching hotels:", error);
        return { error: error.message || "Failed to load hotels." };
    }
}

export async function getAssignedHotelsAction(ids: string[]) {
    try {
        const supabase = createAdminClient();
        if (!ids || ids.length === 0) return { success: true, hotels: [] };
        const { data: hotels } = await HotelService.getHotels({ client: supabase, ids });
        return { success: true, hotels };
    } catch (error: any) {
        console.error("Error fetching assigned hotels:", error);
        return { error: error.message || "Failed to load assigned hotels." };
    }
}

export async function getAssignedVendorsAction(ids: string[]) {
    try {
        const supabase = createAdminClient();
        if (!ids || ids.length === 0) return { success: true, vendors: [] };
        const { data: vendors } = await MasterDataService.getVendors({ client: supabase, ids });
        return { success: true, vendors };
    } catch (error: any) {
        console.error("Error fetching assigned vendors:", error);
        return { error: error.message || "Failed to load assigned vendors." };
    }
}

export async function getAssignedTransportProvidersAction(ids: string[]) {
    try {
        const supabase = createAdminClient();
        if (!ids || ids.length === 0) return { success: true, providers: [] };
        const { data: providers } = await MasterDataService.getTransportProviders({ client: supabase, ids });
        return { success: true, providers };
    } catch (error: any) {
        console.error("Error fetching assigned transport providers:", error);
        return { error: error.message || "Failed to load assigned transport providers." };
    }
}

export async function getAssignedTourGuidesAction(ids: string[]) {
    try {
        const supabase = createAdminClient();
        if (!ids || ids.length === 0) return { success: true, guides: [] };
        const { data: guides } = await MasterDataService.getTourGuides({ client: supabase, ids });
        return { success: true, guides };
    } catch (error: any) {
        console.error("Error fetching assigned tour guides:", error);
        return { error: error.message || "Failed to load assigned tour guides." };
    }
}

export async function getAssignedRestaurantsAction(ids: string[]) {
    try {
        const supabase = createAdminClient();
        if (!ids || ids.length === 0) return { success: true, restaurants: [] };
        const { data: restaurants } = await MasterDataService.getRestaurants({ client: supabase, ids });
        return { success: true, restaurants };
    } catch (error: any) {
        console.error("Error fetching assigned restaurants:", error);
        return { error: error.message || "Failed to load assigned restaurants." };
    }
}

export async function searchHotelsAction(city: string, name: string) {
    try {
        const supabase = createAdminClient();
        const { data: hotels } = await HotelService.getHotels({ client: supabase, city, searchTerm: name });
        return { success: true, hotels };
    } catch (error: any) {
        console.error("Error searching hotels:", error);
        return { error: error.message || "Failed to search hotels." };
    }
}

export async function getHotelsAction(options?: any) {
    try {
        const supabase = createAdminClient();
        const { data: hotels, count } = await HotelService.getHotels({ ...options, client: supabase });
        return { success: true, hotels, count };
    } catch (error: any) {
        console.error("Error fetching hotels:", error);
        return { error: error.message || "Failed to load hotels." };
    }
}

export async function getHotelAction(id: string) {
    try {
        const supabase = createAdminClient();
        const hotel = await HotelService.getHotel(id, { client: supabase });
        return { success: true, hotel };
    } catch (error: any) {
        console.error("Error fetching hotel:", error);
        return { error: error.message || "Failed to load hotel." };
    }
}

export async function saveHotelAction(hotel: Hotel) {
    try {
        const scope = hotel.id ? 'scopes:hotel:update' : 'scopes:hotel:create';
        await enforcePermission('urn:nilathra:resource:hotel', scope, { id: hotel.id, payload: hotel });

        const adminSupabase = createAdminClient();
        let savedHotel;
        if (hotel.id) {
            savedHotel = await HotelService.updateHotel(hotel, { client: adminSupabase });
        } else {
            savedHotel = await HotelService.createHotel(hotel, { client: adminSupabase });
        }
        revalidatePath("/admin/master-data/hotels");
        return { success: true, hotel: savedHotel };
    } catch (error: any) {
        console.error("Error saving hotel:", error);
        return { error: error.message || "Failed to save hotel." };
    }
}


export async function uploadHotelPhotoAction(formData: FormData) {
    try {
        const file = formData.get("file") as File;
        if (!file) {
            return { error: "No file provided" };
        }

        const arrayBuffer = await file.arrayBuffer();
        const buffer = Buffer.from(arrayBuffer);

        // Convert the input image buffer (JPEG, PNG, GIF, JPG) to optimized WebP format
        const optimizedBuffer = await sharp(buffer)
            .webp({ quality: 80 })
            .toBuffer();

        const adminSupabase = createAdminClient();
        const fileName = `${Math.random().toString(36).substring(2, 15)}_${Date.now()}.webp`;
        const filePath = `${fileName}`;

        const { error: uploadError } = await adminSupabase.storage
            .from('payment-proofs')
            .upload(filePath, optimizedBuffer, {
                contentType: 'image/webp',
                cacheControl: '3600',
                upsert: false
            });

        if (uploadError) throw uploadError;

        const { data } = adminSupabase.storage
            .from('payment-proofs')
            .getPublicUrl(filePath);

        return { success: true, url: data.publicUrl };
    } catch (error: any) {
        console.error("Error uploading hotel photo:", error);
        return { error: error.message || "Failed to upload photo." };
    }
}

export async function uploadPayslipAction(formData: FormData) {
    try {
        const file = formData.get("file") as File;
        if (!file) {
            return { error: "No file provided" };
        }

        if (file.size > 10 * 1024 * 1024) {
            return { error: "File is too large (max 10 MB)." };
        }

        const arrayBuffer = await file.arrayBuffer();
        const buffer = Buffer.from(arrayBuffer);
        const adminSupabase = createAdminClient();

        // Store PDF bank slips / receipts directly without rasterizing
        if (file.type === 'application/pdf') {
            const filePath = `${Math.random().toString(36).substring(2, 15)}_${Date.now()}.pdf`;
            const { error: uploadError } = await adminSupabase.storage
                .from('payslips')
                .upload(filePath, buffer, {
                    contentType: 'application/pdf',
                    cacheControl: '3600',
                    upsert: false
                });
            if (uploadError) throw uploadError;
            return { success: true, url: filePath };
        }

        // Convert input image buffer (JPEG, PNG, GIF, WebP, AVIF) to optimized WebP format on the fly
        let uploadBuffer: Buffer = buffer;
        let uploadExt = 'webp';
        let uploadContentType = 'image/webp';
        try {
            uploadBuffer = await sharp(buffer)
                .rotate()
                .resize({ width: 2000, withoutEnlargement: true })
                .webp({ quality: 80 })
                .toBuffer();
        } catch (sharpErr) {
            if (file.type === 'image/avif' || file.type === 'image/webp') {
                uploadExt = file.type === 'image/avif' ? 'avif' : 'webp';
                uploadContentType = file.type;
            } else {
                throw sharpErr;
            }
        }

        const fileName = `${Math.random().toString(36).substring(2, 15)}_${Date.now()}.${uploadExt}`;
        const filePath = `${fileName}`;

        const { error: uploadError } = await adminSupabase.storage
            .from('payslips')
            .upload(filePath, uploadBuffer, {
                contentType: uploadContentType,
                cacheControl: '3600',
                upsert: false
            });

        if (uploadError) throw uploadError;

        // Return relative file path since the bucket is private
        return { success: true, url: filePath };
    } catch (error: any) {
        console.error("Error uploading payslip:", error);
        return { error: error.message || "Failed to upload payslip." };
    }
}

export async function uploadSupplierInvoiceFileAction(formData: FormData) {
    try {
        const file = formData.get("file") as File;
        if (!file) {
            return { error: "No file provided" };
        }

        const allowedTypes: Record<string, string> = {
            'application/pdf': 'pdf',
            'image/jpeg': 'jpg',
            'image/jpg': 'jpg',
            'image/png': 'png',
            'image/webp': 'webp',
            'image/avif': 'avif'
        };
        const ext = allowedTypes[file.type];
        if (!ext) {
            return { error: "Unsupported file type. Please upload a PDF, JPG, PNG, WebP or AVIF." };
        }
        if (file.size > 10 * 1024 * 1024) {
            return { error: "File is too large (max 10 MB)." };
        }

        const rawBuffer = Buffer.from(await file.arrayBuffer());
        const adminSupabase = createAdminClient();

        let uploadBuffer: Buffer = rawBuffer;
        let finalExt = ext;
        let finalContentType = file.type;

        if (file.type !== 'application/pdf') {
            try {
                uploadBuffer = await sharp(rawBuffer)
                    .rotate()
                    .resize({ width: 2000, withoutEnlargement: true })
                    .webp({ quality: 82 })
                    .toBuffer();
                finalExt = 'webp';
                finalContentType = 'image/webp';
            } catch (sharpErr) {
                if (file.type !== 'image/avif' && file.type !== 'image/webp') {
                    throw sharpErr;
                }
            }
        }

        const filePath = `supplier-invoices/${Math.random().toString(36).substring(2, 15)}_${Date.now()}.${finalExt}`;

        const { error: uploadError } = await adminSupabase.storage
            .from('payslips')
            .upload(filePath, uploadBuffer, {
                contentType: finalContentType,
                cacheControl: '3600',
                upsert: false
            });

        if (uploadError) throw uploadError;

        return { success: true, url: filePath };
    } catch (error: any) {
        console.error("Error uploading supplier invoice file:", error);
        return { error: error.message || "Failed to upload invoice file." };
    }
}

export async function getPayslipSignedUrlAction(filePath: string, downloadFilename?: string | boolean) {
    try {
        if (!filePath) return { error: "No file path provided." };
        if (filePath.startsWith('http://') || filePath.startsWith('https://')) {
            return { success: true, url: filePath };
        }
        const adminSupabase = createAdminClient();
        const { data, error } = await adminSupabase.storage
            .from('payslips')
            .createSignedUrl(
                filePath,
                3600,
                downloadFilename ? { download: downloadFilename } : undefined
            ); // 1 hour expiration

        if (error) throw error;
        return { success: true, url: data.signedUrl };
    } catch (error: any) {
        console.error("Error generating signed URL for payslip:", error);
        return { error: error.message || "Failed to generate view link." };
    }
}

export async function updateHotelContactInfoAction(id: string, name: string, contact: string, email: string) {
    try {
        const adminSupabase = await createAdminClient();
        const { error } = await adminSupabase
            .from('hotels')
            .update({
                reservation_agent_name: name,
                reservation_agent_contact: contact,
                reservation_email: email
            })
            .eq('id', id);

        if (error) throw error;

        revalidatePath("/admin/master-data/hotels");
        return { success: true };
    } catch (error: any) {
        console.error("Error updating hotel contacts:", error);
        return { error: error.message || "Failed to update hotel contacts." };
    }
}

export async function updateTransportProviderContactInfoAction(id: string, phone: string, email: string) {
    try {
        const adminSupabase = await createAdminClient();
        const { error } = await adminSupabase
            .from('transport_providers')
            .update({
                phone: phone,
                email: email
            })
            .eq('id', id);

        if (error) throw error;

        revalidatePath("/admin/master-data");
        return { success: true };
    } catch (error: any) {
        console.error("Error updating transport provider contacts:", error);
        return { error: error.message || "Failed to update transport provider contacts." };
    }
}

export async function deleteHotelAction(id: string) {
    try {
        await enforcePermission('urn:nilathra:resource:hotel', 'scopes:hotel:delete', { id });
        const adminSupabase = createAdminClient();
        await HotelService.deleteHotel(id, { client: adminSupabase });
        revalidatePath("/admin/master-data/hotels");
        return { success: true };
    } catch (error: any) {
        console.error("Error deleting hotel:", error);
        return { error: error.message || "Failed to delete hotel." };
    }
}
const getCachedRestaurantsInternal = unstable_cache(
    async () => {
        const supabase = createAdminClient();
        return MasterDataService.getRestaurants({ client: supabase });
    },
    ['master-data-restaurants'],
    { revalidate: 60, tags: ['master-data-restaurants'] }
);

const getCachedVendorsInternal = unstable_cache(
    async () => {
        const supabase = createAdminClient();
        return MasterDataService.getVendors({ client: supabase });
    },
    ['master-data-vendors'],
    { revalidate: 60, tags: ['master-data-vendors'] }
);

const getCachedTransportProvidersInternal = unstable_cache(
    async () => {
        const supabase = createAdminClient();
        return MasterDataService.getTransportProviders({ client: supabase });
    },
    ['master-data-transport-providers'],
    { revalidate: 60, tags: ['master-data-transport-providers'] }
);

const getCachedActivitiesInternal = unstable_cache(
    async () => {
        const supabase = createAdminClient();
        return MasterDataService.getActivities({ client: supabase });
    },
    ['master-data-activities'],
    { revalidate: 60, tags: ['master-data-activities'] }
);

const getCachedDriversInternal = unstable_cache(
    async () => {
        const supabase = createAdminClient();
        return MasterDataService.getDrivers({ client: supabase });
    },
    ['master-data-drivers'],
    { revalidate: 60, tags: ['master-data-drivers'] }
);

const getCachedTourGuidesInternal = unstable_cache(
    async () => {
        const supabase = createAdminClient();
        return MasterDataService.getTourGuides({ client: supabase });
    },
    ['master-data-tour-guides'],
    { revalidate: 60, tags: ['master-data-tour-guides'] }
);

const getCachedSeamlessConciergeItemsInternal = unstable_cache(
    async () => {
        const supabase = createAdminClient();
        return MasterDataService.getSeamlessConciergeCostItems({ pageSize: 100, client: supabase });
    },
    ['master-data-concierge-items'],
    { revalidate: 60, tags: ['master-data-concierge-items'] }
);

export async function getRestaurantsAction(options?: any) {
    try {
        if (options && Object.keys(options).length > 0) {
            const supabase = createAdminClient();
            const { data: restaurants, count } = await MasterDataService.getRestaurants({ ...options, client: supabase });
            return { success: true, restaurants, count };
        }
        const { data: restaurants, count } = await getCachedRestaurantsInternal();
        return { success: true, restaurants, count };
    } catch (error: any) {
        console.error("Error fetching restaurants:", error);
        return { error: error.message || "Failed to load restaurants." };
    }
}

export async function searchRestaurantsAction(searchTerm: string) {
    try {
        const supabase = createAdminClient();
        const { data: restaurants } = await MasterDataService.getRestaurants({ client: supabase, searchTerm });
        return { success: true, restaurants };
    } catch (error: any) {
        console.error("Error searching restaurants:", error);
        return { error: error.message || "Failed to search restaurants." };
    }
}

export async function saveRestaurantAction(restaurant: Restaurant) {
    try {
        const supabase = createAdminClient();
        const savedId = await MasterDataService.saveRestaurant(restaurant, { client: supabase });
        revalidatePath("/admin/master-data/restaurants");
        return { success: true, savedId };
    } catch (error: any) {
        console.error("Error saving restaurant:", error);
        return { error: error.message || "Failed to save restaurant." };
    }
}

export async function getRestaurantAction(id: string) {
    try {
        const supabase = createAdminClient();
        const restaurant = await MasterDataService.getRestaurant(id, { client: supabase });
        return { success: true, restaurant };
    } catch (error: any) {
        console.error("Error fetching restaurant:", error);
        return { error: error.message || "Failed to fetch restaurant." };
    }
}

export async function getDriverAction(id: string) {
    try {
        const supabase = createAdminClient();
        const driver = await MasterDataService.getDriver(id, { client: supabase });
        return { success: true, driver };
    } catch (error: any) {
        console.error("Error fetching driver:", error);
        return { error: error.message || "Failed to fetch driver." };
    }
}

export async function getTourGuideAction(id: string) {
    try {
        const supabase = createAdminClient();
        const guide = await MasterDataService.getTourGuide(id, { client: supabase });
        return { success: true, guide };
    } catch (error: any) {
        console.error("Error fetching tour guide:", error);
        return { error: error.message || "Failed to fetch tour guide." };
    }
}

export async function deleteRestaurantAction(id: string) {
    try {
        await MasterDataService.deleteRestaurant(id);
        revalidatePath("/admin/master-data/restaurants");
        return { success: true };
    } catch (error: any) {
        console.error("Error deleting restaurant:", error);
        return { error: error.message || "Failed to delete restaurant." };
    }
}

export async function getVendorsAction(options?: any) {
    try {
        if (options && Object.keys(options).length > 0) {
            const supabase = createAdminClient();
            const { data: vendors, count } = await MasterDataService.getVendors({ ...options, client: supabase });
            return { success: true, vendors, count };
        }
        const { data: vendors, count } = await getCachedVendorsInternal();
        return { success: true, vendors, count };
    } catch (error: any) {
        console.error("Error fetching vendors:", error);
        return { error: error.message || "Failed to load vendors." };
    }
}

export async function saveVendorAction(vendor: Vendor) {
    try {
        const supabase = createAdminClient();
        const savedId = await MasterDataService.saveVendor(vendor, { client: supabase });
        revalidatePath("/admin/master-data");
        return { success: true, savedId };
    } catch (error: any) {
        console.error("Error saving vendor:", error);
        return { error: error.message || "Failed to save vendor." };
    }
}

export async function getVendorAction(id: string) {
    try {
        const supabase = createAdminClient();
        const vendor = await MasterDataService.getVendor(id, { client: supabase });
        return { success: true, vendor };
    } catch (error: any) {
        console.error("Error fetching vendor:", error);
        return { error: error.message || "Failed to fetch vendor." };
    }
}

export async function getTransportProviderAction(id: string) {
    try {
        const supabase = createAdminClient();
        const provider = await MasterDataService.getTransportProvider(id, { client: supabase });
        return { success: true, provider };
    } catch (error: any) {
        console.error("Error fetching transport provider:", error);
        return { error: error.message || "Failed to fetch transport provider." };
    }
}

export async function getTransportProvidersAction(options?: any) {
    try {
        if (options && Object.keys(options).length > 0) {
            const supabase = createAdminClient();
            const { data: providers, count } = await MasterDataService.getTransportProviders({ ...options, client: supabase });
            return { success: true, providers, count };
        }
        const { data: providers, count } = await getCachedTransportProvidersInternal();
        return { success: true, providers, count };
    } catch (error: any) {
        console.error("Error fetching transport providers:", error);
        return { error: error.message || "Failed to load transport providers." };
    }
}

export async function saveTransportProviderAction(provider: TransportProvider) {
    try {
        const supabase = createAdminClient();
        const savedId = await MasterDataService.saveTransportProvider(provider, { client: supabase });
        revalidatePath("/admin/master-data");
        return { success: true, savedId };
    } catch (error: any) {
        console.error("Error saving transport provider:", error);
        return { error: error.message || "Failed to save transport provider." };
    }
}

export async function deleteTransportProviderAction(id: string) {
    try {
        const supabase = createAdminClient();
        await MasterDataService.deleteTransportProvider(id, { client: supabase });
        revalidatePath("/admin/master-data");
        return { success: true };
    } catch (error: any) {
        console.error("Error deleting transport provider:", error);
        return { error: error.message || "Failed to delete transport provider." };
    }
}

export async function deleteVendorAction(id: string) {
    try {
        const supabase = createAdminClient();
        await MasterDataService.deleteVendor(id, { client: supabase });
        revalidatePath("/admin/master-data");
        return { success: true };
    } catch (error: any) {
        console.error("Error deleting vendor:", error);
        return { error: error.message || "Failed to delete vendor." };
    }
}

export async function deleteDriverAction(id: string) {
    try {
        const supabase = createAdminClient();
        await MasterDataService.deleteDriver(id, { client: supabase });
        revalidatePath("/admin/master-data");
        return { success: true };
    } catch (error: any) {
        console.error("Error deleting driver:", error);
        return { error: error.message || "Failed to delete driver." };
    }
}

export async function deleteTourGuideAction(id: string) {
    try {
        const supabase = createAdminClient();
        await MasterDataService.deleteTourGuide(id, { client: supabase });
        revalidatePath("/admin/master-data");
        return { success: true };
    } catch (error: any) {
        console.error("Error deleting tour guide:", error);
        return { error: error.message || "Failed to delete tour guide." };
    }
}

export async function refreshPlannerCacheAction() {
    try {
        revalidatePath('/admin-new');
        revalidatePath('/admin/master-data');
        return { success: true };
    } catch (error: any) {
        return { success: false };
    }
}

export async function getActivitiesAction(options?: any) {
    try {
        if (options && Object.keys(options).length > 0) {
            const supabase = createAdminClient();
            const result = await MasterDataService.getActivities({ ...options, client: supabase });
            return { success: true, data: result.data, count: result.count };
        }
        const result = await getCachedActivitiesInternal();
        return { success: true, data: result.data, count: result.count };
    } catch (error: any) {
        console.error("Error fetching activities:", error);
        return { success: false, error: error.message || "Failed to load activities." };
    }
}

export async function saveActivityAction(activityData: any) {
    try {
        const supabase = createAdminClient();
        const newId = await MasterDataService.saveActivity(activityData, supabase);
        revalidatePath(`/admin/master-data`);
        revalidatePath(`/custom-plan`);
        revalidatePath(`/llms.txt`);
        revalidatePath(`/llms-full.txt`);
        if (activityData?.slug) {
            const cleanSlug = String(activityData.slug).trim().toLowerCase();
            revalidatePath(`/activities/${cleanSlug}`);
            const { IndexNowService } = await import('@/services/indexnow.service');
            IndexNowService.submitUrls([`https://www.nilathra.com/activities/${cleanSlug}`]).catch(() => {});
        }
        return { success: true, id: newId };
    } catch (error: any) {
        console.error("Error saving activity:", error);
        return { success: false, error: error.message || "Failed to save activity." };
    }
}

export async function submitAllActivitiesToIndexNowAction() {
    try {
        const [{ ActivityService }, { IndexNowService }] = await Promise.all([
            import('@/services/activity.service'),
            import('@/services/indexnow.service'),
        ]);
        const activities = await ActivityService.getAllActivities();
        const urls = [
            'https://www.nilathra.com/custom-plan',
            'https://www.nilathra.com/llms.txt',
            'https://www.nilathra.com/llms-full.txt',
            ...activities.map((a) => `https://www.nilathra.com/activities/${a.slug}`),
        ];
        const result = await IndexNowService.submitUrls(urls);
        return {
            success: result.submitted,
            statusCode: result.statusCode,
            urlsCount: result.urlsCount,
            error: result.error,
        };
    } catch (error: any) {
        console.error("Error submitting activities to IndexNow:", error);
        return {
            success: false,
            urlsCount: 0,
            error: error.message || "Failed to submit URLs to IndexNow.",
        };
    }
}

export async function uploadActivityImageAction(formData: FormData) {
    try {
        const file = formData.get("file") as File;
        if (!file) {
            return { error: "No file provided" };
        }

        const arrayBuffer = await file.arrayBuffer();
        const buffer = Buffer.from(arrayBuffer);

        let optimizedBuffer: Buffer;
        try {
            optimizedBuffer = await sharp(buffer)
                .webp({ quality: 80 })
                .toBuffer();
        } catch (err) {
            console.warn("Sharp optimization failed, fallback to original buffer:", err);
            optimizedBuffer = buffer;
        }

        const adminSupabase = createAdminClient();
        const fileName = `activities/${Math.random().toString(36).substring(2, 15)}_${Date.now()}.webp`;

        let bucketName = 'partner-documents';
        let { error: uploadError } = await adminSupabase.storage
            .from(bucketName)
            .upload(fileName, optimizedBuffer, {
                contentType: 'image/webp',
                cacheControl: '31536000',
                upsert: true
            });

        if (uploadError) {
            bucketName = 'payment-proofs';
            const fallbackRes = await adminSupabase.storage
                .from(bucketName)
                .upload(fileName, optimizedBuffer, {
                    contentType: 'image/webp',
                    cacheControl: '31536000',
                    upsert: true
                });
            if (fallbackRes.error) throw fallbackRes.error;
        }

        const { data } = adminSupabase.storage
            .from(bucketName)
            .getPublicUrl(fileName);

        return { success: true, url: data.publicUrl };
    } catch (error: any) {
        console.error("Error uploading activity image:", error);
        return { error: error.message || "Failed to upload activity image." };
    }
}

export async function getDriversAction(options?: any) {
    try {
        if (options && Object.keys(options).length > 0) {
            const supabase = createAdminClient();
            const { data: drivers, count } = await MasterDataService.getDrivers({ ...options, client: supabase });
            return { success: true, drivers, count };
        }
        const { data: drivers, count } = await getCachedDriversInternal();
        return { success: true, drivers, count };
    } catch (error: any) {
        console.error("Error fetching drivers:", error);
        return { error: error.message || "Failed to load drivers." };
    }
}

export async function saveDriverAction(driver: Driver) {
    try {
        const supabase = createAdminClient();
        const savedId = await MasterDataService.saveDriver(driver, { client: supabase });
        revalidatePath("/admin/master-data");
        return { success: true, savedId };
    } catch (error: any) {
        console.error("Error saving driver:", error);
        return { error: error.message || "Failed to save driver." };
    }
}

export async function getTourGuidesAction(options?: any) {
    try {
        if (options && Object.keys(options).length > 0) {
            const supabase = createAdminClient();
            const { data: guides, count } = await MasterDataService.getTourGuides({ ...options, client: supabase });
            return { success: true, guides, count };
        }
        const { data: guides, count } = await getCachedTourGuidesInternal();
        return { success: true, guides, count };
    } catch (error: any) {
        console.error("Error fetching guides:", error);
        return { error: error.message || "Failed to load guides." };
    }
}

export async function saveTourGuideAction(guide: TourGuide) {
    try {
        const supabase = createAdminClient();
        const savedId = await MasterDataService.saveTourGuide(guide, { client: supabase });
        revalidatePath("/admin/master-data");
        return { success: true, savedId };
    } catch (error: any) {
        console.error("Error saving tour guide:", error);
        return { error: error.message || "Failed to save tour guide." };
    }
}

export async function approvePartnerAction(entityType: 'guide' | 'transport' | 'vehicle' | 'driver', id: string) {
    try {
        const supabase = await createClient();
        const { data: { user } } = await supabase.auth.getUser();
        const adminSupabase = createAdminClient();

        const approverId = user?.id || 'admin';
        const approved = await MasterDataService.approvePartnerRecord(entityType, id, approverId, { client: adminSupabase });

        revalidatePath("/admin/master-data");
        return { success: true, data: approved };
    } catch (error: any) {
        console.error("Error approving partner record:", error);
        return { success: false, error: error.message || "Failed to approve partner record." };
    }
}

export async function uploadPaymentProofAction(formData: FormData) {
    try {
        const file = formData.get("file") as File;
        if (!file) return { error: "No file provided" };
        const buffer = Buffer.from(await file.arrayBuffer());
        const adminSupabase = createAdminClient();
        const fileExt = file.name.split(".").pop() || "bin";
        const fileName = `${Math.random().toString(36).substring(2, 15)}_${Date.now()}.${fileExt}`;
        const { error } = await adminSupabase.storage
            .from("payment-proofs")
            .upload(fileName, buffer, { contentType: file.type || undefined });
        if (error) return { error: error.message };
        const { data } = adminSupabase.storage.from("payment-proofs").getPublicUrl(fileName);
        return { success: true, url: data.publicUrl };
    } catch (error: any) {
        console.error("Error uploading payment proof:", error);
        return { error: error.message || "Failed to upload payment proof." };
    }
}

export async function uploadPartnerImageAction(formData: FormData) {
    try {
        const file = formData.get("file") as File;
        const folder = (formData.get("folder") as string) || "documents";
        if (!file) {
            return { error: "No file provided" };
        }

        const arrayBuffer = await file.arrayBuffer();
        const buffer = Buffer.from(arrayBuffer);

        let optimizedBuffer: Buffer;
        try {
            optimizedBuffer = await sharp(buffer)
                .webp({ quality: 80 })
                .toBuffer();
        } catch {
            optimizedBuffer = buffer;
        }

        const adminSupabase = createAdminClient();
        const fileExt = file.name.split('.').pop() || 'webp';
        const fileName = `${folder}/${Math.random().toString(36).substring(2, 15)}_${Date.now()}.${fileExt}`;

        let bucketName = 'partner-documents';
        let { error: uploadError } = await adminSupabase.storage
            .from(bucketName)
            .upload(fileName, optimizedBuffer, {
                contentType: 'image/webp',
                cacheControl: '3600',
                upsert: true
            });

        if (uploadError) {
            bucketName = 'payment-proofs';
            const fallbackRes = await adminSupabase.storage
                .from(bucketName)
                .upload(fileName, optimizedBuffer, {
                    contentType: 'image/webp',
                    cacheControl: '3600',
                    upsert: true
                });
            if (fallbackRes.error) throw fallbackRes.error;
        }

        const { data } = adminSupabase.storage
            .from(bucketName)
            .getPublicUrl(fileName);

        return { success: true, url: data.publicUrl };
    } catch (error: any) {
        console.error("Error uploading partner image:", error);
        return { error: error.message || "Failed to upload partner image." };
    }
}

export async function getSeamlessConciergeCostItemsAction(options?: any) {
    try {
        if (options && Object.keys(options).filter(k => k !== 'pageSize').length > 0) {
            const supabase = createAdminClient();
            const { data: items, count } = await MasterDataService.getSeamlessConciergeCostItems({ ...options, client: supabase });
            return { success: true, items, count };
        }
        const { data: items, count } = await getCachedSeamlessConciergeItemsInternal();
        return { success: true, items, count };
    } catch (error: any) {
        console.error("Error fetching seamless concierge cost items:", error);
        return { error: error.message || "Failed to load seamless concierge cost items." };
    }
}

export async function getSeamlessConciergeCostItemAction(id: string) {
    try {
        const supabase = createAdminClient();
        const item = await MasterDataService.getSeamlessConciergeCostItem(id, { client: supabase });
        return { success: true, item };
    } catch (error: any) {
        console.error("Error fetching seamless concierge cost item:", error);
        return { error: error.message || "Failed to fetch seamless concierge cost item." };
    }
}

export async function saveSeamlessConciergeCostItemAction(item: SeamlessConciergeCostItem) {
    try {
        const supabase = createAdminClient();
        const savedId = await MasterDataService.saveSeamlessConciergeCostItem(item, { client: supabase });
        revalidatePath("/admin/master-data");
        return { success: true, savedId };
    } catch (error: any) {
        console.error("Error saving seamless concierge cost item:", error);
        return { error: error.message || "Failed to save seamless concierge cost item." };
    }
}

export async function deleteSeamlessConciergeCostItemAction(id: string) {
    try {
        const supabase = createAdminClient();
        await MasterDataService.deleteSeamlessConciergeCostItem(id, { client: supabase });
        revalidatePath("/admin/master-data");
        return { success: true };
    } catch (error: any) {
        console.error("Error deleting seamless concierge cost item:", error);
        return { error: error.message || "Failed to delete seamless concierge cost item." };
    }
}

export async function getTourConciergesAction(tourId: string) {
    try {
        const supabase = createAdminClient();
        const items = await TourConciergeService.getTourConcierges(tourId, supabase);
        return { success: true, items };
    } catch (error: any) {
        console.error("Error fetching tour concierges:", error);
        return { success: true, items: [] };
    }
}

export async function saveTourConciergesAction(tourId: string, items: SaveTourConciergeItemDTO[]) {
    try {
        const supabase = createAdminClient();
        await TourConciergeService.saveTourConcierges(tourId, items, supabase);
        try {
            revalidatePath("/admin-new");
        } catch (revErr) {
            console.warn("revalidatePath warning in saveTourConciergesAction:", revErr);
        }
        return { success: true };
    } catch (error: any) {
        console.error("Error saving tour concierges:", error);
        return { success: false, error: typeof error === 'string' ? error : (error?.message || String(error) || "Failed to save tour concierges.") };
    }
}
export async function getPurchaseOrdersAction(tourId: string) {
    try {
        const pos = await FinanceService.getPurchaseOrdersForTour(tourId);
        return { success: true, pos };
    } catch (error: any) {
        console.error("Error fetching purchase orders:", error);
        return { error: error.message || "Failed to load purchase orders." };
    }
}

export async function getFinalizedActivitiesAction(tourId: string) {
    try {
        const adminSupabase = createAdminClient();
        const { data, error } = await adminSupabase
            .from('daily_activities')
            .select('*')
            .eq('tour_id', tourId)
            .eq('price_finalized', true);

        if (error) throw error;
        return { success: true, activities: data || [] };
    } catch (error: any) {
        console.error("Error fetching finalized activities:", error);
        return { success: false, error: error.message || "Failed to load activities." };
    }
}

export async function getDailyActivitiesAction(tourId: string) {
    try {
        const adminSupabase = createAdminClient();
        const { data, error } = await adminSupabase
            .from('daily_activities')
            .select('*, tour_itineraries(day_number, date)')
            .eq('tour_id', tourId);

        if (error) throw error;

        // Filter out records that are invalid (e.g. missing title or id)
        const filteredData = (data || []).filter((act: any) => {
            const isInvalidActivity = !act.id || !act.title || !act.title.trim();
            return !isInvalidActivity;
        });

        return { success: true, activities: filteredData };
    } catch (error: any) {
        console.error("Error fetching daily activities:", error);
        return { success: false, error: error.message || "Failed to load daily activities." };
    }
}

export async function getItineraryDatesAction(tourId: string) {
    try {
        const adminSupabase = createAdminClient();

        // Query tour_itineraries directly for id, day_number and date
        const { data, error } = await adminSupabase
            .from('tour_itineraries')
            .select('id, day_number, date')
            .eq('tour_id', tourId);

        if (error) throw error;

        const dateMapByDayNumber: Record<number, string> = {};
        const dayToItinIdMap: Record<number, string> = {};
        data?.forEach(ti => {
            if (ti.day_number) {
                if (ti.date) dateMapByDayNumber[ti.day_number] = ti.date;
                if (ti.id) dayToItinIdMap[ti.day_number] = ti.id;
            }
        });

        return {
            success: true,
            dateMapByDayNumber,
            dayToItinIdMap
        };
    } catch (error: any) {
        console.error("Error fetching itinerary dates:", error);
        return { success: false, error: error.message || "Failed to load itinerary dates." };
    }
}


export async function finalizeActivityPricesAction(
    updates: {
        id: string;
        tour_id?: string | null;
        day_number?: number | null;
        price_finalized?: boolean;
        contracted_price?: number | null;
        contracted_total_price?: number | null;
        driver_meal_included?: boolean;
        driver_acc_included?: boolean;
        parking_included?: boolean;
        guide_room_discount?: string | null;
        contracted_fx_rate?: number | null;
        distance?: number | string | null;
    }[]
) {
    try {
        const adminSupabase = createAdminClient();
        const affectedPoIds = new Set<string>();

        for (const update of updates) {
            const dbFields: any = {};
            if (update.price_finalized !== undefined) {
                dbFields.price_finalized = update.price_finalized;
            }
            if (update.contracted_price !== undefined) {
                dbFields.contracted_price = update.contracted_price;
            }
            if (update.contracted_total_price !== undefined) {
                dbFields.contracted_total_price = update.contracted_total_price;
            }
            if (update.driver_meal_included !== undefined) {
                dbFields.driver_meal_included = update.driver_meal_included;
            }
            if (update.driver_acc_included !== undefined) {
                dbFields.driver_acc_included = update.driver_acc_included;
            }
            if (update.parking_included !== undefined) {
                dbFields.parking_included = update.parking_included;
            }
            if (update.guide_room_discount !== undefined) {
                dbFields.guide_room_discount = update.guide_room_discount;
            }
            if (update.distance !== undefined) {
                const parsedDist = update.distance === null || update.distance === ''
                    ? null
                    : (Math.round(parseFloat(String(update.distance).replace(/[^\d.]/g, ''))) || 0);
                dbFields.distance = parsedDist;
            }

            // Agreed USD->LKR rates (manual). LKR amount = saved USD value x rate; never guessed when no rate is entered.
            const lkr = (usd: number | null | undefined, rate: number | null | undefined) =>
                (usd != null && rate != null && Number(rate) > 0) ? Math.round(Number(usd) * Number(rate) * 100) / 100 : null;
            let unitUsd = update.contracted_price !== undefined ? update.contracted_price : update.contracted_total_price;
            let totalUsd = update.contracted_total_price !== undefined ? update.contracted_total_price : update.contracted_price;
            // If only FX rate is being updated (e.g. applying FX rate across all rooms in a booking without changing each room's USD rate),
            // read this activity's existing saved contracted USD prices so LKR is calculated from each room's own contracted rate.
            if (update.contracted_fx_rate !== undefined && unitUsd === undefined && totalUsd === undefined) {
                const { data: existingAct } = await adminSupabase
                    .from('daily_activities')
                    .select('contracted_price, contracted_total_price')
                    .eq('id', update.id)
                    .maybeSingle();
                if (existingAct) {
                    unitUsd = existingAct.contracted_price != null ? Number(existingAct.contracted_price) : (existingAct.contracted_total_price != null ? Number(existingAct.contracted_total_price) : null);
                    totalUsd = existingAct.contracted_total_price != null ? Number(existingAct.contracted_total_price) : (existingAct.contracted_price != null ? Number(existingAct.contracted_price) : null);
                }
            }
            const unitLkr = update.contracted_fx_rate !== undefined ? lkr(unitUsd, update.contracted_fx_rate) : undefined;
            const totalLkr = update.contracted_fx_rate !== undefined ? lkr(totalUsd, update.contracted_fx_rate) : undefined;
            if (update.contracted_fx_rate !== undefined) {
                dbFields.contracted_fx_rate = update.contracted_fx_rate;
                dbFields.contracted_unit_price_lkr = unitLkr;
                dbFields.contracted_total_price_lkr = totalLkr;
            }

            // 1. Update daily_activities table (or resolve travel itinerary_id when update.id is a synthesized transport/vehicle ID)
            let targetActivityId = update.id;
            const { data: updatedActs, error } = await adminSupabase
                .from('daily_activities')
                .update(dbFields)
                .eq('id', update.id)
                .select('id');
            if (error) throw error;

            if (!updatedActs || updatedActs.length === 0) {
                let itinId: string | null = null;
                if (update.tour_id && update.day_number) {
                    const { data: itinByDay } = await adminSupabase
                        .from('tour_itineraries')
                        .select('id')
                        .eq('tour_id', update.tour_id)
                        .eq('day_number', Number(update.day_number))
                        .maybeSingle();
                    itinId = itinByDay?.id || null;
                }
                if (!itinId) {
                    const { data: trRow } = await adminSupabase
                        .from('tour_itinerary_transports')
                        .select('tour_itinerary_id')
                        .eq('id', update.id)
                        .maybeSingle();
                    itinId = trRow?.tour_itinerary_id || (await adminSupabase
                        .from('tour_itinerary_vehicles')
                        .select('tour_itinerary_id')
                        .eq('id', update.id)
                        .maybeSingle()).data?.tour_itinerary_id || null;
                }

                if (itinId) {
                    const { data: dayTravelLegs } = await adminSupabase
                        .from('daily_activities')
                        .select('id')
                        .eq('itinerary_id', itinId)
                        .eq('activity_type', 'travel')
                        .order('created_at', { ascending: true });
                    if (dayTravelLegs && dayTravelLegs.length > 0) {
                        targetActivityId = dayTravelLegs[0].id;
                        await adminSupabase
                            .from('daily_activities')
                            .update(dbFields)
                            .eq('id', dayTravelLegs[0].id);
                        if (dayTravelLegs.length > 1) {
                            const extraLegIds = dayTravelLegs.slice(1).map((l: any) => l.id);
                            const extraFields: any = { price_finalized: true };
                            if (update.contracted_price !== undefined) extraFields.contracted_price = 0;
                            if (update.contracted_total_price !== undefined) extraFields.contracted_total_price = 0;
                            if (update.contracted_fx_rate !== undefined) {
                                extraFields.contracted_fx_rate = update.contracted_fx_rate;
                                extraFields.contracted_unit_price_lkr = 0;
                                extraFields.contracted_total_price_lkr = 0;
                            }
                            await adminSupabase
                                .from('daily_activities')
                                .update(extraFields)
                                .in('id', extraLegIds);
                        }
                    } else {
                        // Rest / standby day (e.g. "Driver and Vehicle Stays") has a vehicle/transport assignment
                        // but no travel row in daily_activities yet — create one so contracted_fx_rate & LKR totals persist.
                        const { data: itinRow } = await adminSupabase
                            .from('tour_itineraries')
                            .select('tour_id, date')
                            .eq('id', itinId)
                            .maybeSingle();
                        if (itinRow?.tour_id) {
                            const { data: insertedLeg, error: insertLegErr } = await adminSupabase
                                .from('daily_activities')
                                .insert({
                                    tour_id: itinRow.tour_id,
                                    itinerary_id: itinId,
                                    activity_type: 'travel',
                                    title: 'Driver and Vehicle Stays',
                                    description: 'We will keep the vehicle for any travel for this date',
                                    location_name: '',
                                    time_start: '12:00:00',
                                    time_end: '12:00:00',
                                    service_date: itinRow.date || null,
                                    quantity: 1,
                                    ...dbFields,
                                })
                                .select('id')
                                .maybeSingle();
                            if (insertLegErr) {
                                console.error('Failed to insert standby travel daily_activity:', insertLegErr);
                            } else if (insertedLeg?.id) {
                                targetActivityId = insertedLeg.id;
                            }
                        }
                    }
                }
            }

            // 2. Sync to purchase_order_items if a PO exists.
            // PO lines are mirrors: price, rate and LKR are copied from what daily_activities now holds
            // (read back after the save), never recomputed, so hotel-selection and finance-controlling always agree.
            const touchesPrice = update.contracted_total_price !== undefined && update.contracted_total_price !== null;
            const touchesFx = update.contracted_fx_rate !== undefined;
            if (touchesPrice || touchesFx) {
                const { data: savedAct } = await adminSupabase
                    .from('daily_activities')
                    .select('contracted_total_price, contracted_fx_rate, contracted_unit_price_lkr, contracted_total_price_lkr, activity_type, tour_id, itinerary_id, tour_itineraries(day_number, tour_id)')
                    .eq('id', targetActivityId)
                    .maybeSingle();

                const poFields: any = {};
                if (touchesPrice) {
                    const newPrice = Number(update.contracted_total_price);
                    poFields.unit_price = newPrice;
                    poFields.total_price = newPrice;
                }
                if (touchesFx) {
                    poFields.fx_rate = savedAct ? (savedAct.contracted_fx_rate ?? null) : (update.contracted_fx_rate ?? null);
                    poFields.unit_price_lkr = savedAct ? (savedAct.contracted_unit_price_lkr ?? null) : (unitLkr ?? null);
                    poFields.total_price_lkr = savedAct ? (savedAct.contracted_total_price_lkr ?? null) : (totalLkr ?? null);
                }

                if (Object.keys(poFields).length > 0) {
                    const targetIds = Array.from(new Set([update.id, targetActivityId]));
                    const { data: directPoItems } = await adminSupabase
                        .from('purchase_order_items')
                        .update(poFields)
                        .in('daily_activity_id', targetIds)
                        .select('purchase_order_id');

                    if (directPoItems) {
                        directPoItems.forEach(item => {
                            if (item.purchase_order_id) affectedPoIds.add(item.purchase_order_id);
                        });
                    }

                    // Also sync transport PO items matching day_number for this tour — ONLY when saving a travel activity!
                    const dayNum = (savedAct as any)?.tour_itineraries?.day_number;
                    const tourIdForTra = savedAct?.tour_id || (savedAct as any)?.tour_itineraries?.tour_id;
                    if (savedAct?.activity_type === 'travel' && dayNum && tourIdForTra) {
                        const { data: transportPos } = await adminSupabase
                            .from('purchase_orders')
                            .select('id')
                            .eq('tour_id', tourIdForTra)
                            .in('vendor_type', ['transport', 'transport_provider']);
                        if (transportPos && transportPos.length > 0) {
                            const traPoIds = transportPos.map((p: any) => p.id);
                            const { data: syncedTraItems } = await adminSupabase
                                .from('purchase_order_items')
                                .update(poFields)
                                .in('purchase_order_id', traPoIds)
                                .eq('day_number', dayNum)
                                .select('purchase_order_id');
                            if (syncedTraItems) {
                                syncedTraItems.forEach(item => {
                                    if (item.purchase_order_id) affectedPoIds.add(item.purchase_order_id);
                                });
                            }
                        }
                    }
                }
            }
        }

        // 3. Recalculate subtotal and total_amount for all affected POs
        for (const poId of Array.from(affectedPoIds)) {
            const { data: items } = await adminSupabase
                .from('purchase_order_items')
                .select('total_price')
                .eq('purchase_order_id', poId);

            const newSubtotal = (items || []).reduce((sum, item) => sum + Number(item.total_price || 0), 0);

            const { data: po } = await adminSupabase
                .from('purchase_orders')
                .select('tax, discount')
                .eq('id', poId)
                .single();

            const newTotal = newSubtotal + Number(po?.tax || 0) - Number(po?.discount || 0);

            await adminSupabase
                .from('purchase_orders')
                .update({ subtotal: newSubtotal, total_amount: newTotal })
                .eq('id', poId);
        }

        // 4. Sync updated prices into tours.planner_data so saveTour and Refresh Data never overwrite them
        if (updates.length > 0) {
            const { data: actSample } = await adminSupabase
                .from('daily_activities')
                .select('tour_id')
                .eq('id', updates[0].id)
                .maybeSingle();

            if (actSample?.tour_id) {
                const { data: tourData } = await adminSupabase
                    .from('tours')
                    .select('planner_data')
                    .eq('id', actSample.tour_id)
                    .single();

                if (tourData?.planner_data) {
                    const pData = tourData.planner_data as any;
                    if (Array.isArray(pData.itinerary)) {
                        let plannerModified = false;
                        const updateMap = new Map(updates.map(u => [u.id, u]));

                        pData.itinerary = pData.itinerary.map((b: any) => {
                            const u = updateMap.get(b.id);
                            if (u) {
                                plannerModified = true;
                                const updatedBlock = { ...b };
                                if (u.contracted_price !== undefined) {
                                    updatedBlock.contractedPrice = u.contracted_price ?? undefined;
                                }
                                if (u.contracted_total_price !== undefined) {
                                    updatedBlock.contractedTotalPrice = u.contracted_total_price ?? undefined;
                                    if (u.contracted_price === undefined) {
                                        updatedBlock.contractedPrice = u.contracted_total_price ?? undefined;
                                    }
                                }
                                if (u.price_finalized !== undefined) {
                                    updatedBlock.priceFinalized = u.price_finalized;
                                }
                                return updatedBlock;
                            }
                            return b;
                        });

                        // Also sync per-room negotiated contracted rates into accommodations[].selectedRooms[]
                        // so split hotel room rows preserve their independent contracted rates across saveTour
                        if (Array.isArray(pData.accommodations)) {
                            pData.accommodations = pData.accommodations.map((acc: any) => {
                                if (!Array.isArray(acc.selectedRooms)) return acc;
                                let accChanged = false;
                                const nextRooms = acc.selectedRooms.map((r: any) => {
                                    const u = r.dailyActivityId ? updateMap.get(r.dailyActivityId) : undefined;
                                    if (u && u.contracted_price !== undefined) {
                                        accChanged = true;
                                        return {
                                            ...r,
                                            contractedPrice: u.contracted_price ?? undefined,
                                            contractedNegotiated: u.contracted_price !== null
                                        };
                                    }
                                    return r;
                                });
                                if (accChanged) {
                                    plannerModified = true;
                                    return { ...acc, selectedRooms: nextRooms };
                                }
                                return acc;
                            });
                        }

                        if (plannerModified) {
                            await adminSupabase
                                .from('tours')
                                .update({ planner_data: pData })
                                .eq('id', actSample.tour_id);
                        }
                    }
                }
            }
        }

        return { success: true };
    } catch (error: any) {
        console.error("Error finalizing prices:", error);
        return { success: false, error: error.message || "Failed to finalize prices." };
    }
}

export async function savePurchaseOrderAction(po: Partial<DBPurchaseOrder>, items: Partial<DBPurchaseOrderItem>[]) {
    try {
        const id = await FinanceService.savePurchaseOrder(po, items);
        return { success: true, id };
    } catch (error: any) {
        console.error("Error saving purchase order:", error);
        return { success: false, error: error.message || "Failed to save purchase order." };
    }
}

export async function deletePurchaseOrderAction(id: string) {
    try {
        await FinanceService.deletePurchaseOrder(id);
        return { success: true };
    } catch (error: any) {
        console.error("Error deleting purchase order:", error);
        return { error: error.message || "Failed to delete purchase order." };
    }
}

export async function deleteDraftPurchaseOrdersAction(tourId: string) {
    try {
        await FinanceService.deleteDraftPurchaseOrdersForTour(tourId);
        return { success: true };
    } catch (error: any) {
        console.error("Error deleting draft purchase orders:", error);
        return { error: error.message || "Failed to delete draft purchase orders." };
    }
}

export async function saveSupplierInvoiceAction(invoice: Partial<DBSupplierInvoice>) {
    try {
        const id = await FinanceService.saveSupplierInvoice(invoice);
        return { success: true, id };
    } catch (error: any) {
        console.error("Error saving supplier invoice:", error);
        return { error: error.message || "Failed to save supplier invoice." };
    }
}

export async function saveSupplierPaymentAction(payment: Partial<DBSupplierPayment>) {
    try {
        const id = await FinanceService.saveSupplierPayment(payment);
        return { success: true, id };
    } catch (error: any) {
        console.error("Error saving supplier payment:", error);
        return { error: error.message || "Failed to save supplier payment." };
    }
}

async function deliverPaymentConfirmationEmail(options: {
    to: string;
    from?: string;
    subject: string;
    body: string;
    slipPath?: string;
}): Promise<{ success: boolean; error?: string }> {
    try {
        const { to, from, subject, body, slipPath } = options;

        const recipients: string[] = [];
        for (const part of (to || '').split(/[;\n]|,(?=(?:[^"]*"[^"]*")*[^"]*$)/)) {
            const trimmed = part.trim();
            if (!trimmed) continue;
            const m = trimmed.match(/<\s*([^<>\s@]+@[^<>\s@]+)\s*>/) || trimmed.match(/([^<>\s,;"']+@[^<>\s,;"']+)/);
            const addr = m ? m[1].trim() : '';
            if (addr && !recipients.some(r => r.toLowerCase() === addr.toLowerCase())) recipients.push(addr);
        }
        if (recipients.length === 0) {
            return { success: false, error: "Recipient email is required." };
        }

        const apiKey = process.env.RESEND_API_KEY;
        if (!apiKey) {
            return { success: false, error: "Resend API key is not configured in .env.local" };
        }

        const contentHtml = `
              <div style="font-size:15px;color:#4a4a4a;line-height:1.7;">${body}</div>
              <p style="margin:32px 0 0;font-size:15px;color:#4a4a4a;line-height:1.7;">
                For any further assistance, please contact us at <a href="mailto:concierge@nilathra.com" style="color:#C9A84C;text-decoration:none;font-weight:600;">concierge@nilathra.com</a>.
              </p>
        `;
        const html = emailService.generateEmailHtml('Payment Confirmation', 'Payment Confirmation', contentHtml);

        const sender = from || process.env.EMAIL_FROM || 'concierge@nilathra.com';
        const basePayload: any = {
            from: sender,
            reply_to: sender,
            subject,
            html
        };

        if (slipPath) {
            const adminSupabase = createAdminClient();
            const { data: blob, error: dlError } = await adminSupabase.storage.from('payslips').download(slipPath);
            if (dlError || !blob) {
                return { success: false, error: "Could not load the payment slip for attachment: " + (dlError?.message || 'file not found') };
            }
            const ext = (slipPath.split('.').pop() || 'webp').toLowerCase();
            basePayload.attachments = [{
                filename: `Payment-Slip.${ext}`,
                content: Buffer.from(await blob.arrayBuffer()).toString('base64')
            }];
        }

        // Split external supplier recipients from internal @nilathra.com addresses.
        // External recipients receive one grouped email; each internal @nilathra.com address
        // receives its own individual send with a unique Message-ID to prevent Cloudflare
        // Email Routing duplicate/loop suppression.
        const externalRecipients = recipients.filter(r => !r.toLowerCase().endsWith('@nilathra.com'));
        const internalRecipients = recipients.filter(r => r.toLowerCase().endsWith('@nilathra.com'));

        const sendViaResend = async (toList: string[]) => {
            const res = await fetch('https://api.resend.com/emails', {
                method: 'POST',
                headers: {
                    'Authorization': `Bearer ${apiKey}`,
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({ ...basePayload, to: toList })
            });
            const resJson = await res.json();
            return { ok: res.ok, resJson };
        };

        const failedMessages: string[] = [];

        if (externalRecipients.length > 0) {
            const extRes = await sendViaResend(externalRecipients);
            if (!extRes.ok) {
                console.error("Resend payment confirmation (external) failed:", extRes.resJson);
                return { success: false, error: extRes.resJson?.message || "Failed to send email via Resend." };
            }
        }

        for (const internalAddr of internalRecipients) {
            const intRes = await sendViaResend([internalAddr]);
            if (!intRes.ok) {
                console.error(`Resend payment confirmation (internal copy to ${internalAddr}) failed:`, intRes.resJson);
                failedMessages.push(`${internalAddr}: ${intRes.resJson?.message || 'Failed'}`);
            }
        }

        if (externalRecipients.length === 0 && failedMessages.length === internalRecipients.length) {
            return { success: false, error: failedMessages.join('; ') || "Failed to send email via Resend." };
        }

        return { success: true };
    } catch (error: any) {
        console.error("Error in sendPaymentConfirmationEmailAction:", error);
        return { success: false, error: error.message || "An unexpected error occurred." };
    }
}

export async function sendPaymentConfirmationEmailAction(options: {
    to: string;
    from?: string;
    subject: string;
    body: string;
    slipPath?: string;
    tourId?: string;
    purchaseOrderId: string;
    supplierInvoiceId?: string | null;
    supplierPaymentId?: string | null;
}) {
    const result = await deliverPaymentConfirmationEmail(options);

    // Track the communication (sent or failed). Logging problems never fail the send.
    try {
        const supabase = await createClient();
        const { data: { user } } = await supabase.auth.getUser();
        const { SupplierPaymentEmailService } = await import('@/services/supplier-payment-email.service');
        await SupplierPaymentEmailService.logEmail({
            tour_id: options.tourId || null,
            purchase_order_id: options.purchaseOrderId,
            supplier_invoice_id: options.supplierInvoiceId || null,
            supplier_payment_id: options.supplierPaymentId || null,
            recipient_email: options.to,
            sender_email: options.from || 'concierge@nilathra.com',
            subject: options.subject,
            body_html: options.body,
            attachment_path: options.slipPath || null,
            status: result.success ? 'Sent' : 'Failed',
            error_message: result.success ? null : (result.error || null),
            sent_by: user ? user.id : null
        });
    } catch (logErr) {
        console.error("Failed to log payment confirmation email:", logErr);
    }

    return result;
}

export async function getSupplierPaymentEmailsForTourAction(tourId: string) {
    try {
        const { SupplierPaymentEmailService } = await import('@/services/supplier-payment-email.service');
        const emails = await SupplierPaymentEmailService.getEmailsForTour(tourId);
        return { success: true, emails };
    } catch (error: any) {
        console.error("Error fetching supplier payment emails:", error);
        return { success: false, error: error.message || "Failed to fetch payment email history.", emails: [] };
    }
}

export async function deleteSupplierPaymentAction(id: string) {
    try {
        await FinanceService.deleteSupplierPayment(id);
        return { success: true };
    } catch (error: any) {
        console.error("Error deleting supplier payment:", error);
        return { success: false, error: error.message || "Failed to delete supplier payment." };
    }
}

export async function deleteSupplierInvoiceAction(id: string) {
    try {
        await FinanceService.deleteSupplierInvoice(id);
        return { success: true };
    } catch (error: any) {
        console.error("Error deleting supplier invoice:", error);
        return { success: false, error: error.message || "Failed to delete supplier invoice." };
    }
}

export async function updateSupplierInvoiceTypeAction(id: string, invoiceType: 'Pro Forma' | 'Final' | 'Signed Voucher' | 'Credit Note' | 'Debit Note') {
    try {
        await FinanceService.updateSupplierInvoiceType(id, invoiceType);
        revalidatePath("/admin-new");
        revalidatePath("/admin/reports/financial");
        return { success: true };
    } catch (error: any) {
        console.error("Error updating supplier invoice type:", error);
        return { success: false, error: error.message || "Failed to update supplier invoice type." };
    }
}

export async function updateSupplierInvoiceStatusAction(
    id: string,
    status: 'Superseded' | 'Confirmed',
    supersededReason?: string | null
) {
    try {
        await FinanceService.updateSupplierInvoiceStatus(id, status, supersededReason);
        revalidatePath("/admin-new");
        revalidatePath("/admin/reports/financial");
        return { success: true };
    } catch (error: any) {
        console.error("Error updating supplier invoice status:", error);
        return { success: false, error: error.message || "Failed to update supplier invoice status." };
    }
}
export async function getExchangeRateAction() {
    try {
        const rate = await CurrencyService.getSriLankaBankBuyingRate();
        return { success: true, rate };
    } catch (error: any) {
        return { success: false, error: error.message };
    }
}

export async function lockTourUsdBuyingRateAction(tourId: string, rate?: number) {
    try {
        const lockedRate = await TourService.lockTourUsdBuyingRate(tourId, rate);
        return { success: true, rate: lockedRate };
    } catch (error: any) {
        return { success: false, error: error.message };
    }
}


export async function getPendingApprovalsAction() {
    try {
        const adminSupabase = createAdminClient();
        const { data, error } = await adminSupabase
            .from('master_data_approvals')
            .select('*')
            .eq('status', 'PENDING')
            .order('created_at', { ascending: false });

        if (error) throw error;

        // Enhance with agent details manually to avoid PostgREST relationship errors
        if (data && data.length > 0) {
            const agentIds = [...new Set(data.map((d: any) => d.requested_by).filter(Boolean))];
            if (agentIds.length > 0) {
                const { data: agents } = await adminSupabase
                    .from('agent_profiles')
                    .select('id, first_name, last_name, phone')
                    .in('id', agentIds);

                const agentMap = (agents || []).reduce((acc: any, curr: any) => {
                    acc[curr.id] = curr;
                    return acc;
                }, {});

                data.forEach((d: any) => {
                    d.agent = agentMap[d.requested_by] || null;
                });
            }
        }

        return { success: true, data };
    } catch (error: any) {
        console.error("Error fetching approvals:", error);
        return { success: false, error: error.message };
    }
}

export async function resolveApprovalAction(id: string, status: 'APPROVED' | 'REJECTED') {
    try {
        const adminSupabase = createAdminClient();
        const serverClient = await createClient();
        const { data: { user } } = await serverClient.auth.getUser();

        // 1. Mark as resolved
        const { error, data: approvalData } = await adminSupabase
            .from('master_data_approvals')
            .update({
                status,
                resolved_at: new Date().toISOString(),
                resolved_by: user?.id || null
            })
            .eq('id', id)
            .select()
            .single();

        if (error) throw error;

        // 2. If approved, apply the proposed_data to the relevant entity table
        if (status === 'APPROVED' && approvalData) {
            const { entity_type, proposed_data } = approvalData;

            try {
                switch (entity_type) {
                    case 'hotel':
                        if (proposed_data.id) {
                            await HotelService.updateHotel(proposed_data, { client: adminSupabase });
                        } else {
                            await HotelService.createHotel(proposed_data, { client: adminSupabase });
                        }
                        break;
                    case 'vendor':
                        await MasterDataService.saveVendor(proposed_data, { client: adminSupabase });
                        break;
                    case 'restaurant':
                        await MasterDataService.saveRestaurant(proposed_data, { client: adminSupabase });
                        break;
                    case 'transport':
                        await MasterDataService.saveTransportProvider(proposed_data, { client: adminSupabase });
                        break;
                    case 'driver':
                        await MasterDataService.saveDriver(proposed_data, { client: adminSupabase });
                        break;
                    case 'guide':
                        await MasterDataService.saveTourGuide(proposed_data, { client: adminSupabase });
                        break;
                    default:
                        console.warn(`Unknown entity type for approval application: ${entity_type}`);
                }
            } catch (applyError: any) {
                console.error("Error applying approved data to entity table:", applyError);
                throw new Error("Approval status updated, but failed to apply changes to database.");
            }
        }

        return { success: true };
    } catch (error: any) {
        console.error("Error resolving approval:", error);
        return { success: false, error: error.message };
    }
}

export async function getToursAction(statuses: string[]) {
    try {
        const tours = await TourService.getToursByStatuses(statuses);
        return { success: true, tours };
    } catch (error: any) {
        console.error("Error fetching tours:", error);
        return { success: false, error: error.message };
    }
}

export async function sendCustomEmailAction(formData: FormData) {
    try {
        const to = formData.get('to') as string;
        const from = formData.get('from') as string;
        const subject = formData.get('subject') as string;
        const body = formData.get('body') as string;
        const files = formData.getAll('attachments') as File[];

        const attachments = [];
        for (const file of files) {
            if (file && file.size > 0) {
                const buffer = Buffer.from(await file.arrayBuffer());
                attachments.push({
                    filename: file.name,
                    content: buffer,
                    contentType: file.type
                });
            }
        }

        const isHtml = /<[a-z][\s\S]*>/i.test(body);
        const contentHtml = `
              <div style="font-size:15px;color:#4a4a4a;line-height:1.7;${isHtml ? '' : 'white-space:pre-wrap;'}">${body}</div>
              
              <p style="margin:32px 0 0;font-size:15px;color:#4a4a4a;line-height:1.7;">
                For any further assistance, please contact us at <a href="mailto:concierge@nilathra.com" style="color:#C9A84C;text-decoration:none;font-weight:600;">concierge@nilathra.com</a>.
              </p>
        `;

        const html = emailService.generateEmailHtml('Concierge Communication', 'Concierge Message', contentHtml);

        await emailService.sendEmail({
            from,
            to,
            subject,
            html,
            text: body,
            attachments
        });

        return { success: true };
    } catch (error: any) {
        console.error("Error sending custom email:", error);
        return { success: false, error: error.message || "Failed to send email." };
    }
}

export async function getEmailTemplatesAction() {
    try {
        await enforcePermission("urn:nilathra:resource:email-templates", "scopes:email-templates:view");
        const templates = await EmailTemplateService.getTemplates();
        return { success: true, templates };
    } catch (error: any) {
        return { success: false, error: error.message };
    }
}

export async function saveEmailTemplateAction(template: EmailTemplate) {
    try {
        await enforcePermission("urn:nilathra:resource:email-templates", "scopes:email-templates:manage");
        await EmailTemplateService.saveTemplate(template);
        revalidatePath("/admin/email-templates");
        return { success: true };
    } catch (error: any) {
        return { success: false, error: error.message };
    }
}

export async function deleteEmailTemplateAction(id: string) {
    try {
        await enforcePermission("urn:nilathra:resource:email-templates", "scopes:email-templates:manage");
        await EmailTemplateService.deleteTemplate(id);
        revalidatePath("/admin/email-templates");
        return { success: true };
    } catch (error: any) {
        return { success: false, error: error.message };
    }
}

export async function getAIRulesAction(tourId?: string) {
    try {
        const rules = await AIService.getRules(tourId);
        return { success: true, rules };
    } catch (error: any) {
        console.error("Error fetching AI rules:", error);
        return { success: false, error: error.message || "Failed to load AI rules." };
    }
}

export async function saveAIRuleAction(rule: AIRule) {
    try {
        await AIService.saveRule(rule);
        return { success: true };
    } catch (error: any) {
        console.error("Error saving AI rule:", error);
        return { success: false, error: error.message || "Failed to save AI rule." };
    }
}

export async function getInboxEmailsAction() {
    try {
        const { gmailService } = await import('@/services/gmail.service');
        const emails = await gmailService.getRecentEmails(30);
        return { success: true, emails };
    } catch (error: any) {
        console.error("Error fetching inbox emails:", error);
        return { success: false, error: error.message || "Failed to fetch inbox emails." };
    }
}

export async function markEmailAsReadAction(messageId: string) {
    try {
        const { gmailService } = await import('@/services/gmail.service');
        await gmailService.markAsRead(messageId);
        return { success: true };
    } catch (error: any) {
        console.error("Error marking email as read:", error);
        return { success: false, error: error.message || "Failed to mark email as read." };
    }
}

export async function replyToInboxEmailAction(threadId: string, to: string, subject: string, originalMessageId: string, replyText: string) {
    try {
        const { gmailService } = await import('@/services/gmail.service');
        const formattedHtml = replyText.replace(/\n/g, '<br/>');
        const success = await gmailService.replyToEmail(threadId, to, subject, originalMessageId, formattedHtml);
        if (!success) throw new Error("Failed to send reply");
        return { success: true };
    } catch (error: any) {
        console.error("Error replying to email:", error);
        return { success: false, error: error.message || "Failed to reply to email." };
    }
}

export async function getRoomMarkupAction() {
    try {
        const adminSupabase = createAdminClient();
        const { data, error } = await adminSupabase.from('app_settings').select('setting_value').eq('setting_key', Settings.Room_Markup).single();
        if (error) return { success: true, markup: 10 }; // Default to 10%
        return { success: true, markup: Number(data.setting_value) };
    } catch (error) {
        return { success: true, markup: 10 };
    }
}

export async function saveRoomMarkupAction(markup: number) {
    try {
        const adminSupabase = createAdminClient();
        const { error } = await adminSupabase.from('app_settings').upsert({ setting_key: Settings.Room_Markup, setting_value: markup });
        if (error) throw error;
        return { success: true };
    } catch (error: any) {
        console.error("Error saving room markup:", error);
        return { success: false, error: error.message };
    }
}

export async function getAppMarkupsAction() {
    try {
        const data = await AppSettingsService.getAppSettings();

        const markups = {
            [Settings.Room_Markup]: 10,
            [Settings.Diver_Markup]: 10,
            [Settings.Restaurant_Markup]: 10,
            [Settings.Tour_Guide_Markup]: 10,
            [Settings.Vendor_Activity_Markup]: 10,
            [Settings.Transport_Markup]: 10,
            [Settings.Regular_Vehicle_Km_Rate]: 0,
            [Settings.Premium_Vehicle_Km_Rate]: 0,
            [Settings.Luxury_Vehicle_Km_Rate]: 0,
            [Settings.Ultra_Vip_Vehicle_Km_Rate]: 0,
            [Settings.Regular_Vehicle_Day_Rate]: 0,
            [Settings.Premium_Vehicle_Day_Rate]: 0,
            [Settings.Luxury_Vehicle_Day_Rate]: 0,
            [Settings.Ultra_Vip_Vehicle_Day_Rate]: 0,
            [Settings.Regular_Chauffeur_Day_Rate]: 0,
            [Settings.Premium_Chauffeur_Day_Rate]: 0,
            [Settings.Luxury_Chauffeur_Day_Rate]: 0,
            [Settings.Ultra_Vip_Chauffeur_Day_Rate]: 0,
            [Settings.Guide_National_Day_Rate]: 0,
            [Settings.Guide_Regular_Day_Rate]: 0,
            [Settings.Guide_Location_Day_Rate]: 0,
            [Settings.Activity_Travel_Prep_Time]: 2,
            [Settings.Daily_Activity_Hours_Limit]: 6,
            [Settings.Activity_Average_Speed_Km]: 30,
            [Settings.Regular_Breakfast_Cost]: 12,
            [Settings.Premium_Breakfast_Cost]: 20,
            [Settings.Luxury_Breakfast_Cost]: 30,
            [Settings.Ultra_Vip_Breakfast_Cost]: 60,
            [Settings.Regular_Lunch_Cost]: 15,
            [Settings.Premium_Lunch_Cost]: 25,
            [Settings.Luxury_Lunch_Cost]: 50,
            [Settings.Ultra_Vip_Lunch_Cost]: 100,
            [Settings.Regular_Dinner_Cost]: 20,
            [Settings.Premium_Dinner_Cost]: 35,
            [Settings.Luxury_Dinner_Cost]: 50,
            [Settings.Ultra_Vip_Dinner_Cost]: 100,
            [Settings.Regular_Service_Fee]: 10,
            [Settings.Premium_Service_Fee]: 20,
            [Settings.Luxury_Service_Fee]: 25,
            [Settings.Ultra_Vip_Service_Fee]: 40,
            [Settings.Regular_Concierge_Cost]: 40,
            [Settings.Premium_Concierge_Cost]: 50,
            [Settings.Luxury_Concierge_Cost]: 100,
            [Settings.Ultra_Vip_Concierge_Cost]: 200,
            [Settings.Policy_Generic]: "",
            [Settings.Policy_Regular]: "",
            [Settings.Policy_Premium]: "",
            [Settings.Policy_Luxury]: "",
            [Settings.Policy_Ultra_Vip]: "",
            [Settings.Policy_Draft]: "",
            [Settings.Address]: "Nilathra Collection (Pvt) Ltd, 2nd Floor, No, Lotus Tower, 275 Nawala Rd, Sri Jayawardenepura Kotte 10250",
            [Settings.Company_Logo]: "",
            [Settings.Bank_Details_Usd]: "Thank you for booking with Nilathra Collection. Payments can be settled via bank transfer.\n\nBank: Hatton National Bank (USD Account)\nAccount Name: Nilathra Collection Pvt Ltd\nAccount Number: 102030405070\nBranch: Colombo Fort\nSWIFT: HNBCLKX",
            [Settings.Bank_Details_Lkr]: "Thank you for booking with Nilathra Collection. Payments can be settled via bank transfer.\n\nBank: Hatton National Bank\nAccount Name: Nilathra Collection Pvt Ltd\nAccount Number: 102030405060\nBranch: Colombo Fort\nSWIFT: HNBCLKX",
            [Settings.Company_Expense_Categories]: COMPANY_EXPENSE_CATEGORIES.join('\n'),
            [Settings.Company_Payment_Receive_Categories]: COMPANY_PAYMENT_RECEIVE_CATEGORIES.join('\n'),
        };

        if (data) {
            data.forEach(item => {
                if (item.setting_key in markups) {
                    if (
                        item.setting_key.startsWith('policy_') ||
                        item.setting_key === 'address' ||
                        item.setting_key === 'company_logo' ||
                        item.setting_key === 'bank_details_usd' ||
                        item.setting_key === 'bank_details_lkr' ||
                        item.setting_key === Settings.Company_Expense_Categories ||
                        item.setting_key === Settings.Company_Payment_Receive_Categories
                    ) {
                        (markups as any)[item.setting_key] = item.setting_value || "";
                    } else {
                        (markups as any)[item.setting_key] = Number(item.setting_value);
                    }
                }
            });
        }

        return { success: true, markups };
    } catch (error) {
        return {
            success: true, markups: {
                [Settings.Room_Markup]: 10,
                [Settings.Diver_Markup]: 10,
                [Settings.Restaurant_Markup]: 10,
                [Settings.Tour_Guide_Markup]: 10,
                [Settings.Vendor_Activity_Markup]: 10,
                [Settings.Transport_Markup]: 10,
                [Settings.Regular_Vehicle_Km_Rate]: 0,
                [Settings.Premium_Vehicle_Km_Rate]: 0,
                [Settings.Luxury_Vehicle_Km_Rate]: 0,
                [Settings.Ultra_Vip_Vehicle_Km_Rate]: 0,
                [Settings.Regular_Vehicle_Day_Rate]: 0,
                [Settings.Premium_Vehicle_Day_Rate]: 0,
                [Settings.Luxury_Vehicle_Day_Rate]: 0,
                [Settings.Ultra_Vip_Vehicle_Day_Rate]: 0,
                [Settings.Regular_Chauffeur_Day_Rate]: 0,
                [Settings.Premium_Chauffeur_Day_Rate]: 0,
                [Settings.Luxury_Chauffeur_Day_Rate]: 0,
                [Settings.Ultra_Vip_Chauffeur_Day_Rate]: 0,
                [Settings.Guide_National_Day_Rate]: 0,
                [Settings.Guide_Regular_Day_Rate]: 0,
                [Settings.Guide_Location_Day_Rate]: 0,
                [Settings.Activity_Travel_Prep_Time]: 2,
                [Settings.Daily_Activity_Hours_Limit]: 6,
                [Settings.Activity_Average_Speed_Km]: 30,
                [Settings.Regular_Breakfast_Cost]: 12,
                [Settings.Premium_Breakfast_Cost]: 20,
                [Settings.Luxury_Breakfast_Cost]: 30,
                [Settings.Ultra_Vip_Breakfast_Cost]: 60,
                [Settings.Regular_Lunch_Cost]: 15,
                [Settings.Premium_Lunch_Cost]: 25,
                [Settings.Luxury_Lunch_Cost]: 50,
                [Settings.Ultra_Vip_Lunch_Cost]: 100,
                [Settings.Regular_Dinner_Cost]: 20,
                [Settings.Premium_Dinner_Cost]: 35,
                [Settings.Luxury_Dinner_Cost]: 50,
                [Settings.Ultra_Vip_Dinner_Cost]: 100,
                [Settings.Regular_Service_Fee]: 10,
                [Settings.Premium_Service_Fee]: 20,
                [Settings.Luxury_Service_Fee]: 25,
                [Settings.Ultra_Vip_Service_Fee]: 40,
                [Settings.Regular_Concierge_Cost]: 40,
                [Settings.Premium_Concierge_Cost]: 50,
                [Settings.Luxury_Concierge_Cost]: 100,
                [Settings.Ultra_Vip_Concierge_Cost]: 200,
                [Settings.Policy_Generic]: "",
                [Settings.Policy_Regular]: "",
                [Settings.Policy_Premium]: "",
                [Settings.Policy_Luxury]: "",
                [Settings.Policy_Ultra_Vip]: "",
                [Settings.Policy_Draft]: "",
                [Settings.Address]: "Nilathra Collection (Pvt) Ltd, 2nd Floor, No, Lotus Tower, 275 Nawala Rd, Sri Jayawardenepura Kotte 10250",
                [Settings.Company_Logo]: "",
                [Settings.Bank_Details_Usd]: "Thank you for booking with Nilathra Collection. Payments can be settled via bank transfer.\n\nBank: Hatton National Bank (USD Account)\nAccount Name: Nilathra Collection Pvt Ltd\nAccount Number: 102030405070\nBranch: Colombo Fort\nSWIFT: HNBCLKX",
                [Settings.Bank_Details_Lkr]: "Thank you for booking with Nilathra Collection. Payments can be settled via bank transfer.\n\nBank: Hatton National Bank\nAccount Name: Nilathra Collection Pvt Ltd\nAccount Number: 102030405060\nBranch: Colombo Fort\nSWIFT: HNBCLKX",
                [Settings.Company_Expense_Categories]: COMPANY_EXPENSE_CATEGORIES.join('\n'),
                [Settings.Company_Payment_Receive_Categories]: COMPANY_PAYMENT_RECEIVE_CATEGORIES.join('\n'),
            }
        };
    }
}

export async function saveAppMarkupsAction(markups: Record<string, any>) {
    try {
        const updates = Object.entries(markups).map(([key, value]) => ({
            setting_key: key,
            setting_value: value !== undefined && value !== null ? value.toString() : ""
        }));
        await AppSettingsService.saveAppSettings(updates);
        return { success: true };
    } catch (error: any) {
        console.error("Error saving markups:", error);
        return { success: false, error: error.message };
    }
}

export async function sendHotelCourtesyHoldEmailAction(options: {
    to: string;
    from?: string;
    subject: string;
    body: string;
    tourId?: string;
    poBlockId?: string;
    vendorId?: string;
    vendorName?: string;
}) {
    try {
        const { to, from, subject, body, tourId, poBlockId, vendorId, vendorName } = options;

        const recipients: string[] = [];
        for (const part of (to || '').split(/[;\n]|,(?=(?:[^"]*"[^"]*")*[^"]*$)/)) {
            const trimmed = part.trim();
            if (!trimmed) continue;
            const m = trimmed.match(/<\s*([^<>\s@]+@[^<>\s@]+)\s*>/) || trimmed.match(/([^<>\s,;"']+@[^<>\s,;"']+)/);
            const addr = m ? m[1].trim() : '';
            if (addr && !recipients.some(r => r.toLowerCase() === addr.toLowerCase())) recipients.push(addr);
        }
        if (recipients.length === 0) {
            return { success: false, error: "Recipient email is required." };
        }

        const apiKey = process.env.RESEND_API_KEY;
        if (!apiKey) {
            return { success: false, error: "Resend API key is not configured in .env.local" };
        }

        const isHtml = /<[a-z][\s\S]*>/i.test(body);
        const contentHtml = `
          <div style="font-size:15px;color:#4a4a4a;line-height:1.7;${isHtml ? '' : 'white-space:pre-wrap;'}">${body}</div>
          <p style="margin:32px 0 0;font-size:15px;color:#4a4a4a;line-height:1.7;">
            For any further assistance, please contact us at <a href="mailto:concierge@nilathra.com" style="color:#C9A84C;text-decoration:none;font-weight:600;">concierge@nilathra.com</a>.
          </p>
        `;
        const html = emailService.generateEmailHtml('Courtesy Room Hold Request', 'Courtesy Room Hold Request', contentHtml);
        const sender = from || process.env.EMAIL_FROM || 'concierge@nilathra.com';

        const res = await fetch('https://api.resend.com/emails', {
            method: 'POST',
            headers: {
                'Authorization': `Bearer ${apiKey}`,
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({
                from: sender,
                to: recipients,
                subject,
                html,
            }),
        });

        const resJson = await res.json();
        if (!res.ok) {
            console.error("Resend courtesy hold email delivery failed:", resJson);
            return { success: false, error: resJson.message || "Failed to send email via Resend." };
        }

        // Record in RFQ & RFP Email Dispatch History (tour_rfq_emails)
        let loggedToHistory = false;
        if (tourId) {
            try {
                let sentBy: string | undefined;
                try {
                    const supabase = await createClient();
                    const { data: { user } } = await supabase.auth.getUser();
                    sentBy = user?.id;
                } catch {
                    // ignore auth lookup failure
                }

                let resolvedPoBlockId = poBlockId || undefined;
                if (!resolvedPoBlockId && (vendorId || vendorName)) {
                    try {
                        const blocks = await POBlockService.getPOBlocksForTour(tourId);
                        const hotelBlocks = (blocks || []).filter(
                            (b: any) => b?.block_type === 'sleep' || b?.block_type === 'hotel'
                        );
                        const normName = (vendorName || '').trim().toLowerCase();
                        const matched =
                            (vendorId
                                ? hotelBlocks.find((b: any) =>
                                    (b?.daily_activities || []).some((da: any) => da?.hotel_id === vendorId)
                                )
                                : undefined) ||
                            (normName
                                ? hotelBlocks.find(
                                    (b: any) =>
                                        String(b?.name || '').toLowerCase().includes(normName) ||
                                        (b?.daily_activities || []).some(
                                            (da: any) => String(da?.title || '').trim().toLowerCase() === normName
                                        )
                                )
                                : undefined);
                        if (matched?.id) {
                            resolvedPoBlockId = matched.id;
                        }
                    } catch (resolveErr) {
                        console.error("Failed to resolve po_block_id for courtesy hold email:", resolveErr);
                    }
                }

                await VendorEmailHistoryService.logRfqEmail({
                    tour_id: tourId,
                    vendor_id: vendorId || undefined,
                    vendor_name: vendorName || undefined,
                    vendor_type: 'hotel',
                    recipient_email: recipients.join(', '),
                    sender_email: sender,
                    subject,
                    body_html: html,
                    attachments: [],
                    sent_by: sentBy,
                    po_block_id: resolvedPoBlockId,
                });
                loggedToHistory = true;
            } catch (logErr) {
                console.error("Failed to log courtesy hold email to dispatch history:", logErr);
            }
        }

        return { success: true, data: resJson, loggedToHistory };
    } catch (error: any) {
        console.error("Error sending courtesy hold email:", error);
        return { success: false, error: error.message || "Failed to send courtesy hold email." };
    }
}

export async function sendHotelGuestListEmailAction(options: {
    to: string;
    cc?: string;
    from?: string;
    subject: string;
    htmlBody: string;
    xlsxBase64?: string;
    xlsxFilename?: string;
    tourId?: string;
    poBlockId?: string;
    vendorId?: string;
    vendorName?: string;
    vendorType?: 'hotel' | 'vendor' | 'transport_provider' | 'tour_guide' | 'driver' | 'restaurant';
}) {
    try {
        const { to, cc, from, subject, htmlBody, xlsxBase64, xlsxFilename, tourId, poBlockId, vendorId, vendorName, vendorType = 'hotel' } = options;

        const parseRecipients = (raw?: string): string[] => {
            const list: string[] = [];
            for (const part of (raw || '').split(/[;\n]|,(?=(?:[^"]*"[^"]*")*[^"]*$)/)) {
                const trimmed = part.trim();
                if (!trimmed) continue;
                const m = trimmed.match(/<\s*([^<>\s@]+@[^<>\s@]+)\s*>/) || trimmed.match(/([^<>\s,;"']+@[^<>\s,;"']+)/);
                const addr = m ? m[1].trim() : '';
                if (addr && !list.some(r => r.toLowerCase() === addr.toLowerCase())) list.push(addr);
            }
            return list;
        };

        const recipients = parseRecipients(to);
        if (recipients.length === 0) {
            return { success: false, error: "Recipient hotel email is required." };
        }
        const ccRecipients = parseRecipients(cc);

        const apiKey = process.env.RESEND_API_KEY;
        if (!apiKey) {
            return { success: false, error: "Resend API key is not configured in .env.local" };
        }

        const contentHtml = `
          <div style="font-size:14px;color:#374151;line-height:1.65;">${htmlBody}</div>
          <p style="margin:28px 0 0;font-size:14px;color:#4a4a4a;line-height:1.65;">
            For any further assistance, please contact us at <a href="mailto:concierge@nilathra.com" style="color:#C9A84C;text-decoration:none;font-weight:600;">concierge@nilathra.com</a>.
          </p>
        `;
        const html = emailService.generateEmailHtml('Guest Details & Rooming List', 'Guest Details & Rooming List', contentHtml);
        const sender = from || process.env.EMAIL_FROM || 'concierge@nilathra.com';

        const attachments: Array<{ filename: string; content: string }> = [];
        if (xlsxBase64 && xlsxFilename) {
            attachments.push({
                filename: xlsxFilename,
                content: xlsxBase64,
            });
        }

        const payload: Record<string, any> = {
            from: sender,
            to: recipients,
            subject,
            html,
        };
        if (ccRecipients.length > 0) {
            payload.cc = ccRecipients;
        }
        if (attachments.length > 0) {
            payload.attachments = attachments;
        }

        const res = await fetch('https://api.resend.com/emails', {
            method: 'POST',
            headers: {
                'Authorization': `Bearer ${apiKey}`,
                'Content-Type': 'application/json',
            },
            body: JSON.stringify(payload),
        });

        const resJson = await res.json();
        if (!res.ok) {
            console.error("Resend hotel guest list email delivery failed:", resJson);
            return { success: false, error: resJson.message || "Failed to send email via Resend." };
        }

        // Record in RFQ & RFP Email Dispatch History (tour_rfq_emails)
        let loggedToHistory = false;
        if (tourId) {
            try {
                let sentBy: string | undefined;
                try {
                    const supabase = await createClient();
                    const { data: { user } } = await supabase.auth.getUser();
                    sentBy = user?.id;
                } catch {
                    // ignore auth lookup failure
                }

                // Resolve po_block_id server-side if not provided by caller (e.g. sent from Tourist Data tab)
                let resolvedPoBlockId = poBlockId || undefined;
                if (!resolvedPoBlockId && (vendorId || vendorName)) {
                    try {
                        const blocks = await POBlockService.getPOBlocksForTour(tourId);
                        const hotelBlocks = (blocks || []).filter(
                            (b: any) => b?.block_type === 'sleep' || b?.block_type === 'hotel'
                        );
                        const normName = (vendorName || '').trim().toLowerCase();
                        const matched =
                            (vendorId
                                ? hotelBlocks.find((b: any) =>
                                    (b?.daily_activities || []).some((da: any) => da?.hotel_id === vendorId)
                                )
                                : undefined) ||
                            (normName
                                ? hotelBlocks.find(
                                    (b: any) =>
                                        String(b?.name || '').toLowerCase().includes(normName) ||
                                        (b?.daily_activities || []).some(
                                            (da: any) => String(da?.title || '').trim().toLowerCase() === normName
                                        )
                                )
                                : undefined);
                        if (matched?.id) {
                            resolvedPoBlockId = matched.id;
                        }
                    } catch (resolveErr) {
                        console.error("Failed to resolve po_block_id for guest details email:", resolveErr);
                    }
                }

                await VendorEmailHistoryService.logRfqEmail({
                    tour_id: tourId,
                    vendor_id: vendorId || undefined,
                    vendor_name: vendorName || undefined,
                    vendor_type: vendorType || 'hotel',
                    recipient_email: recipients.join(', '),
                    sender_email: sender,
                    subject,
                    body_html: html,
                    attachments: xlsxFilename ? [{ filename: xlsxFilename }] : [],
                    sent_by: sentBy,
                    po_block_id: resolvedPoBlockId,
                });
                loggedToHistory = true;
            } catch (logErr) {
                console.error("Failed to log guest details email to dispatch history:", logErr);
            }
        }

        return { success: true, data: resJson, loggedToHistory };
    } catch (error: any) {
        console.error("Error sending hotel guest list email:", error);
        return { success: false, error: error.message || "Failed to send hotel guest list email." };
    }
}

export async function sendPurchaseOrderCancellationEmailAction(options: {
    to: string;
    from?: string;
    subject: string;
    body: string;
    poId: string;
    reason: string;
    sendEmail?: boolean;
}) {
    try {
        const { to, from, subject, body, poId, reason, sendEmail = true } = options;

        if (!poId) {
            return { success: false, error: "Purchase Order ID is required." };
        }

        let resJson: any = null;

        if (sendEmail) {
            const recipients: string[] = [];
            for (const part of (to || '').split(/[;\n]|,(?=(?:[^"]*"[^"]*")*[^"]*$)/)) {
                const trimmed = part.trim();
                if (!trimmed) continue;
                const m = trimmed.match(/<\s*([^<>\s@]+@[^<>\s@]+)\s*>/) || trimmed.match(/([^<>\s,;"']+@[^<>\s,;"']+)/);
                const addr = m ? m[1].trim() : '';
                if (addr && !recipients.some(r => r.toLowerCase() === addr.toLowerCase())) recipients.push(addr);
            }
            if (recipients.length === 0) {
                return { success: false, error: "Recipient email is required to send the cancellation notice." };
            }

            const apiKey = process.env.RESEND_API_KEY;
            if (!apiKey) {
                return { success: false, error: "Resend API key is not configured in .env.local" };
            }

            const isHtml = /<[a-z][\s\S]*>/i.test(body);
            const contentHtml = `
              <div style="font-size:15px;color:#4a4a4a;line-height:1.7;${isHtml ? '' : 'white-space:pre-wrap;'}">${body}</div>
              <p style="margin:32px 0 0;font-size:15px;color:#4a4a4a;line-height:1.7;">
                For any further assistance, please contact us at <a href="mailto:concierge@nilathra.com" style="color:#C9A84C;text-decoration:none;font-weight:600;">concierge@nilathra.com</a>.
              </p>
            `;
            const html = emailService.generateEmailHtml('Purchase Order Cancellation', 'Purchase Order Cancellation', contentHtml);
            const sender = from || process.env.EMAIL_FROM || 'concierge@nilathra.com';

            const res = await fetch('https://api.resend.com/emails', {
                method: 'POST',
                headers: {
                    'Authorization': `Bearer ${apiKey}`,
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                    from: sender,
                    to: recipients,
                    subject,
                    html,
                }),
            });

            resJson = await res.json();
            if (!res.ok) {
                console.error("Resend PO cancellation email delivery failed:", resJson);
                return { success: false, error: resJson.message || "Failed to send cancellation email via Resend." };
            }
        }

        const noteSuffix = sendEmail ? `${reason.trim() || 'Cancelled'} (Cancellation email sent to ${to})` : `${reason.trim() || 'Cancelled'} (Cancelled internally without email)`;
        await FinanceService.cancelPurchaseOrder(poId, noteSuffix);

        return { success: true, data: resJson };
    } catch (error: any) {
        console.error("Error cancelling Purchase Order:", error);
        return { success: false, error: error.message || "Failed to cancel Purchase Order." };
    }
}

export async function sendPurchaseOrderEmailAction(options: {
    to: string;
    from?: string;
    subject: string;
    body: string;
    pdfBase64: string;
    pdfFilename: string;
    poId?: string;
    sentToName?: string;
}) {
    try {
        const { to, from, subject, body, pdfBase64, pdfFilename, poId, sentToName } = options;

        // Accepts "Name <a@b.com>; Name <c@d.com>" as well as "a@b.com, c@d.com":
        // pull out the actual addresses (angle-bracket form wins) and de-duplicate.
        const recipients: string[] = [];
        for (const part of (to || '').split(/[;\n]|,(?=(?:[^"]*"[^"]*")*[^"]*$)/)) {
            const trimmed = part.trim();
            if (!trimmed) continue;
            const m = trimmed.match(/<\s*([^<>\s@]+@[^<>\s@]+)\s*>/) || trimmed.match(/([^<>\s,;"']+@[^<>\s,;"']+)/);
            const addr = m ? m[1].trim() : '';
            if (addr && !recipients.some(r => r.toLowerCase() === addr.toLowerCase())) recipients.push(addr);
        }
        if (recipients.length === 0) {
            return { success: false, error: "Recipient email is required." };
        }

        const apiKey = process.env.RESEND_API_KEY;
        if (!apiKey) {
            return { success: false, error: "Resend API key is not configured in .env.local" };
        }

        // Wrap the body in standard Nilathra email HTML template
        const isHtml = /<[a-z][\s\S]*>/i.test(body);
        const contentHtml = `
              <div style="font-size:15px;color:#4a4a4a;line-height:1.7;${isHtml ? '' : 'white-space:pre-wrap;'}">${body}</div>
              
              <p style="margin:32px 0 0;font-size:15px;color:#4a4a4a;line-height:1.7;">
                For any further assistance, please contact us at <a href="mailto:concierge@nilathra.com" style="color:#C9A84C;text-decoration:none;font-weight:600;">concierge@nilathra.com</a>.
              </p>
        `;
        const html = emailService.generateEmailHtml('Purchase Order', 'Purchase Order', contentHtml);

        const sender = from || process.env.EMAIL_FROM || 'concierge@nilathra.com';

        const emailPayload: any = {
            from: sender,
            to: recipients,
            subject: subject,
            html: html
        };

        if (pdfBase64 && pdfFilename) {
            emailPayload.attachments = [
                {
                    filename: pdfFilename,
                    content: pdfBase64
                }
            ];
        }

        const res = await fetch('https://api.resend.com/emails', {
            method: 'POST',
            headers: {
                'Authorization': `Bearer ${apiKey}`,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify(emailPayload)
        });

        const resJson = await res.json();

        if (!res.ok) {
            console.error("Resend email delivery failed:", resJson);
            return { success: false, error: resJson.message || "Failed to send email via Resend." };
        }

        // Update PO status and tracking fields in Supabase if poId is provided
        if (poId) {
            await FinanceService.updatePOEmailSentStatus(poId, to, sentToName || null, new Date().toISOString());
            if (pdfBase64) {
                try {
                    const adminSupabase = createAdminClient();
                    const pdfBuffer = Buffer.from(pdfBase64, 'base64');
                    await adminSupabase.storage
                        .from('payslips')
                        .upload(`po-pdfs/${poId}.pdf`, pdfBuffer, {
                            contentType: 'application/pdf',
                            cacheControl: '3600',
                            upsert: true,
                        });
                } catch (storageErr) {
                    console.warn("Could not archive PO PDF in storage:", storageErr);
                }
            }
        }

        return { success: true };
    } catch (error: any) {
        console.error("Error in sendPurchaseOrderEmailAction:", error);
        return { success: false, error: error.message || "An unexpected error occurred." };
    }
}

export async function createQuotationRequestAction(dto: CreateQuotationRequestDTO) {
    try {
        const supabase = await createClient();
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) return { success: false, error: "Not authenticated" };

        const quote = await QuotationService.createQuotationRequest(dto, user.id);
        return { success: true, quote };
    } catch (error: any) {
        console.error("Error in createQuotationRequestAction:", error);
        return { success: false, error: error.message || "Failed to create quotation request." };
    }
}

export async function getQuotationRequestsForActivityAction(dailyActivityId: string) {
    try {
        const quotes = await QuotationService.getQuotationRequestsForActivity(dailyActivityId);
        return { success: true, quotes };
    } catch (error: any) {
        console.error("Error in getQuotationRequestsForActivityAction:", error);
        return { success: false, error: error.message || "Failed to fetch quotation requests." };
    }
}

export async function getQuotationRequestsForTourAction(tourId: string) {
    try {
        const quotes = await QuotationService.getQuotationRequestsForTour(tourId);
        return { success: true, quotes };
    } catch (error: any) {
        console.error("Error in getQuotationRequestsForTourAction:", error);
        return { success: false, error: error.message || "Failed to fetch tour quotation requests." };
    }
}

export async function updateQuotationAction(id: string, updates: UpdateQuotationDTO) {
    try {
        const quote = await QuotationService.updateQuotation(id, updates);
        return { success: true, quote };
    } catch (error: any) {
        console.error("Error in updateQuotationAction:", error);
        return { success: false, error: error.message || "Failed to update quotation request." };
    }
}

export async function selectQuotationAction(quoteId: string, dailyActivityId: string) {
    try {
        const quote = await QuotationService.selectQuotation(quoteId, dailyActivityId);
        return { success: true, quote };
    } catch (error: any) {
        console.error("Error in selectQuotationAction:", error);
        return { success: false, error: error.message || "Failed to select quotation." };
    }
}

export async function createVendorBookingAction(dto: CreateVendorBookingDTO) {
    try {
        console.log("createVendorBookingAction DTO RECEIVED:", JSON.stringify(dto, null, 2));
        const booking = await VendorBookingService.createBookingRequest(dto);
        revalidatePath("/admin-new");
        return { success: true, booking };
    } catch (error: any) {
        console.error("Error in createVendorBookingAction:", error);
        return { success: false, error: error.message || "Failed to create booking." };
    }
}

export async function amendHotelPurchaseOrderAction(params: {
    poId: string;
    tourId: string;
    vendorName: string;
    dailyActivityIds: string[];
    discount?: number;
    tax?: number;
    notes?: string;
    amendmentReason?: string;
}) {
    try {
        const purchaseOrder = await VendorBookingService.amendHotelPurchaseOrder(params);
        revalidatePath("/admin-new");
        return { success: true, purchaseOrder };
    } catch (error: any) {
        console.error("Error in amendHotelPurchaseOrderAction:", error);
        return { success: false, error: error.message || "Failed to amend Purchase Order." };
    }
}

export async function getNextPoNumberAction(vendorType?: string) {
    try {
        const poNumber = await PoNumberService.getNextPoNumber(vendorType);
        return { success: true, poNumber };
    } catch (error: any) {
        console.error("Error in getNextPoNumberAction:", error);
        return { success: false, error: error.message || "Failed to get next PO number." };
    }
}

export async function getTourCodeAction(tourId: string) {
    try {
        const tourCode = await PoNumberService.getTourCode(tourId);
        return { success: true, tourCode };
    } catch (error: any) {
        console.error("Error in getTourCodeAction:", error);
        return { success: false, error: error.message || "Failed to get tour code." };
    }
}

export async function getVendorBookingsAction(tourId: string) {
    try {
        const bookings = await VendorBookingService.getBookingsForTour(tourId);
        return { success: true, bookings };
    } catch (error: any) {
        console.error("Error in getVendorBookingsAction:", error);
        return { success: false, error: error.message || "Failed to fetch bookings." };
    }
}

export async function updateVendorBookingStatusAction(dto: UpdateBookingStatusDTO) {
    try {
        const booking = await VendorBookingService.updateBookingStatus(dto);
        revalidatePath("/admin-new");
        return { success: true, booking };
    } catch (error: any) {
        console.error("Error in updateVendorBookingStatusAction:", error);
        return { success: false, error: error.message || "Failed to update booking status." };
    }
}

export async function confirmFinalVendorBookingAction(bookingId: string) {
    try {
        await VendorBookingService.confirmFinalVendor(bookingId);
        revalidatePath("/admin-new");
        return { success: true };
    } catch (error: any) {
        console.error("Error in confirmFinalVendorBookingAction:", error);
        return { success: false, error: error.message || "Failed to finalize booking." };
    }
}

export async function cancelVendorBookingAction(bookingId: string, reason?: string) {
    try {
        await VendorBookingService.cancelBooking(bookingId, reason);
        revalidatePath("/admin-new");
        return { success: true };
    } catch (error: any) {
        console.error("Error in cancelVendorBookingAction:", error);
        return { success: false, error: error.message || "Failed to cancel booking." };
    }
}

export async function getRfqEmailBodyAction(emailId: string) {
    try {
        const body = await VendorEmailHistoryService.getRfqEmailBody(emailId);
        return { success: true, body };
    } catch (error: any) {
        console.error("Error in getRfqEmailBodyAction:", error);
        return { success: false, error: error.message || "Failed to fetch RFQ email body." };
    }
}

export async function getRfpEmailBodyAction(emailId: string) {
    try {
        const body = await VendorEmailHistoryService.getRfpEmailBody(emailId);
        return { success: true, body };
    } catch (error: any) {
        console.error("Error in getRfpEmailBodyAction:", error);
        return { success: false, error: error.message || "Failed to fetch RFP email body." };
    }
}

export async function getDraftVersionsAction(tourId: string) {
    try {
        const versions = await ItineraryDraftService.getDraftVersions(tourId);
        return { success: true, versions };
    } catch (error: any) {
        console.error("Error in getDraftVersionsAction:", error);
        return { success: false, error: error.message || "Failed to fetch draft versions." };
    }
}

export async function saveDraftVersionAction(
    tourId: string,
    itineraryData: InternalItineraryBlock[],
    label: string | null,
    versionId?: string | null,
    parentVersionId?: string | null,
    counts?: {
        adults: number;
        children: number;
        infants: number;
        single_rooms: number;
        double_rooms: number;
        triple_rooms: number;
        family_rooms: number;
    }
) {
    try {
        const supabase = await createClient();
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) return { success: false, error: "Not authenticated" };

        const version = await ItineraryDraftService.saveDraftVersion(
            tourId,
            itineraryData,
            label,
            user.id,
            versionId || null,
            parentVersionId || null,
            counts
        );
        return { success: true, version };
    } catch (error: any) {
        console.error("Error in saveDraftVersionAction:", error);
        return { success: false, error: error.stack || error.message || "Failed to save draft version." };
    }
}

export async function acquireItineraryLockAction(tourId: string, lockDurationMinutes: number = 5) {
    try {
        const supabase = await createClient();
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) return { success: false, error: "Not authenticated" };

        const lock = await ItineraryDraftService.acquireLock(tourId, user.id, lockDurationMinutes);
        if (!lock) {
            const activeLock = await ItineraryDraftService.checkLockStatus(tourId);
            let ownerName = "another planner";
            if (activeLock) {
                const adminSupabase = createAdminClient();
                const { data: profile } = await adminSupabase
                    .from('agent_profiles')
                    .select('first_name, last_name')
                    .eq('id', activeLock.locked_by)
                    .maybeSingle();
                if (profile) {
                    ownerName = `${profile.first_name || ''} ${profile.last_name || ''}`.trim() || "another planner";
                }
            }
            return { success: true, acquired: false, message: `Itinerary is locked by ${ownerName}.` };
        }
        return { success: true, acquired: true, lock };
    } catch (error: any) {
        console.error("Error in acquireItineraryLockAction:", error);
        return { success: false, error: error.message || "Failed to acquire lock." };
    }
}

export async function refreshItineraryLockAction(tourId: string, lockDurationMinutes: number = 5) {
    try {
        const supabase = await createClient();
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) return { success: false, error: "Not authenticated" };

        const lock = await ItineraryDraftService.refreshLock(tourId, user.id, lockDurationMinutes);
        if (!lock) {
            return { success: true, refreshed: false, message: "Lock not found or owned by someone else." };
        }
        return { success: true, refreshed: true, lock };
    } catch (error: any) {
        console.error("Error in refreshItineraryLockAction:", error);
        return { success: false, error: error.message || "Failed to refresh lock." };
    }
}

export async function releaseItineraryLockAction(tourId: string) {
    try {
        const supabase = await createClient();
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) return { success: false, error: "Not authenticated" };

        await ItineraryDraftService.releaseLock(tourId, user.id);
        return { success: true };
    } catch (error: any) {
        console.error("Error in releaseItineraryLockAction:", error);
        return { success: false, error: error.message || "Failed to release lock." };
    }
}

export async function checkItineraryLockStatusAction(tourId: string) {
    try {
        const lock = await ItineraryDraftService.checkLockStatus(tourId);
        if (lock) {
            const adminSupabase = createAdminClient();
            const { data: profile } = await adminSupabase
                .from('agent_profiles')
                .select('first_name, last_name')
                .eq('id', lock.locked_by)
                .maybeSingle();
            const ownerName = profile ? `${profile.first_name || ''} ${profile.last_name || ''}`.trim() : null;
            return { success: true, lock, ownerName };
        }
        return { success: true, lock: null };
    } catch (error: any) {
        console.error("Error in checkItineraryLockStatusAction:", error);
        return { success: false, error: error.message || "Failed to check lock status." };
    }
}

export async function getDraftVersionAction(versionId: string) {
    try {
        const version = await ItineraryDraftService.getDraftVersion(versionId);
        return { success: true, version };
    } catch (error: any) {
        console.error("Error in getDraftVersionAction:", error);
        return { success: false, error: error.message || "Failed to fetch draft version." };
    }
}

export async function logSharedEmailAction(
    tourId: string,
    recipientEmail: string,
    senderEmail: string,
    subject: string,
    bodyHtml: string,
    attachments: string[],
    type?: string
) {
    try {
        const supabase = await createClient();
        const { data: { user } } = await supabase.auth.getUser();
        const sentBy = user ? user.id : undefined;

        const logId = await TourSharedEmailService.logSharedEmail({
            tour_id: tourId,
            recipient_email: recipientEmail,
            sender_email: senderEmail,
            subject: subject,
            body_html: bodyHtml,
            attachments: attachments,
            sent_by: sentBy,
            type: type
        });

        return { success: true, logId };
    } catch (error: any) {
        console.error("Error in logSharedEmailAction:", error);
        return { success: false, error: error.message || "Failed to log shared email." };
    }
}

export async function getSharedEmailsAction(tourId: string) {
    try {
        const emails = await TourSharedEmailService.getSharedEmailsByTourId(tourId);
        return { success: true, emails };
    } catch (error: any) {
        console.error("Error in getSharedEmailsAction:", error);
        return { success: false, error: error.message || "Failed to fetch shared emails." };
    }
}

export async function getHotelRfqTemplateAction() {
    try {
        const adminSupabase = createAdminClient();
        const { data, error } = await adminSupabase
            .from('email_templates')
            .select('*')
            .eq('name', 'Request For Quote')
            .maybeSingle();
        if (error) throw error;
        return { success: true, template: data };
    } catch (error: any) {
        console.error("Error fetching RFQ template:", error);
        return { success: false, error: error.message };
    }
}

export async function getRestaurantRfqTemplateAction() {
    try {
        const adminSupabase = createAdminClient();
        const { data, error } = await adminSupabase
            .from('email_templates')
            .select('*')
            .eq('name', 'Request for Quote - Restaurant')
            .maybeSingle();
        if (error) throw error;
        return { success: true, template: data };
    } catch (error: any) {
        console.error("Error fetching Restaurant RFQ template:", error);
        return { success: false, error: error.message };
    }
}

export async function getTransportRfqTemplateAction(tourId: string) {
    try {
        const adminSupabase = createAdminClient();

        // The canonical transport RFQ template.
        // All {{placeholders}} are replaced client-side in handleOpenRfqModal.
        const TRANSPORT_RFQ_TEMPLATE_SUBJECT =
            `Request for Quotation – Transport Services | {{Transport Provider Name}}`;

        const TRANSPORT_RFQ_TEMPLATE_BODY = `
<p style="margin:0 0 14px;font-family:sans-serif;font-size:13px;color:#1B3A2D;">
  Dear <strong>{{Transport Provider Name}}</strong> Team,
</p>
<p style="margin:0 0 14px;font-family:sans-serif;font-size:13px;color:#333;">
  On behalf of <strong>Nilathra Collection</strong>, we are writing to request a formal quotation
  for transport services required for an upcoming guest itinerary. We would appreciate your best
  available rate for dedicated transport services as detailed below.
</p>

<!-- ─── Guest Occupancy ──────────────────────────────────────────────────── -->
<div style="background-color:#F5F3EF;border:1px solid #E6E4E0;border-radius:10px;padding:14px 18px;margin:0 0 16px;">
  <p style="margin:0 0 4px;font-family:sans-serif;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.06em;color:#1B3A2D;">
    Guest Occupancy / Passengers
  </p>
  <p style="margin:0;font-family:sans-serif;font-size:13px;font-weight:600;color:#333;">
    {{Pax}}
  </p>
</div>

<!-- ─── Vehicle Requirements ─────────────────────────────────────────────── -->
<div style="background-color:#F5F3EF;border:1px solid #E6E4E0;border-radius:10px;padding:16px 18px;margin:0 0 16px;">
  <p style="margin:0 0 10px;font-family:sans-serif;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.06em;color:#1B3A2D;">
    Vehicle Specifications & Requirements
  </p>
  {{Vehicle Specifications Table}}
</div>

<!-- ─── Chauffeur Requirements ────────────────────────────────────────────── -->
<div style="background-color:#F5F3EF;border:1px solid #E6E4E0;border-radius:10px;padding:16px 18px;margin:0 0 16px;">
  <p style="margin:0 0 10px;font-family:sans-serif;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.06em;color:#1B3A2D;">
    Chauffeur Requirements
  </p>
  <table style="width:100%;border-collapse:collapse;font-family:sans-serif;font-size:12px;color:#333;">
    <tbody>
      <tr>
        <td style="padding:5px 8px;width:45%;color:#555;font-weight:600;">Chauffeur Required</td>
        <td style="padding:5px 8px;">{{Chauffeur Required}}</td>
      </tr>
      <tr style="background-color:#FAFAF9;">
        <td style="padding:5px 8px;color:#555;font-weight:600;">English Speaking</td>
        <td style="padding:5px 8px;">{{English Speaking}}</td>
      </tr>
      <tr>
        <td style="padding:5px 8px;color:#555;font-weight:600;">Other Languages</td>
        <td style="padding:5px 8px;">{{Other Languages}}</td>
      </tr>
      <tr style="background-color:#FAFAF9;">
        <td style="padding:5px 8px;color:#555;font-weight:600;">Driver Accommodation</td>
        <td style="padding:5px 8px;">{{Driver Accommodation}}</td>
      </tr>
      <tr>
        <td style="padding:5px 8px;color:#555;font-weight:600;">Driver Meals</td>
        <td style="padding:5px 8px;">{{Meal Price}}</td>
      </tr>
    </tbody>
  </table>
</div>

<!-- ─── Itinerary / Route Schedule ───────────────────────────────────────── -->
<div style="background-color:#F5F3EF;border:1px solid #E6E4E0;border-radius:10px;padding:16px 18px;margin:0 0 16px;">
  <p style="margin:0 0 10px;font-family:sans-serif;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.06em;color:#1B3A2D;">
    Daily Transport Route Schedule
  </p>
  {{Itinerary Details}}
</div>

<!-- ─── Pricing Request ──────────────────────────────────────────────────── -->
<p style="font-family:sans-serif;font-size:13px;color:#333;margin:0 0 10px;">
  Please provide your best competitive rate <strong>per day</strong> inclusive of fuel,
  tolls, and driver allowances as applicable. Kindly also indicate any additional charges
  for excess kilometres beyond your standard daily inclusion, and confirm availability for
  the dates above.
</p>
<p style="font-family:sans-serif;font-size:13px;color:#333;margin:0 0 16px;">
  Please reply at your earliest convenience so we may confirm arrangements for our guest.
</p>

<p style="font-family:sans-serif;font-size:13px;color:#333;margin:0;">
  Warm regards,<br />
  <strong>{{Agent Name}}</strong><br />
  Nilathra Collection — Concierge Operations<br />
  <span style="color:#888;font-size:11px;">concierge@nilathra.com</span>
</p>
`.trim();

        const [templateResult, tourResult] = await Promise.all([
            adminSupabase
                .from('email_templates')
                .select('*')
                .eq('name', 'Request for Quote - Transport')
                .maybeSingle(),
            adminSupabase
                .from('tours')
                .select('total_km')
                .eq('id', tourId)
                .maybeSingle()
        ]);
        if (templateResult.error) throw templateResult.error;
        if (tourResult.error) throw tourResult.error;

        const dbTemplate = templateResult.data;

        // Detect whether the DB row is missing or still contains guide-specific
        // content (copied from the guide RFQ template).
        const body = (dbTemplate?.body_html || '').toLowerCase();
        const isStale = !dbTemplate ||
            !body.includes('{{pax}}') ||
            !body.includes('{{vehicle specifications table}}') ||
            body.includes('tour guide services') ||
            body.includes('professional tour guide') ||
            body.includes('guide services for the following') ||
            body.includes('{{guide name}}');

        if (isStale) {
            if (dbTemplate?.id) {
                // Row exists but has stale content — update it
                await adminSupabase
                    .from('email_templates')
                    .update({
                        subject: TRANSPORT_RFQ_TEMPLATE_SUBJECT,
                        body_html: TRANSPORT_RFQ_TEMPLATE_BODY,
                    })
                    .eq('id', dbTemplate.id);
            } else {
                // No row yet — insert one
                await adminSupabase
                    .from('email_templates')
                    .insert({
                        name: 'Request for Quote - Transport',
                        subject: TRANSPORT_RFQ_TEMPLATE_SUBJECT,
                        body_html: TRANSPORT_RFQ_TEMPLATE_BODY,
                    });
            }

            return {
                success: true,
                template: {
                    name: 'Request for Quote - Transport',
                    subject: TRANSPORT_RFQ_TEMPLATE_SUBJECT,
                    body_html: TRANSPORT_RFQ_TEMPLATE_BODY,
                },
                total_km: tourResult.data?.total_km || 0
            };
        }

        return {
            success: true,
            template: {
                name: 'Request for Quote - Transport',
                subject: TRANSPORT_RFQ_TEMPLATE_SUBJECT,
                body_html: TRANSPORT_RFQ_TEMPLATE_BODY,
            },
            total_km: tourResult.data?.total_km || 0
        };

    } catch (error: any) {
        console.error('Error fetching Transport RFQ template and tour info:', error);
        return { success: false, error: error.message };
    }
}



export async function getGuideRfqTemplateAction() {
    try {
        const adminSupabase = createAdminClient();
        const { data, error } = await adminSupabase
            .from('email_templates')
            .select('*')
            .eq('name', 'Request for Quote - Guide')
            .maybeSingle();
        if (error) throw error;
        return { success: true, template: data };
    } catch (error: any) {
        console.error("Error fetching Guide RFQ template:", error);
        return { success: false, error: error.message };
    }
}

export async function getDriverRfqTemplateAction() {
    try {
        const adminSupabase = createAdminClient();

        const DRIVER_RFQ_TEMPLATE_SUBJECT =
            `Request for Quotation – Driver Services | {{Driver Name}}`;

        const DRIVER_RFQ_TEMPLATE_BODY = `
<p style="margin:0 0 14px;font-family:sans-serif;font-size:13px;color:#1B3A2D;">
  Dear <strong>{{Driver Name}}</strong>,
</p>
<p style="margin:0 0 14px;font-family:sans-serif;font-size:13px;color:#333;">
  On behalf of <strong>Nilathra Collection</strong>, we are writing to request your formal rate quotation 
  for driver services to accompany our guest(s) for the assigned period below.
</p>

<!-- ─── Guest Occupancy ──────────────────────────────────────────────────── -->
<div style="background-color:#F5F3EF;border:1px solid #E6E4E0;border-radius:10px;padding:14px 18px;margin:0 0 16px;">
  <p style="margin:0 0 4px;font-family:sans-serif;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.06em;color:#1B3A2D;">
    Guest Occupancy / Passengers
  </p>
  <p style="margin:0;font-family:sans-serif;font-size:13px;font-weight:600;color:#333;">
    {{Pax}}
  </p>
</div>

<!-- ─── Assignment Dates ────────────────────────────────────────────────── -->
<div style="background-color:#F5F3EF;border:1px solid #E6E4E0;border-radius:10px;padding:14px 18px;margin:0 0 16px;">
  <p style="margin:0 0 4px;font-family:sans-serif;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.06em;color:#1B3A2D;">
    Assignment Period
  </p>
  <p style="margin:0;font-family:sans-serif;font-size:13px;font-weight:600;color:#333;">
    {{Start Date}} to {{End Date}} ({{Duration}} Days)
  </p>
</div>

<!-- ─── Itinerary / Route Schedule ───────────────────────────────────────── -->
<div style="background-color:#F5F3EF;border:1px solid #E6E4E0;border-radius:10px;padding:16px 18px;margin:0 0 16px;">
  <p style="margin:0 0 10px;font-family:sans-serif;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.06em;color:#1B3A2D;">
    Assigned Tour Schedule & Destinations
  </p>
  {{Itinerary Details}}
</div>

<!-- ─── Pricing Request ──────────────────────────────────────────────────── -->
<p style="font-family:sans-serif;font-size:13px;color:#333;margin:0 0 10px;">
  Please reply with your best per-day rate quotation for this assignment, including any details regarding fuel, 
  accommodation, and meal allowances if applicable.
</p>
<p style="font-family:sans-serif;font-size:13px;color:#333;margin:0 0 16px;">
  We look forward to receiving your quote at your earliest convenience.
</p>

<p style="font-family:sans-serif;font-size:13px;color:#333;margin:0;">
  Warm regards,<br />
  <strong>{{Agent Name}}</strong><br />
  Nilathra Collection — Concierge Operations<br />
  <span style="color:#888;font-size:11px;">concierge@nilathra.com</span>
</p>
`.trim();

        const { data: dbTemplate, error } = await adminSupabase
            .from('email_templates')
            .select('*')
            .eq('name', 'Request for Quote - Driver')
            .maybeSingle();

        if (error) throw error;

        if (!dbTemplate || !dbTemplate.body_html || !dbTemplate.body_html.includes('{{Driver Name}}')) {
            if (dbTemplate?.id) {
                await adminSupabase
                    .from('email_templates')
                    .update({
                        subject: DRIVER_RFQ_TEMPLATE_SUBJECT,
                        body_html: DRIVER_RFQ_TEMPLATE_BODY
                    })
                    .eq('id', dbTemplate.id);
            } else {
                await adminSupabase
                    .from('email_templates')
                    .insert({
                        name: 'Request for Quote - Driver',
                        subject: DRIVER_RFQ_TEMPLATE_SUBJECT,
                        body_html: DRIVER_RFQ_TEMPLATE_BODY
                    });
            }
            return {
                success: true,
                template: {
                    name: 'Request for Quote - Driver',
                    subject: DRIVER_RFQ_TEMPLATE_SUBJECT,
                    body_html: DRIVER_RFQ_TEMPLATE_BODY
                }
            };
        }

        return { success: true, template: dbTemplate };
    } catch (error: any) {
        console.error("Error fetching Driver RFQ template:", error);
        return { success: false, error: error.message };
    }
}

export async function getGuideRfqDetailsAction(tourId: string) {
    try {
        const supabase = createAdminClient();

        // 1. Fetch tour details
        const { data: tour, error: tourErr } = await supabase
            .from('tours')
            .select('start_date, end_date, request_id')
            .eq('id', tourId)
            .single();
        if (tourErr) throw tourErr;
        if (!tour) throw new Error("Tour not found");

        let requestDetails = {
            duration_nights: 0,
            duration_days: 0,
            adults: 2,
            children: 0,
            infants: 0
        };

        // 2. Fetch request details if request_id exists
        if (tour.request_id) {
            const { data: req, error: reqErr } = await supabase
                .from('requests')
                .select('duration_nights, adults, children, infants')
                .eq('id', tour.request_id)
                .single();
            if (reqErr) {
                console.error("Error fetching request details:", reqErr);
            } else if (req) {
                requestDetails = {
                    duration_nights: req.duration_nights || 0,
                    duration_days: (req.duration_nights || 0) + (tour.start_date ? 1 : 0),
                    adults: req.adults ?? 2,
                    children: req.children ?? 0,
                    infants: req.infants ?? 0
                };
            }
        }

        // 3. Fetch sleep activities
        const { data: sleepActs, error: sleepErr } = await supabase
            .from('daily_activities')
            .select(`
                id,
                location_name,
                tour_itineraries!inner (
                    day_number,
                    date
                )
            `)
            .eq('tour_id', tourId)
            .eq('activity_type', 'sleep');

        if (sleepErr) {
            console.error("Error fetching sleep activities:", sleepErr);
        }

        // Map and sort by day_number
        const sortedSleepStays = (sleepActs || [])
            .map((act: any) => ({
                day_number: act.tour_itineraries?.day_number || 0,
                date: act.tour_itineraries?.date || '',
                location_name: act.location_name || ''
            }))
            .sort((a: any, b: any) => a.day_number - b.day_number);

        return {
            success: true,
            tour: {
                start_date: tour.start_date,
                end_date: tour.end_date
            },
            request: requestDetails,
            sleepStays: sortedSleepStays
        };
    } catch (error: any) {
        console.error("Error in getGuideRfqDetailsAction:", error);
        return { success: false, error: error.message };
    }
}

export async function sendHotelRfqEmailAction(options: {
    to: string;
    from?: string;
    subject: string;
    body: string;
    pdfBase64?: string;
    pdfFilename?: string;
    quotationRequestId?: string;
}) {
    try {
        const { to, from, subject, body, pdfBase64, pdfFilename, quotationRequestId } = options;
        const recipients = (to || '').split(/[,;]/).map(e => e.trim()).filter(Boolean);
        if (recipients.length === 0) {
            return { success: false, error: "Recipient email is required." };
        }
        const invalidRecipient = recipients.find(e => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e));
        if (invalidRecipient) {
            return { success: false, error: `Invalid email address: ${invalidRecipient}` };
        }
        const apiKey = process.env.RESEND_API_KEY;
        if (!apiKey) {
            return { success: false, error: "Resend API key is not configured in .env.local" };
        }

        const isHtml = /<[a-z][\s\S]*>/i.test(body);
        const contentHtml = `
              <div style="font-size:15px;color:#4a4a4a;line-height:1.7;${isHtml ? '' : 'white-space:pre-wrap;'}">${body}</div>
              
              <p style="margin:32px 0 0;font-size:15px;color:#4a4a4a;line-height:1.7;">
                For any further assistance, please contact us at <a href="mailto:concierge@nilathra.com" style="color:#C9A84C;text-decoration:none;font-weight:600;">concierge@nilathra.com</a>.
              </p>
        `;
        const html = emailService.generateEmailHtml('Request for Quotation', 'Request for Quotation', contentHtml);
        const sender = from || process.env.EMAIL_FROM || 'concierge@nilathra.com';

        const attachments = [];
        if (pdfBase64 && pdfFilename) {
            attachments.push({
                filename: pdfFilename,
                content: pdfBase64
            });
        }

        const res = await fetch('https://api.resend.com/emails', {
            method: 'POST',
            headers: {
                'Authorization': `Bearer ${apiKey}`,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                from: sender,
                to: recipients,
                subject: subject,
                html: html,
                attachments
            })
        });

        const resJson = await res.json();
        if (!res.ok) {
            console.error("Resend email delivery failed:", resJson);
            return { success: false, error: resJson.message || "Failed to send email via Resend." };
        }

        if (quotationRequestId) {
            const adminSupabase = createAdminClient();
            await adminSupabase
                .from('quotation_request')
                .update({ status: 'Sent', updated_at: new Date().toISOString() })
                .eq('id', quotationRequestId);
        }

        return { success: true };
    } catch (error: any) {
        console.error("Error in sendHotelRfqEmailAction:", error);
        return { success: false, error: error.message || "An unexpected error occurred." };
    }
}

export async function sendCustomerInvoiceEmailAction(options: {
    to: string;
    from?: string;
    subject: string;
    body: string;
    invoiceId?: string;
    pdfBase64?: string;
    pdfFilename?: string;
}) {
    try {
        const { to, from, subject, body, invoiceId, pdfBase64, pdfFilename } = options;
        if (!to) {
            return { success: false, error: "Recipient email is required." };
        }
        const apiKey = process.env.RESEND_API_KEY;
        const sender = from || process.env.EMAIL_FROM || 'concierge@nilathra.com';

        const isHtml = /<[a-z][\s\S]*>/i.test(body);
        const contentHtml = `
            <div style="font-size:15px;color:#4a4a4a;line-height:1.7;${isHtml ? '' : 'white-space:pre-wrap;'}">${body}</div>
            <p style="margin:32px 0 0;font-size:15px;color:#4a4a4a;line-height:1.7;">
              For any questions regarding your invoice or itinerary, please contact your concierge team at <a href="mailto:concierge@nilathra.com" style="color:#C9A84C;text-decoration:none;font-weight:600;">concierge@nilathra.com</a>.
            </p>
        `;
        const html = emailService.generateEmailHtml('Customer Invoice', 'Customer Invoice', contentHtml);

        const attachments: any[] = [];
        if (pdfBase64 && pdfFilename) {
            attachments.push({
                filename: pdfFilename,
                content: pdfBase64
            });
        }

        if (apiKey) {
            const res = await fetch('https://api.resend.com/emails', {
                method: 'POST',
                headers: {
                    'Authorization': `Bearer ${apiKey}`,
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    from: sender,
                    to: to,
                    subject: subject,
                    html: html,
                    attachments
                })
            });

            const resJson = await res.json();
            if (!res.ok) {
                console.error("Resend email delivery failed:", resJson);
                await emailService.sendEmail({ to, from: sender, subject, html, attachments });
            }
        } else {
            await emailService.sendEmail({ to, from: sender, subject, html, attachments });
        }

        return { success: true };
    } catch (error: any) {
        console.error("Error in sendCustomerInvoiceEmailAction:", error);
        return { success: false, error: error.message || "An unexpected error occurred." };
    }
}

export async function changeHotelDatabaseAction(
    tourId: string,
    stayIds: string[],
    newHotelId: string,
    selectedRooms: any[],
    targetPoBlockId?: string
) {
    try {
        await TourService.updateChangedHotel(tourId, stayIds, newHotelId, selectedRooms, targetPoBlockId);
        revalidatePath(`/admin-new`);
        return { success: true };
    } catch (error: any) {
        console.error("Error in changeHotelDatabaseAction:", error);
        return { success: false, error: error.message || "Failed to update changed hotel details." };
    }
}

export async function changeRestaurantAction(
    tourId: string,
    mealActivityIds: string[],
    newRestaurantId: string
) {
    try {
        await TourService.updateChangedRestaurant(tourId, mealActivityIds, newRestaurantId);
        revalidatePath(`/admin-new`);
        return { success: true };
    } catch (error: any) {
        console.error("Error in changeRestaurantAction:", error);
        return { success: false, error: error.message || "Failed to update restaurant assignment." };
    }
}

export async function changeVendorAction(
    tourId: string,
    activityIds: string[],
    newVendorId: string
) {
    try {
        await TourService.updateChangedVendor(tourId, activityIds, newVendorId);
        revalidatePath(`/admin-new`);
        return { success: true };
    } catch (error: any) {
        console.error("Error in changeVendorAction:", error);
        return { success: false, error: error.message || "Failed to update vendor assignment." };
    }
}

export async function changeTransportProviderAction(
    tourId: string,
    travelActivityIds: string[],
    newProviderId: string
) {
    try {
        await TourService.updateChangedTransportProvider(tourId, travelActivityIds, newProviderId);
        revalidatePath(`/admin-new`);
        return { success: true };
    } catch (error: any) {
        console.error("Error in changeTransportProviderAction:", error);
        return { success: false, error: error.message || "Failed to update transport provider assignment." };
    }
}

export async function changeGuideAction(
    tourId: string,
    oldGuideId: string,
    newGuideId: string
) {
    try {
        await TourService.updateChangedGuide(tourId, oldGuideId, newGuideId);
        revalidatePath(`/admin-new`);
        return { success: true };
    } catch (error: any) {
        console.error("Error in changeGuideAction:", error);
        return { success: false, error: error.message || "Failed to update guide assignment." };
    }
}

export async function changeDriverAction(
    tourId: string,
    oldDriverId: string,
    newDriverId: string
) {
    try {
        await TourService.updateChangedDriver(tourId, oldDriverId, newDriverId);
        revalidatePath(`/admin-new`);
        return { success: true };
    } catch (error: any) {
        console.error("Error in changeDriverAction:", error);
        return { success: false, error: error.message || "Failed to update driver assignment." };
    }
}


export async function logRfqEmailAction(
    tourId: string,
    vendorId: string | null,
    recipientEmail: string,
    senderEmail: string,
    subject: string,
    bodyHtml: string,
    attachments: any,
    quotationRequestId?: string,
    poBlockId?: string,
    vendorName?: string | null,
    vendorType?: string | null
) {
    try {
        console.log("logRfqEmailAction RECEIVED poBlockId:", poBlockId);
        const supabase = await createClient();
        const { data: { user } } = await supabase.auth.getUser();
        const sentBy = user ? user.id : undefined;

        const logId = await VendorEmailHistoryService.logRfqEmail({
            tour_id: tourId,
            vendor_id: vendorId || undefined,
            vendor_name: vendorName || undefined,
            vendor_type: vendorType || undefined,
            recipient_email: recipientEmail,
            sender_email: senderEmail,
            subject: subject,
            body_html: bodyHtml,
            attachments: attachments,
            sent_by: sentBy,
            daily_activity_vendor_id: quotationRequestId,
            po_block_id: poBlockId
        } as any);

        return { success: true, logId };
    } catch (error: any) {
        console.error("Error in logRfqEmailAction:", error);
        return { success: false, error: error.message || "Failed to log RFQ email." };
    }
}

export async function getRfqEmailsForTourAction(tourId: string) {
    try {
        const emails = await VendorEmailHistoryService.getRfqEmailsByTourId(tourId);
        return { success: true, emails };
    } catch (error: any) {
        console.error("Error in getRfqEmailsForTourAction:", error);
        return { success: false, error: error.message || "Failed to fetch RFQ emails." };
    }
}

export async function logRfpEmailAction(
    tourId: string,
    purchaseOrderId: string | null,
    recipientEmail: string,
    senderEmail: string,
    subject: string,
    bodyHtml: string,
    attachments: any,
    poBlockId?: string,
    vendorId?: string | null,
    vendorName?: string | null,
    vendorType?: string | null
) {
    try {
        console.log("logRfpEmailAction RECEIVED poBlockId:", poBlockId);
        const supabase = await createClient();
        const { data: { user } } = await supabase.auth.getUser();
        const sentBy = user ? user.id : undefined;

        const logId = await VendorEmailHistoryService.logRfpEmail({
            tour_id: tourId,
            purchase_order_id: purchaseOrderId || undefined,
            vendor_id: vendorId || undefined,
            vendor_name: vendorName || undefined,
            vendor_type: vendorType || undefined,
            recipient_email: recipientEmail,
            sender_email: senderEmail,
            subject: subject,
            body_html: bodyHtml,
            attachments: attachments,
            sent_by: sentBy,
            po_block_id: poBlockId
        } as any);

        return { success: true, logId };
    } catch (error: any) {
        console.error("Error in logRfpEmailAction:", error);
        return { success: false, error: error.message || "Failed to log RFP email." };
    }
}

export async function getRfpEmailsForTourAction(tourId: string) {
    try {
        const emails = await VendorEmailHistoryService.getRfpEmailsByTourId(tourId);
        return { success: true, emails };
    } catch (error: any) {
        console.error("Error in getRfpEmailsForTourAction:", error);
        return { success: false, error: error.message || "Failed to fetch RFP emails." };
    }
}

export async function updatePurchaseOrderAction(poId: string, updates: any) {
    try {
        await FinanceService.updatePurchaseOrderDetails(poId, updates);
        revalidatePath("/admin-new");
        return { success: true };
    } catch (error: any) {
        console.error("Error in updatePurchaseOrderAction:", error);
        return { success: false, error: error.message || "Failed to update PO details." };
    }
}

export async function addPoVariationAction(params: {
    poId: string;
    description: string;
    supplierAmount: number;
    supplierCurrency: 'USD' | 'LKR';
    fxRate?: number;
    chargeMode: 'absorb' | 'charge_customer';
    customerChargedUsd?: number;
    notes?: string;
}) {
    try {
        const result = await FinanceService.addPoVariationLine(params);
        revalidatePath("/admin-new");
        revalidatePath("/admin/payment-receive");
        revalidatePath("/admin/reports/financial");
        return { success: true, ...result };
    } catch (error: any) {
        console.error("Error in addPoVariationAction:", error);
        return { success: false, error: error.message || "Failed to add PO extra/variation." };
    }
}

export async function updatePoVariationAction(params: {
    poId: string;
    itemId: string;
    description: string;
    supplierAmount: number;
    supplierCurrency: 'USD' | 'LKR';
    fxRate?: number;
    notes?: string;
}) {
    try {
        const result = await FinanceService.updatePoVariationLine(params);
        revalidatePath("/admin-new");
        revalidatePath("/admin/reports/financial");
        return { success: true, ...result };
    } catch (error: any) {
        console.error("Error in updatePoVariationAction:", error);
        return { success: false, error: error.message || "Failed to update PO variation." };
    }
}

export async function deletePoVariationAction(poId: string, itemId: string) {
    try {
        const result = await FinanceService.deletePoVariationLine(poId, itemId);
        revalidatePath("/admin-new");
        revalidatePath("/admin/reports/financial");
        return { success: true, ...result };
    } catch (error: any) {
        console.error("Error in deletePoVariationAction:", error);
        return { success: false, error: error.message || "Failed to delete PO variation." };
    }
}

export async function createSupplementaryCustomerInvoiceAction(params: {
    tourId: string;
    description: string;
    chargedAmountUsd: number;
    poNumber?: string;
    vendorName?: string;
    notes?: string;
}) {
    try {
        const invoice = await CustomerInvoiceService.createSupplementaryInvoice(params);
        revalidatePath("/admin-new");
        revalidatePath("/admin/payment-receive");
        revalidatePath("/admin/reports/financial");
        return { success: true, invoice };
    } catch (error: any) {
        console.error("Error in createSupplementaryCustomerInvoiceAction:", error);
        return { success: false, error: error.message || "Failed to create supplementary customer invoice." };
    }
}

export async function createCustomerAdjustmentInvoiceAction(params: {
    tourId: string;
    lines: Array<{
        description: string;
        amount: number;
        poNumber?: string;
    }>;
    notes?: string;
    replaceUnpaidInvoiceId?: string;
}) {
    try {
        const invoice = await CustomerInvoiceService.createAdjustmentSettlementInvoice(params);
        revalidatePath("/admin-new");
        revalidatePath("/admin/payment-receive");
        revalidatePath("/admin/reports/financial");
        return { success: true, invoice };
    } catch (error: any) {
        console.error("Error in createCustomerAdjustmentInvoiceAction:", error);
        return { success: false, error: error.message || "Failed to create customer adjustment statement." };
    }
}

export async function createSupplementaryHotelPoAction(params: {
    tourId: string;
    hotelId?: string | null;
    hotelName: string;
    checkInDate: string;
    nights: number;
    rooms: number;
    roomAndMealDetails?: string;
    contractedRatePerRoomNight: number;
    supplierCurrency: 'USD' | 'LKR';
    fxRate?: number;
    chargeMode: 'absorb' | 'charge_customer';
    customerChargedUsd?: number;
    notes?: string;
}) {
    try {
        const result = await FinanceService.createSupplementaryHotelPo(params);
        revalidatePath("/admin-new");
        revalidatePath("/admin/payment-receive");
        revalidatePath("/admin/reports/financial");
        return { success: true, ...result };
    } catch (error: any) {
        console.error("Error in createSupplementaryHotelPoAction:", error);
        return { success: false, error: error.message || "Failed to create supplementary hotel PO." };
    }
}

export async function getTourExpensesAction(tourId: string) {
    try {
        const expenses = await TourExpenseService.getExpensesForTour(tourId);
        return { success: true, expenses };
    } catch (error: any) {
        console.error("Error in getTourExpensesAction:", error);
        return { success: false, error: error.message || "Failed to load tour expenses." };
    }
}

export async function saveTourExpenseAction(expense: TourExpenseDTO) {
    try {
        const id = await TourExpenseService.saveExpense(expense);
        revalidatePath("/admin-new");
        return { success: true, id };
    } catch (error: any) {
        console.error("Error in saveTourExpenseAction:", error);
        return { success: false, error: error.message || "Failed to save tour expense." };
    }
}

export async function deleteTourExpenseAction(id: string) {
    try {
        await TourExpenseService.deleteExpense(id);
        revalidatePath("/admin-new");
        return { success: true };
    } catch (error: any) {
        console.error("Error in deleteTourExpenseAction:", error);
        return { success: false, error: error.message || "Failed to delete tour expense." };
    }
}

export async function previewCustomerInvoiceAction(tourId: string, options: any) {
    try {
        const items = await CustomerInvoiceService.previewInvoiceItems(tourId, options);
        return { success: true, items };
    } catch (error: any) {
        console.error("Error in previewCustomerInvoiceAction:", error);
        return { success: false, error: error.message || "Failed to preview customer invoice." };
    }
}

export async function generateCustomerInvoiceAction(dto: any) {
    try {
        const invoice = await CustomerInvoiceService.generateCustomerInvoice(dto);
        revalidatePath("/admin-new");
        return { success: true, invoice };
    } catch (error: any) {
        console.error("Error in generateCustomerInvoiceAction:", error);
        return { success: false, error: error.message || "Failed to generate customer invoice." };
    }
}

export async function getCustomerInvoicesAction(tourId: string) {
    try {
        const invoices = await CustomerInvoiceService.getCustomerInvoices(tourId);
        return { success: true, invoices };
    } catch (error: any) {
        console.error("Error in getCustomerInvoicesAction:", error);
        return { success: false, error: error.message || "Failed to retrieve customer invoices." };
    }
}

export async function getCustomerAdvancePaymentsAction(tourId: string) {
    try {
        const payments = await CustomerInvoiceService.getCustomerAdvancePayments(tourId);
        return { success: true, payments };
    } catch (error: any) {
        console.error("Error in getCustomerAdvancePaymentsAction:", error);
        return { success: false, error: error.message || "Failed to retrieve customer advance payments." };
    }
}

export async function deleteCustomerInvoiceAction(invoiceId: string) {
    try {
        await CustomerInvoiceService.deleteCustomerInvoice(invoiceId);
        revalidatePath("/admin-new");
        return { success: true };
    } catch (error: any) {
        console.error("Error in deleteCustomerInvoiceAction:", error);
        return { success: false, error: error.message || "Failed to delete customer invoice." };
    }
}

export async function registerCustomerPaymentAction(dto: any) {
    try {
        const payment = await CustomerInvoiceService.registerCustomerPayment(dto);
        revalidatePath("/admin-new");
        return { success: true, payment };
    } catch (error: any) {
        console.error("Error in registerCustomerPaymentAction:", error);
        return { success: false, error: error.message || "Failed to register customer payment." };
    }
}

export async function updateCustomerInvoiceDiscountAction(invoiceId: string, discountAmount: number) {
    try {
        const invoice = await CustomerInvoiceService.updateCustomerInvoiceDiscount(invoiceId, discountAmount);
        revalidatePath("/admin-new");
        return { success: true, invoice };
    } catch (error: any) {
        console.error("Error in updateCustomerInvoiceDiscountAction:", error);
        return { success: false, error: error.message || "Failed to update invoice discount." };
    }
}

export async function updateEmailProposalAction(
    id: string,
    isRfq: boolean,
    updates: {
        status?: string;
        quoted_price?: number | null;
        updated_at?: string | null;
        notes?: string | null;
        selected_vendor?: boolean;
    }
) {
    try {
        const clientSupabase = await createClient();
        const { data: { user } } = await clientSupabase.auth.getUser();
        if (!user) return { success: false, error: "Not authenticated" };

        const supabase = createAdminClient();
        const tableName = isRfq ? 'tour_rfq_emails' : 'tour_rfp_emails';

        // Always stamp updated_at when saving changes
        const payload = { ...updates, updated_at: new Date().toISOString() };

        // 1. Update the email record
        const { data: updated, error: updateErr } = await supabase
            .from(tableName)
            .update(payload)
            .eq('id', id)
            .select()
            .single();

        if (updateErr) throw updateErr;

        // 2. If status was changed to Selected OR selected_vendor was set to true:
        if (updates.status === 'Selected' || updates.selected_vendor === true) {
            const poBlockId = updated.po_block_id;
            if (poBlockId) {
                // A. Reset selection on other RFQ/RFP emails for this PO Block
                const { error: resetErr } = await supabase
                    .from(tableName)
                    .update({ selected_vendor: false, status: 'Sent' })
                    .eq('po_block_id', poBlockId)
                    .neq('id', id);

                if (resetErr) throw resetErr;

                // B. Fetch PO block to check its block_type and find daily activity mappings
                const { data: block, error: blockErr } = await supabase
                    .from('po_blocks')
                    .select('*')
                    .eq('id', poBlockId)
                    .single();

                if (!blockErr && block) {
                    // Fetch mapped daily activities
                    const { data: mappings } = await supabase
                        .from('po_block_daily_activities')
                        .select('daily_activity_id')
                        .eq('po_block_id', poBlockId);

                    const activityIds = mappings?.map(m => m.daily_activity_id) || [];
                    if (activityIds.length > 0) {
                        const actUpdates: any = {};
                        if (block.block_type === 'sleep' || block.block_type === 'accommodation') {
                            actUpdates.hotel_id = updated.vendor_id;
                        } else if (block.block_type === 'meal') {
                            actUpdates.restaurant_id = updated.vendor_id;
                        } else if (block.block_type === 'activity') {
                            actUpdates.vendor_id = updated.vendor_id;
                        }

                        if (Object.keys(actUpdates).length > 0) {
                            const { error: actUpdateErr } = await supabase
                                .from('daily_activities')
                                .update(actUpdates)
                                .in('id', activityIds);

                            if (actUpdateErr) throw actUpdateErr;
                        }
                    }
                }
            }
        }

        revalidatePath("/admin-new");
        return { success: true, quote: updated };
    } catch (error: any) {
        console.error("Error in updateEmailProposalAction:", error);
        return { success: false, error: error.message || "Failed to update email proposal." };
    }
}




export async function deletePoBlockAction(blockId: string) {
    try {
        const clientSupabase = await createClient();
        const { data: { user } } = await clientSupabase.auth.getUser();
        if (!user) return { success: false, error: "Not authenticated" };

        await POBlockService.deleteBlockWithCascade(blockId);
        revalidatePath("/admin-new");
        return { success: true };
    } catch (error: any) {
        console.error("Error in deletePoBlockAction:", error);
        return { success: false, error: error.message || "Failed to delete block." };
    }
}

export async function deleteDailyActivityAction(tourId: string, activityId: string) {
    try {
        const clientSupabase = await createClient();
        const { data: { user } } = await clientSupabase.auth.getUser();
        if (!user) return { success: false, error: "Not authenticated" };

        await TourService.deleteDailyActivity(tourId, activityId);
        revalidatePath("/admin-new");
        return { success: true };
    } catch (error: any) {
        console.error("Error in deleteDailyActivityAction:", error);
        return { success: false, error: error.message || "Failed to delete activity." };
    }
}

export async function saveCustomHotelItemAction(
    tourId: string,
    poBlockId: string,
    customItem: {
        id?: string;
        title: string;
        description?: string;
        locationName?: string;
        distance?: string;
        quantity: number;
        contractedPrice: number;
        chargedUnitPrice: number;
        activityType?: string;
        timeStart?: string;
        timeEnd?: string;
        dayNumber: number;
    }
) {
    try {
        const clientSupabase = await createClient();
        const { data: { user } } = await clientSupabase.auth.getUser();
        if (!user) return { success: false, error: "Not authenticated" };

        const result = await TourService.saveCustomHotelItem(tourId, poBlockId, customItem);
        revalidatePath("/admin-new");
        return { success: true, ...result };
    } catch (error: any) {
        console.error("Error in saveCustomHotelItemAction:", error);
        return { success: false, error: error.message || "Failed to save custom item." };
    }
}

export async function getTourDailyDriversAction(tourId: string) {
    try {
        const supabase = createAdminClient();
        const drivers = await TourDailyDriverService.getDailyDriversByTourId(tourId, supabase);
        return { success: true, drivers };
    } catch (error: any) {
        console.error("Error fetching tour daily drivers:", error);
        return { success: false, error: error.message || "Failed to load tour daily drivers." };
    }
}

export async function saveTourDailyDriversAction(tourId: string, assignments: TourDailyDriverDTO[], applyToAllDays?: boolean) {
    try {
        const supabase = createAdminClient();
        const saved = await TourDailyDriverService.bulkUpsertDailyDrivers(tourId, assignments, supabase, applyToAllDays);
        return { success: true, saved };
    } catch (error: any) {
        console.error("Error saving tour daily drivers:", error);
        return { success: false, error: error.message || "Failed to save tour daily drivers." };
    }
}

export async function getTourDailyTransportsAction(tourId: string) {
    try {
        const supabase = createAdminClient();
        const transports = await TourDailyTransportService.getDailyTransportsByTourId(tourId, supabase);
        return { success: true, transports };
    } catch (error: any) {
        console.error("Error fetching tour daily transports:", error);
        return { success: false, error: error.message || "Failed to fetch tour daily transports." };
    }
}

export async function saveTourDailyTransportsAction(tourId: string, assignments: TourDailyTransportDTO[], applyToAllDays?: boolean) {
    try {
        const supabase = createAdminClient();
        const saved = await TourDailyTransportService.bulkUpsertDailyTransports(tourId, assignments, supabase, applyToAllDays);
        return { success: true, saved };
    } catch (error: any) {
        console.error("Error saving tour daily transports:", error);
        return { success: false, error: error.message || "Failed to save tour daily transports." };
    }
}

export async function getTourDailyVehiclesAction(tourId: string) {
    try {
        const supabase = createAdminClient();
        const vehicles = await TourDailyVehicleService.getDailyVehiclesByTourId(tourId, supabase);
        return { success: true, vehicles };
    } catch (error: any) {
        console.error("Error fetching tour daily vehicles:", error);
        return { success: false, error: error.message || "Failed to fetch tour daily vehicles." };
    }
}

export async function saveTourDailyVehiclesAction(tourId: string, assignments: TourDailyVehicleDTO[], applyToAllDays?: boolean) {
    try {
        const supabase = createAdminClient();
        const saved = await TourDailyVehicleService.bulkUpsertDailyVehicles(tourId, assignments, supabase, applyToAllDays);
        return { success: true, saved };
    } catch (error: any) {
        console.error("Error saving tour daily vehicles:", error);
        return { success: false, error: error.message || "Failed to save tour daily vehicles." };
    }
}

export async function updateCustomerPaymentAction(paymentId: string, updates: Record<string, any>) {
    try {
        const payment = await CustomerInvoiceService.updateCustomerPayment(paymentId, updates);
        revalidatePath('/admin-new');
        return { success: true, payment };
    } catch (error: any) {
        console.error("Error updating customer payment:", error);
        return { success: false, error: error.message || "Failed to update payment." };
    }
}

export async function deleteCustomerPaymentAction(paymentId: string) {
    try {
        await CustomerInvoiceService.deleteCustomerPayment(paymentId);
        revalidatePath('/admin-new');
        return { success: true };
    } catch (error: any) {
        console.error("Error deleting customer payment:", error);
        return { success: false, error: error.message || "Failed to delete payment." };
    }
}

export async function getTransportVehiclesAction() {
    try {
        const supabase = createAdminClient();
        const { data: vehicles } = await supabase
            .from('transport_vehicles')
            .select('*');
        return { success: true, vehicles };
    } catch (error: any) {
        console.error("Error fetching transport vehicles:", error);
        return { success: false, error: error.message || "Failed to load transport vehicles." };
    }
}

export async function getTourItineraryCountAction(tourId: string) {
    try {
        const supabase = createAdminClient();
        const { count, error } = await supabase
            .from('tour_itineraries')
            .select('*', { count: 'exact', head: true })
            .eq('tour_id', tourId);

        if (error) throw error;
        return { success: true, count: count || 0 };
    } catch (error: any) {
        console.error("Error fetching tour itinerary count:", error);
        return { success: false, error: error.message || "Failed to load tour itinerary count." };
    }
}

export async function splitHotelStayRoomsAction(tourId: string, stayId: string) {
    try {
        const result = await TourService.splitCombinedHotelStay(tourId, stayId);
        return { success: true, ...result };
    } catch (error: any) {
        console.error("Error splitting combined hotel stay rooms:", error);
        return { success: false, error: error.message || "Failed to split hotel rooms into separate lines." };
    }
}



