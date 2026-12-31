import { EaglerProxy } from "../proxy";
import { connect_tcp } from "./epoxy";
import { epoxyFetch } from "./epoxy";
import { Buffer } from "../buffer";
import {
	bufferTransformer,
	bufferWriter,
	BytesReader,
	BytesWriter,
	lengthTransformer,
	writeTransform,
} from "./framer";
import type { AuthStore } from "..";

function link<T>(): [ReadableStream<T>, WritableStream<T>] {
	let readController: ReadableStreamDefaultController<T>;
	let writeController: WritableStreamDefaultController;
	let closed = false;

	const closeRead = () => {
		if (closed) return;
		closed = true;
		try {
			readController.close();
		} catch {}
	};

	return [
		new ReadableStream({
			start(controller) {
				readController = controller;
			},
			cancel() {
				if (closed) return;
				closed = true;
				try {
					writeController.error("other side closed");
				} catch {}
			},
		}),
		new WritableStream({
			start(controller) {
				writeController = controller;
			},
			write(obj) {
				if (closed) return;
				readController.enqueue(obj);
			},
			close() {
				closeRead();
			},
			abort() {
				closeRead();
			},
		}),
	];
}

export class Connection {
	// used by fake websocket
	eaglerIn: BytesWriter;
	eaglerOut: BytesReader;

	// linked to eaglerIn, has packets the client sends
	processIn: BytesReader;
	// linked to eaglerOut, has packets the server sends
	processOut: BytesWriter;

	url: URL;
	private hasExplicitPort: boolean;

	impl?: EaglerProxy;
	rawEpoxy?: BytesWriter;
	private epoxyReader?: BytesReader;
	private eaglerReader?: BytesReader;
	private closed: boolean = false;

	constructor(
		uri: string,
		private authStore: AuthStore
	) {
		const [processIn, eaglerIn] = link<Buffer>();
		this.processIn = processIn.getReader();
		this.eaglerIn = eaglerIn.getWriter();

		const [eaglerOut, processOut] = link<Buffer>();
		this.eaglerOut = eaglerOut.getReader();
		this.processOut = processOut.getWriter();

		this.url = new URL(uri.slice(uri.toLowerCase().indexOf("://") + 3));
		this.hasExplicitPort = this.url.port !== "";
		if (!this.hasExplicitPort) this.url.port = "25565";
		if (this.url.protocol != "java:") throw new Error("invalid protocol");
	}

	async forward(connectcallback: () => void) {
		let connectUrl: URL | undefined;
		if (!this.hasExplicitPort) {
			try {
				const dns = await epoxyFetch(
					`https://cloudflare-dns.com/dns-query?name=_minecraft._tcp.${this.url.hostname}&type=SRV`,
					{
						headers: {
							Accept: "application/dns-json",
						},
					}
				);
				if (dns.ok) {
					const dnsResponse = await dns.json();
					if (Array.isArray(dnsResponse.Answer)) {
						const records = dnsResponse.Answer.filter(
							(ans: any) =>
								ans &&
								(ans.type === 33 || ans.type === undefined) &&
								typeof ans.data === "string"
						)
							.map((ans: any) => {
								const parts = ans.data.trim().split(/\s+/);
								if (parts.length < 4) return null;
								const priority = Number(parts[0]);
								const weight = Number(parts[1]);
								const port = Number(parts[2]);
								const target = parts[3].replace(/\.$/, "");
								if (
									!Number.isFinite(priority) ||
									!Number.isFinite(weight) ||
									!Number.isInteger(port) ||
									port < 1 ||
									port > 65535 ||
									!target
								) {
									return null;
								}
								return { priority, weight, port, target };
							})
							.filter(
								(
									rec: {
										priority: number;
										weight: number;
										port: number;
										target: string;
									} | null
								): rec is {
									priority: number;
									weight: number;
									port: number;
									target: string;
								} => rec !== null
							)
							.sort((a, b) => a.priority - b.priority || b.weight - a.weight);

						if (records.length > 0) {
							connectUrl = new URL(
								`java://${records[0].target}:${records[0].port}`
							);
						}
					}
				}
			} catch {}
		}
		if (this.closed) return;
		const conn = await connect_tcp(
			connectUrl ? connectUrl.host : this.url.host
		);
		if (this.closed) {
			conn.write.abort().catch(() => {});
			conn.read.cancel().catch(() => {});
			return;
		}
		connectcallback();
		const writer = bufferWriter(conn.write.getWriter());
		this.rawEpoxy = writer.getWriter();

		const impl = new EaglerProxy(
			this.processOut,
			writeTransform(this.rawEpoxy, async (p: Buffer) => {
				const pk = await impl.compressor.transform(p);
				const b = Buffer.withCapacity(5 + pk.length);
				b.writeVarInt(pk.length);
				b.extend(pk);
				return impl.encryptor.transform(b);
			}).getWriter(),
			this.url.hostname,
			this.url.port ? parseInt(this.url.port) : 25565,
			this.authStore,
			() => this.close()
		);
		this.impl = impl;

		// epoxy -> process -> (hopefully) eagler task
		(async () => {
			const reader = conn.read
				.pipeThrough(bufferTransformer())
				.pipeThrough(impl.decryptor.transform)
				.pipeThrough(lengthTransformer())
				.getReader();
			this.epoxyReader = reader;

			try {
				while (true) {
					const { done, value } = await reader.read();
					if (done || !value) break;

					const packet = await impl.decompressor.transform(value);
					await impl.epoxyRead(packet);
				}
			} catch (err) {
				if (!this.closed) {
					console.error("Epoxy read error:", err);
				}
			} finally {
				this.close();
			}
		})();

		// eagler -> process -> (hopefully) epoxy task
		(async () => {
			const reader = this.processIn;
			this.eaglerReader = reader;

			try {
				while (true) {
					const { done, value } = await reader.read();
					if (done || !value) break;
					await impl.eaglerRead(value);
				}
			} catch (err) {
				if (!this.closed) {
					console.error("Eagler read error:", err);
				}
			} finally {
				this.close();
			}
		})();
	}

	close() {
		if (this.closed) return;
		this.closed = true;

		this.processOut.close().catch(() => {});
		this.eaglerIn.abort().catch(() => {});

		if (this.eaglerReader) {
			this.eaglerReader.cancel().catch(() => {});
		} else {
			this.processIn.cancel().catch(() => {});
		}

		if (this.epoxyReader) {
			this.epoxyReader.cancel().catch(() => {});
		}

		if (this.impl) {
			this.impl.net.abort().catch(() => {});
		} else if (this.rawEpoxy) {
			this.rawEpoxy.abort().catch(() => {});
		}
	}

	ping() {
		this.impl?.ping();
		// legacy ping (https://c4k3.github.io/wiki.vg/Server_List_Ping.html)
		// not a normal packet
		// let legacy = Buffer.new();
		// legacy.writeBytes([0xfe, 0x01, 0xfa]);
		// let magic = new Buffer(new TextEncoder().encode("MC|PingHost"));
		// legacy.writeUShort(magic.length);
		// legacy.extend(magic);
		// legacy.writeUShort(7 + 2 * this.url.hostname.length);
		// legacy.writeUShort(74);
		// legacy.writeUShort(this.url.hostname.length);
		// legacy.extend(new Buffer(new TextEncoder().encode(this.url.hostname)));
		// legacy.writeUShort(this.url.port ? parseInt(this.url.port) : 25565);
		// this.rawEpoxy?.write(legacy);
	}
}
