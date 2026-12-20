/**
 * Genera un id de texto con formato UUID v7 (RFC 9562): 48 bits de tiempo en milisegundos,
 * versión 7, variante RFC y 74 bits aleatorios. Ordena por tiempo de creación.
 * Sin dependencias: usa `crypto.getRandomValues`, disponible en Workers y en Node 24.
 */
export function newId(): string {
	const bytes = new Uint8Array(16);
	crypto.getRandomValues(bytes);

	const ms = Date.now();
	// 48 bits de tiempo, big-endian. Se divide para no perder precisión con operadores de 32 bits.
	const high = Math.floor(ms / 2 ** 16);
	const low = ms % 2 ** 16;
	bytes[0] = (high >>> 24) & 0xff;
	bytes[1] = (high >>> 16) & 0xff;
	bytes[2] = (high >>> 8) & 0xff;
	bytes[3] = high & 0xff;
	bytes[4] = (low >>> 8) & 0xff;
	bytes[5] = low & 0xff;

	// versión 7 y variante 10xx
	bytes[6] = 0x70 | (bytes[6]! & 0x0f);
	bytes[8] = 0x80 | (bytes[8]! & 0x3f);

	const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
	return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
