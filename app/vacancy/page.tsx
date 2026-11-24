import type { Metadata } from "next";
import PlaceholderPage from "../../components/PlaceholderPage";

export const metadata: Metadata = { title: "Room Vacancy" };

export default function VacancyPage() {
  // TODO(feature): Populate this area with real room availability data.
  return (
    <PlaceholderPage href="/vacancy">
      <div className="grid min-h-40 place-items-center rounded-xl border border-dashed border-neutral-300 bg-neutral-50 p-4">
        <p className="text-sm text-neutral-600">No room data yet</p>
      </div>
    </PlaceholderPage>
  );
}
