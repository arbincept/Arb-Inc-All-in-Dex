"use client";

import injectedModule from "@web3-onboard/injected-wallets";
import { init, Web3OnboardProvider } from "@web3-onboard/react";
import walletConnectModule from "@web3-onboard/walletconnect";
import type React from "react";
import { useEffect, useRef } from "react";

const LAST_WALLET_KEY = "arb_inc_last_wallet";

// 1. Initialize supported wallets
const injected = injectedModule();

const walletConnect = walletConnectModule({
	projectId:
		process.env.NEXT_PUBLIC_WC_PROJECT_ID || "b03ed6d8451c1e05022897815db0ad0b",
	requiredChains: [],
	optionalChains: [56, 1, 137, 42161, 8453, 10],
	dappUrl: process.env.NEXT_PUBLIC_DAPP_URL || "https://arbitrage-inc.exchange",
	qrModalOptions: {
		themeMode: "dark",
		explorerRecommendedWalletIds: [
			"c57ca95b47569778a828d19178114f4db188b89b763c899ba0be274e97267d96", // MetaMask
			"4622a2b2d6af1c9844944291e5e7351a6aa24cd7b23099efac1b2fd875da31a0", // Trust Wallet
			"8a0ee50d1f22f6651afcae7eb4253e52a3310b90af5daef78a8c4929a9bb99d4", // Binance Web3 Wallet
			"971e689d0a5be527bac79629b4ee9b925e82208e5168b733496a09c0faed0709", // OKX Wallet
		],
	},
});

const wallets = [injected, walletConnect];

// 2. Configure blockchain (BSC)
const chains = [
	{
		id: "0x38", // 56 in hex
		token: "BNB",
		label: "BNB Smart Chain",
		rpcUrl: "https://bsc-rpc.publicnode.com",
	},
];

// 3. App metadata for the connection modal (HTTPS icon required by WalletConnect v2 / MetaMask mobile)
const appMetadata = {
	name: "Arbitrage Inception",
	icon: "https://arbitrage-inc.exchange/logo.jpg",
	description: "The Ultimate DEX Aggregator on BSC",
	recommendedInjectedWallets: [
		{ name: "MetaMask", url: "https://metamask.io" },
		{ name: "Trust Wallet", url: "https://trustwallet.com" },
	],
};

// 4. Global initialization
const web3Onboard = init({
	wallets,
	chains,
	appMetadata,
	connect: {
		autoConnectLastWallet: true,
		autoConnectAllPreviousWallet: true,
	},
	theme: "dark",
});

function hasActiveWalletConnectSession(): boolean {
	try {
		const raw = window.localStorage.getItem("wc@2:client:0.3//session");
		if (!raw) return false;
		const sessions = JSON.parse(raw);
		return Array.isArray(sessions) && sessions.length > 0;
	} catch {
		return false;
	}
}

export default function ClientWeb3Provider({
	children,
}: {
	children: React.ReactNode;
}) {
	const resumingRef = useRef(false);
	const hadConnectedRef = useRef(false);

	// Persist connected wallet label and auto-reconnect cleanly on page reload (PC) and PWA resume (mobile).
	useEffect(() => {
		const subscription = web3Onboard.state.select("wallets").subscribe((activeWallets) => {
			try {
				if (activeWallets && activeWallets.length > 0) {
					hadConnectedRef.current = true;
					const label = activeWallets[0]?.label;
					if (label) {
						window.localStorage.setItem(LAST_WALLET_KEY, label);
					}
				} else if (hadConnectedRef.current) {
					// User explicitly disconnected during this session
					hadConnectedRef.current = false;
					window.localStorage.removeItem(LAST_WALLET_KEY);
				}
			} catch {
				// Ignore storage errors in private browsing
			}
		});

		const tryReconnect = async (preferWalletConnectOnly = false) => {
			if (resumingRef.current) return;
			if (document.visibilityState && document.visibilityState !== "visible") {
				return;
			}
			if (web3Onboard.state.get().wallets.length > 0) return;

			let targetLabel = "";
			try {
				const saved = window.localStorage.getItem(LAST_WALLET_KEY) || "";
				if (preferWalletConnectOnly) {
					if (hasActiveWalletConnectSession()) targetLabel = "WalletConnect";
				} else if (saved) {
					if (saved === "WalletConnect" && !hasActiveWalletConnectSession()) {
						targetLabel = "";
					} else {
						targetLabel = saved;
					}
				} else if (hasActiveWalletConnectSession()) {
					targetLabel = "WalletConnect";
				}
			} catch {
				return;
			}

			if (!targetLabel) return;

			resumingRef.current = true;
			try {
				await web3Onboard.connectWallet({
					autoSelect: { label: targetLabel, disableModals: true },
				});
			} catch {
				// Silent fallback: user can connect manually if needed
			} finally {
				window.setTimeout(() => {
					resumingRef.current = false;
				}, 2000);
			}
		};

		// Wait briefly for injected extensions (EIP-6963 / window.ethereum) to register after reload
		const initialTimer = window.setTimeout(() => {
			void tryReconnect(false);
		}, 350);

		const onVisibility = () => {
			if (document.visibilityState === "visible") {
				window.setTimeout(() => {
					void tryReconnect(true);
				}, 400);
			}
		};

		const onPageShow = () => {
			window.setTimeout(() => {
				void tryReconnect(true);
			}, 400);
		};

		document.addEventListener("visibilitychange", onVisibility);
		window.addEventListener("pageshow", onPageShow);
		window.addEventListener("focus", onPageShow);

		return () => {
			window.clearTimeout(initialTimer);
			subscription.unsubscribe();
			document.removeEventListener("visibilitychange", onVisibility);
			window.removeEventListener("pageshow", onPageShow);
			window.removeEventListener("focus", onPageShow);
		};
	}, []);

	return (
		<Web3OnboardProvider web3Onboard={web3Onboard}>
			{children}
		</Web3OnboardProvider>
	);
}
