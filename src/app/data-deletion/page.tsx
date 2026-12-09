import { withLocalizedCanonical } from "@/utils/seo-i18n";
import MainLayout from "@/components/layout/MainLayout";
import Link from "next/link";
import { Trash2, Mail, ShieldCheck, Clock, Database, HelpCircle } from "lucide-react";
import { Metadata } from "next";

const baseMetadata: Metadata = {
    title: "User Data Deletion | Nilathra Collection",
    description: "Instructions on how to request the deletion of your personal data from Nilathra Collection and connected Meta (Facebook and Instagram) services.",
    alternates: {
        canonical: "https://www.nilathra.com/data-deletion",
    },
    openGraph: {
        title: "User Data Deletion | Nilathra Collection",
        description: "Instructions on how to request the deletion of your personal data from Nilathra Collection and connected Meta (Facebook and Instagram) services.",
        url: "https://www.nilathra.com/data-deletion",
        siteName: "Nilathra Collection",
        type: "website",
    },
};

export async function generateMetadata(): Promise<Metadata> {
    return withLocalizedCanonical("/data-deletion", baseMetadata);
}

export default function DataDeletionPage() {
    return (
        <MainLayout>
            {/* Hero Section */}
            <section className="relative h-[40vh] min-h-[300px] flex items-center justify-center overflow-hidden bg-brand-green">
                <div className="absolute inset-0 z-0 opacity-10">
                    <div className="absolute top-[-10%] left-[-10%] w-[50%] h-[50%] bg-brand-gold rounded-full blur-[120px]" />
                    <div className="absolute bottom-[-10%] right-[-10%] w-[50%] h-[50%] bg-white rounded-full blur-[120px]" />
                </div>
                <div className="relative z-10 text-center text-white px-6">
                    <span className="text-brand-gold font-medium uppercase tracking-[0.4em] text-sm mb-4 block">Compliance</span>
                    <h1 className="text-4xl md:text-6xl font-serif">User Data Deletion</h1>
                </div>
            </section>

            {/* Content Section */}
            <section className="py-24 px-6 md:px-12 bg-white">
                <div className="max-w-4xl mx-auto">
                    <div className="prose prose-lg max-w-none text-brand-charcoal/80 font-light space-y-12">

                        <div className="space-y-6">
                            <div className="flex items-center gap-3 text-brand-green">
                                <Trash2 size={24} className="text-brand-gold" />
                                <h2 className="text-3xl font-serif m-0">How to Request Deletion of Your Data</h2>
                            </div>
                            <p>
                                <strong>Nilathra Collection (Pvt) Ltd</strong> respects your privacy and your right to control your personal information. If you have interacted with our website, travel services, or any connected Meta (Facebook or Instagram) application or page, you may request that we delete your personal data at any time using the instructions below.
                            </p>
                        </div>

                        <div className="space-y-6">
                            <div className="flex items-center gap-3 text-brand-green">
                                <Mail size={24} className="text-brand-gold" />
                                <h2 className="text-3xl font-serif m-0">Option 1: Submit a Direct Deletion Request</h2>
                            </div>
                            <p>
                                To request permanent deletion of your personal data from our systems, please send an email to our Data Privacy Manager:
                            </p>
                            <ol className="list-decimal pl-6 space-y-2">
                                <li>
                                    Email{" "}
                                    <a
                                        href="mailto:concierge@nilathra.com?subject=Data%20Deletion%20Request"
                                        className="text-brand-green font-medium hover:underline"
                                    >
                                        concierge@nilathra.com
                                    </a>{" "}
                                    with the subject line <strong>&ldquo;Data Deletion Request&rdquo;</strong>.
                                </li>
                                <li>
                                    Include your <strong>full name</strong>, the <strong>email address</strong> or <strong>phone number</strong> associated with your inquiry or booking, and (if applicable) your <strong>Facebook or Instagram username / ID</strong>.
                                </li>
                                <li>
                                    Specify whether you would like all personal data deleted or specific records removed.
                                </li>
                            </ol>
                        </div>

                        <div className="space-y-6">
                            <div className="flex items-center gap-3 text-brand-green">
                                <ShieldCheck size={24} className="text-brand-gold" />
                                <h2 className="text-3xl font-serif m-0">Option 2: Remove App Access via Facebook</h2>
                            </div>
                            <p>
                                If you previously connected or interacted with a Nilathra Collection app through Facebook, you can revoke access directly from your Facebook account:
                            </p>
                            <ol className="list-decimal pl-6 space-y-2">
                                <li>Go to your Facebook account&apos;s <strong>Settings &amp; Privacy</strong> &rarr; <strong>Settings</strong>.</li>
                                <li>Select <strong>Apps and Websites</strong> (or <strong>Business Integrations</strong>) from the menu.</li>
                                <li>Locate <strong>Nilathra Collection</strong> in the list of active apps.</li>
                                <li>Click <strong>Remove</strong> and confirm to revoke access and stop further data sharing.</li>
                            </ol>
                            <p>
                                After removing the app from Facebook, you may also email{" "}
                                <a
                                    href="mailto:concierge@nilathra.com?subject=Data%20Deletion%20Request"
                                    className="text-brand-green font-medium hover:underline"
                                >
                                    concierge@nilathra.com
                                </a>{" "}
                                to confirm removal of any previously stored records on our servers.
                            </p>
                        </div>

                        <div className="space-y-6">
                            <div className="flex items-center gap-3 text-brand-green">
                                <Database size={24} className="text-brand-gold" />
                                <h2 className="text-3xl font-serif m-0">What Data Will Be Deleted</h2>
                            </div>
                            <p>
                                Upon verifying your identity, we will permanently erase all personal data we hold about you across our databases and connected systems, including:
                            </p>
                            <ul className="list-disc pl-6 space-y-2">
                                <li>Contact details (name, email address, telephone number, billing address).</li>
                                <li>Travel inquiries, custom itinerary requests, and profile preferences.</li>
                                <li>Any identifiers or communication records received via Meta (Facebook / Instagram) integrations.</li>
                            </ul>
                            <p>
                                <strong>Legal Retention Exceptions:</strong> Where required by applicable law (such as tax, accounting, or statutory financial regulations), certain transactional invoices or legal records may be retained strictly for the legally mandated period and isolated from active processing.
                            </p>
                        </div>

                        <div className="space-y-6">
                            <div className="flex items-center gap-3 text-brand-green">
                                <Clock size={24} className="text-brand-gold" />
                                <h2 className="text-3xl font-serif m-0">Verification &amp; Response Timeline</h2>
                            </div>
                            <ul className="list-disc pl-6 space-y-2">
                                <li><strong>Acknowledgment:</strong> We will acknowledge receipt of your deletion request within <strong>3 business days</strong>.</li>
                                <li><strong>Verification:</strong> To protect your privacy, we may ask you to confirm ownership of the email address or account associated with the request.</li>
                                <li><strong>Completion:</strong> All eligible personal data will be deleted within <strong>30 calendar days</strong>, and we will send you a written confirmation once the deletion is complete.</li>
                            </ul>
                        </div>

                        <div className="space-y-6">
                            <div className="flex items-center gap-3 text-brand-green">
                                <HelpCircle size={24} className="text-brand-gold" />
                                <h2 className="text-3xl font-serif m-0">Questions &amp; Privacy Policy</h2>
                            </div>
                            <p>
                                If you have any questions about how we handle or delete your personal data, please contact our Data Privacy Manager at{" "}
                                <a
                                    href="mailto:concierge@nilathra.com"
                                    className="text-brand-green font-medium hover:underline"
                                >
                                    concierge@nilathra.com
                                </a>{" "}
                                or review our full{" "}
                                <Link href="/privacy" className="text-brand-green font-medium hover:underline">
                                    Privacy Policy
                                </Link>
                                .
                            </p>
                        </div>

                        <div className="pt-12 border-t border-brand-charcoal/10 text-brand-charcoal/60 text-sm">
                            <p>Last Updated: {new Date().toLocaleDateString("en-US", { month: "long", year: "numeric" })}</p>
                            <p>Nilathra Collection (Pvt) Ltd | Data Privacy Management Team</p>
                        </div>
                    </div>
                </div>
            </section>
        </MainLayout>
    );
}
