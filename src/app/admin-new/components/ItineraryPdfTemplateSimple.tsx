import React from 'react';
import { InternalItineraryBlock } from '@/other/interfaces';
import { TouristDataDTO } from '@/dtos/tourist-data.dto';
import { TravelStyle, ItineraryBlockTypes } from '@/types/types';

interface ItineraryPdfTemplateSimpleProps {
  itinerary: InternalItineraryBlock[];
  touristData: TouristDataDTO;
  travelStyle: TravelStyle;
  guideNeeded: boolean;
  chauffeurNeeded: boolean;
  appSettings?: any;
  masterData?: any;
  dayCostOverrides?: Record<number, any>;
  dailyDriverAssignments?: Record<number, any>;
  dailyVehicleAssignments?: Record<number, any>;
  dbActivities?: any[];
  tourConcierges?: any[];
  accommodations?: any[];
  conciergeTotal?: number;
  // Accepted for prop-compatibility with the detailed template
  singleRoomsCount?: number;
  doubleRoomsCount?: number;
  tripleRoomsCount?: number;
  familyRoomsCount?: number;
  tripStatus?: string;
}

/** Simplified, itinerary-only PDF proposal with a repeating page header across page breaks. */
export const ItineraryPdfTemplateSimple = React.forwardRef<HTMLDivElement, ItineraryPdfTemplateSimpleProps>(
  (props, ref) => {
    const { itinerary, touristData, travelStyle, guideNeeded, chauffeurNeeded } = props;

    const clientName = touristData.profile
      ? `${touristData.profile.first_name || ''} ${touristData.profile.last_name || ''}`.trim() || 'Valued Guest'
      : 'Valued Guest';

    const adults = touristData.preferences?.adults || 0;
    const children = touristData.preferences?.children || 0;
    const infants = touristData.preferences?.infants || 0;
    const arrivalDate = touristData.preferences?.arrival_date || '';
    const departureDate = touristData.preferences?.departure_date || '';

    const calculatedDateDays = (arrivalDate && departureDate) ? (() => {
      const arr = new Date(arrivalDate);
      const dep = new Date(departureDate);
      if (!isNaN(arr.getTime()) && !isNaN(dep.getTime()) && dep >= arr) {
        return Math.ceil(Math.abs(dep.getTime() - arr.getTime()) / (1000 * 60 * 60 * 24)) + 1;
      }
      return 0;
    })() : 0;
    const maxItineraryDay = itinerary.reduce((max, b) => Math.max(max, b.dayNumber), 0);
    const durationDays = Math.max(
      calculatedDateDays,
      touristData.preferences?.duration_days || 0,
      maxItineraryDay,
      1
    );

    const dayDate = (dayNum: number) => {
      if (!arrivalDate) return '';
      const d = new Date(arrivalDate);
      if (isNaN(d.getTime())) return '';
      d.setDate(d.getDate() + (dayNum - 1));
      return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
    };

    const days = Array.from({ length: durationDays }, (_, i) => i + 1);

    return (
      <div
        ref={ref}
        className="bg-white mx-auto font-sans antialiased text-[#1F2937]"
        style={{ width: '210mm', minHeight: '297mm', backgroundColor: '#FFFFFF', WebkitPrintColorAdjust: 'exact', printColorAdjust: 'exact' }}
      >
        <style dangerouslySetInnerHTML={{ __html: `
          @media print {
            body { background: white !important; margin: 0 !important; padding: 0 !important; }
            .simple-pdf-table { width: 100%; border-collapse: collapse; }
            .simple-pdf-thead { display: table-header-group !important; }
            .simple-pdf-tfoot { display: table-footer-group !important; }
            .print-page-break { page-break-after: always; break-after: page; }
            .print-avoid-break { page-break-inside: avoid; break-inside: avoid; }
          }
        ` }} />

        <table className="simple-pdf-table w-full border-collapse">
          {/* Repeating Header across every printed page */}
          <thead className="simple-pdf-thead">
            <tr>
              <td className="p-0">
                <div className="print-avoid-break px-10 pt-10 pb-6 border-b-2 border-[#D4AF37] bg-white">
                  <span className="text-[10px] text-[#8C6D3F] uppercase tracking-[0.35em] font-bold block">Nilathra Collection</span>
                  <h1 className="text-3xl font-serif text-[#111827] mt-2">Private Journey Proposal — {clientName}</h1>
                  <div className="mt-4 grid grid-cols-2 gap-x-8 gap-y-1 text-xs text-neutral-600">
                    <span><strong>Guests:</strong> {adults} Adults{children > 0 ? `, ${children} Children` : ''}{infants > 0 ? `, ${infants} Infants` : ''}</span>
                    <span><strong>Duration:</strong> {durationDays} Days / {durationDays > 1 ? durationDays - 1 : 1} Nights</span>
                    <span><strong>Style:</strong> {travelStyle}</span>
                    <span><strong>Travel Window:</strong> {arrivalDate ? `${new Date(arrivalDate).toLocaleDateString()} to ${departureDate ? new Date(departureDate).toLocaleDateString() : 'TBD'}` : 'Dates to be confirmed'}</span>
                    <span><strong>Services:</strong> {[chauffeurNeeded ? 'Private chauffeur' : null, guideNeeded ? 'National guide' : null].filter(Boolean).join(' & ') || 'Standard package'}</span>
                  </div>
                </div>
              </td>
            </tr>
          </thead>

          {/* Day-by-day itinerary only */}
          <tbody>
            {days.map((dayNum, idx) => {
              const dayBlocks = itinerary.filter(b => b.dayNumber === dayNum);
              const stay = dayBlocks.find(b => b.type === ItineraryBlockTypes.SLEEP);
              const activities = dayBlocks.filter(b => b.type === ItineraryBlockTypes.ACTIVITY);
              return (
                <tr key={dayNum} className="print-avoid-break">
                  <td className={`px-10 ${idx === 0 ? 'pt-6' : 'pt-5'} pb-0`}>
                    <div className="print-avoid-break">
                      <div className="flex items-baseline justify-between border-b border-neutral-200 pb-1 mb-2">
                        <h2 className="text-sm font-bold text-[#0A251D] uppercase tracking-wider">Day {dayNum}</h2>
                        <span className="text-[10px] text-neutral-500">
                          {dayDate(dayNum)}{dayDate(dayNum) ? ' · ' : ''}{activities.length} {activities.length === 1 ? 'Activity' : 'Activities'}
                        </span>
                      </div>
                      {!stay && activities.length === 0 ? (
                        <p className="text-[11px] text-neutral-400 italic">Leisure day.</p>
                      ) : (
                        <ul className="space-y-1">
                          {stay && (
                            <li className="text-[11px] text-neutral-700 flex gap-3">
                              <span className="w-16 shrink-0 text-[#8C6D3F] uppercase text-[9px] tracking-wider pt-[1px]">Stay</span>
                              <span className="flex-1">
                                {stay.hotelName || stay.name}
                                {stay.mealPlan ? ` (${stay.mealPlan})` : ''}
                                {stay.locationName ? <span className="text-neutral-400"> · {stay.locationName}</span> : null}
                              </span>
                            </li>
                          )}
                          {activities.map(b => (
                            <li key={b.id} className="text-[11px] text-neutral-700 flex gap-3">
                              <span className="w-16 shrink-0 text-[#8C6D3F] uppercase text-[9px] tracking-wider pt-[1px]">Activity</span>
                              <span className="flex-1">
                                {b.name}
                                {b.locationName ? <span className="text-neutral-400"> · {b.locationName}</span> : null}
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>

          {/* Bottom page margin spacer repeated on every printed page */}
          <tfoot className="simple-pdf-tfoot">
            <tr>
              <td className="p-0">
                <div className="h-8" />
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    );
  }
);

ItineraryPdfTemplateSimple.displayName = 'ItineraryPdfTemplateSimple';
