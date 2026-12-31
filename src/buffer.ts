const decoder = new TextDecoder();
const encoder = new TextEncoder();

export class Buffer {
	private _buf: Uint8Array;
	private _readOffset: number;
	private _writeOffset: number;

	static new(): Buffer {
		return new Buffer(new Uint8Array(0));
	}

	static withCapacity(capacity: number): Buffer {
		const b = new Buffer(new Uint8Array(capacity));
		b._writeOffset = 0;
		return b;
	}

	constructor(inner: Uint8Array | number[], copy?: boolean) {
		if (inner instanceof Uint8Array) {
			this._buf = copy ? inner.slice() : inner;
		} else {
			this._buf = Uint8Array.from(inner);
		}
		this._readOffset = 0;
		this._writeOffset = this._buf.length;
	}

	get inner(): Uint8Array {
		return this._buf.subarray(this._readOffset, this._writeOffset);
	}

	private ensureCapacity(extra: number) {
		if (this._writeOffset + extra <= this._buf.length) {
			return;
		}
		const liveLen = this._writeOffset - this._readOffset;
		const newCap = Math.max(64, this._buf.length * 2, liveLen + extra);
		const arr = new Uint8Array(newCap);
		if (liveLen > 0) {
			arr.set(this._buf.subarray(this._readOffset, this._writeOffset), 0);
		}
		this._buf = arr;
		this._readOffset = 0;
		this._writeOffset = liveLen;
	}

	copy(): Buffer {
		return new Buffer(this._buf.slice(this._readOffset, this._writeOffset));
	}

	take(cnt: number): Buffer {
		if (cnt < 0 || this.length < cnt) throw new Error("data too small");

		const ret = this._buf.subarray(this._readOffset, this._readOffset + cnt);
		this._readOffset += cnt;
		return new Buffer(ret);
	}

	resize(newlen: number) {
		const liveLen = this.length;
		const arr = new Uint8Array(newlen);
		if (liveLen > 0) {
			arr.set(
				this._buf.subarray(
					this._readOffset,
					this._readOffset + Math.min(liveLen, newlen)
				)
			);
		}
		this._buf = arr;
		this._readOffset = 0;
		this._writeOffset = newlen;
	}

	extend(buf: Buffer) {
		this.extendBytes(buf.inner);
	}

	extendBytes(bytes: Uint8Array) {
		if (bytes.length === 0) return;
		this.ensureCapacity(bytes.length);
		this._buf.set(bytes, this._writeOffset);
		this._writeOffset += bytes.length;
	}

	get(idx: number): number {
		return this._buf[this._readOffset + idx];
	}

	toArray(): number[] {
		return Array.from(this.inner);
	}

	toStr(): string {
		return decoder.decode(this.inner);
	}

	get length(): number {
		return this._writeOffset - this._readOffset;
	}

	readString(): string {
		const len = this.readVarInt();
		return decoder.decode(this.take(len).inner);
	}

	writeString(str: string) {
		const data = encoder.encode(str);
		this.writeVarInt(data.length);
		this.extendBytes(data);
	}

	readUByte(): number {
		if (this.length < 1) throw new Error("data too small");
		return this._buf[this._readOffset++];
	}

	writeUByte(num: number) {
		this.ensureCapacity(1);
		this._buf[this._writeOffset++] = num & 0xff;
	}

	readUShort(): number {
		if (this.length < 2) throw new Error("data too small");
		const ret =
			(this._buf[this._readOffset] << 8) | this._buf[this._readOffset + 1];
		this._readOffset += 2;
		return ret;
	}

	writeUShort(num: number) {
		this.ensureCapacity(2);
		this._buf[this._writeOffset++] = (num >> 8) & 0xff;
		this._buf[this._writeOffset++] = num & 0xff;
	}

	readLong(): bigint {
		if (this.length < 8) throw new Error("data too small");
		const view = new DataView(
			this._buf.buffer,
			this._buf.byteOffset + this._readOffset,
			8
		);
		this._readOffset += 8;
		return view.getBigInt64(0, false);
	}

	writeLong(num: number | bigint) {
		this.ensureCapacity(8);
		const view = new DataView(
			this._buf.buffer,
			this._buf.byteOffset + this._writeOffset,
			8
		);
		view.setBigInt64(0, BigInt(num), false);
		this._writeOffset += 8;
	}

	readVarInt(take: boolean = true): number {
		const base = this._readOffset;
		const len = this._writeOffset - base;
		let index = 0;
		let result = 0;
		let shift = 0;
		let byte: number;

		do {
			if (shift >= 35) {
				throw new Error("VarInt is too big");
			}
			if (index >= len) {
				throw new Error("data too small");
			}
			byte = this._buf[base + index++];
			result |= (byte & 127) << shift;
			shift += 7;
		} while (byte >= 128);

		if (take) this._readOffset += index;
		return result;
	}

	readVariableData(): Buffer {
		const len = this.readVarInt();
		if (len < 0) throw new Error("invalid length");
		return this.take(len);
	}

	writeVarInt(num: number) {
		let v = num >>> 0;
		this.ensureCapacity(5);
		while (v > 127) {
			this._buf[this._writeOffset++] = (v & 127) | 128;
			v >>>= 7;
		}
		this._buf[this._writeOffset++] = v;
	}

	writeVariableData(data: Buffer) {
		this.writeVarInt(data.length);
		this.extendBytes(data.inner);
	}

	writeBytes(data: number[] | Uint8Array) {
		if (data.length === 0) return;
		this.ensureCapacity(data.length);
		this._buf.set(data, this._writeOffset);
		this._writeOffset += data.length;
	}
}
