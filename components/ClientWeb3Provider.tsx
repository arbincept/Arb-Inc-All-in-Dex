"use client";

import injectedModule from "@web3-onboard/injected-wallets";
import { init, Web3OnboardProvider } from "@web3-onboard/react";
import walletConnectModule from "@web3-onboard/walletconnect";
import type React from "react";
import { useEffect, useRef } from "react";

const LAST_WALLET_KEY = "arb_inc_last_wallet";

const injected = injectedModule();

const walletConnect = walletConnectModule({
	projectId:
		process.env.NEXT_PUBLIC_WC_PROJECT_ID || "b03ed6d8451c1e05022897815db0ad0b",
	requiredChains: [56],
	optionalChains: [1, 137, 42161, 8453, 10],
	dappUrl: process.env.NEXT_PUBLIC_DAPP_URL || "https://arbitrage-inc.exchange",
	qrModalOptions: {
		themeMode: "dark",
		explorerRecommendedWalletIds: [
			"c57ca95b47569778a828d19178114f4db188b89b763c899ba0be274e97267d96", // MetaMask
			"4622a2b2d6af1c9844944291e5e7351a6aa24cd7b23099efac1b2fd875da31a0", // Trust Wallet
			"a797aa35c0fadbfc1a53e7f675162ed5226968b44a19ee3d24385c64d1d3c393", // Phantom
			"8a0ee50d1f22f6651afcae7eb4253e52a3310b90af5daef78a8c4929a9bb99d4", // Binance Web3 Wallet
			"971e689d0a5be527bac79629b4ee9b925e82208e5168b733496a09c0faed0709", // OKX Wallet
		],
	},
});

const wallets = [injected, walletConnect];

const chains = [
	{
		id: "0x38",
		token: "BNB",
		label: "BNB Smart Chain",
		rpcUrl: "https://bsc-dataseed.bnbchain.org",
	},
];

const appMetadata = {
	name: "Arbitrage Inception",
	icon: "https://arbitrage-inc.exchange/logo.jpg",
	description: "The Ultimate DEX Aggregator on BSC",
	recommendedInjectedWallets: [
		{ name: "MetaMask", url: "https://metamask.io" },
		{ name: "Trust Wallet", url: "https://trustwallet.com" },
		{ name: "Phantom", url: "https://phantom.app" },
	],
};

const web3Onboard = init({
	wallets,
	chains,
	appMetadata,
	connect: {
		autoConnectLastWallet: true,
	},
	theme: "dark",
});

export default function ClientWeb3Provider({
	children,
}: {
	children: React.ReactNode;
}) {
	const hadConnectedRef = useRef(false);

	// Persist injected wallet label (desktop / in-wallet dApp browsers) so page reloads stay connected
	// without ever interfering with WalletConnect mobile flows.
	useEffect(() => {
		const subscription = web3Onboard.state
			.select("wallets")
			.subscribe((activeWallets) => {
				try {
					if (activeWallets && activeWallets.length > 0) {
						hadConnectedRef.current = true;
						const label = activeWallets[0]?.label;
						if (label && label !== "WalletConnect") {
							window.localStorage.setItem(LAST_WALLET_KEY, label);
						}
					} else if (hadConnectedRef.current) {
						hadConnectedRef.current = false;
						window.localStorage.removeItem(LAST_WALLET_KEY);
					}
				} catch {
					// Ignore storage errors
				}
			});

		const timer = window.setTimeout(async () => {
			if (web3Onboard.state.get().wallets.length > 0) return;
			try {
				const saved = window.localStorage.getItem(LAST_WALLET_KEY) || "";
				if (!saved || saved === "WalletConnect") return;
				await web3Onboard.connectWallet({
					autoSelect: { label: saved, disableModals: true },
				});
			} catch {
				// Silent fallback
			}
		}, 350);

		return () => {
			window.clearTimeout(timer);
			subscription.unsubscribe();
		};
	}, []);

	return (
		<Web3OnboardProvider web3Onboard={web3Onboard}>
			{children}
		</Web3OnboardProvider>
	);
}
