import { useState, useEffect } from "react";
import {
    X,
    CheckCircle,
    AlertCircle,
    Image as ImageIcon,
    Upload,
    Trash2,
    Loader2,
    ExternalLink,
    Sparkles,
    Users,
    DollarSign,
    CalendarDays,
    Globe,
} from "lucide-react";
import { Activity } from "@/services/master-data.service";
import { getActivitySlug, slugifyActivityText } from "@/dtos/activity.dto";
import { saveActivityAction, uploadActivityImageAction } from "@/actions/admin.actions";

interface ActivityFormModalProps {
    isOpen: boolean;
    onClose: () => void;
    onSave: () => void;
    activity: Activity | null;
}

const ALL_MONTHS = [
    "Jan", "Feb", "Mar", "Apr", "May", "Jun",
    "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

const padImages = (imagesArray?: string[]) => {
    const arr = imagesArray || [];
    return [
        arr[0] || "/images/activities/",
        arr[1] || "/images/activities/",
        arr[2] || "/images/activities/",
    ];
};

const boolToSelectVal = (val: boolean | null | undefined): string => {
    if (val === true) return "true";
    if (val === false) return "false";
    return "";
};

const selectValToBool = (val: string): boolean | null => {
    if (val === "true") return true;
    if (val === "false") return false;
    return null;
};

const createEmptyForm = (): Partial<Activity> => ({
    activity_name: "",
    slug: "",
    category: "",
    location_name: "",
    district: "",
    description: "",
    detailed_description: "",
    duration_hours: 1,
    time_flexible: true,
    optimal_start_time: "",
    optimal_end_time: "",
    lat: 0,
    lng: 0,
    images: ["/images/activities/", "/images/activities/", "/images/activities/"],
    who_can_experience: "",
    suitable_for_children: null,
    suitable_for_elderly: null,
    suitable_for_teams: null,
    min_age: null,
    difficulty_level: "",
    rough_cost_per_person: "",
    cost_notes: "",
    best_time_of_year: "",
    best_months: [],
    highlights: [],
    what_to_bring: [],
    seo_title: "",
    seo_description: "",
});

export default function ActivityFormModal({ isOpen, onClose, onSave, activity }: ActivityFormModalProps) {
    const [formData, setFormData] = useState<Partial<Activity>>(createEmptyForm());
    const [highlightsText, setHighlightsText] = useState("");
    const [whatToBringText, setWhatToBringText] = useState("");
    const [isSaving, setIsSaving] = useState(false);
    const [uploadingIndex, setUploadingIndex] = useState<number | null>(null);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        if (activity) {
            setFormData({
                ...createEmptyForm(),
                ...activity,
                images: padImages(activity.images),
                best_months: Array.isArray(activity.best_months) ? activity.best_months : [],
            });
            setHighlightsText(Array.isArray(activity.highlights) ? activity.highlights.join("\n") : "");
            setWhatToBringText(Array.isArray(activity.what_to_bring) ? activity.what_to_bring.join("\n") : "");
        } else {
            setFormData(createEmptyForm());
            setHighlightsText("");
            setWhatToBringText("");
        }
        setError(null);
    }, [activity, isOpen]);

    const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
        const { name, value, type } = e.target;
        let finalValue: any = value;

        if (type === "number") {
            finalValue = value === "" ? "" : Number(value);
        } else if (type === "checkbox") {
            finalValue = (e.target as HTMLInputElement).checked;
        }

        setFormData(prev => ({ ...prev, [name]: finalValue }));
    };

    const handleSuitabilityChange = (
        field: "suitable_for_children" | "suitable_for_elderly" | "suitable_for_teams",
        val: string
    ) => {
        setFormData(prev => ({ ...prev, [field]: selectValToBool(val) }));
    };

    const toggleBestMonth = (month: string) => {
        setFormData(prev => {
            const current = Array.isArray(prev.best_months) ? prev.best_months : [];
            const exists = current.includes(month);
            const updated = exists
                ? current.filter(m => m !== month)
                : ALL_MONTHS.filter(m => m === month || current.includes(m));
            return { ...prev, best_months: updated };
        });
    };

    const handleGenerateSlug = () => {
        const suggested = slugifyActivityText(
            `${formData.activity_name || ""}${formData.location_name ? `-${formData.location_name}` : ""}`
        );
        setFormData(prev => ({ ...prev, slug: suggested }));
    };

    const handleImageChange = (index: number, val: string) => {
        setFormData(prev => {
            const currentImages = [...(prev.images || ["/images/activities/", "/images/activities/", "/images/activities/"])];
            currentImages[index] = val;
            return { ...prev, images: currentImages };
        });
    };

    const handleFileUpload = async (index: number, e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;

        setUploadingIndex(index);
        setError(null);

        try {
            const formDataPayload = new FormData();
            formDataPayload.append("file", file);

            const res = await uploadActivityImageAction(formDataPayload);
            if (res.success && res.url) {
                handleImageChange(index, res.url);
            } else {
                setError(res.error || "Failed to upload image");
            }
        } catch (err: any) {
            setError(err.message || "Error uploading image");
        } finally {
            setUploadingIndex(null);
            e.target.value = "";
        }
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setIsSaving(true);
        setError(null);

        const payload: any = { ...formData };
        delete payload.price; // Ensure no stale price goes to the DB

        if (payload.optimal_start_time === "") payload.optimal_start_time = null;
        if (payload.optimal_end_time === "") payload.optimal_end_time = null;
        if (payload.lat === "") payload.lat = null;
        if (payload.lng === "") payload.lng = null;
        if (payload.duration_hours === "") payload.duration_hours = null;
        if (payload.min_age === "" || payload.min_age === undefined) payload.min_age = null;
        if (payload.difficulty_level === "") payload.difficulty_level = null;
        if (payload.detailed_description === "") payload.detailed_description = null;
        if (payload.who_can_experience === "") payload.who_can_experience = null;
        if (payload.rough_cost_per_person === "") payload.rough_cost_per_person = null;
        if (payload.cost_notes === "") payload.cost_notes = null;
        if (payload.best_time_of_year === "") payload.best_time_of_year = null;
        if (payload.seo_title === "") payload.seo_title = null;
        if (payload.seo_description === "") payload.seo_description = null;

        const cleanImages = (payload.images || [])
            .map((img: string) => img.trim())
            .filter((img: string) => img !== "" && img !== "/images/activities/");
        payload.images = cleanImages;

        payload.highlights = highlightsText
            .split("\n")
            .map(s => s.trim())
            .filter(Boolean);
        payload.what_to_bring = whatToBringText
            .split("\n")
            .map(s => s.trim())
            .filter(Boolean);
        payload.best_months = Array.isArray(payload.best_months) ? payload.best_months : [];

        try {
            const res = await saveActivityAction(payload);
            if (res.success) {
                onSave();
                onClose();
            } else {
                setError(res.error || "Failed to save activity");
            }
        } catch (err: any) {
            setError(err.message || "An unexpected error occurred");
        } finally {
            setIsSaving(false);
        }
    };

    if (!isOpen) return null;

    const previewSlug = activity?.id
        ? getActivitySlug({
              id: activity.id,
              slug: formData.slug,
              activity_name: formData.activity_name || activity.activity_name,
              location_name: formData.location_name || activity.location_name,
          })
        : null;

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-in fade-in duration-200">
            <div className="bg-white rounded-2xl shadow-xl w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden">
                <div className="flex justify-between items-center p-6 border-b border-neutral-100 shrink-0 gap-4">
                    <div>
                        <h2 className="text-xl font-bold font-playfair text-brand-charcoal">
                            {activity ? "Edit Activity & Public Page" : "Add New Activity"}
                        </h2>
                        <p className="text-xs text-neutral-400 mt-0.5">
                            Manage core details and public SEO page content for /activities/[slug]
                        </p>
                    </div>
                    <div className="flex items-center gap-3">
                        {previewSlug && (
                            <a
                                href={`/activities/${previewSlug}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-brand-green/10 text-brand-green hover:bg-brand-green/15 text-xs font-semibold transition-colors"
                            >
                                <span>View Public Page</span>
                                <ExternalLink size={13} />
                            </a>
                        )}
                        <button onClick={onClose} className="text-neutral-400 hover:text-neutral-600 transition-colors">
                            <X size={24} />
                        </button>
                    </div>
                </div>

                <div className="p-6 overflow-y-auto flex-1">
                    {error && (
                        <div className="mb-6 p-4 bg-red-50 text-red-700 rounded-xl flex items-start gap-3 border border-red-100">
                            <AlertCircle size={20} className="shrink-0 mt-0.5" />
                            <p className="text-sm font-medium">{error}</p>
                        </div>
                    )}

                    <form id="activity-form" onSubmit={handleSubmit} className="space-y-8">
                        {/* Core Activity Information */}
                        <div className="space-y-5">
                            <h3 className="text-sm font-bold text-brand-charcoal uppercase tracking-wider">
                                Core Activity Information
                            </h3>
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                                <div className="space-y-1.5">
                                    <label className="text-xs font-bold text-neutral-500 uppercase tracking-wider">Activity Name *</label>
                                    <input
                                        type="text"
                                        name="activity_name"
                                        required
                                        value={formData.activity_name || ""}
                                        onChange={handleChange}
                                        className="w-full p-2.5 bg-neutral-50 border border-neutral-200 rounded-lg outline-none focus:ring-2 focus:ring-brand-gold/20 focus:border-brand-gold text-sm"
                                        placeholder="e.g. Hot Air Ballooning"
                                    />
                                </div>

                                <div className="space-y-1.5">
                                    <label className="text-xs font-bold text-neutral-500 uppercase tracking-wider">Category *</label>
                                    <input
                                        type="text"
                                        name="category"
                                        required
                                        value={formData.category || ""}
                                        onChange={handleChange}
                                        className="w-full p-2.5 bg-neutral-50 border border-neutral-200 rounded-lg outline-none focus:ring-2 focus:ring-brand-gold/20 focus:border-brand-gold text-sm"
                                        placeholder="e.g. Adventure, Wildlife"
                                    />
                                </div>

                                <div className="space-y-1.5">
                                    <label className="text-xs font-bold text-neutral-500 uppercase tracking-wider">Location Name *</label>
                                    <input
                                        type="text"
                                        name="location_name"
                                        required
                                        value={formData.location_name || ""}
                                        onChange={handleChange}
                                        className="w-full p-2.5 bg-neutral-50 border border-neutral-200 rounded-lg outline-none focus:ring-2 focus:ring-brand-gold/20 focus:border-brand-gold text-sm"
                                        placeholder="e.g. Dambulla"
                                    />
                                </div>

                                <div className="space-y-1.5">
                                    <label className="text-xs font-bold text-neutral-500 uppercase tracking-wider">District *</label>
                                    <input
                                        type="text"
                                        name="district"
                                        required
                                        value={formData.district || ""}
                                        onChange={handleChange}
                                        className="w-full p-2.5 bg-neutral-50 border border-neutral-200 rounded-lg outline-none focus:ring-2 focus:ring-brand-gold/20 focus:border-brand-gold text-sm"
                                        placeholder="e.g. Matale"
                                    />
                                </div>

                                <div className="space-y-1.5">
                                    <label className="text-xs font-bold text-neutral-500 uppercase tracking-wider">Duration (Hours) *</label>
                                    <input
                                        type="number"
                                        name="duration_hours"
                                        required
                                        step="0.5"
                                        min="0"
                                        value={formData.duration_hours || ""}
                                        onChange={handleChange}
                                        className="w-full p-2.5 bg-neutral-50 border border-neutral-200 rounded-lg outline-none focus:ring-2 focus:ring-brand-gold/20 focus:border-brand-gold text-sm"
                                    />
                                </div>

                                <div className="space-y-1.5">
                                    <div className="flex items-center justify-between">
                                        <label className="text-xs font-bold text-neutral-500 uppercase tracking-wider">URL Slug</label>
                                        <button
                                            type="button"
                                            onClick={handleGenerateSlug}
                                            className="text-[11px] font-semibold text-brand-green hover:underline"
                                        >
                                            Auto-generate
                                        </button>
                                    </div>
                                    <input
                                        type="text"
                                        name="slug"
                                        value={formData.slug || ""}
                                        onChange={handleChange}
                                        className="w-full p-2.5 bg-neutral-50 border border-neutral-200 rounded-lg outline-none focus:ring-2 focus:ring-brand-gold/20 focus:border-brand-gold text-sm font-mono"
                                        placeholder="e.g. hot-air-ballooning-dambulla"
                                    />
                                </div>

                                <div className="space-y-1.5">
                                    <label className="text-xs font-bold text-neutral-500 uppercase tracking-wider">Optimal Start Time</label>
                                    <input
                                        type="time"
                                        name="optimal_start_time"
                                        value={formData.optimal_start_time || ""}
                                        onChange={handleChange}
                                        className="w-full p-2.5 bg-neutral-50 border border-neutral-200 rounded-lg outline-none focus:ring-2 focus:ring-brand-gold/20 focus:border-brand-gold text-sm"
                                    />
                                </div>

                                <div className="space-y-1.5">
                                    <label className="text-xs font-bold text-neutral-500 uppercase tracking-wider">Optimal End Time</label>
                                    <input
                                        type="time"
                                        name="optimal_end_time"
                                        value={formData.optimal_end_time || ""}
                                        onChange={handleChange}
                                        className="w-full p-2.5 bg-neutral-50 border border-neutral-200 rounded-lg outline-none focus:ring-2 focus:ring-brand-gold/20 focus:border-brand-gold text-sm"
                                    />
                                </div>
                            </div>

                            <div className="space-y-1.5">
                                <label className="text-xs font-bold text-neutral-500 uppercase tracking-wider">Short Summary Description *</label>
                                <textarea
                                    name="description"
                                    rows={3}
                                    required
                                    value={formData.description || ""}
                                    onChange={handleChange}
                                    className="w-full p-2.5 bg-neutral-50 border border-neutral-200 rounded-lg outline-none focus:ring-2 focus:ring-brand-gold/20 focus:border-brand-gold text-sm resize-y"
                                    placeholder="Short card summary shown on /custom-plan and hero intro..."
                                />
                            </div>

                            <div className="flex items-center gap-3 bg-neutral-50 p-4 rounded-xl border border-neutral-100">
                                <input
                                    type="checkbox"
                                    id="time_flexible"
                                    name="time_flexible"
                                    checked={formData.time_flexible || false}
                                    onChange={handleChange}
                                    className="w-5 h-5 text-brand-gold border-neutral-300 rounded focus:ring-brand-gold"
                                />
                                <label htmlFor="time_flexible" className="text-sm font-medium text-brand-charcoal cursor-pointer">
                                    Time Flexible? (Can this activity be done at any time of the day?)
                                </label>
                            </div>
                        </div>

                        {/* About This Experience in Detail */}
                        <div className="space-y-4 border-t border-neutral-100 pt-6">
                            <h3 className="text-sm font-bold text-brand-charcoal uppercase tracking-wider flex items-center gap-2">
                                <Sparkles size={17} className="text-brand-gold" />
                                About This Experience in Detail
                            </h3>

                            <div className="space-y-1.5">
                                <label className="text-xs font-bold text-neutral-500 uppercase tracking-wider">
                                    Detailed Experience Guide
                                </label>
                                <textarea
                                    name="detailed_description"
                                    rows={6}
                                    value={formData.detailed_description || ""}
                                    onChange={handleChange}
                                    className="w-full p-3 bg-neutral-50 border border-neutral-200 rounded-lg outline-none focus:ring-2 focus:ring-brand-gold/20 focus:border-brand-gold text-sm resize-y"
                                    placeholder="Write a rich, multi-paragraph description of what guests will see, feel, and do during this experience. Separate paragraphs with a blank line."
                                />
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                                <div className="space-y-1.5">
                                    <label className="text-xs font-bold text-neutral-500 uppercase tracking-wider">
                                        Key Highlights (one per line)
                                    </label>
                                    <textarea
                                        rows={4}
                                        value={highlightsText}
                                        onChange={(e) => setHighlightsText(e.target.value)}
                                        className="w-full p-2.5 bg-neutral-50 border border-neutral-200 rounded-lg outline-none focus:ring-2 focus:ring-brand-gold/20 focus:border-brand-gold text-sm resize-y"
                                        placeholder={"Sunrise views over Sigiriya Rock\nChampagne toast upon landing\nPrivate hotel transfers included"}
                                    />
                                </div>

                                <div className="space-y-1.5">
                                    <label className="text-xs font-bold text-neutral-500 uppercase tracking-wider">
                                        What to Bring / Tips (one per line)
                                    </label>
                                    <textarea
                                        rows={4}
                                        value={whatToBringText}
                                        onChange={(e) => setWhatToBringText(e.target.value)}
                                        className="w-full p-2.5 bg-neutral-50 border border-neutral-200 rounded-lg outline-none focus:ring-2 focus:ring-brand-gold/20 focus:border-brand-gold text-sm resize-y"
                                        placeholder={"Comfortable closed-toe shoes\nLight jacket for early morning breeze\nCamera & sunglasses"}
                                    />
                                </div>
                            </div>
                        </div>

                        {/* Who Can Experience This Activity */}
                        <div className="space-y-4 border-t border-neutral-100 pt-6">
                            <h3 className="text-sm font-bold text-brand-charcoal uppercase tracking-wider flex items-center gap-2">
                                <Users size={17} className="text-brand-gold" />
                                Who Can Experience This Activity
                            </h3>

                            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-5 gap-4">
                                <div className="space-y-1.5">
                                    <label className="text-xs font-bold text-neutral-500 uppercase tracking-wider">Children</label>
                                    <select
                                        value={boolToSelectVal(formData.suitable_for_children)}
                                        onChange={(e) => handleSuitabilityChange("suitable_for_children", e.target.value)}
                                        className="w-full p-2.5 bg-neutral-50 border border-neutral-200 rounded-lg outline-none focus:ring-2 focus:ring-brand-gold/20 focus:border-brand-gold text-sm"
                                    >
                                        <option value="">Unspecified</option>
                                        <option value="true">Yes – Suitable</option>
                                        <option value="false">No – Not Recommended</option>
                                    </select>
                                </div>

                                <div className="space-y-1.5">
                                    <label className="text-xs font-bold text-neutral-500 uppercase tracking-wider">Elderly Guests</label>
                                    <select
                                        value={boolToSelectVal(formData.suitable_for_elderly)}
                                        onChange={(e) => handleSuitabilityChange("suitable_for_elderly", e.target.value)}
                                        className="w-full p-2.5 bg-neutral-50 border border-neutral-200 rounded-lg outline-none focus:ring-2 focus:ring-brand-gold/20 focus:border-brand-gold text-sm"
                                    >
                                        <option value="">Unspecified</option>
                                        <option value="true">Yes – Suitable</option>
                                        <option value="false">No – Not Recommended</option>
                                    </select>
                                </div>

                                <div className="space-y-1.5">
                                    <label className="text-xs font-bold text-neutral-500 uppercase tracking-wider">Teams &amp; Groups</label>
                                    <select
                                        value={boolToSelectVal(formData.suitable_for_teams)}
                                        onChange={(e) => handleSuitabilityChange("suitable_for_teams", e.target.value)}
                                        className="w-full p-2.5 bg-neutral-50 border border-neutral-200 rounded-lg outline-none focus:ring-2 focus:ring-brand-gold/20 focus:border-brand-gold text-sm"
                                    >
                                        <option value="">Unspecified</option>
                                        <option value="true">Yes – Suitable</option>
                                        <option value="false">No – Not Recommended</option>
                                    </select>
                                </div>

                                <div className="space-y-1.5">
                                    <label className="text-xs font-bold text-neutral-500 uppercase tracking-wider">Min Age</label>
                                    <input
                                        type="number"
                                        name="min_age"
                                        min="0"
                                        max="99"
                                        value={formData.min_age ?? ""}
                                        onChange={handleChange}
                                        className="w-full p-2.5 bg-neutral-50 border border-neutral-200 rounded-lg outline-none focus:ring-2 focus:ring-brand-gold/20 focus:border-brand-gold text-sm"
                                        placeholder="e.g. 7"
                                    />
                                </div>

                                <div className="space-y-1.5">
                                    <label className="text-xs font-bold text-neutral-500 uppercase tracking-wider">Difficulty</label>
                                    <select
                                        name="difficulty_level"
                                        value={formData.difficulty_level || ""}
                                        onChange={handleChange}
                                        className="w-full p-2.5 bg-neutral-50 border border-neutral-200 rounded-lg outline-none focus:ring-2 focus:ring-brand-gold/20 focus:border-brand-gold text-sm"
                                    >
                                        <option value="">Select...</option>
                                        <option value="Easy">Easy</option>
                                        <option value="Moderate">Moderate</option>
                                        <option value="Challenging">Challenging</option>
                                    </select>
                                </div>
                            </div>

                            <div className="space-y-1.5">
                                <label className="text-xs font-bold text-neutral-500 uppercase tracking-wider">
                                    Who Can Experience This (Detailed Guidance)
                                </label>
                                <textarea
                                    name="who_can_experience"
                                    rows={3}
                                    value={formData.who_can_experience || ""}
                                    onChange={handleChange}
                                    className="w-full p-2.5 bg-neutral-50 border border-neutral-200 rounded-lg outline-none focus:ring-2 focus:ring-brand-gold/20 focus:border-brand-gold text-sm resize-y"
                                    placeholder="Explain suitability for families with children, senior travelers, mobility considerations, and corporate/group outings..."
                                />
                            </div>
                        </div>

                        {/* Rough Cost Per Person */}
                        <div className="space-y-4 border-t border-neutral-100 pt-6">
                            <h3 className="text-sm font-bold text-brand-charcoal uppercase tracking-wider flex items-center gap-2">
                                <DollarSign size={17} className="text-brand-gold" />
                                Rough Cost Per Person (Public Estimate)
                            </h3>

                            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                                <div className="space-y-1.5">
                                    <label className="text-xs font-bold text-neutral-500 uppercase tracking-wider">
                                        Rough Cost Per Person
                                    </label>
                                    <input
                                        type="text"
                                        name="rough_cost_per_person"
                                        value={formData.rough_cost_per_person || ""}
                                        onChange={handleChange}
                                        className="w-full p-2.5 bg-neutral-50 border border-neutral-200 rounded-lg outline-none focus:ring-2 focus:ring-brand-gold/20 focus:border-brand-gold text-sm"
                                        placeholder="e.g. $210 – $260 USD per person"
                                    />
                                </div>

                                <div className="space-y-1.5">
                                    <label className="text-xs font-bold text-neutral-500 uppercase tracking-wider">
                                        Cost Notes / What&apos;s Included
                                    </label>
                                    <input
                                        type="text"
                                        name="cost_notes"
                                        value={formData.cost_notes || ""}
                                        onChange={handleChange}
                                        className="w-full p-2.5 bg-neutral-50 border border-neutral-200 rounded-lg outline-none focus:ring-2 focus:ring-brand-gold/20 focus:border-brand-gold text-sm"
                                        placeholder="e.g. Includes pilot, insurance, refreshments; private basket extra"
                                    />
                                </div>
                            </div>
                        </div>

                        {/* Best Time of the Year */}
                        <div className="space-y-4 border-t border-neutral-100 pt-6">
                            <h3 className="text-sm font-bold text-brand-charcoal uppercase tracking-wider flex items-center gap-2">
                                <CalendarDays size={17} className="text-brand-gold" />
                                Best Time of the Year
                            </h3>

                            <div className="space-y-2">
                                <label className="text-xs font-bold text-neutral-500 uppercase tracking-wider">
                                    Select Ideal Months
                                </label>
                                <div className="grid grid-cols-6 sm:grid-cols-12 gap-1.5">
                                    {ALL_MONTHS.map((month) => {
                                        const active = (formData.best_months || []).includes(month);
                                        return (
                                            <button
                                                key={month}
                                                type="button"
                                                onClick={() => toggleBestMonth(month)}
                                                className={`py-2 rounded-lg text-xs font-semibold border transition-colors ${
                                                    active
                                                        ? "bg-brand-green text-white border-brand-green shadow-sm"
                                                        : "bg-neutral-50 text-neutral-500 border-neutral-200 hover:border-brand-gold"
                                                }`}
                                            >
                                                {month}
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>

                            <div className="space-y-1.5">
                                <label className="text-xs font-bold text-neutral-500 uppercase tracking-wider">
                                    Seasonal &amp; Weather Guidance
                                </label>
                                <textarea
                                    name="best_time_of_year"
                                    rows={3}
                                    value={formData.best_time_of_year || ""}
                                    onChange={handleChange}
                                    className="w-full p-2.5 bg-neutral-50 border border-neutral-200 rounded-lg outline-none focus:ring-2 focus:ring-brand-gold/20 focus:border-brand-gold text-sm resize-y"
                                    placeholder="e.g. Best from November to April when morning skies are clear and winds are calm across the Cultural Triangle..."
                                />
                            </div>
                        </div>

                        {/* Activity Images */}
                        <div className="space-y-4 border-t border-neutral-100 pt-6">
                            <h3 className="text-sm font-bold text-brand-charcoal uppercase tracking-wider flex items-center gap-2">
                                <ImageIcon size={18} className="text-brand-gold" />
                                Activity Images (Up to 3)
                            </h3>
                            <p className="text-xs text-neutral-400">
                                Upload image files (automatically converted and optimized to WebP) or enter relative paths.
                            </p>
                            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                                {[0, 1, 2].map((index) => {
                                    const imgVal = formData.images?.[index] ?? "/images/activities/";
                                    const isValidImg = imgVal && imgVal.trim() !== "" && imgVal !== "/images/activities/";
                                    const isUploading = uploadingIndex === index;

                                    return (
                                        <div key={index} className="space-y-2 bg-neutral-50 p-3 rounded-xl border border-neutral-200/80 flex flex-col justify-between">
                                            <div className="flex justify-between items-center mb-1">
                                                <label className="text-xs font-bold text-neutral-500 uppercase tracking-wider">Image {index + 1}</label>
                                                {isValidImg && (
                                                    <button
                                                        type="button"
                                                        onClick={() => handleImageChange(index, "/images/activities/")}
                                                        className="text-neutral-400 hover:text-red-600 transition-colors p-1"
                                                        title="Remove Image"
                                                    >
                                                        <Trash2 size={14} />
                                                    </button>
                                                )}
                                            </div>

                                            <div className="relative w-full h-28 bg-white rounded-lg border border-neutral-200 overflow-hidden flex items-center justify-center group mb-2">
                                                {isValidImg ? (
                                                    <img
                                                        src={imgVal}
                                                        alt={`Activity Preview ${index + 1}`}
                                                        className="w-full h-full object-cover"
                                                        onError={(e) => {
                                                            (e.target as HTMLElement).style.display = 'none';
                                                        }}
                                                    />
                                                ) : (
                                                    <div className="flex flex-col items-center gap-1 text-neutral-300">
                                                        <ImageIcon size={28} />
                                                        <span className="text-[10px] text-neutral-400">No Image</span>
                                                    </div>
                                                )}

                                                {isUploading && (
                                                    <div className="absolute inset-0 bg-black/50 backdrop-blur-xs flex flex-col items-center justify-center text-white gap-2">
                                                        <Loader2 size={24} className="animate-spin" />
                                                        <span className="text-[10px] font-bold">Optimizing...</span>
                                                    </div>
                                                )}
                                            </div>

                                            <div>
                                                <label
                                                    htmlFor={`activity-upload-file-${index}`}
                                                    className={`w-full py-2 px-3 text-xs font-bold rounded-lg border flex items-center justify-center gap-2 cursor-pointer transition-colors ${
                                                        isUploading
                                                            ? "bg-neutral-100 border-neutral-200 text-neutral-400 cursor-not-allowed"
                                                            : "bg-white border-neutral-300 text-neutral-700 hover:bg-neutral-100 hover:border-neutral-400"
                                                    }`}
                                                >
                                                    {isUploading ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />}
                                                    {isUploading ? "Uploading..." : "Upload File"}
                                                </label>
                                                <input
                                                    type="file"
                                                    id={`activity-upload-file-${index}`}
                                                    accept="image/*"
                                                    disabled={isUploading}
                                                    onChange={(e) => handleFileUpload(index, e)}
                                                    className="hidden"
                                                />
                                            </div>

                                            <input
                                                type="text"
                                                value={imgVal}
                                                onChange={(e) => handleImageChange(index, e.target.value)}
                                                className="w-full p-2 bg-white border border-neutral-200 rounded-lg outline-none focus:ring-1 focus:ring-brand-gold text-xs text-neutral-600 truncate mt-1"
                                                placeholder="/images/activities/image.avif"
                                            />
                                        </div>
                                    );
                                })}
                            </div>
                        </div>

                        {/* Optional SEO Overrides & Coordinates */}
                        <div className="space-y-4 border-t border-neutral-100 pt-6">
                            <h3 className="text-sm font-bold text-brand-charcoal uppercase tracking-wider flex items-center gap-2">
                                <Globe size={17} className="text-brand-gold" />
                                SEO Metadata Overrides &amp; Coordinates (Optional)
                            </h3>

                            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                                <div className="space-y-1.5">
                                    <label className="text-xs font-bold text-neutral-500 uppercase tracking-wider">Custom SEO Title</label>
                                    <input
                                        type="text"
                                        name="seo_title"
                                        value={formData.seo_title || ""}
                                        onChange={handleChange}
                                        className="w-full p-2.5 bg-neutral-50 border border-neutral-200 rounded-lg outline-none focus:ring-2 focus:ring-brand-gold/20 focus:border-brand-gold text-sm"
                                        placeholder="Auto-generated if left blank"
                                    />
                                </div>

                                <div className="space-y-1.5">
                                    <label className="text-xs font-bold text-neutral-500 uppercase tracking-wider">Custom Meta Description</label>
                                    <input
                                        type="text"
                                        name="seo_description"
                                        value={formData.seo_description || ""}
                                        onChange={handleChange}
                                        className="w-full p-2.5 bg-neutral-50 border border-neutral-200 rounded-lg outline-none focus:ring-2 focus:ring-brand-gold/20 focus:border-brand-gold text-sm"
                                        placeholder="Auto-generated from summary & cost if left blank"
                                    />
                                </div>

                                <div className="space-y-1.5">
                                    <label className="text-xs font-bold text-neutral-500 uppercase tracking-wider">Latitude</label>
                                    <input
                                        type="number"
                                        step="any"
                                        name="lat"
                                        value={formData.lat || ""}
                                        onChange={handleChange}
                                        className="w-full p-2.5 bg-neutral-50 border border-neutral-200 rounded-lg outline-none focus:ring-2 focus:ring-brand-gold/20 focus:border-brand-gold text-sm"
                                    />
                                </div>

                                <div className="space-y-1.5">
                                    <label className="text-xs font-bold text-neutral-500 uppercase tracking-wider">Longitude</label>
                                    <input
                                        type="number"
                                        step="any"
                                        name="lng"
                                        value={formData.lng || ""}
                                        onChange={handleChange}
                                        className="w-full p-2.5 bg-neutral-50 border border-neutral-200 rounded-lg outline-none focus:ring-2 focus:ring-brand-gold/20 focus:border-brand-gold text-sm"
                                    />
                                </div>
                            </div>
                        </div>
                    </form>
                </div>

                <div className="p-6 border-t border-neutral-100 flex justify-end gap-3 shrink-0">
                    <button
                        type="button"
                        onClick={onClose}
                        disabled={isSaving}
                        className="px-6 py-2.5 rounded-lg font-medium text-neutral-600 hover:bg-neutral-100 transition-colors"
                    >
                        Cancel
                    </button>
                    <button
                        type="submit"
                        form="activity-form"
                        disabled={isSaving}
                        className="px-6 py-2.5 rounded-lg font-medium bg-brand-charcoal text-white hover:bg-black transition-colors flex items-center gap-2"
                    >
                        {isSaving ? (
                            <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                        ) : (
                            <CheckCircle size={18} />
                        )}
                        {isSaving ? "Saving..." : "Save Activity"}
                    </button>
                </div>
            </div>
        </div>
    );
}
