/** @type {import('next').NextConfig} */
const nextConfig = {
	serverExternalPackages: [],
	experimental: { optimizePackageImports: [] },
	transpilePackages: [],
	compiler: {
		styledComponents: true,
	},
	images: {
		remotePatterns: [{ protocol: "https", hostname: "cdn.dexscreener.com" }],
		formats: ["image/avif", "image/webp"],
		minimumCacheTTL: 31536000,
	},
	async headers() {
		return [
			{
				source: "/:path*",
				headers: [
					// Note on 'unsafe-eval': Required strictly in script-src for client-side Web3 wallet
					// integrations (MetaMask extension injection, WalletConnect v2 WebAssembly crypto
					// modules and Wagmi polyfills). Serverless API endpoints execute in pure Node.js.
					{
						key: "Content-Security-Policy",
						value:
							"default-src 'self'; script-src 'self' 'unsafe-eval' 'unsafe-inline' https://vercel.live https://*.walletconnect.com https://*.walletconnect.org https://*.web3modal.org https://*.reown.com https://mayan.finance https://*.mayan.finance https://*.kyberswap.com https://*.googletagmanager.com ; connect-src 'self' https://bsc-dataseed.bnbchain.org https://bsc-dataseed1.binance.org https://bsc-dataseed1.defibit.io https://bsc-rpc.publicnode.com https://bsc.publicnode.com https://rpc.ankr.com https://binance.nodereal.io https://api.dexscreener.com https://api.beefy.finance https://*.mayan.finance https://*.kyberswap.com https://*.vercel-storage.com https://*.walletconnect.com https://*.walletconnect.org https://*.web3modal.org wss://*.walletconnect.com wss://*.walletconnect.org wss://relay.walletconnect.com wss://relay.walletconnect.org https://*.reown.com wss://*.reown.com https://*.sentry.io ; frame-src 'self' https://mayan.finance https://*.mayan.finance https://*.kyberswap.com https://vercel.live https://*.walletconnect.com https://*.walletconnect.org https://*.web3modal.org https://*.reown.com https://www.gmgn.cc https://gmgn.cc https://dexscreener.com https://*.dexscreener.com https://www.geckoterminal.com https://birdeye.so https://embed.birdeye.so https://*.birdeye.so; img-src 'self' data: blob: https:; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' data: https: https://rsms.me https://fonts.gstatic.com;",
					},
					{
						key: "Strict-Transport-Security",
						value: "max-age=63072000; includeSubDomains; preload",
					},
					{
						key: "X-Content-Type-Options",
						value: "nosniff",
					},
					{
						key: "Referrer-Policy",
						value: "strict-origin-when-cross-origin",
					}],
			}];
	},
	async redirects() {
		return [
			{
				source: "/swap",
				destination: "/",
				permanent: true,
			},
			{
				source: "/dex",
				destination: "/",
				permanent: true,
			},
			{
				source: "/zap",
				destination: "/swap-all",
				permanent: true,
			},
			{
				source: "/about",
				destination: "/",
				permanent: true,
			},
		];
	},
	poweredByHeader: false,
};

export default nextConfig;
