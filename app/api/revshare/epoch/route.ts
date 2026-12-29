import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

const CONTRACT_ADDRESS = "0x5EE54869Ecd5E752C31aF095187326D4A4D50e1c";
const FALLBACK_INTERVAL_MINUTES = 1244;
const FALLBACK_LAST_CHECK = "2026-12-29 03:33:13";

// Matches RevShare.ltd frontend date parser 1:1 (DB timestamps without TZ are UTC-03:00)
function parseRevShareDate(value?: string | null): number {
	if (!value || typeof value !== "string") return Number.NaN;
	const trimmed = value.trim();
	const normalized = trimmed.replace(" ", "T");
	const withOffset = /^\d{4}-\d\d-\d\d[ T]\d\d:\d\d:\d\d$/.test(trimmed)
		? `${normalized}-03:00`
		: normalized;
	return Date.parse(withOffset);
}

function formatCadenceLabel(minutes: number): string {
	if (!Number.isFinite(minutes) || minutes <= 0) return "24h";
	if (minutes % 60 === 0) {
		const hours = minutes / 60;
		return hours >= 48 && hours % 24 === 0 ? `${hours / 24} Days` : `${hours}h`;
	}
	if (minutes >= 2880) {
		return `~${(minutes / 1440).toFixed(1)} Days`;
	}
	const h = Math.floor(minutes / 60);
	const m = minutes % 60;
	return h > 0 ? `~${h}h ${m}m` : `${m}m`;
}

export async function GET() {
	try {
		const [tokenRes, distRes] = await Promise.all([
			fetch(`https://app.revshare.ltd/api/token/${CONTRACT_ADDRESS}`, {
				headers: { "User-Agent": "Mozilla/5.0" },
				signal: AbortSignal.timeout(6000),
				next: { revalidate: 30 },
			}),
			fetch(
				`https://app.revshare.ltd/api/token/${CONTRACT_ADDRESS}/distributions`,
				{
					headers: { "User-Agent": "Mozilla/5.0" },
					signal: AbortSignal.timeout(6000),
					next: { revalidate: 30 },
				},
			),
		]);

		if (!tokenRes.ok || !distRes.ok) {
			throw new Error(
				`Failed to fetch data from RevShare (${tokenRes.status}/${distRes.status})`,
			);
		}

		const tokenData = await tokenRes.json();
		const distData = await distRes.json();

		const token = tokenData?.token || tokenData;
		const parsedInterval = Number.parseInt(
			String(
				token?.distributionInterval ??
					token?.distribution_interval ??
					FALLBACK_INTERVAL_MINUTES,
			),
			10,
		);
		const distributionIntervalMinutes =
			Number.isFinite(parsedInterval) && parsedInterval > 0
				? parsedInterval
				: FALLBACK_INTERVAL_MINUTES;

		// Support both current RevShare object schema ({ lastCheck, rows: [{ date }] })
		// and legacy array schema ([{ date_added }])
		const rows: any[] = Array.isArray(distData)
			? distData
			: Array.isArray(distData?.rows)
				? distData.rows
				: [];

		const sorted = [...rows].sort(
			(a: any, b: any) =>
				parseRevShareDate(b?.date || b?.date_added || b?.dateAdded) -
				parseRevShareDate(a?.date || a?.date_added || a?.dateAdded),
		);
		const latest = sorted[0];

		const lastCheckRaw: string | undefined =
			(typeof distData?.lastCheck === "string" && distData.lastCheck) ||
			latest?.date ||
			latest?.date_added ||
			latest?.dateAdded;

		const lastCheckMs = parseRevShareDate(lastCheckRaw);
		if (!Number.isFinite(lastCheckMs)) {
			throw new Error("Unable to parse RevShare lastCheck / distribution date");
		}

		// Align 1:1 with RevShare.ltd frontend: next = parse(lastCheck ?? rows[0].date) + interval * 60_000
		const intervalMs = distributionIntervalMinutes * 60 * 1000;
		const nowMs = Date.now();
		const nextPayoutMs = lastCheckMs + intervalMs;
		const isProcessing = nextPayoutMs <= nowMs;
		const remainingMs = Math.max(0, nextPayoutMs - nowMs);

		return NextResponse.json({
			success: true,
			distributionIntervalMinutes,
			cadenceLabel: formatCadenceLabel(distributionIntervalMinutes),
			lastDistributionDate: lastCheckRaw,
			nextPayoutDate: new Date(nextPayoutMs).toISOString(),
			remainingMs,
			targetNextPayoutMs: nextPayoutMs,
			serverTimeMs: nowMs,
			isProcessing,
		});
	} catch (error: any) {
		console.error("Error in RevShare epoch API:", error);
		// Resilient fallback anchored to latest confirmed RevShare check
		const fallbackLastMs = parseRevShareDate(FALLBACK_LAST_CHECK);
		const intervalMs = FALLBACK_INTERVAL_MINUTES * 60 * 1000;
		const now = Date.now();
		const elapsed = Math.max(0, now - fallbackLastMs);
		const cycles = Math.floor(elapsed / intervalMs);
		const targetNextPayoutMs = fallbackLastMs + (cycles + 1) * intervalMs;
		const remainingMs = Math.max(0, targetNextPayoutMs - now);

		return NextResponse.json({
			success: true,
			distributionIntervalMinutes: FALLBACK_INTERVAL_MINUTES,
			cadenceLabel: formatCadenceLabel(FALLBACK_INTERVAL_MINUTES),
			lastDistributionDate: FALLBACK_LAST_CHECK,
			nextPayoutDate: new Date(targetNextPayoutMs).toISOString(),
			remainingMs,
			targetNextPayoutMs,
			serverTimeMs: now,
			isProcessing: false,
			fallback: true,
		});
	}
}
