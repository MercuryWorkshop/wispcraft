import initEpoxy, {
	EpoxyIoStream,
	EpoxyWebSocket,
	EpoxyClient,
	EpoxyClientOptions,
	EpoxyHandlers,
} from "@mercuryworkshop/epoxy-tls";
import {
	addPendingWispUrl,
	normalizeWispUrl,
	removePendingWispUrl,
	setWispUrl,
} from "..";

let connectedwisp = "";

let epoxy: EpoxyClient | null = null;

let wasmInitPromise: Promise<void> | null = null;
let initpromise: Promise<void> = Promise.resolve();
let wispGeneration = 0;
let latestSetGeneration = 0;
let committedGeneration = 0;

async function ensureEpoxyInit(): Promise<void> {
	if (!wasmInitPromise) {
		wasmInitPromise = (async () => {
			await initEpoxy();

			self.Request = new Proxy(self.Request, {
				construct(target, [input, init]) {
					return new target(input || "about:blank", init);
				},
			});
		})().catch((err) => {
			wasmInitPromise = null;
			throw err;
		});
	}
	await wasmInitPromise;
}

function createEpoxyClient(wisp: string): EpoxyClient {
	const options = new EpoxyClientOptions();
	options.wisp_v2 = false;
	options.udp_extension_required = false;
	return new EpoxyClient(wisp, options);
}

export function initWisp(wisp: string): Promise<void> {
	const normalized = normalizeWispUrl(wisp);
	const gen = ++wispGeneration;

	const promise = (async () => {
		await ensureEpoxyInit();
		if (committedGeneration > gen) {
			return;
		}

		const client = createEpoxyClient(normalized);
		if (committedGeneration > gen) {
			try {
				client.free();
			} catch {}
			return;
		}

		const previous = epoxy;
		connectedwisp = normalized;
		epoxy = client;
		committedGeneration = gen;
		if (previous) {
			try {
				previous.free();
			} catch {}
		}
	})();

	initpromise = promise;
	return promise;
}

export async function set_wisp_server(wisp_url: string): Promise<string | null> {
	const normalized = normalizeWispUrl(wisp_url);
	const gen = ++wispGeneration;
	latestSetGeneration = gen;

	await ensureEpoxyInit();
	if (gen !== latestSetGeneration) {
		return null;
	}

	const candidate = createEpoxyClient(normalized);
	addPendingWispUrl(normalized);
	try {
		await candidate.replace_stream_provider();
	} catch (err) {
		try {
			candidate.free();
		} catch {}
		throw err;
	} finally {
		removePendingWispUrl(normalized);
	}

	if (gen !== latestSetGeneration) {
		try {
			candidate.free();
		} catch {}
		return null;
	}

	const previous = epoxy;
	setWispUrl(normalized);
	connectedwisp = normalized;
	epoxy = candidate;
	committedGeneration = gen;
	initpromise = Promise.resolve();
	if (previous) {
		try {
			previous.free();
		} catch {}
	}
	return normalized;
}

export async function reconnect() {
	await initpromise;
	if (!epoxy) {
		throw new Error("Wisp client is not initialized");
	}

	await epoxy.replace_stream_provider();
}

export async function epoxyFetch(url: string, opts?: any): Promise<Response> {
	await initpromise;

	// create() inits epoxy
	return await epoxy!.fetch(url, opts);
}

export async function epoxyWs(
	handlers: EpoxyHandlers,
	uri: string,
	protocols?: string | string[]
): Promise<EpoxyWebSocket> {
	await initpromise;

	// create() inits epoxy
	return await epoxy!.connect_websocket(
		handlers,
		uri,
		protocols ? (typeof protocols == "string" ? [protocols] : protocols) : [],
		{}
	);
}

export async function connect_tcp(socket: string): Promise<EpoxyIoStream> {
	await initpromise;

	// create() inits epoxy
	return await epoxy!.connect_tcp(socket);
}
