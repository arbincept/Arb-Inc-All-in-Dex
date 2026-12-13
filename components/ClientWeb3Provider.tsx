"use client";

import injectedModule from "@web3-onboard/injected-wallets";
import { init, Web3OnboardProvider } from "@web3-onboard/react";
import walletConnectModule from "@web3-onboard/walletconnect";
import type React from "react";
import { useEffect, useRef } from "react";

// 1. Initialize supported wallets
const injected = injectedModule();

const walletConnect = walletConnectModule({
	projectId:
		process.env.NEXT_PUBLIC_WC_PROJECT_ID || "b03ed6d8451c1e05022897815db0ad0b",
	requiredChains: [],
	optionalChains: [56, 1, 137, 42161, 8453, 10],
	dappUrl: process.env.NEXT_PUBLIC_DAPP_URL || "https://arbitrage-inc.exchange",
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

	// On mobile PWAs, returning from MetaMask often suspends/resumes the WebView.
	// Re-attach an approved WalletConnect v2 session automatically when the PWA regains focus.
	useEffect(() => {
		const tryResumeSession = async () => {
			if (resumingRef.current) return;
			if (document.visibilityState && document.visibilityState !== "visible") {
				return;
			}
			const currentWallets = web3Onboard.state.get().wallets;
			if (currentWallets.length > 0) return;
			if (!hasActiveWalletConnectSession()) return;

			resumingRef.current = true;
			try {
				await web3Onboard.connectWallet({
					autoSelect: { label: "WalletConnect", disableModals: true },
				});
			} catch {
				// Ignore silent resume errors; user can still click Connect manually
			} finally {
				window.setTimeout(() => {
					resumingRef.current = false;
				}, 2000);
			}
		};

		const onVisibility = () => {
			if (document.visibilityState === "visible") {
				window.setTimeout(() => {
					void tryResumeSession();
				}, 400);
			}
		};

		const onPageShow = () => {
			window.setTimeout(() => {
				void tryResumeSession();
			}, 400);
		};

		document.addEventListener("visibilitychange", onVisibility);
		window.addEventListener("pageshow", onPageShow);
		window.addEventListener("focus", onPageShow);

		return () => {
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
