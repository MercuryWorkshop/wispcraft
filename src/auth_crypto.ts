export function randomUUID(): string {
	if (typeof crypto.randomUUID === "function") {
		return crypto.randomUUID();
	}
	const bytes = new Uint8Array(16);
	crypto.getRandomValues(bytes);
	bytes[6] = (bytes[6] & 0x0f) | 0x40;
	bytes[8] = (bytes[8] & 0x3f) | 0x80;
	const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join(
		""
	);
	return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

// Pure-JS SHA-256 and P-256 ECDSA fallback for insecure contexts (e.g. file:// or http://)
// where crypto.subtle is unavailable.
const P256_P =
	0xffffffff00000001000000000000000000000000ffffffffffffffffffffffffn;
const P256_A = P256_P - 3n;
const P256_N =
	0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551n;
const P256_GX =
	0x6b17d1f2e12c4247f8bce6e563a440f277037d812deb33a0f4a13945d898c296n;
const P256_GY =
	0x4fe342e2fe1a7f9b8ee7eb4a7c0f9e162bce33576b315ececbb6406837bf51f5n;

const SHA256_K = new Uint32Array([
	0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1,
	0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3,
	0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786,
	0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
	0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147,
	0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
	0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b,
	0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
	0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a,
	0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
	0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

function sha256(data: Uint8Array): Uint8Array {
	const bitLen = data.length * 8;
	const paddedLen = Math.ceil((data.length + 9) / 64) * 64;
	const buf = new Uint8Array(paddedLen);
	buf.set(data);
	buf[data.length] = 0x80;
	const view = new DataView(buf.buffer);
	view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);
	view.setUint32(paddedLen - 4, bitLen >>> 0, false);

	let h0 = 0x6a09e667,
		h1 = 0xbb67ae85,
		h2 = 0x3c6ef372,
		h3 = 0xa54ff53a,
		h4 = 0x510e527f,
		h5 = 0x9b05688c,
		h6 = 0x1f83d9ab,
		h7 = 0x5be0cd19;
	const w = new Uint32Array(64);
	const rotr = (x: number, n: number) => (x >>> n) | (x << (32 - n));

	for (let offset = 0; offset < paddedLen; offset += 64) {
		for (let i = 0; i < 16; i++) {
			w[i] = view.getUint32(offset + i * 4, false);
		}
		for (let i = 16; i < 64; i++) {
			const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
			const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
			w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
		}
		let a = h0,
			b = h1,
			c = h2,
			d = h3,
			e = h4,
			f = h5,
			g = h6,
			h = h7;
		for (let i = 0; i < 64; i++) {
			const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
			const ch = (e & f) ^ (~e & g);
			const temp1 = (h + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
			const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
			const maj = (a & b) ^ (a & c) ^ (b & c);
			const temp2 = (S0 + maj) >>> 0;
			h = g;
			g = f;
			f = e;
			e = (d + temp1) >>> 0;
			d = c;
			c = b;
			b = a;
			a = (temp1 + temp2) >>> 0;
		}
		h0 = (h0 + a) >>> 0;
		h1 = (h1 + b) >>> 0;
		h2 = (h2 + c) >>> 0;
		h3 = (h3 + d) >>> 0;
		h4 = (h4 + e) >>> 0;
		h5 = (h5 + f) >>> 0;
		h6 = (h6 + g) >>> 0;
		h7 = (h7 + h) >>> 0;
	}

	const out = new Uint8Array(32);
	const outView = new DataView(out.buffer);
	outView.setUint32(0, h0, false);
	outView.setUint32(4, h1, false);
	outView.setUint32(8, h2, false);
	outView.setUint32(12, h3, false);
	outView.setUint32(16, h4, false);
	outView.setUint32(20, h5, false);
	outView.setUint32(24, h6, false);
	outView.setUint32(28, h7, false);
	return out;
}

function mod(a: bigint, m: bigint): bigint {
	const r = a % m;
	return r >= 0n ? r : r + m;
}

function modInv(a: bigint, m: bigint): bigint {
	let lm = 1n,
		hm = 0n;
	let low = mod(a, m),
		high = m;
	while (low > 1n) {
		const ratio = high / low;
		const nm = hm - lm * ratio;
		const nw = high - low * ratio;
		hm = lm;
		high = low;
		lm = nm;
		low = nw;
	}
	return mod(lm, m);
}

type AffinePoint = [bigint, bigint] | null;

function p256Add(p1: AffinePoint, p2: AffinePoint): AffinePoint {
	if (!p1) return p2;
	if (!p2) return p1;
	const [x1, y1] = p1;
	const [x2, y2] = p2;
	if (x1 === x2) {
		if (y1 !== y2 || y1 === 0n) return null;
		const lambda = mod(
			(3n * x1 * x1 + P256_A) * modInv(2n * y1, P256_P),
			P256_P
		);
		const x3 = mod(lambda * lambda - 2n * x1, P256_P);
		const y3 = mod(lambda * (x1 - x3) - y1, P256_P);
		return [x3, y3];
	}
	const lambda = mod((y2 - y1) * modInv(x2 - x1, P256_P), P256_P);
	const x3 = mod(lambda * lambda - x1 - x2, P256_P);
	const y3 = mod(lambda * (x1 - x3) - y1, P256_P);
	return [x3, y3];
}

function p256Mul(k: bigint, point: [bigint, bigint]): [bigint, bigint] {
	let result: AffinePoint = null;
	let addend: AffinePoint = point;
	let n = k;
	while (n > 0n) {
		if (n & 1n) result = p256Add(result, addend);
		addend = p256Add(addend, addend);
		n >>= 1n;
	}
	if (!result) throw new Error("EC point multiplication resulted in infinity.");
	return result;
}

function bytesToBigInt(bytes: Uint8Array): bigint {
	let n = 0n;
	for (const b of bytes) {
		n = (n << 8n) | BigInt(b);
	}
	return n;
}

function bigIntToBytes32(n: bigint): Uint8Array {
	const out = new Uint8Array(32);
	let v = n;
	for (let i = 31; i >= 0; i--) {
		out[i] = Number(v & 0xffn);
		v >>= 8n;
	}
	return out;
}

function base64UrlEncode(bytes: Uint8Array): string {
	return btoa(String.fromCharCode(...bytes))
		.replace(/\+/g, "-")
		.replace(/\//g, "_")
		.replace(/=+$/, "");
}

function randomScalar(): bigint {
	const bytes = new Uint8Array(48);
	crypto.getRandomValues(bytes);
	return (bytesToBigInt(bytes) % (P256_N - 1n)) + 1n;
}

export interface ProofKeyPair {
	proofKey: {
		kty: string;
		crv: string;
		x: string;
		y: string;
		alg: string;
		use: string;
	};
	sign(message: Uint8Array): Promise<Uint8Array>;
}

export async function generateProofKey(): Promise<ProofKeyPair> {
	if (globalThis.crypto?.subtle) {
		const keys = await crypto.subtle.generateKey(
			{ name: "ECDSA", namedCurve: "P-256" },
			false,
			["sign", "verify"]
		);
		const { kty, crv, x, y } = await crypto.subtle.exportKey(
			"jwk",
			keys.publicKey
		);
		return {
			proofKey: {
				kty: kty!,
				crv: crv!,
				x: x!,
				y: y!,
				alg: "ES256",
				use: "sig",
			},
			async sign(message: Uint8Array): Promise<Uint8Array> {
				return new Uint8Array(
					await crypto.subtle.sign(
						{ name: "ECDSA", hash: "SHA-256" },
						keys.privateKey,
						message as BufferSource
					)
				);
			},
		};
	}

	const d = randomScalar();
	const [qx, qy] = p256Mul(d, [P256_GX, P256_GY]);
	return {
		proofKey: {
			kty: "EC",
			crv: "P-256",
			x: base64UrlEncode(bigIntToBytes32(qx)),
			y: base64UrlEncode(bigIntToBytes32(qy)),
			alg: "ES256",
			use: "sig",
		},
		async sign(message: Uint8Array): Promise<Uint8Array> {
			const z = bytesToBigInt(sha256(message));
			while (true) {
				const k = randomScalar();
				const [rx] = p256Mul(k, [P256_GX, P256_GY]);
				const r = mod(rx, P256_N);
				if (r === 0n) continue;
				const s = mod(modInv(k, P256_N) * (z + r * d), P256_N);
				if (s === 0n) continue;
				const sig = new Uint8Array(64);
				sig.set(bigIntToBytes32(r), 0);
				sig.set(bigIntToBytes32(s), 32);
				return sig;
			}
		},
	};
}
