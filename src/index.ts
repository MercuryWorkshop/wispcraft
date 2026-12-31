import { DEFAULT_WISP_URL } from "./consts";
import {
	startDeviceCodeAuth,
	getProfile,
	minecraftAuth,
	refreshToken,
	Token,
	UserInfo,
} from "./auth";
import { epoxyFetch, initWisp } from "./connection/epoxy";
import { makeFakeWebSocket } from "./connection/fakewebsocket";
import { showUI } from "./ui";

export let wispUrl: string =
	((window as any).anura && (window as any).anura.wsproxyURL) ||
	new URL(window.location.href).searchParams.get("wisp") ||
	localStorage["wispcraft_wispurl"] ||
	DEFAULT_WISP_URL;

export type AuthStore = {
	user: UserInfo | null;
	yggToken: string;
	msToken: Token | null;
};

export type TokenStore = {
	id?: string;
	username: string;
	token: string;
	ms: Token;
};

export let authstore: AuthStore = {
	user: null,
	yggToken: "",
	msToken: null,
};

let authGeneration = 0;
const authChangeListeners: Array<() => void> = [];

export function nextAuthGeneration(): number {
	return ++authGeneration;
}

export function isCurrentAuthGeneration(gen: number): boolean {
	return gen === authGeneration;
}

export function onAuthStateChange(listener: () => void) {
	authChangeListeners.push(listener);
}

function notifyAuthStateChange() {
	for (const listener of authChangeListeners) {
		listener();
	}
}

export function clearAuthStore() {
	authstore.user = null;
	authstore.yggToken = "";
	authstore.msToken = null;
}

const pendingWispUrls = new Map<string, number>();

export function normalizeWispUrl(wisp: string): string {
	const trimmed = wisp.trim();
	const wispUrlUrl = new URL(trimmed);
	if (wispUrlUrl.protocol !== "ws:" && wispUrlUrl.protocol !== "wss:") {
		throw new Error("Wisp URL must start with ws:// or wss://");
	}
	if (!wispUrlUrl.pathname.endsWith("/")) {
		wispUrlUrl.pathname += "/";
	}
	return wispUrlUrl.href;
}

export function addPendingWispUrl(url: string) {
	pendingWispUrls.set(url, (pendingWispUrls.get(url) ?? 0) + 1);
}

export function removePendingWispUrl(url: string) {
	const count = pendingWispUrls.get(url) ?? 0;
	if (count <= 1) {
		pendingWispUrls.delete(url);
	} else {
		pendingWispUrls.set(url, count - 1);
	}
}

export function isWispUrl(uri: string | URL): boolean {
	const uriStr = typeof uri === "string" ? uri : uri.href;
	return uriStr === wispUrl || (pendingWispUrls.get(uriStr) ?? 0) > 0;
}

export function setWispUrl(wisp: string): string {
	wispUrl = normalizeWispUrl(wisp);
	return wispUrl;
}

try {
	setWispUrl(wispUrl);
} catch (e) {
	console.error(e);
	wispUrl = DEFAULT_WISP_URL;
}

export function getLoggedInAccounts(): TokenStore[] | undefined {
	const accounts = localStorage["wispcraft_accounts"];
	if (!accounts) {
		return undefined;
	}
	try {
		const parsed = JSON.parse(accounts);
		return Array.isArray(parsed) ? (parsed as TokenStore[]) : undefined;
	} catch (e) {
		console.error("Failed to parse stored accounts:", e);
		return undefined;
	}
}

export function getLastUsedAccount(): TokenStore | undefined {
	const username = localStorage["wispcraft_last_used_account"];
	const accounts = getLoggedInAccounts();
	if (username && accounts) {
		return accounts.find((account) => account.username === username);
	} else {
		return undefined;
	}
}

function isToken(ms: unknown): ms is Token {
	return (
		typeof ms === "object" &&
		ms !== null &&
		typeof (ms as Token).access === "string" &&
		typeof (ms as Token).refresh === "string" &&
		typeof (ms as Token).expires === "number"
	);
}

export function saveAccount(entry: TokenStore, previousUsername?: string) {
	const accounts = getLoggedInAccounts() ?? [];
	const matches = (account: TokenStore) =>
		(Boolean(entry.id) && account.id === entry.id) ||
		account.username === entry.username ||
		(Boolean(previousUsername) && account.username === previousUsername);
	const existingAccount = accounts.findIndex(matches);
	if (existingAccount != -1) {
		accounts.splice(existingAccount, 1, entry);
		for (let i = accounts.length - 1; i > existingAccount; i--) {
			if (matches(accounts[i])) {
				accounts.splice(i, 1);
			}
		}
	} else {
		accounts.push(entry);
	}
	localStorage["wispcraft_accounts"] = JSON.stringify(accounts);
}

export async function authenticateAccount(
	account: TokenStore,
	shouldCommit: () => boolean = () => true
) {
	const msToken = isToken(account.ms) ? account.ms : null;
	let currentToken = msToken;
	let yggToken = account.token;
	let user: UserInfo;

	try {
		user = await getProfile(yggToken);
		if (
			msToken &&
			(account.id !== user.id || account.username !== user.name)
		) {
			saveAccount(
				{
					id: user.id,
					username: user.name,
					token: yggToken,
					ms: msToken,
				},
				account.username
			);
		}
	} catch (e) {
		if (!currentToken) {
			throw new Error(
				"Stored account uses an outdated auth format. Please sign in again."
			);
		}
		if (currentToken.expires < Date.now()) {
			currentToken = await refreshToken(currentToken.refresh);
			yggToken = await minecraftAuth(currentToken.access);
		} else {
			try {
				yggToken = await minecraftAuth(currentToken.access);
			} catch {
				currentToken = await refreshToken(currentToken.refresh);
				yggToken = await minecraftAuth(currentToken.access);
			}
		}
		user = await getProfile(yggToken);
		saveAccount(
			{
				id: user.id,
				username: user.name,
				token: yggToken,
				ms: currentToken,
			},
			account.username
		);
	}

	if (shouldCommit()) {
		authstore.msToken = currentToken;
		authstore.yggToken = yggToken;
		authstore.user = user;
	}
}

export async function refreshCurrentAuth(): Promise<boolean> {
	const currentUser = authstore.user;
	let currentToken = authstore.msToken;
	if (!currentUser || !currentToken) {
		return false;
	}
	const gen = authGeneration;
	let yggToken: string;
	if (currentToken.expires < Date.now()) {
		currentToken = await refreshToken(currentToken.refresh);
		yggToken = await minecraftAuth(currentToken.access);
	} else {
		try {
			yggToken = await minecraftAuth(currentToken.access);
		} catch {
			currentToken = await refreshToken(currentToken.refresh);
			yggToken = await minecraftAuth(currentToken.access);
		}
	}
	const user = await getProfile(yggToken);
	saveAccount(
		{
			id: user.id,
			username: user.name,
			token: yggToken,
			ms: currentToken,
		},
		currentUser.name
	);
	if (!isCurrentAuthGeneration(gen)) {
		return false;
	}
	authstore.msToken = currentToken;
	authstore.yggToken = yggToken;
	authstore.user = user;
	localStorage["wispcraft_last_used_account"] = user.name;
	notifyAuthStateChange();
	return true;
}

if (localStorage["wispcraft_accounts"]) {
	const account = getLastUsedAccount();
	if (account) {
		const startupGen = nextAuthGeneration();
		authenticateAccount(account, () => isCurrentAuthGeneration(startupGen))
			.then(() => {
				if (!isCurrentAuthGeneration(startupGen) || !authstore.user) {
					return;
				}
				localStorage["wispcraft_last_used_account"] = authstore.user.name;
				notifyAuthStateChange();
			})
			.catch((e) => {
				console.error(e);
				if (!isCurrentAuthGeneration(startupGen)) {
					return;
				}
				clearAuthStore();
				localStorage["wispcraft_last_used_account"] = "no-account";
				notifyAuthStateChange();
			});
	}
}

export const showSettingsUI = showUI;
export const getAuthCode = startDeviceCodeAuth;

const nativeFetch = fetch;
// eagler will fetch texture packs, will fail if cors isn't set
// should really fix this but whatever
window.fetch = async function (url: RequestInfo | URL, init?: RequestInit) {
	try {
		return await nativeFetch(url, init);
	} catch (e) {
		if (url instanceof Request) {
			const reqInit: RequestInit = {
				method: url.method,
				headers: url.headers,
				body:
					url.method !== "GET" && url.method !== "HEAD"
						? await url.clone().arrayBuffer()
						: undefined,
				...init,
			};
			return await epoxyFetch(url.url, reqInit);
		}
		return await epoxyFetch(url instanceof URL ? url.href : url, init);
	}
};

// replace websocket with our own
window.WebSocket = makeFakeWebSocket();

type EaglerXOptions = any;
let eagoptions: EaglerXOptions;
// append settings to the server list
const settings = { addr: "settings://", name: "Wispcraft Settings" };
let relayId = Math.floor(Math.random() * 3);
Object.defineProperty(window, "eaglercraftXOpts", {
	get() {
		if (eagoptions) {
			return eagoptions;
		}
		return {
			container: "game_frame",
			worldsDB: "worlds",
			relays: [
				{
					addr: "wss://relay.deev.is/",
					comment: "lax1dude relay #1",
					primary: relayId == 0,
				},
				{
					addr: "wss://relay.lax1dude.net/",
					comment: "lax1dude relay #2",
					primary: relayId == 1,
				},
				{
					addr: "wss://relay.shhnowisnottheti.me/",
					comment: "ayunami relay #1",
					primary: relayId == 2,
				},
			],
		};
	},
	set(v) {
		eagoptions = v;
		if (eagoptions?.servers) {
			eagoptions.servers.unshift(settings);
		} else {
			eagoptions.servers = [settings];
		}
	},
});

initWisp(wispUrl);

if (window["anura"]) {
	document.addEventListener("click", function () {
		setTimeout(function () {
			(window.frameElement as HTMLIFrameElement)?.focus();
			window.focus();
		}, 5);
	});
	(window.frameElement as HTMLIFrameElement)?.focus();
}
