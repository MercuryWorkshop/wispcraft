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

async function runZlibTransform(
	stream: CompressionStream | DecompressionStream,
	input: Uint8Array
): Promise<Buffer> {
	const writer = stream.writable.getWriter();
	const writeDone = writer
		.write(input as BufferSource)
		.then(() => writer.close())
		.catch(() => {});

	const reader = stream.readable.getReader();
	let firstChunk: Uint8Array | null = null;
	let chunks: Uint8Array[] | null = null;
	let totalLen = 0;

	try {
		while (true) {
			const { done, value } = await reader.read();
			if (done || !value) break;
			if (value.length === 0) continue;

			if (firstChunk === null) {
				firstChunk = value;
			} else if (chunks === null) {
				chunks = [firstChunk, value];
			} else {
				chunks.push(value);
			}
			totalLen += value.length;
		}
	} catch (err) {
		await writer.abort(err).catch(() => {});
		throw err;
	} finally {
		reader.releaseLock();
		await writeDone;
	}

	if (firstChunk === null) {
		return Buffer.new();
	}
	if (chunks === null) {
		return new Buffer(firstChunk);
	}
	const out = new Uint8Array(totalLen);
	let offset = 0;
	for (let i = 0; i < chunks.length; i++) {
		out.set(chunks[i], offset);
		offset += chunks[i].length;
	}
	return new Buffer(out);
}

async function compress(buf: Buffer): Promise<Buffer> {
	return runZlibTransform(new CompressionStream("deflate"), buf.inner);
}

async function decompress(buf: Buffer): Promise<Buffer> {
	return runZlibTransform(new DecompressionStream("deflate"), buf.inner);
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

function readVarIntSlice(
	bytes: Uint8Array,
	start: number,
	end: number
): [number, number] | null {
	let index = 0;
	let result = 0;
	let shift = 0;
	const len = end - start;
	let byte: number;

	do {
		if (shift >= 35) {
			throw new Error("VarInt is too big");
		}
		if (index >= len) {
			return null;
		}
		byte = bytes[start + index++];
		result |= (byte & 127) << shift;
		shift += 7;
	} while (byte >= 128);

	return [result, index];
}

const MAX_RETAINED_FRAMER_CAPACITY = 65536;

export function lengthTransformer(): TransformStream<Buffer> {
	let buf = new Uint8Array(0);
	let readOffset = 0;
	let writeOffset = 0;
	let currentSize = -1;

	const appendToAccumulator = (src: Uint8Array, start: number, end: number) => {
		const addLen = end - start;
		if (addLen <= 0) return;
		const liveLen = writeOffset - readOffset;
		if (writeOffset + addLen > buf.length) {
			if (readOffset > 0 && liveLen + addLen <= buf.length) {
				buf.copyWithin(0, readOffset, writeOffset);
				readOffset = 0;
				writeOffset = liveLen;
			} else {
				const newCap = Math.max(256, buf.length * 2, liveLen + addLen);
				const next = new Uint8Array(newCap);
				if (liveLen > 0) {
					next.set(buf.subarray(readOffset, writeOffset), 0);
				}
				buf = next;
				readOffset = 0;
				writeOffset = liveLen;
			}
		}
		buf.set(src.subarray(start, end), writeOffset);
		writeOffset += addLen;
	};

	return new TransformStream({
		transform(chunk, controller) {
			const incoming = chunk.inner;
			if (incoming.length === 0) return;

			if (readOffset === writeOffset) {
				let pos = 0;
				const end = incoming.length;
				while (pos < end) {
					if (currentSize === -1) {
						const res = readVarIntSlice(incoming, pos, end);
						if (!res) {
							appendToAccumulator(incoming, pos, end);
							return;
						}
						const [size, consumed] = res;
						if (size < 0) {
							throw new Error(`Invalid packet length: ${size}`);
						}
						pos += consumed;
						currentSize = size;
					}

					if (end - pos < currentSize) {
						appendToAccumulator(incoming, pos, end);
						return;
					}

					const pktBytes =
						pos === 0 && currentSize === end
							? incoming
							: incoming.length <= MAX_RETAINED_FRAMER_CAPACITY
								? incoming.subarray(pos, pos + currentSize)
								: incoming.slice(pos, pos + currentSize);
					pos += currentSize;
					currentSize = -1;
					controller.enqueue(new Buffer(pktBytes));
				}
				return;
			}

			appendToAccumulator(incoming, 0, incoming.length);
			while (true) {
				if (currentSize === -1) {
					const res = readVarIntSlice(buf, readOffset, writeOffset);
					if (!res) break;
					const [size, consumed] = res;
					if (size < 0) {
						throw new Error(`Invalid packet length: ${size}`);
					}
					readOffset += consumed;
					currentSize = size;
				}

				if (writeOffset - readOffset < currentSize) {
					break;
				}

				const pktBytes = buf.slice(readOffset, readOffset + currentSize);
				readOffset += currentSize;
				currentSize = -1;
				controller.enqueue(new Buffer(pktBytes));
			}

			if (readOffset === writeOffset) {
				readOffset = 0;
				writeOffset = 0;
				if (buf.length > MAX_RETAINED_FRAMER_CAPACITY) {
					buf = new Uint8Array(0);
				}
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

		if (chunk.length < this.compressionThresh) {
			const packet = Buffer.withCapacity(1 + chunk.length);
			packet.writeVarInt(0);
			packet.extend(chunk);
			return packet;
		}

		const compressed = await compress(chunk);
		const packet = Buffer.withCapacity(5 + compressed.length);
		packet.writeVarInt(chunk.length);
		packet.extend(compressed);
		return packet;
	}
}
