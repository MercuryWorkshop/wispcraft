import { Buffer } from "../buffer";
import { CFBEncryptor, CFBDecryptor } from "aes-ts";

function md5(inputString) {
	function rh(n) {
		var bytes: any = [];
		for (var j = 0; j <= 3; j++) {
			bytes.push((n >> (j * 8)) & 0xff);
		}
		return bytes;
	}
	function ad(x, y) {
		var l = (x & 0xffff) + (y & 0xffff);
		var m = (x >> 16) + (y >> 16) + (l >> 16);
		return (m << 16) | (l & 0xffff);
	}
	function rl(n, c) {
		return (n << c) | (n >>> (32 - c));
	}
	function cm(q, a, b, x, s, t) {
		return ad(rl(ad(ad(a, q), ad(x, t)), s), b);
	}
	function ff(a, b, c, d, x, s, t) {
		return cm((b & c) | (~b & d), a, b, x, s, t);
	}
	function gg(a, b, c, d, x, s, t) {
		return cm((b & d) | (c & ~d), a, b, x, s, t);
	}
	function hh(a, b, c, d, x, s, t) {
		return cm(b ^ c ^ d, a, b, x, s, t);
	}
	function ii(a, b, c, d, x, s, t) {
		return cm(c ^ (b | ~d), a, b, x, s, t);
	}
	function sb(x) {
		var i;
		var nblk = ((x.length + 8) >> 6) + 1;
		var blks = new Array(nblk * 16);
		for (i = 0; i < nblk * 16; i++) blks[i] = 0;
		for (i = 0; i < x.length; i++)
			blks[i >> 2] |= x.charCodeAt(i) << ((i % 4) * 8);
		blks[i >> 2] |= 0x80 << ((i % 4) * 8);
		blks[nblk * 16 - 2] = x.length * 8;
		return blks;
	}
	var i,
		x = sb("" + inputString),
		a = 1732584193,
		b = -271733879,
		c = -1732584194,
		d = 271733878,
		olda,
		oldb,
		oldc,
		oldd;
	for (i = 0; i < x.length; i += 16) {
		olda = a;
		oldb = b;
		oldc = c;
		oldd = d;
		a = ff(a, b, c, d, x[i + 0], 7, -680876936);
		d = ff(d, a, b, c, x[i + 1], 12, -389564586);
		c = ff(c, d, a, b, x[i + 2], 17, 606105819);
		b = ff(b, c, d, a, x[i + 3], 22, -1044525330);
		a = ff(a, b, c, d, x[i + 4], 7, -176418897);
		d = ff(d, a, b, c, x[i + 5], 12, 1200080426);
		c = ff(c, d, a, b, x[i + 6], 17, -1473231341);
		b = ff(b, c, d, a, x[i + 7], 22, -45705983);
		a = ff(a, b, c, d, x[i + 8], 7, 1770035416);
		d = ff(d, a, b, c, x[i + 9], 12, -1958414417);
		c = ff(c, d, a, b, x[i + 10], 17, -42063);
		b = ff(b, c, d, a, x[i + 11], 22, -1990404162);
		a = ff(a, b, c, d, x[i + 12], 7, 1804603682);
		d = ff(d, a, b, c, x[i + 13], 12, -40341101);
		c = ff(c, d, a, b, x[i + 14], 17, -1502002290);
		b = ff(b, c, d, a, x[i + 15], 22, 1236535329);
		a = gg(a, b, c, d, x[i + 1], 5, -165796510);
		d = gg(d, a, b, c, x[i + 6], 9, -1069501632);
		c = gg(c, d, a, b, x[i + 11], 14, 643717713);
		b = gg(b, c, d, a, x[i + 0], 20, -373897302);
		a = gg(a, b, c, d, x[i + 5], 5, -701558691);
		d = gg(d, a, b, c, x[i + 10], 9, 38016083);
		c = gg(c, d, a, b, x[i + 15], 14, -660478335);
		b = gg(b, c, d, a, x[i + 4], 20, -405537848);
		a = gg(a, b, c, d, x[i + 9], 5, 568446438);
		d = gg(d, a, b, c, x[i + 14], 9, -1019803690);
		c = gg(c, d, a, b, x[i + 3], 14, -187363961);
		b = gg(b, c, d, a, x[i + 8], 20, 1163531501);
		a = gg(a, b, c, d, x[i + 13], 5, -1444681467);
		d = gg(d, a, b, c, x[i + 2], 9, -51403784);
		c = gg(c, d, a, b, x[i + 7], 14, 1735328473);
		b = gg(b, c, d, a, x[i + 12], 20, -1926607734);
		a = hh(a, b, c, d, x[i + 5], 4, -378558);
		d = hh(d, a, b, c, x[i + 8], 11, -2022574463);
		c = hh(c, d, a, b, x[i + 11], 16, 1839030562);
		b = hh(b, c, d, a, x[i + 14], 23, -35309556);
		a = hh(a, b, c, d, x[i + 1], 4, -1530992060);
		d = hh(d, a, b, c, x[i + 4], 11, 1272893353);
		c = hh(c, d, a, b, x[i + 7], 16, -155497632);
		b = hh(b, c, d, a, x[i + 10], 23, -1094730640);
		a = hh(a, b, c, d, x[i + 13], 4, 681279174);
		d = hh(d, a, b, c, x[i + 0], 11, -358537222);
		c = hh(c, d, a, b, x[i + 3], 16, -722521979);
		b = hh(b, c, d, a, x[i + 6], 23, 76029189);
		a = hh(a, b, c, d, x[i + 9], 4, -640364487);
		d = hh(d, a, b, c, x[i + 12], 11, -421815835);
		c = hh(c, d, a, b, x[i + 15], 16, 530742520);
		b = hh(b, c, d, a, x[i + 2], 23, -995338651);
		a = ii(a, b, c, d, x[i + 0], 6, -198630844);
		d = ii(d, a, b, c, x[i + 7], 10, 1126891415);
		c = ii(c, d, a, b, x[i + 14], 15, -1416354905);
		b = ii(b, c, d, a, x[i + 5], 21, -57434055);
		a = ii(a, b, c, d, x[i + 12], 6, 1700485571);
		d = ii(d, a, b, c, x[i + 3], 10, -1894986606);
		c = ii(c, d, a, b, x[i + 10], 15, -1051523);
		b = ii(b, c, d, a, x[i + 1], 21, -2054922799);
		a = ii(a, b, c, d, x[i + 8], 6, 1873313359);
		d = ii(d, a, b, c, x[i + 15], 10, -30611744);
		c = ii(c, d, a, b, x[i + 6], 15, -1560198380);
		b = ii(b, c, d, a, x[i + 13], 21, 1309151649);
		a = ii(a, b, c, d, x[i + 4], 6, -145523070);
		d = ii(d, a, b, c, x[i + 11], 10, -1120210379);
		c = ii(c, d, a, b, x[i + 2], 15, 718787259);
		b = ii(b, c, d, a, x[i + 9], 21, -343485551);
		a = ad(a, olda);
		b = ad(b, oldb);
		c = ad(c, oldc);
		d = ad(d, oldd);
	}
	return [...rh(a), ...rh(b), ...rh(c), ...rh(d)];
}

export function offlineUUID(name: string): number[] {
	const hash = md5("OfflinePlayer:" + name);
	hash[6] = (hash[6] & 0x0f) | 0x30;
	hash[8] = (hash[8] & 0x3f) | 0x80;

	return hash;
}

export function bytesToUuid(byteArray: number[]) {
	let hexString = "";
	for (let i = 0; i < 16; i++) {
		const hex = byteArray[i].toString(16).padStart(2, "0");
		hexString += hex;
	}

	const uuid = `${hexString.slice(0, 8)}-${hexString.slice(8, 12)}-${hexString.slice(12, 16)}-${hexString.slice(16, 20)}-${hexString.slice(20)}`;

	return uuid;
}

export function uuidToBytes(uuid: string): number[] {
	const hex = uuid.replace(/-/g, "");
	if (hex.length !== 32 || !/^[0-9a-fA-F]{32}$/.test(hex)) {
		throw new Error(`Invalid UUID: ${uuid}`);
	}
	const bytes: number[] = [];
	for (let i = 0; i < 32; i += 2) {
		bytes.push(parseInt(hex.slice(i, i + 2), 16));
	}
	return bytes;
}

export class Decryptor {
	private aesCfb: CFBDecryptor | null = null;
	transform: TransformStream<Buffer>;

	seed(iv: Uint8Array) {
		this.aesCfb = new CFBDecryptor(iv, iv, 1);
	}

	constructor() {
		this.transform = new TransformStream<Buffer>({
			transform: (chunk, controller) => {
				if (!this.aesCfb) {
					controller.enqueue(chunk);
					return;
				}
				controller.enqueue(new Buffer(this.aesCfb.decrypt(chunk.inner)));
			},
		});
	}
}

export class Encryptor {
	private aesCfb: CFBEncryptor | null = null;

	seed(iv: Uint8Array) {
		this.aesCfb = new CFBEncryptor(iv, iv, 1);
	}

	transform(chunk: Buffer): Buffer {
		if (!this.aesCfb) return chunk;
		return new Buffer(this.aesCfb.encrypt(chunk.inner));
	}
}

export function makeSharedSecret(): Uint8Array {
	const array = new Uint8Array(16);
	crypto.getRandomValues(array);
	return array;
}

function parseSpkiRsaKey(bytes: Uint8Array): [bigint, bigint] {
	let offset = 0;
	const readTagAndLen = (expectedTag: number): number => {
		if (bytes[offset++] !== expectedTag) {
			throw new Error(
				`Invalid ASN.1 tag, expected 0x${expectedTag.toString(16)}`
			);
		}
		let len = bytes[offset++];
		if (len & 0x80) {
			const numBytes = len & 0x7f;
			len = 0;
			for (let i = 0; i < numBytes; i++) {
				len = (len << 8) | bytes[offset++];
			}
		}
		return len;
	};
	const readBigInt = (): bigint => {
		const len = readTagAndLen(0x02);
		let val = 0n;
		for (let i = 0; i < len; i++) {
			val = (val << 8n) | BigInt(bytes[offset++]);
		}
		return val;
	};

	readTagAndLen(0x30); // SubjectPublicKeyInfo SEQUENCE
	const algLen = readTagAndLen(0x30); // AlgorithmIdentifier SEQUENCE
	offset += algLen;
	readTagAndLen(0x03); // subjectPublicKey BIT STRING
	if (bytes[offset++] !== 0x00) {
		throw new Error("Invalid BIT STRING unused bits");
	}
	readTagAndLen(0x30); // RSAPublicKey SEQUENCE
	const n = readBigInt();
	const e = readBigInt();
	return [n, e];
}

// returns `n` and `e` as bigints given a public key
export async function loadKey(keyBytes: Uint8Array): Promise<[bigint, bigint]> {
	if (typeof crypto === "undefined" || !crypto.subtle) {
		return parseSpkiRsaKey(keyBytes);
	}
	let key = await crypto.subtle.importKey(
		"spki",
		new Uint8Array(keyBytes).buffer,
		{
			name: "RSA-OAEP",
			hash: "SHA-256",
		},
		true,
		["encrypt"]
	);
	// jwk provides the magics as json
	let jwk = await crypto.subtle.exportKey("jwk", key);

	// random stackoverflow function to get the bigints
	function base64urlToBigInt(base64url: string) {
		const base64 = base64url.replace(/-/g, "+").replace(/_/g, "/");
		const padding = "=".repeat((4 - (base64.length % 4)) % 4);
		const base64Padded = base64 + padding;
		const binaryString = atob(base64Padded);
		let bigint = 0n;
		for (let i = 0; i < binaryString.length; i++) {
			bigint = (bigint << 8n) + BigInt(binaryString.charCodeAt(i));
		}
		return bigint;
	}

	return [base64urlToBigInt(jwk.n!), base64urlToBigInt(jwk.e!)];
}
export function encryptRSA(data: Uint8Array, n: bigint, e: bigint): Uint8Array {
	const modExp = (base, exp, mod) => {
		let result = 1n;
		base = base % mod;
		while (exp > 0n) {
			if (exp % 2n === 1n) {
				result = (result * base) % mod;
			}
			exp = exp >> 1n;
			base = (base * base) % mod;
		}
		return result;
	};
	const nBytes = Math.ceil(n.toString(16).length / 2);
	const pkcs1v15Pad = (messageBytes: Uint8Array) => {
		const messageLength = messageBytes.length;

		if (messageLength > nBytes - 11) {
			throw new Error("Message too long for RSA encryption");
		}

		const paddingLength = nBytes - messageLength - 3;
		const padding = new Uint8Array(paddingLength);
		const rand = new Uint8Array(paddingLength * 2);
		let filled = 0;
		while (filled < paddingLength) {
			crypto.getRandomValues(rand);
			for (let i = 0; i < rand.length && filled < paddingLength; i++) {
				if (rand[i] !== 0) {
					padding[filled++] = rand[i];
				}
			}
		}

		const block = new Uint8Array(nBytes);
		block[0] = 0x00;
		block[1] = 0x02;
		block.set(padding, 2);
		block[2 + paddingLength] = 0x00;
		block.set(messageBytes, 3 + paddingLength);

		let val = 0n;
		for (let i = 0; i < block.length; i++) {
			val = (val << 8n) | BigInt(block[i]);
		}
		return val;
	};
	const paddedMessage = pkcs1v15Pad(data);
	const encrypted = modExp(paddedMessage, e, n);

	const out = new Uint8Array(nBytes);
	let v = encrypted;
	for (let i = nBytes - 1; i >= 0; i--) {
		out[i] = Number(v & 0xffn);
		v >>= 8n;
	}
	return out;
}

function sha1(data: Uint8Array): Uint8Array {
	const bitLen = data.length * 8;
	const paddedLen = Math.ceil((data.length + 9) / 64) * 64;
	const buf = new Uint8Array(paddedLen);
	buf.set(data);
	buf[data.length] = 0x80;
	const view = new DataView(buf.buffer);
	view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);
	view.setUint32(paddedLen - 4, bitLen >>> 0, false);

	let h0 = 0x67452301;
	let h1 = 0xefcdab89;
	let h2 = 0x98badcfe;
	let h3 = 0x10325476;
	let h4 = 0xc3d2e1f0;
	const w = new Int32Array(80);
	const rotl = (x: number, n: number) => (x << n) | (x >>> (32 - n));

	for (let offset = 0; offset < paddedLen; offset += 64) {
		for (let i = 0; i < 16; i++) {
			w[i] = view.getInt32(offset + i * 4, false);
		}
		for (let i = 16; i < 80; i++) {
			w[i] = rotl(w[i - 3] ^ w[i - 8] ^ w[i - 14] ^ w[i - 16], 1);
		}

		let a = h0,
			b = h1,
			c = h2,
			d = h3,
			e = h4;

		for (let i = 0; i < 80; i++) {
			let f: number;
			let k: number;
			if (i < 20) {
				f = (b & c) | (~b & d);
				k = 0x5a827999;
			} else if (i < 40) {
				f = b ^ c ^ d;
				k = 0x6ed9eba1;
			} else if (i < 60) {
				f = (b & c) | (b & d) | (c & d);
				k = 0x8f1bbcdc;
			} else {
				f = b ^ c ^ d;
				k = 0xca62c1d6;
			}
			const temp = (rotl(a, 5) + f + e + k + w[i]) | 0;
			e = d;
			d = c;
			c = rotl(b, 30);
			b = a;
			a = temp;
		}

		h0 = (h0 + a) | 0;
		h1 = (h1 + b) | 0;
		h2 = (h2 + c) | 0;
		h3 = (h3 + d) | 0;
		h4 = (h4 + e) | 0;
	}

	const out = new Uint8Array(20);
	const outView = new DataView(out.buffer);
	outView.setUint32(0, h0 >>> 0, false);
	outView.setUint32(4, h1 >>> 0, false);
	outView.setUint32(8, h2 >>> 0, false);
	outView.setUint32(12, h3 >>> 0, false);
	outView.setUint32(16, h4 >>> 0, false);
	return out;
}

export async function mchash(input: Uint8Array) {
	let buf =
		typeof crypto !== "undefined" && crypto.subtle
			? new Uint8Array(
					await crypto.subtle.digest("sha-1", input as BufferSource)
				)
			: sha1(input);
	let out = "";

	if ((buf[0] & 0x80) == 128) {
		let carry = 1;
		for (let i = buf.length - 1; i >= 0; i--) {
			const val = (buf[i] ^ 0xff) + carry;
			buf[i] = val & 0xff;
			carry = val >> 8;
		}
		out += "-";
	}

	for (let i = 0; i < buf.length; i++) {
		let c = buf[i].toString(16);
		if (c.length == 1) c = "0" + c;
		out += c;
	}
	return out.replace(/^(-?)0+(?=[0-9a-f])/, "$1");
}
