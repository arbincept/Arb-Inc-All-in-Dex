import { useEffect, useState } from "react";

export const useProtocolData = (
	CONTRACT_ADDRESS: string,
	_TREASURY_WALLET?: string,
	ACCUMULATOR_WALLET: string = "0x4c1caA917FD012b285Ba35E93535675e5B59806C",
) => {
	// Support both 2-arg (contract, accumulator) and legacy 3-arg calls
	const accWallet =
		_TREASURY_WALLET && !_TREASURY_WALLET.toLowerCase().startsWith("0x66bb")
			? _TREASURY_WALLET
			: ACCUMULATOR_WALLET;

	const [data, setData] = useState({
		tokenVolume24h: null as number | null,
		tokenLiquidity: null as number | null,
		marketCap: null as number | null,
		treasuryBnb: "...",
		accBnb: "...",
		accTokens: "...",
		protocolDebt: "0.0000",
		globalApr: "...",
		aprSource: "",
		timerDisplay: "...",
		isProcessing: false,
		distributionIntervalMinutes: 1244,
		epochCadenceLabel: "~20h 44m",
	});

	useEffect(() => {
		const fetchData = async () => {
			try {
				const resDex = await fetch(
					`https://api.dexscreener.com/latest/dex/tokens/${CONTRACT_ADDRESS}`,
				);
				const dataDex = await resDex.json();
				let vol = 0,
					liq = 0,
					mCap = 0;
				if (dataDex.pairs && dataDex.pairs.length > 0) {
					vol = dataDex.pairs.reduce(
						(acc: number, pair: any) =>
							acc + (parseFloat(pair.volume?.h24 || "0") || 0),
						0,
					);
					liq = dataDex.pairs.reduce(
						(acc: number, pair: any) =>
							acc + (parseFloat(pair.liquidity?.usd || "0") || 0),
						0,
					);
					const sorted = [...dataDex.pairs].sort(
						(a: any, b: any) =>
							(parseFloat(b.liquidity?.usd || "0") || 0) -
							(parseFloat(a.liquidity?.usd || "0") || 0),
					);
					const primary = sorted[0];
					mCap =
						parseFloat(primary?.marketCap || primary?.fdv || "0") ||
						1_000_000_000 * (parseFloat(primary?.priceUsd || "0") || 0);
				}

				const fetchRpcWithFallback = async (method: string, params: any[]) => {
					const endpoints = [
						"https://bsc-dataseed.bnbchain.org",
						"https://binance.nodereal.io",
						"https://bsc-rpc.publicnode.com",
					];
					for (const url of endpoints) {
						try {
							const res = await fetch(url, {
								method: "POST",
								headers: { "Content-Type": "application/json" },
								signal: AbortSignal.timeout(4000),
								body: JSON.stringify({ jsonrpc: "2.0", method, params, id: 1 }),
							});
							if (res.ok) {
								const data = await res.json();
								if (data.result !== undefined) return data;
							}
						} catch (e) {
							// fallback al prossimo endpoint
						}
					}
					return { result: "0x0" };
				};

				const [dAB, dAT, aprRes] = await Promise.all([
					fetchRpcWithFallback("eth_getBalance", [accWallet, "latest"]),
					fetchRpcWithFallback("eth_call", [
						{
							to: CONTRACT_ADDRESS,
							data:
								"0x70a08231" +
								accWallet.substring(2).padStart(64, "0"),
						},
						"latest",
					]),
					fetch("/api/apr"),
				]);

				const aData = aprRes.ok ? await aprRes.json() : {};

				setData((prev) => ({
					...prev,
					tokenVolume24h: vol,
					tokenLiquidity: liq,
					marketCap: mCap || aData.metrics?.marketCapUsd || null,
					accBnb: dAB.result
						? (Number(BigInt(dAB.result)) / 1e18).toFixed(4)
						: "...",
					accTokens: dAT.result
						? (Number(BigInt(dAT.result)) / 1e9).toLocaleString(undefined, {
								maximumFractionDigits: 0,
							})
						: "...",
					globalApr: aData.apr ? aData.apr + "%" : "...",
					aprSource:
						aData.metrics?.aprSource ||
						"DexScreener multi-pool 24h volume / market cap (50% holders share)",
				}));
			} catch (e) {
				console.error("Data fetch error:", e);
			}
		};

		fetchData();
		const interval = setInterval(fetchData, 60000);

		// Synchronize live countdown with exact RevShare epoch
		let targetPayoutMs: number | null = null;
		let apiIsProcessing = false;

		const fetchRevshareEpoch = async () => {
			try {
				const res = await fetch("/api/revshare/epoch");
				if (res.ok) {
					const epochData = await res.json();
					if (epochData.distributionIntervalMinutes || epochData.cadenceLabel) {
						setData((prev) => ({
							...prev,
							distributionIntervalMinutes:
								epochData.distributionIntervalMinutes ??
								prev.distributionIntervalMinutes,
							epochCadenceLabel:
								epochData.cadenceLabel ?? prev.epochCadenceLabel,
						}));
					}
					if (epochData.isProcessing) {
						apiIsProcessing = true;
						targetPayoutMs = epochData.targetNextPayoutMs ?? Date.now();
						setData((prev) => ({
							...prev,
							isProcessing: true,
							timerDisplay: "Processing...",
						}));
					} else if (epochData.remainingMs !== undefined) {
						apiIsProcessing = false;
						targetPayoutMs = Date.now() + epochData.remainingMs;
					} else if (epochData.targetNextPayoutMs) {
						apiIsProcessing = false;
						targetPayoutMs = epochData.targetNextPayoutMs;
					}
				}
			} catch (e) {
				console.error("Error fetching revshare epoch:", e);
			}
		};

		fetchRevshareEpoch();
		const epochInterval = setInterval(fetchRevshareEpoch, 30000);

		// Fallback baseline if API hasn't resolved yet (UTC-03:00 RevShare timestamp)
		const FALLBACK_LAST_PAYOUT = Date.parse("2026-12-29T03:33:13-03:00");
		const INTERVAL = 1244 * 60 * 1000; // Live RevShare distribution interval

		const tInterval = setInterval(() => {
			const now = Date.now();
			let nextPayout = targetPayoutMs;

			if (!nextPayout) {
				const elapsed = Math.max(0, now - FALLBACK_LAST_PAYOUT);
				const cycles = Math.floor(elapsed / INTERVAL);
				nextPayout = FALLBACK_LAST_PAYOUT + (cycles + 1) * INTERVAL;
			}

			const diff = nextPayout - now;

			if (apiIsProcessing || diff <= 0) {
				setData((prev) => ({
					...prev,
					isProcessing: true,
					timerDisplay: "Processing...",
				}));
			} else {
				const totalSec = Math.ceil(diff / 1000);
				const h = Math.floor(totalSec / 3600);
				const m = Math.floor((totalSec % 3600) / 60);
				const s = totalSec % 60;

				setData((prev) => ({
					...prev,
					isProcessing: false,
					timerDisplay: `${h}h ${m}m ${s}s`,
				}));
			}
		}, 1000);

		return () => {
			clearInterval(interval);
			clearInterval(epochInterval);
			clearInterval(tInterval);
		};
	}, [CONTRACT_ADDRESS, accWallet]);

	return data;
};
