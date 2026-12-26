"use client";

import { useState, useEffect } from "react";
import { Search, Plus, Edit2, Trash2, X, ChevronLeft, ChevronRight, Building2, Car, Compass, UserCircle, Utensils, Inbox, Eye, MapPin, Sparkles, Globe, Loader2 } from "lucide-react";
import { MasterDataService, Vendor, Driver, TourGuide, TransportProvider, Restaurant, Activity, SeamlessConciergeCostItem } from "@/services/master-data.service";
import type { ApprovalRequest } from "@/services/master-data-approvals.service";
import { HotelService, Hotel } from "@/services/hotel.service";
import { getUserRoleAction, getPendingApprovalsAction, getActivitiesAction, submitAllActivitiesToIndexNowAction, getHotelAction, getHotelsAction, deleteHotelAction, getVendorsAction, deleteVendorAction, getVendorAction, getRestaurantsAction, getRestaurantAction, getDriverAction, getTourGuideAction, deleteRestaurantAction, getTransportProvidersAction, getTransportProviderAction, deleteTransportProviderAction, getDriversAction, deleteDriverAction, getTourGuidesAction, deleteTourGuideAction, getSeamlessConciergeCostItemsAction, getSeamlessConciergeCostItemAction, deleteSeamlessConciergeCostItemAction } from "@/actions/admin.actions";
import HotelFormModal from "./components/HotelFormModal";
import VendorFormModal from "./components/VendorFormModal";
import DriverFormModal from "./components/DriverFormModal";
import TourGuideFormModal from "./components/TourGuideFormModal";
import TransportProviderFormModal from "./components/TransportProviderFormModal";
import RestaurantFormModal from "./components/RestaurantFormModal";
import ActivityFormModal from "./components/ActivityFormModal";
import ApprovalReviewModal from "./components/ApprovalReviewModal";
import ConciergeCostItemFormModal from "./components/ConciergeCostItemFormModal";
import ActivityBookingsManagement from "@/app/admin-new/components/ActivityBookingsManagement";

const DATABASES = [
    { id: 'approvals', label: 'Pending Approvals', icon: Inbox },
    { id: 'activity_bookings', label: 'Tourist Activity Bookings', icon: Compass },
    { id: 'hotels', label: 'Hotels & Resorts', icon: Building2 },
    { id: 'activities', label: 'Activities', icon: MapPin },
    { id: 'vendors', label: 'Activity Vendors', icon: Compass },
    { id: 'restaurants', label: 'Restaurants', icon: Utensils },
    { id: 'transports', label: 'Transport Providers', icon: Car },
    { id: 'drivers', label: 'Drivers', icon: UserCircle },
    { id: 'guides', label: 'Tour Guides', icon: UserCircle },
    { id: 'concierge_costs', label: 'Concierge Cost Items', icon: Sparkles },
];


export default function MasterDataPage() {
    const [activeTab, setActiveTab] = useState(DATABASES[0].id);
    const [searchQuery, setSearchQuery] = useState("");
    const [debouncedSearch, setDebouncedSearch] = useState("");
    const [userRole, setUserRole] = useState<string>("agent");

    const [hotels, setHotels] = useState<Hotel[]>([]);
    const [activities, setActivities] = useState<Activity[]>([]);
    const [vendors, setVendors] = useState<Vendor[]>([]);
    const [restaurants, setRestaurants] = useState<Restaurant[]>([]);
    const [drivers, setDrivers] = useState<Driver[]>([]);
    const [guides, setGuides] = useState<TourGuide[]>([]);
    const [transports, setTransports] = useState<TransportProvider[]>([]);
    const [conciergeCosts, setConciergeCosts] = useState<SeamlessConciergeCostItem[]>([]);
    const [approvals, setApprovals] = useState<ApprovalRequest[]>([]);

    const [loading, setLoading] = useState(true);
    const [totalCount, setTotalCount] = useState(0);
    const [currentPage, setCurrentPage] = useState(0);
    const [pageSize, setPageSize] = useState(10);
    const [sortBy, setSortBy] = useState<string>('name');
    const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc');

    // Modal State
    const [isHotelModalOpen, setIsHotelModalOpen] = useState(false);
    const [selectedHotel, setSelectedHotel] = useState<Hotel | null>(null);

    const [isActivityModalOpen, setIsActivityModalOpen] = useState(false);
    const [selectedActivity, setSelectedActivity] = useState<Activity | null>(null);
    const [isSubmittingIndexNow, setIsSubmittingIndexNow] = useState(false);
    const [indexNowNotice, setIndexNowNotice] = useState<{ ok: boolean; text: string } | null>(null);

    const [isVendorModalOpen, setIsVendorModalOpen] = useState(false);
    const [selectedVendor, setSelectedVendor] = useState<Vendor | null>(null);

    const [isDriverModalOpen, setIsDriverModalOpen] = useState(false);
    const [selectedDriver, setSelectedDriver] = useState<Driver | null>(null);

    const [isGuideModalOpen, setIsGuideModalOpen] = useState(false);
    const [selectedGuide, setSelectedGuide] = useState<TourGuide | null>(null);

    const [isTransportModalOpen, setIsTransportModalOpen] = useState(false);
    const [selectedTransport, setSelectedTransport] = useState<TransportProvider | null>(null);

    const [isRestaurantModalOpen, setIsRestaurantModalOpen] = useState(false);
    const [selectedRestaurant, setSelectedRestaurant] = useState<Restaurant | null>(null);

    const [isConciergeCostModalOpen, setIsConciergeCostModalOpen] = useState(false);
    const [selectedConciergeCost, setSelectedConciergeCost] = useState<SeamlessConciergeCostItem | null>(null);

    const [isApprovalModalOpen, setIsApprovalModalOpen] = useState(false);
    const [selectedApproval, setSelectedApproval] = useState<ApprovalRequest | null>(null);

    useEffect(() => {
        const fetchRole = async () => {
            const res = await getUserRoleAction();
            if (res && res.role) {
                setUserRole(res.role);
            }
        };
        fetchRole();
    }, []);

    // Debounce search
    useEffect(() => {
        const timer = setTimeout(() => {
            setDebouncedSearch(searchQuery);
            setCurrentPage(0); // Reset to first page on search
        }, 500);
        return () => clearTimeout(timer);
    }, [searchQuery]);

    useEffect(() => {
        setCurrentPage(0);
        if (activeTab === 'drivers' || activeTab === 'guides') {
            setSortBy('first_name');
        } else if (activeTab === 'activities') {
            setSortBy('activity_name');
        } else if (activeTab === 'concierge_costs') {
            setSortBy('cost_code');
        } else {
            setSortBy('name');
        }
    }, [activeTab]);

    useEffect(() => {
        loadData();
    }, [activeTab, debouncedSearch, currentPage, pageSize, sortBy, sortOrder]);

    const loadData = async () => {
        setLoading(true);
        try {
            // Prevent race condition on tab switch where sortBy hasn't updated yet
            let currentSortBy = sortBy;
            if (activeTab === 'activities') {
                if (currentSortBy !== 'activity_name' && currentSortBy !== 'category' && currentSortBy !== 'location_name') {
                    currentSortBy = 'activity_name';
                }
            } else if (activeTab === 'drivers' || activeTab === 'guides') {
                if (currentSortBy !== 'first_name' && currentSortBy !== 'is_suspended') {
                    currentSortBy = 'first_name';
                }
            } else if (activeTab === 'hotels') {
                if (currentSortBy !== 'name' && currentSortBy !== 'is_suspended' && currentSortBy !== 'hotel_class') {
                    currentSortBy = 'name';
                }
            } else if (activeTab === 'vendors' || activeTab === 'restaurants' || activeTab === 'transports') {
                if (currentSortBy !== 'name' && currentSortBy !== 'is_suspended') {
                    currentSortBy = 'name';
                }
            } else if (activeTab === 'concierge_costs') {
                if (currentSortBy !== 'cost_code' && currentSortBy !== 'title' && currentSortBy !== 'category') {
                    currentSortBy = 'cost_code';
                }
            }

            const options = {
                searchTerm: debouncedSearch,
                page: currentPage,
                pageSize,
                sortBy: currentSortBy,
                sortOrder
            };

            if (activeTab === 'hotels') {
                const res = await getHotelsAction(options);
                if (res.success && res.hotels) {
                    setHotels(res.hotels);
                    setTotalCount(res.count || 0);
                }
            } else if (activeTab === 'activities') {
                const result = await getActivitiesAction(options);
                if (result.success && result.data) {
                    setActivities(result.data);
                    setTotalCount(result.count || 0);
                } else {
                    console.error(result.error);
                }
            } else if (activeTab === 'vendors') {
                const res = await getVendorsAction(options);
                if (res.success && res.vendors) {
                    setVendors(res.vendors);
                    setTotalCount(res.count || 0);
                }
            } else if (activeTab === 'restaurants') {
                const res = await getRestaurantsAction(options);
                if (res.success && res.restaurants) {
                    setRestaurants(res.restaurants);
                    setTotalCount(res.count || 0);
                }
            } else if (activeTab === 'transports') {
                const res = await getTransportProvidersAction(options);
                if (res.success && res.providers) {
                    setTransports(res.providers);
                    setTotalCount(res.count || 0);
                }
            } else if (activeTab === 'drivers') {
                const res = await getDriversAction(options);
                if (res.success && res.drivers) {
                    setDrivers(res.drivers);
                    setTotalCount(res.count || 0);
                }
            } else if (activeTab === 'guides') {
                const res = await getTourGuidesAction(options);
                if (res.success && res.guides) {
                    setGuides(res.guides);
                    setTotalCount(res.count || 0);
                }
            } else if (activeTab === 'concierge_costs') {
                const res = await getSeamlessConciergeCostItemsAction(options);
                if (res.success && res.items) {
                    setConciergeCosts(res.items);
                    setTotalCount(res.count || 0);
                }
            } else if (activeTab === 'approvals') {
                const result = await getPendingApprovalsAction();
                if (result.success && result.data) {
                    setApprovals(result.data);
                    setTotalCount(result.data.length);
                } else {
                    console.error("Failed to load approvals:", result.error);
                }
            }
        } catch (error) {
            console.error("Failed to load data:", error);
        } finally {
            setLoading(false);
        }
    };

    const handleAdd = () => {
        if (activeTab === 'hotels') {
            setSelectedHotel(null);
            setIsHotelModalOpen(true);
        } else if (activeTab === 'activities') {
            setSelectedActivity(null);
            setIsActivityModalOpen(true);
        } else if (activeTab === 'vendors') {
            setSelectedVendor(null);
            setIsVendorModalOpen(true);
        } else if (activeTab === 'restaurants') {
            setSelectedRestaurant(null);
            setIsRestaurantModalOpen(true);
        } else if (activeTab === 'transports') {
            setSelectedTransport(null);
            setIsTransportModalOpen(true);
        } else if (activeTab === 'drivers') {
            setSelectedDriver(null);
            setIsDriverModalOpen(true);
        } else if (activeTab === 'guides') {
            setSelectedGuide(null);
            setIsGuideModalOpen(true);
        } else if (activeTab === 'concierge_costs') {
            setSelectedConciergeCost(null);
            setIsConciergeCostModalOpen(true);
        }
    };

    const handleEdit = async (id: string | number) => {
        try {
            if (activeTab === 'hotels') {
                const result = await getHotelAction(id as string);
                if (result.success && result.hotel) {
                    setSelectedHotel(result.hotel);
                    setIsHotelModalOpen(true);
                } else {
                    console.error("Failed to load hotel:", result.error);
                }
            } else if (activeTab === 'activities') {
                const fullItem = await MasterDataService.getActivity(id as number);
                setSelectedActivity(fullItem);
                setIsActivityModalOpen(true);
            } else if (activeTab === 'vendors') {
                const result = await getVendorAction(id as string);
                if (result.success && result.vendor) {
                    setSelectedVendor(result.vendor);
                    setIsVendorModalOpen(true);
                } else {
                    console.error("Failed to load vendor:", result.error);
                }
            } else if (activeTab === 'restaurants') {
                const result = await getRestaurantAction(id as string);
                if (result.success && result.restaurant) {
                    setSelectedRestaurant(result.restaurant);
                    setIsRestaurantModalOpen(true);
                } else {
                    console.error("Failed to load restaurant:", result.error);
                }
            } else if (activeTab === 'transports') {
                const result = await getTransportProviderAction(id as string);
                if (result.success && result.provider) {
                    setSelectedTransport(result.provider);
                    setIsTransportModalOpen(true);
                } else {
                    console.error("Failed to load transport provider:", result.error);
                }
            } else if (activeTab === 'drivers') {
                const result = await getDriverAction(id as string);
                if (result.success && result.driver) {
                    setSelectedDriver(result.driver);
                    setIsDriverModalOpen(true);
                } else {
                    console.error("Failed to load driver:", result.error);
                }
            } else if (activeTab === 'guides') {
                const result = await getTourGuideAction(id as string);
                if (result.success && result.guide) {
                    setSelectedGuide(result.guide);
                    setIsGuideModalOpen(true);
                } else {
                    console.error("Failed to load tour guide:", result.error);
                }
            } else if (activeTab === 'concierge_costs') {
                const res = await getSeamlessConciergeCostItemAction(id as string);
                if (res.success && res.item) {
                    setSelectedConciergeCost(res.item);
                    setIsConciergeCostModalOpen(true);
                }
            }
        } catch (error) {
            console.error("Failed to fetch full details", error);
        }
    };

    const handleDelete = async (id: string | number) => {
        if (confirm(`Are you sure you want to delete this ${activeTab.slice(0, -1)}?`)) {
            try {
                let res: { success?: boolean; error?: string } | undefined = undefined;
                if (activeTab === 'hotels') {
                    res = await deleteHotelAction(id as string);
                }
                else if (activeTab === 'activities') await MasterDataService.deleteActivity(id as number);
                else if (activeTab === 'vendors') res = await deleteVendorAction(id as string);
                else if (activeTab === 'restaurants') res = await deleteRestaurantAction(id as string);
                else if (activeTab === 'transports') res = await deleteTransportProviderAction(id as string);
                else if (activeTab === 'drivers') res = await deleteDriverAction(id as string);
                else if (activeTab === 'guides') res = await deleteTourGuideAction(id as string);
                else if (activeTab === 'concierge_costs') res = await deleteSeamlessConciergeCostItemAction(id as string);

                if (res && res.error) throw new Error(res.error);

                loadData();
            } catch (error: any) {
                console.error("Failed to delete record:", error);
                alert(`Failed to delete record: ${error.message || 'Unknown error'}`);
            }
        }
    };

    const toggleSort = (field: string) => {
        if (sortBy === field) {
            setSortOrder(prev => prev === 'asc' ? 'desc' : 'asc');
        } else {
            setSortBy(field);
            setSortOrder('asc');
        }
        setCurrentPage(0);
    };

    const totalPages = Math.ceil(totalCount / pageSize);

    const handleSubmitIndexNow = async () => {
        setIsSubmittingIndexNow(true);
        setIndexNowNotice(null);
        try {
            const res = await submitAllActivitiesToIndexNowAction();
            if (res.success) {
                setIndexNowNotice({
                    ok: true,
                    text: `Submitted ${res.urlsCount} URLs to IndexNow (Bing & ChatGPT Search) — HTTP ${res.statusCode || 200}.`,
                });
            } else {
                setIndexNowNotice({
                    ok: false,
                    text: res.error || "IndexNow submission failed.",
                });
            }
        } catch (err: any) {
            setIndexNowNotice({
                ok: false,
                text: err?.message || "Unexpected error submitting to IndexNow.",
            });
        } finally {
            setIsSubmittingIndexNow(false);
        }
    };

    const renderSortIcon = (field: string) => {
        if (sortBy !== field) return <Search size={10} className="ml-1 opacity-0 group-hover:opacity-50" />;
        return sortOrder === 'asc' ? <span className="ml-1">↑</span> : <span className="ml-1">↓</span>;
    };

    return (
        <div className="max-w-7xl mx-auto p-10 animate-in fade-in duration-500">
            <div className="flex justify-between items-end mb-8">
                <div>
                    <h1 className="text-3xl font-bold font-playfair text-[#2B2B2B]">Master Database</h1>
                    <p className="text-[#6B7280] mt-1">Manage global records for vendors, partners, and user accounts.</p>
                </div>
                <div className="flex items-center gap-3">
                    {activeTab === 'activities' && (
                        <button
                            type="button"
                            onClick={handleSubmitIndexNow}
                            disabled={isSubmittingIndexNow}
                            className="bg-white hover:bg-neutral-50 border border-brand-green/30 text-brand-green px-4 py-2.5 rounded-xl font-bold transition-all flex items-center gap-2 shadow-sm text-sm disabled:opacity-60"
                            title="Notify Bing and ChatGPT Search of all activity pages via IndexNow"
                        >
                            {isSubmittingIndexNow ? <Loader2 size={16} className="animate-spin" /> : <Globe size={16} />}
                            {isSubmittingIndexNow ? "Submitting..." : "Ping IndexNow (Bing / ChatGPT)"}
                        </button>
                    )}
                    {activeTab !== 'approvals' && (
                        <button onClick={handleAdd} className="bg-brand-green hover:bg-brand-charcoal text-white px-6 py-2.5 rounded-xl font-bold transition-all flex items-center gap-2 shadow-sm text-sm">
                            <Plus size={18} /> Add New Record
                        </button>
                    )}
                </div>
            </div>

            {activeTab === 'activities' && indexNowNotice && (
                <div
                    className={`mb-5 px-4 py-3 rounded-xl border text-sm font-medium flex items-center justify-between gap-3 ${
                        indexNowNotice.ok
                            ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                            : "bg-red-50 border-red-200 text-red-700"
                    }`}
                >
                    <span>{indexNowNotice.text}</span>
                    <button
                        type="button"
                        onClick={() => setIndexNowNotice(null)}
                        className="opacity-60 hover:opacity-100"
                    >
                        <X size={16} />
                    </button>
                </div>
            )}

            <div className="bg-white rounded-2xl shadow-sm border border-[#E5E7EB] overflow-hidden flex flex-col min-h-[600px]">
                
                {/* Tabs */}
                <div className="flex border-b border-[#E5E7EB] overflow-x-auto bg-[#F9FAFB]">
                    {DATABASES.map(db => {
                        const Icon = db.icon;
                        const isActive = activeTab === db.id;
                        return (
                            <button
                                key={db.id}
                                onClick={() => setActiveTab(db.id)}
                                className={`flex items-center gap-2 px-6 py-4 font-bold text-sm tracking-wide transition-colors border-b-2 ${isActive ? 'border-brand-green text-brand-green bg-brand-green/5' : 'border-transparent text-neutral-500 hover:text-brand-charcoal hover:bg-neutral-50'}`}
                            >
                                <Icon size={16} /> {db.label}
                                {db.id === 'approvals' && approvals.length > 0 && (
                                    <span className="bg-red-500 text-white text-[10px] px-2 py-0.5 rounded-full">{approvals.length}</span>
                                )}
                            </button>
                        );
                    })}
                </div>

                {/* Toolbar */}
                {activeTab !== 'activity_bookings' && (
                    <div className="p-6 border-b border-neutral-100 flex gap-4 bg-neutral-50/50">
                        <div className="relative flex-1 max-w-md">
                            <Search size={18} className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" />
                            <input
                                type="text"
                                placeholder="Search records..."
                                value={searchQuery}
                                onChange={e => setSearchQuery(e.target.value)}
                                className="w-full pl-10 pr-4 py-2 border border-neutral-200 rounded-xl text-sm focus:ring-brand-green focus:border-brand-green"
                            />
                        </div>
                    </div>
                )}

                {activeTab === 'activity_bookings' ? (
                    <div className="p-6">
                        <ActivityBookingsManagement />
                    </div>
                ) : (
                    <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                        <thead>
                            <tr className="bg-neutral-50 border-b border-neutral-200 text-xs uppercase tracking-wider font-bold text-neutral-500">
                                <th onClick={() => activeTab !== 'approvals' && toggleSort(activeTab === 'drivers' || activeTab === 'guides' ? 'first_name' : (activeTab === 'activities' ? 'activity_name' : (activeTab === 'concierge_costs' ? 'cost_code' : 'name')))} className={`p-4 pl-6 text-left text-[10px] uppercase font-black tracking-widest ${activeTab === 'approvals' ? 'text-neutral-500' : 'text-neutral-400 cursor-pointer group hover:text-brand-green'}`}>
                                    <div className="flex items-center">
                                        {activeTab === 'approvals' ? 'Request Type' : activeTab === 'drivers' || activeTab === 'guides' ? 'Full Name' : (activeTab === 'hotels' ? 'Hotel Name' : (activeTab === 'activities' ? 'Activity Name' : (activeTab === 'concierge_costs' ? 'Cost Code & Title' : 'Name')))}
                                        {activeTab !== 'approvals' && renderSortIcon(activeTab === 'drivers' || activeTab === 'guides' ? 'first_name' : (activeTab === 'activities' ? 'activity_name' : (activeTab === 'concierge_costs' ? 'cost_code' : 'name')))}
                                    </div>
                                </th>
                                <th className="p-4 text-left text-[10px] uppercase font-black text-neutral-400 tracking-widest">
                                    {activeTab === 'approvals' ? 'Entity Context' : (activeTab === 'activities' || activeTab === 'concierge_costs' ? 'Category' : 'Type/Category')}
                                </th>
                                <th className="p-4 text-left text-[10px] uppercase font-black text-neutral-400 tracking-widest">
                                    {activeTab === 'approvals' ? 'Requested By' : (activeTab === 'activities' ? 'Location' : (activeTab === 'concierge_costs' ? 'Default Cost' : 'Details'))}
                                </th>
                                {activeTab === 'approvals' && (
                                    <th className="p-4 text-left text-[10px] uppercase font-black text-neutral-400 tracking-widest">Date</th>
                                )}
                                <th onClick={() => activeTab !== 'approvals' && toggleSort('is_suspended')} className={`p-4 text-center text-[10px] uppercase font-black tracking-widest ${activeTab === 'approvals' ? 'text-neutral-500' : 'text-neutral-400 cursor-pointer group hover:text-brand-green'}`}>
                                    <div className="flex items-center justify-center">
                                        Status
                                        {activeTab !== 'approvals' && renderSortIcon('is_suspended')}
                                    </div>
                                </th>
                                <th className="p-4 pr-6 text-right text-[10px] uppercase font-black text-neutral-400 tracking-widest">Actions</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-neutral-100 text-sm text-brand-charcoal font-medium">
                            {activeTab === 'approvals' ? (
                                loading ? (
                                    <tr><td colSpan={7} className="p-8 text-center text-neutral-500 font-bold">Loading records...</td></tr>
                                ) : approvals.length === 0 ? (
                                    <tr><td colSpan={7} className="p-8 text-center text-neutral-500 font-bold">No pending approvals found.</td></tr>
                                ) : (
                                    approvals.map(row => (
                                        <tr key={row.id} className="hover:bg-neutral-50/50 transition-colors">
                                            <td className="p-4 pl-6 font-bold capitalize">
                                                <span className={`inline-block px-2 py-0.5 text-[10px] rounded mr-2 ${row.action === 'CREATE' ? 'bg-blue-100 text-blue-700' : 'bg-purple-100 text-purple-700'}`}>{row.action}</span>
                                                {row.entity_type}
                                            </td>
                                            <td className="p-4 text-neutral-500">
                                                {row.contact_details?.name || 'Unknown Contact'}
                                            </td>
                                            <td className="p-4 pl-6 text-neutral-500">
                                                {((row as any).agent?.first_name ? `${(row as any).agent.first_name} ${(row as any).agent.last_name || ''}` : row.requested_by)}
                                            </td>
                                            <td className="p-4 text-neutral-500 text-xs">
                                                {new Date(row.created_at!).toLocaleDateString()}
                                            </td>
                                            <td className="p-4 text-center">
                                                <span className="inline-block px-3 py-1 text-[10px] uppercase font-bold tracking-widest rounded-full bg-amber-100 text-amber-700">
                                                    {row.status}
                                                </span>
                                            </td>
                                            <td className="p-4 pr-6 text-right">
                                                <div className="flex justify-end gap-2">
                                                    <button onClick={() => { setSelectedApproval(row); setIsApprovalModalOpen(true); }} className="px-3 py-1.5 text-xs font-bold text-brand-green bg-brand-green/10 hover:bg-brand-green/20 rounded-lg transition-colors flex items-center gap-1"><Eye size={14} /> Review</button>
                                                </div>
                                            </td>
                                        </tr>
                                    ))
                                )
                            ) : activeTab === 'hotels' ? (
                                loading ? (
                                    <tr>
                                        <td colSpan={5} className="p-8 text-center text-neutral-500 font-bold">Loading records...</td>
                                    </tr>
                                ) : hotels.length === 0 ? (
                                    <tr>
                                        <td colSpan={5} className="p-8 text-center text-neutral-500 font-bold">No records found.</td>
                                    </tr>
                                ) : (
                                    hotels.map(row => (
                                        <tr key={row.id} className="hover:bg-neutral-50/50 transition-colors">
                                            <td className="p-4 pl-6 font-bold">
                                                {row.name}
                                                {!row.photo_url && (
                                                    <span className="text-red-500 ml-1 font-extrabold" title="No photo uploaded">*</span>
                                                )}
                                            </td>
                                            <td className="p-4 text-neutral-500">{row.hotel_class || 'Not Specified'}</td>
                                            <td className="p-4 text-neutral-500">{row.location_address || 'Not Specified'}{row.closest_city ? `, ${row.closest_city}` : ''}</td>
                                            <td className="p-4 text-center">
                                                <div className="flex flex-col items-center gap-1 justify-center">
                                                    <span className={`inline-block px-3 py-1 text-[10px] uppercase font-bold tracking-widest rounded-full ${!row.is_suspended ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'}`}>
                                                        {!row.is_suspended ? 'Active' : 'Suspended'}
                                                    </span>
                                                    <span className={`inline-block px-2 py-0.5 text-[9px] uppercase font-bold tracking-widest rounded-md ${row.has_contracted_price !== false ? 'bg-blue-50 text-blue-700 border border-blue-200' : 'bg-amber-50 text-amber-700 border border-amber-200'}`}>
                                                        {row.has_contracted_price !== false ? 'Contracted' : 'No Contract'}
                                                    </span>
                                                </div>
                                            </td>
                                            <td className="p-4 pr-6 text-right">
                                                <div className="flex justify-end gap-2">
                                                    <button onClick={() => row.id && handleEdit(row.id)} className="p-2 text-neutral-400 hover:text-brand-green hover:bg-brand-green/10 rounded-lg transition-colors">
                                                        <Edit2 size={16} />
                                                    </button>
                                                    <button onClick={() => row.id && handleDelete(row.id)} className="p-2 text-neutral-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors">
                                                        <Trash2 size={16} />
                                                    </button>
                                                </div>
                                            </td>
                                        </tr>
                                    ))
                                )
                            ) : activeTab === 'activities' ? (
                                loading ? (
                                    <tr><td colSpan={5} className="p-8 text-center text-neutral-500 font-bold">Loading records...</td></tr>
                                ) : activities.length === 0 ? (
                                    <tr><td colSpan={5} className="p-8 text-center text-neutral-500 font-bold">No records found.</td></tr>
                                ) : (
                                    activities.map(row => (
                                        <tr key={row.id} className="hover:bg-neutral-50/50 transition-colors">
                                            <td className="p-4 pl-6 font-bold">{row.activity_name}</td>
                                            <td className="p-4 text-neutral-500">{row.category || 'Not Specified'}</td>
                                            <td className="p-4 text-neutral-500">{row.location_name || 'Not Specified'}</td>
                                            <td className="p-4 text-center">
                                                <span className="inline-block px-3 py-1 text-[10px] uppercase font-bold tracking-widest rounded-full bg-green-100 text-green-700">
                                                    Active
                                                </span>
                                            </td>
                                            <td className="p-4 pr-6 text-right">
                                                <div className="flex justify-end gap-2">
                                                    <button onClick={() => row.id && handleEdit(row.id)} className="p-2 text-neutral-400 hover:text-brand-green hover:bg-brand-green/10 rounded-lg transition-colors"><Edit2 size={16} /></button>
                                                    <button onClick={() => row.id && handleDelete(row.id)} className="p-2 text-neutral-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"><Trash2 size={16} /></button>
                                                </div>
                                            </td>
                                        </tr>
                                    ))
                                )
                            ) : activeTab === 'vendors' ? (
                                loading ? (
                                    <tr><td colSpan={5} className="p-8 text-center text-neutral-500 font-bold">Loading records...</td></tr>
                                ) : vendors.length === 0 ? (
                                    <tr><td colSpan={5} className="p-8 text-center text-neutral-500 font-bold">No records found.</td></tr>
                                ) : (
                                    vendors.map(row => (
                                        <tr key={row.id} className="hover:bg-neutral-50/50 transition-colors">
                                            <td className="p-4 pl-6 font-bold">{row.name}</td>
                                            <td className="p-4 text-neutral-500">Vendor</td>
                                            <td className="p-4 text-neutral-500">{row.phone || row.email || 'No Contact'}</td>
                                            <td className="p-4 text-center">
                                                <div className="flex flex-col items-center gap-1 justify-center">
                                                    <span className={`inline-block px-3 py-1 text-[10px] uppercase font-bold tracking-widest rounded-full ${!row.is_suspended ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'}`}>
                                                        {!row.is_suspended ? 'Active' : 'Suspended'}
                                                    </span>
                                                    <span className={`inline-block px-2 py-0.5 text-[9px] uppercase font-bold tracking-widest rounded-md ${row.has_contracted_price !== false ? 'bg-blue-50 text-blue-700 border border-blue-200' : 'bg-amber-50 text-amber-700 border border-amber-200'}`}>
                                                        {row.has_contracted_price !== false ? 'Contracted' : 'No Contract'}
                                                    </span>
                                                </div>
                                            </td>
                                            <td className="p-4 pr-6 text-right">
                                                <div className="flex justify-end gap-2">
                                                    <button onClick={() => row.id && handleEdit(row.id)} className="p-2 text-neutral-400 hover:text-brand-green hover:bg-brand-green/10 rounded-lg transition-colors"><Edit2 size={16} /></button>
                                                    <button onClick={() => row.id && handleDelete(row.id)} className="p-2 text-neutral-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"><Trash2 size={16} /></button>
                                                </div>
                                            </td>
                                        </tr>
                                    ))
                                )
                            ) : activeTab === 'restaurants' ? (
                                loading ? (
                                    <tr><td colSpan={5} className="p-8 text-center text-neutral-500 font-bold">Loading records...</td></tr>
                                ) : restaurants.length === 0 ? (
                                    <tr><td colSpan={5} className="p-8 text-center text-neutral-500 font-bold">No records found.</td></tr>
                                ) : (
                                    restaurants.map(row => (
                                        <tr key={row.id} className="hover:bg-neutral-50/50 transition-colors">
                                            <td className="p-4 pl-6 font-bold">{row.name}</td>
                                            <td className="p-4 text-neutral-500">Restaurant</td>
                                            <td className="p-4 text-neutral-500">{row.address || 'No Address'}</td>
                                            <td className="p-4 text-center">
                                                <div className="flex flex-col items-center gap-1 justify-center">
                                                    <span className={`inline-block px-3 py-1 text-[10px] uppercase font-bold tracking-widest rounded-full ${!row.is_suspended ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'}`}>
                                                        {!row.is_suspended ? 'Active' : 'Suspended'}
                                                    </span>
                                                    <span className={`inline-block px-2 py-0.5 text-[9px] uppercase font-bold tracking-widest rounded-md ${row.has_contracted_price !== false ? 'bg-blue-50 text-blue-700 border border-blue-200' : 'bg-amber-50 text-amber-700 border border-amber-200'}`}>
                                                        {row.has_contracted_price !== false ? 'Contracted' : 'No Contract'}
                                                    </span>
                                                </div>
                                            </td>
                                            <td className="p-4 pr-6 text-right">
                                                <div className="flex justify-end gap-2">
                                                    <button onClick={() => row.id && handleEdit(row.id)} className="p-2 text-neutral-400 hover:text-brand-green hover:bg-brand-green/10 rounded-lg transition-colors"><Edit2 size={16} /></button>
                                                    <button onClick={() => row.id && handleDelete(row.id)} className="p-2 text-neutral-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"><Trash2 size={16} /></button>
                                                </div>
                                            </td>
                                        </tr>
                                    ))
                                )
                            ) : activeTab === 'drivers' ? (
                                loading ? (
                                    <tr><td colSpan={5} className="p-8 text-center text-neutral-500 font-bold">Loading records...</td></tr>
                                ) : drivers.length === 0 ? (
                                    <tr><td colSpan={5} className="p-8 text-center text-neutral-500 font-bold">No records found.</td></tr>
                                ) : (
                                    drivers.map(row => (
                                        <tr key={row.id} className="hover:bg-neutral-50/50 transition-colors">
                                            <td className="p-4 pl-6 font-bold">{row.first_name} {row.last_name || ''}</td>
                                            <td className="p-4 text-neutral-500">Driver</td>
                                            <td className="p-4 text-neutral-500">{row.phone || 'No Contact'}</td>
                                            <td className="p-4 text-center">
                                                <div className="flex flex-col items-center gap-1 justify-center">
                                                    <span className={`inline-block px-3 py-1 text-[10px] uppercase font-bold tracking-widest rounded-full ${!row.is_suspended ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'}`}>
                                                        {!row.is_suspended ? 'Active' : 'Suspended'}
                                                    </span>
                                                    <span className={`inline-block px-2 py-0.5 text-[9px] uppercase font-bold tracking-widest rounded-md ${row.has_contracted_price !== false ? 'bg-blue-50 text-blue-700 border border-blue-200' : 'bg-amber-50 text-amber-700 border border-amber-200'}`}>
                                                        {row.has_contracted_price !== false ? 'Contracted' : 'No Contract'}
                                                    </span>
                                                </div>
                                            </td>
                                            <td className="p-4 pr-6 text-right">
                                                <div className="flex justify-end gap-2">
                                                    <button onClick={() => row.id && handleEdit(row.id)} className="p-2 text-neutral-400 hover:text-brand-green hover:bg-brand-green/10 rounded-lg transition-colors"><Edit2 size={16} /></button>
                                                    <button onClick={() => row.id && handleDelete(row.id)} className="p-2 text-neutral-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"><Trash2 size={16} /></button>
                                                </div>
                                            </td>
                                        </tr>
                                    ))
                                )
                            ) : activeTab === 'transports' ? (
                                loading ? (
                                    <tr><td colSpan={5} className="p-8 text-center text-neutral-500 font-bold">Loading records...</td></tr>
                                ) : transports.length === 0 ? (
                                    <tr><td colSpan={5} className="p-8 text-center text-neutral-500 font-bold">No records found.</td></tr>
                                ) : (
                                    transports.map(row => {
                                        const vehicleImages = (row.transport_vehicles || []).map(v => v.image_url).filter(Boolean);
                                        const isApproved = row.approval_status === 'Approved';
                                        return (
                                            <tr key={row.id} className="hover:bg-neutral-50/50 transition-colors">
                                                <td className="p-4 pl-6">
                                                    <div className="flex items-center gap-3">
                                                        {vehicleImages.length > 0 ? (
                                                            <img src={vehicleImages[0]} alt="Vehicle" className="w-10 h-10 object-cover rounded-lg border border-neutral-200 shadow-xs" />
                                                        ) : (
                                                            <div className="w-10 h-10 bg-neutral-100 rounded-lg flex items-center justify-center text-neutral-400 font-bold text-xs">No Img</div>
                                                        )}
                                                        <div>
                                                            <div className="font-bold text-brand-charcoal">{row.name}</div>
                                                            {row.nic_number && <div className="text-[11px] text-neutral-400 font-mono">NIC: {row.nic_number}</div>}
                                                        </div>
                                                    </div>
                                                </td>
                                                <td className="p-4 text-neutral-500">
                                                    <div className="font-medium text-xs">Transport Provider</div>
                                                    <div className="text-[11px] text-neutral-400">{(row.transport_vehicles || []).length} Vehicles</div>
                                                    {row.transport_vehicles && row.transport_vehicles.length > 0 && (
                                                        <div className="text-[10px] text-neutral-500 max-w-[220px] truncate" title={row.transport_vehicles.map(v => [v.vehicle_type, v.make_and_model || [v.make, v.model].filter(Boolean).join(' '), v.vehicle_number, v.year_of_manufacture ? `(${v.year_of_manufacture})` : ''].filter(Boolean).join(' ')).join(', ')}>
                                                            {row.transport_vehicles.map(v => [v.vehicle_type, v.vehicle_number || v.make_and_model || v.model, v.year_of_manufacture ? `(${v.year_of_manufacture})` : ''].filter(Boolean).join(' ')).join(', ')}
                                                        </div>
                                                    )}
                                                </td>
                                                <td className="p-4 text-neutral-500 text-xs">
                                                    <div>{row.phone || row.email || 'No Contact'}</div>
                                                    {row.approved_at && <div className="text-[10px] text-neutral-400">Approved: {new Date(row.approved_at).toLocaleDateString()}</div>}
                                                </td>
                                                <td className="p-4 text-center">
                                                    <div className="flex flex-col items-center gap-1 justify-center">
                                                        <span className={`inline-block px-2.5 py-0.5 text-[10px] uppercase font-bold tracking-widest rounded-full ${isApproved ? 'bg-green-100 text-green-700' : 'bg-amber-100 text-amber-700'}`}>
                                                            {isApproved ? 'Approved' : 'Pending Approval'}
                                                        </span>
                                                        {row.is_suspended && (
                                                            <span className="inline-block px-2 py-0.5 text-[9px] uppercase font-bold tracking-widest rounded-md bg-red-100 text-red-700">
                                                                Suspended
                                                            </span>
                                                        )}
                                                    </div>
                                                </td>
                                                <td className="p-4 pr-6 text-right">
                                                    <div className="flex justify-end gap-2">
                                                        <button onClick={() => row.id && handleEdit(row.id)} className="p-2 text-neutral-400 hover:text-brand-green hover:bg-brand-green/10 rounded-lg transition-colors"><Edit2 size={16} /></button>
                                                        <button onClick={() => row.id && handleDelete(row.id)} className="p-2 text-neutral-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"><Trash2 size={16} /></button>
                                                    </div>
                                                </td>
                                            </tr>
                                        );
                                    })
                                )
                            ) : activeTab === 'guides' ? (
                                loading ? (
                                    <tr><td colSpan={5} className="p-8 text-center text-neutral-500 font-bold">Loading records...</td></tr>
                                ) : guides.length === 0 ? (
                                    <tr><td colSpan={5} className="p-8 text-center text-neutral-500 font-bold">No records found.</td></tr>
                                ) : (
                                    guides.map(row => {
                                        const isApproved = row.approval_status === 'Approved';
                                        return (
                                            <tr key={row.id} className="hover:bg-neutral-50/50 transition-colors">
                                                <td className="p-4 pl-6">
                                                    <div className="flex items-center gap-3">
                                                        {row.sltda_id_image_url ? (
                                                            <img src={row.sltda_id_image_url} alt="SLTDA Guide ID" className="w-10 h-10 object-cover rounded-lg border border-neutral-200 shadow-xs" />
                                                        ) : (
                                                            <div className="w-10 h-10 bg-neutral-100 rounded-lg flex items-center justify-center text-neutral-400 font-bold text-xs">No Img</div>
                                                        )}
                                                        <div>
                                                            <div className="font-bold text-brand-charcoal">{row.first_name} {row.last_name || ''}</div>
                                                            {row.address && <div className="text-[11px] text-neutral-500 whitespace-normal break-words max-w-[260px]">{row.address}</div>}
                                                        </div>
                                                    </div>
                                                </td>
                                                <td className="p-4 text-neutral-500">
                                                    <div className="font-medium text-xs">Tour Guide</div>
                                                    {row.nic_number && <div className="text-[11px] text-neutral-400 font-mono">NIC: {row.nic_number}</div>}
                                                </td>
                                                <td className="p-4 text-neutral-500 text-xs">
                                                    <div>{row.phone || 'No Contact'}</div>
                                                    {row.approved_at && <div className="text-[10px] text-neutral-400">Approved: {new Date(row.approved_at).toLocaleDateString()}</div>}
                                                </td>
                                                <td className="p-4 text-center">
                                                    <div className="flex flex-col items-center gap-1 justify-center">
                                                        <span className={`inline-block px-2.5 py-0.5 text-[10px] uppercase font-bold tracking-widest rounded-full ${isApproved ? 'bg-green-100 text-green-700' : 'bg-amber-100 text-amber-700'}`}>
                                                            {isApproved ? 'Approved' : 'Pending Approval'}
                                                        </span>
                                                        {row.is_suspended && (
                                                            <span className="inline-block px-2 py-0.5 text-[9px] uppercase font-bold tracking-widest rounded-md bg-red-100 text-red-700">
                                                                Suspended
                                                            </span>
                                                        )}
                                                    </div>
                                                </td>
                                                <td className="p-4 pr-6 text-right">
                                                    <div className="flex justify-end gap-2">
                                                        <button onClick={() => row.id && handleEdit(row.id)} className="p-2 text-neutral-400 hover:text-brand-green hover:bg-brand-green/10 rounded-lg transition-colors"><Edit2 size={16} /></button>
                                                        <button onClick={() => row.id && handleDelete(row.id)} className="p-2 text-neutral-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"><Trash2 size={16} /></button>
                                                    </div>
                                                </td>
                                            </tr>
                                        );
                                    })
                                )
                            ) : activeTab === 'concierge_costs' ? (
                                loading ? (
                                    <tr><td colSpan={5} className="p-8 text-center text-neutral-500 font-bold">Loading records...</td></tr>
                                ) : conciergeCosts.length === 0 ? (
                                    <tr><td colSpan={5} className="p-8 text-center text-neutral-500 font-bold">No records found.</td></tr>
                                ) : (
                                    conciergeCosts.map(row => (
                                        <tr key={row.id} className="hover:bg-neutral-50/50 transition-colors">
                                            <td className="p-4 pl-6 font-bold">
                                                <span className="inline-block px-2 py-0.5 text-xs font-mono font-bold bg-neutral-100 text-neutral-800 rounded mr-2 border border-neutral-200">{row.cost_code}</span>
                                                {row.title}
                                            </td>
                                            <td className="p-4 text-neutral-500 font-medium">{row.category}</td>
                                            <td className="p-4 text-neutral-500 font-mono text-xs">
                                                <span className="font-bold text-brand-charcoal">{row.currency} {Number(row.default_cost || 0).toLocaleString(undefined, { minimumFractionDigits: 2 })}</span>
                                                <span className="text-neutral-400 ml-1">({row.costing_basis})</span>
                                            </td>
                                            <td className="p-4 text-center">
                                                <span className={`inline-block px-3 py-1 text-[10px] uppercase font-bold tracking-widest rounded-full ${row.is_active !== false ? 'bg-green-100 text-green-700' : 'bg-neutral-100 text-neutral-500'}`}>
                                                    {row.is_active !== false ? 'Active' : 'Inactive'}
                                                </span>
                                            </td>
                                            <td className="p-4 pr-6 text-right">
                                                <div className="flex justify-end gap-2">
                                                    <button onClick={() => row.id && handleEdit(row.id)} className="p-2 text-neutral-400 hover:text-brand-green hover:bg-brand-green/10 rounded-lg transition-colors"><Edit2 size={16} /></button>
                                                    <button onClick={() => row.id && handleDelete(row.id)} className="p-2 text-neutral-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"><Trash2 size={16} /></button>
                                                </div>
                                            </td>
                                        </tr>
                                    ))
                                )
                            ) : (
                                <tr><td colSpan={5} className="p-8 text-center text-neutral-500 font-bold">Invalid category.</td></tr>
                            )}
                        </tbody>
                    </table>
                    {/* Pagination Footer */}
                    <div className="p-4 bg-neutral-50 border-t border-neutral-100 flex items-center justify-between">
                        <div className="text-xs font-bold text-neutral-500 uppercase tracking-widest pl-2">
                            Showing {Math.min(totalCount, currentPage * pageSize + 1)} to {Math.min(totalCount, (currentPage + 1) * pageSize)} of {totalCount} records
                        </div>
                        <div className="flex items-center gap-2">
                            <button
                                onClick={() => setCurrentPage(p => Math.max(0, p - 1))}
                                disabled={currentPage === 0}
                                className="p-2 rounded-lg hover:bg-neutral-200 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                            >
                                <ChevronLeft size={18} />
                            </button>

                            <div className="flex items-center gap-1">
                                {Array.from({ length: Math.min(5, totalPages) }, (_, i) => {
                                    // Simple sliding window for page numbers
                                    let pageNum = i;
                                    if (totalPages > 5) {
                                        if (currentPage > 2) pageNum = currentPage - 2 + i;
                                        if (pageNum >= totalPages) pageNum = totalPages - 5 + i;
                                        if (pageNum < 0) pageNum = i;
                                    }

                                    return (
                                        <button
                                            key={pageNum}
                                            onClick={() => setCurrentPage(pageNum)}
                                            className={`w-8 h-8 rounded-lg text-xs font-bold transition-all ${currentPage === pageNum ? 'bg-brand-green text-white shadow-md' : 'text-neutral-500 hover:bg-neutral-200'}`}
                                        >
                                            {pageNum + 1}
                                        </button>
                                    );
                                })}
                            </div>

                            <button
                                onClick={() => setCurrentPage(p => Math.min(totalPages - 1, p + 1))}
                                disabled={currentPage >= totalPages - 1}
                                className="p-2 rounded-lg hover:bg-neutral-200 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                            >
                                <ChevronRight size={18} />
                            </button>
                        </div>

                        <div className="flex items-center gap-2 pr-2">
                            <span className="text-[10px] font-black text-neutral-400 uppercase tracking-widest">Rows per page:</span>
                            <select
                                value={pageSize}
                                onChange={(e) => {
                                    setPageSize(Number(e.target.value));
                                    setCurrentPage(0);
                                }}
                                className="bg-transparent text-xs font-bold text-neutral-600 outline-none cursor-pointer"
                            >
                                {[10, 25, 50, 100].map(size => (
                                    <option key={size} value={size}>{size}</option>
                                ))}
                            </select>
                        </div>
                    </div>
                </div>
            )}
        </div>


            <HotelFormModal
                isOpen={isHotelModalOpen}
                onClose={() => setIsHotelModalOpen(false)}
                hotel={selectedHotel}
                onSave={loadData}
                userRole={userRole}
            />
            <ActivityFormModal
                isOpen={isActivityModalOpen}
                onClose={() => setIsActivityModalOpen(false)}
                onSave={loadData}
                activity={selectedActivity}
            />
            <VendorFormModal
                isOpen={isVendorModalOpen}
                onClose={() => setIsVendorModalOpen(false)}
                vendor={selectedVendor}
                onSave={loadData}
                userRole={userRole}
            />
            <DriverFormModal
                isOpen={isDriverModalOpen}
                onClose={() => setIsDriverModalOpen(false)}
                driver={selectedDriver}
                onSave={loadData}
                userRole={userRole}
            />
            <TourGuideFormModal
                isOpen={isGuideModalOpen}
                onClose={() => setIsGuideModalOpen(false)}
                guide={selectedGuide}
                onSave={loadData}
                userRole={userRole}
            />
            <TransportProviderFormModal
                isOpen={isTransportModalOpen}
                onClose={() => setIsTransportModalOpen(false)}
                provider={selectedTransport}
                onSave={loadData}
                userRole={userRole}
            />
            <RestaurantFormModal
                isOpen={isRestaurantModalOpen}
                onClose={() => setIsRestaurantModalOpen(false)}
                restaurant={selectedRestaurant}
                onSave={loadData}
                userRole={userRole}
            />
            <ApprovalReviewModal
                isOpen={isApprovalModalOpen}
                onClose={() => setIsApprovalModalOpen(false)}
                request={selectedApproval}
                onResolved={() => {
                    loadData();
                    // Optionally refresh other tabs data if we switch
                }}
            />
            <ConciergeCostItemFormModal
                isOpen={isConciergeCostModalOpen}
                onClose={() => setIsConciergeCostModalOpen(false)}
                item={selectedConciergeCost}
                onSave={loadData}
                userRole={userRole}
            />
        </div>
    );
}
