import { Buffer } from "../buffer";

export type BytesReader = ReadableStreamDefaultReader<Buffer>;
export type BytesWriter = WritableStreamDefaultWriter<Buffer>;

export function writeTransform<I, O>(
	writer: WritableStreamDefaultWriter<I>,
	transformer: (val: O) => I | Promise<I>
): WritableStream<O> {
	return new WritableStream({
		async write(val, _) {
			await writer.write(await transformer(val));
		},
		close() {
			return writer.close();
		},
		abort(reason) {
			return writer.abort(reason);
		},
	});
}

async function compress(buf: Buffer): Promise<Buffer> {
	const compressor = new CompressionStream("deflate");

	const writer = compressor.writable.getWriter();
	const writeDone = writer
		.write(buf.inner as BufferSource)
		.then(() => writer.close())
		.catch(() => {});

	const data = Buffer.new();

	const reader = compressor.readable.getReader();
	try {
		while (true) {
			const { done, value } = await reader.read();
			if (done || !value) break;

			data.extend(new Buffer(value));
		}
	} finally {
		await writeDone;
	}

	return data;
}

async function decompress(buf: Buffer): Promise<Buffer> {
	const compressor = new DecompressionStream("deflate");

	const writer = compressor.writable.getWriter();
	const writeDone = writer
		.write(buf.inner as BufferSource)
		.then(() => writer.close())
		.catch(() => {});

	const data = Buffer.new();

	const reader = compressor.readable.getReader();
	try {
		while (true) {
			const { done, value } = await reader.read();
			if (done || !value) break;

			data.extend(new Buffer(value));
		}
	} finally {
		await writeDone;
	}

	return data;
}

export function bufferTransformer(): TransformStream<Uint8Array, Buffer> {
	return new TransformStream({
		transform(chunk, controller) {
			controller.enqueue(new Buffer(chunk));
		},
	});
}

export function bufferWriter(
	write: WritableStreamDefaultWriter<Uint8Array>
): WritableStream<Buffer> {
	return writeTransform(write, (x) => x.inner);
}

export function lengthTransformer(): TransformStream<Buffer> {
	let currentPacket = Buffer.new();
	let currentSize = -1;
	return new TransformStream({
		transform(chunk, controller) {
			currentPacket.extend(chunk);
			while (true) {
				if (currentSize === -1) {
					let size: number;
					try {
						size = currentPacket.readVarInt();
					} catch (err) {
						if (err instanceof Error && err.message === "data too small") {
							break;
						}
						throw err;
					}
					if (size < 0) {
						throw new Error(`Invalid packet length: ${size}`);
					}
					currentSize = size;
				}

				if (currentPacket.length < currentSize) {
					// too small, don't do anything
					break;
				}

				const pkt = currentPacket.take(currentSize);
				controller.enqueue(pkt);
				currentSize = -1;
			}
		},
	});
}

export class Decompressor {
	compressionThresh: number = -1;

	async transform(chunk: Buffer): Promise<Buffer> {
		if (this.compressionThresh < 0) {
			return chunk;
		}

		const len = chunk.readVarInt();
		if (len < 0) {
			throw new Error(`Decompressor: invalid uncompressed length ${len}`);
		}
		if (len === 0) {
			return chunk;
		}
		return await decompress(chunk);
	}
}

export class Compressor {
	compressionThresh: number = -1;

	async transform(chunk: Buffer): Promise<Buffer> {
		if (this.compressionThresh < 0) {
			return chunk;
		}

		const packet = Buffer.new();
		// TODO: avoid the copies here
		if (chunk.length < this.compressionThresh) {
			packet.writeVarInt(0);
			packet.extend(chunk);
		} else {
			const compressed = await compress(chunk);
			packet.writeVarInt(chunk.length);
			packet.extend(compressed);
		}

		return packet;
	}
}

export function eagerlyPoll<T>(
	reader: ReadableStreamDefaultReader,
	buffer: number,
	cb: () => void
): ReadableStream<T> {
	let cancelled = false;
	return new ReadableStream(
		{
			async start(controller) {
				try {
					while (!cancelled) {
						const { done, value } = await reader.read();
						if (done || !value || cancelled) break;
						controller.enqueue(value);
						cb();
					}
					if (!cancelled) {
						controller.close();
					}
				} catch (err) {
					if (!cancelled) {
						controller.error(err);
					}
				}
			},
			cancel(reason) {
				cancelled = true;
				return reader.cancel(reason).catch(() => {});
			},
		},
		new CountQueuingStrategy({ highWaterMark: buffer })
	);
}
