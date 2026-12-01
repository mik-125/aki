import type { Metadata } from "next";
import PlaceholderPage from "../../components/PlaceholderPage";

export const metadata: Metadata = { title: "Connector" };

export default function ConnectorPage() {
  // TODO(feature): Replace with a sensor status page (each board's room, online/offline,
  // last seen) backed by GET /api/sensors. Browsers can't connect to the boards; see docs/ARCHITECTURE.md.
  return (
    <PlaceholderPage href="/connector">
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" disabled className="min-h-11 cursor-not-allowed rounded-lg border border-neutral-200 bg-neutral-100 px-4 text-sm font-semibold text-neutral-500">
          Connect device
        </button>
        <p className="flex items-center gap-2 rounded-full border border-neutral-200 px-3 py-1.5 text-sm text-neutral-700">
          <span aria-hidden="true" className="size-2 rounded-full bg-neutral-400" />
          No device connected
        </p>
      </div>
    </PlaceholderPage>
  );
}
