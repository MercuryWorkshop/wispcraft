import {
	EpoxyHandlers,
	EpoxyWebSocket,
	EpoxyWebSocketInput,
} from "@mercuryworkshop/epoxy-tls";
import { COMMITHASH, VERSION } from "../consts";
import { Connection } from ".";
import { authstore, isWispUrl } from "..";
import { Buffer } from "../buffer";
import { showUI } from "../ui";
import { epoxyWs } from "./epoxy";
// @ts-ignore
import workshop from "../img/workshop64.png";

const encoder = new TextEncoder();

class WispWS extends EventTarget {
	inner: Connection;
	url: string;
	readyState: number;

	constructor(uri: string) {
		super();

		this.url = uri;
		this.inner = new Connection(uri, authstore);
		this.readyState = WebSocket.CONNECTING;
	}

	start() {
		this.inner
			.forward(() => {
				if (this.readyState !== WebSocket.CONNECTING) return;
				this.readyState = WebSocket.OPEN;
				this.dispatchEvent(new Event("open"));
			})
			.catch((err) => {
				console.error(err);
				if (this.readyState !== WebSocket.CLOSED) {
					this.dispatchEvent(new Event("error"));
				}
				this.inner.close();
			});
		(async () => {
			try {
				while (true) {
					const { done, value } = await this.inner.eaglerOut.read();
					if (done || !value) break;
					if (
						this.readyState === WebSocket.CLOSING ||
						this.readyState === WebSocket.CLOSED
					) {
						break;
					}

					this.dispatchEvent(
						new MessageEvent("message", {
							data: typeof value === "string" ? value : value.inner,
						})
					);
				}
			} catch (err) {
				console.error(err);
				if (this.readyState !== WebSocket.CLOSED) {
					this.dispatchEvent(new Event("error"));
				}
			} finally {
				this.inner.close();
				if (this.readyState !== WebSocket.CLOSED) {
					this.readyState = WebSocket.CLOSED;
					this.dispatchEvent(new CloseEvent("close"));
				}
			}
		})();
	}

	send(chunk: Uint8Array | ArrayBuffer | string) {
		if (
			this.readyState === WebSocket.CLOSING ||
			this.readyState === WebSocket.CLOSED
		) {
			return;
		}
		let buf: Buffer;
		if (typeof chunk == "string") {
			if (chunk.toLowerCase() == "accept: motd") {
				this.inner.ping();
			}
			return;
		} else if (chunk instanceof ArrayBuffer) {
			buf = new Buffer(new Uint8Array(chunk), true);
		} else {
			buf = new Buffer(chunk, true);
		}

		if (
			this.url.includes("hypixel.net") &&
			!localStorage["disclaimer_accepted"]
		) {
			if (
				!window.confirm(
					"WARNING: Wispcraft in default configuration will route your traffic through a VPN. This is not officially supported by hypixel, and in the possible event your account gets locked we do not accept responsibility. Continue?"
				)
			) {
				this.dispatchEvent(new Event("error"));
				this.close();
				return;
			}
			localStorage["disclaimer_accepted"] = 1;
		}

		this.inner.eaglerIn.write(buf).catch(() => {});
	}

	close() {
		if (
			this.readyState == WebSocket.CLOSING ||
			this.readyState == WebSocket.CLOSED
		) {
			return;
		}
		this.readyState = WebSocket.CLOSING;
		this.inner.close();
	}
}
class SettingsWS extends EventTarget {
	readyState: number;
	constructor() {
		super();
		this.readyState = WebSocket.CLOSED;
		setTimeout(() => {
			this.dispatchEvent(new Event("open"));
		});
	}
	send(chunk: Uint8Array | ArrayBuffer | string) {
		if (typeof chunk === "string" && chunk.toLowerCase() === "accept: motd") {
			const accs = localStorage["wispcraft_accounts"]
				? JSON.parse(localStorage["wispcraft_accounts"]).length
				: 0;
			this.dispatchEvent(
				new MessageEvent("message", {
					data: JSON.stringify({
						name: "Settings",
						brand: "mercuryworkshop",
						vers: "wispcraft/" + VERSION,
						cracked: true,
						time: Date.now(),
						uuid: "00000000-0000-0000-0000-000000000000",
						type: "motd",
						data: {
							cache: false,
							icon: true,
							online: accs,
							max: 0,
							motd: ["Sign in with Microsoft", "Configure Proxy URL"],
							players: [`Version: ${VERSION}`, `Build: ${COMMITHASH}`],
						},
					}),
				})
			);
			fetch(workshop)
				.then((response) => response.blob())
				.then((blob) => createImageBitmap(blob))
				.then((image) => {
					try {
						let canvas = new OffscreenCanvas(image.width, image.height);
						let ctx = canvas.getContext("2d")!;
						ctx.drawImage(image, 0, 0);
						let pixels = ctx.getImageData(
							0,
							0,
							canvas.width,
							canvas.height
						).data;
						this.dispatchEvent(
							new MessageEvent("message", { data: new Uint8Array(pixels) })
						);
					} finally {
						image.close();
					}
				});
		} else {
			showUI();
			let str = "Settings UI launched.";
			let enc = encoder.encode(str);
			let eag = Uint8Array.from([
				0xff,
				0x08,
				(enc.length >> 8) & 0xff,
				enc.length & 0xff,
				...enc,
			]);
			this.dispatchEvent(new MessageEvent("message", { data: eag }));
			this.dispatchEvent(new CloseEvent("close"));
		}
	}
	close() {}
}

class EpoxyWS extends EventTarget {
	inner: EpoxyWebSocket | null;
	readyState: number;
	binaryType: string = "arraybuffer";
	queue: Array<EpoxyWebSocketInput>;

	constructor(uri: string, protocols?: string | string[]) {
		super();
		this.queue = [];
		this.inner = null;
		this.readyState = WebSocket.CONNECTING;
		this.start(uri, protocols);
	}

	private finishClose() {
		if (this.readyState === WebSocket.CLOSED) return;
		this.readyState = WebSocket.CLOSED;
		const inner = this.inner;
		this.inner = null;
		this.queue.length = 0;
		if (inner != null) {
			try {
				inner.free();
			} catch {}
		}
		this.dispatchEvent(new CloseEvent("close"));
	}

	async start(uri: string, protocols?: string | string[]) {
		const handlers = new EpoxyHandlers(
			() => {
				if (this.readyState !== WebSocket.CONNECTING) {
					if (this.inner != null) {
						this.inner.close(1000, "").catch(() => this.finishClose());
					}
					return;
				}
				this.readyState = WebSocket.OPEN;
				this.dispatchEvent(new Event("open"));
				if (this.inner != null) {
					for (let item of this.queue) {
						this.inner.send(item).catch(() => {});
					}
					this.queue.length = 0;
				}
			},
			() => {
				this.finishClose();
			},
			(error: Error) => {
				console.error(error);
				if (this.readyState !== WebSocket.CLOSED) {
					this.dispatchEvent(new Event("error"));
				}
			},
			(data: Uint8Array) => {
				if (this.readyState === WebSocket.OPEN) {
					this.dispatchEvent(
						new MessageEvent("message", { data: data.buffer })
					);
				}
			}
		);
		try {
			const ws = await epoxyWs(handlers, uri, protocols);
			if (
				this.readyState === WebSocket.CLOSING ||
				this.readyState === WebSocket.CLOSED
			) {
				try {
					await ws.close(1000, "");
				} catch {}
				try {
					ws.free();
				} catch {}
				this.finishClose();
				return;
			}
			this.inner = ws;
		} catch (error) {
			console.error(error);
			if (this.readyState !== WebSocket.CLOSED) {
				this.dispatchEvent(new Event("error"));
			}
			this.finishClose();
		}
	}

	send(chunk: Uint8Array | ArrayBuffer | string) {
		if (
			this.readyState === WebSocket.CLOSING ||
			this.readyState === WebSocket.CLOSED
		) {
			return;
		}
		chunk = chunk.slice(0);
		if (chunk instanceof Uint8Array) {
			chunk = chunk.buffer as ArrayBuffer;
		}
		if (this.inner == null || this.readyState == WebSocket.CONNECTING) {
			this.queue.push(chunk);
		} else {
			this.inner.send(chunk).catch(() => {});
		}
	}

	close() {
		if (
			this.readyState == WebSocket.CLOSED ||
			this.readyState == WebSocket.CLOSING
		) {
			return;
		}
		this.readyState = WebSocket.CLOSING;
		if (this.inner != null) {
			try {
				this.inner.close(1000, "").catch(() => this.finishClose());
			} catch (e) {
				this.finishClose();
			}
		} else {
			this.finishClose();
		}
	}
}

class AutoWS extends EventTarget {
	inner: WebSocket | WispWS | EpoxyWS | null;
	url: string;
	queue: Array<Uint8Array | ArrayBuffer | string>;
	private closed: boolean = false;
	private cleanupPending?: () => boolean;

	constructor(uri: string, protocols?: string | string[]) {
		super();
		this.queue = [];
		let flag2 = false;
		let flag3 = false;
		const url = new URL(uri);
		this.inner = null;
		this.url = url.protocol + "//java://" + url.host;
		const el = (event: Event) => {
			switch (event.type.toLowerCase()) {
				case "close":
					this.closed = true;
					this.dispatchEvent(new CloseEvent("close", event as CloseEventInit));
					break;
				case "message":
					this.dispatchEvent(
						new MessageEvent("message", event as MessageEventInit)
					);
					break;
				default:
					this.dispatchEvent(new Event(event.type, event));
			}
		};
		let flag = false;
		let ti: any = -1;
		let called = false;
		const clearTimer = () => {
			if (ti != -1) {
				clearTimeout(ti);
				ti = -1;
			}
		};
		const el3 = (event: Event) => {
			called = true;
			clearTimer();
			if (this.closed) {
				this.inner?.close();
				return;
			}
			if (this.inner != null) {
				this.inner.removeEventListener("close", el2);
				this.inner.removeEventListener("error", el2);
				this.inner.addEventListener("close", el);
				this.inner.addEventListener("error", el);
				flag = true;
				for (let item of this.queue) {
					this.inner.send(item);
				}
				this.queue.length = 0;
			}
			el(event);
		};
		const el2 = () => {
			if (called || this.closed) {
				return;
			}
			called = true;
			clearTimer();
			if (this.inner != null) {
				if (flag) {
					this.inner.removeEventListener("close", el);
					this.inner.removeEventListener("error", el);
				} else {
					this.inner.removeEventListener("close", el2);
					this.inner.removeEventListener("error", el2);
				}
				this.inner.removeEventListener("open", el3);
				this.inner.removeEventListener("message", el);
			}
			if (!flag2 && url.protocol.length == 3) {
				flag2 = true;
				called = false;
				flag = false;
				const bt = (this.inner as WebSocket)?.binaryType || "arraybuffer";
				this.inner?.close();
				this.inner = null;
				ti = setTimeout(el2, 2000);
				try {
					this.inner = new NativeWebSocket("ws" + uri.slice(1), protocols);
					this.inner.binaryType = bt;
					this.inner.addEventListener("close", el2);
					this.inner.addEventListener("error", el2);
					this.inner.addEventListener("open", el3);
					this.inner.addEventListener("message", el);
				} catch (e) {
					el2();
				}
				return;
			}
			if (!flag3) {
				flag3 = true;
				called = false;
				flag = false;
				const bt = (this.inner as WebSocket)?.binaryType || "arraybuffer";
				this.inner?.close();
				this.inner = null;
				ti = setTimeout(el2, 2000);
				try {
					this.inner = new EpoxyWS(uri, protocols);
					this.inner.binaryType = bt;
					this.inner.addEventListener("close", el2);
					this.inner.addEventListener("error", el2);
					this.inner.addEventListener("open", el3);
					this.inner.addEventListener("message", el);
				} catch (e) {
					el2();
				}
				return;
			}
			flag = true;
			this.inner = new WispWS(this.url);
			this.inner.addEventListener("close", el);
			this.inner.addEventListener("error", el);
			this.inner.addEventListener("open", el);
			this.inner.addEventListener("message", el);
			this.inner.start();
			for (let item of this.queue) {
				this.inner.send(item);
			}
			this.queue.length = 0;
		};
		this.cleanupPending = () => {
			clearTimer();
			if (!flag && this.inner != null) {
				this.inner.removeEventListener("close", el2);
				this.inner.removeEventListener("error", el2);
				this.inner.removeEventListener("open", el3);
				this.inner.removeEventListener("message", el);
			}
			return !flag;
		};
		ti = setTimeout(el2, 2000);
		try {
			const ws = new NativeWebSocket(uri, protocols);
			if (this.inner != null) {
				ws.close();
				return;
			}
			this.inner = ws;
			this.inner.addEventListener("close", el2);
			this.inner.addEventListener("error", el2);
			this.inner.addEventListener("open", el3);
			this.inner.addEventListener("message", el);
		} catch (e) {
			el2();
		}
	}

	send(chunk: Uint8Array | ArrayBuffer | string) {
		if (this.closed) return;
		if (this.inner == null || this.inner.readyState == WebSocket.CONNECTING) {
			this.queue.push(chunk);
		} else {
			return this.inner.send(chunk);
		}
	}

	close() {
		if (this.closed) return;
		this.closed = true;
		this.queue.length = 0;
		const wasPending = this.cleanupPending?.();
		if (this.inner != null) {
			try {
				this.inner.close();
			} catch (e) {}
		}
		if (wasPending) {
			this.dispatchEvent(new CloseEvent("close"));
		}
	}

	get binaryType() {
		if (this.inner != null && this.inner instanceof WebSocket) {
			return this.inner.binaryType;
		}
		return "arraybuffer";
	}

	get readyState() {
		if (this.closed) return WebSocket.CLOSED;
		if (this.inner != null) {
			return this.inner.readyState;
		}
		return WebSocket.CONNECTING;
	}

	set binaryType(binaryType: BinaryType) {
		if (this.inner != null && this.inner instanceof WebSocket) {
			this.inner.binaryType = binaryType;
		}
	}
}

const NativeWebSocket = WebSocket;
export function makeFakeWebSocket(): typeof WebSocket {
	return new Proxy(WebSocket, {
		construct(_target, [uri, protos]) {
			if (isWispUrl(uri)) {
				return new NativeWebSocket(uri, protos);
			}

			let url = new URL(uri);
			let isCustomProtocol = url.port == "" && url.pathname.startsWith("//");

			if (isCustomProtocol && url.hostname == "java") {
				const ws = new WispWS(uri);
				ws.start();
				return ws;
			} else if (isCustomProtocol && url.hostname == "settings") {
				return new SettingsWS();
			} else {
				return new AutoWS(uri, protos);
			}
		},
	});
}
