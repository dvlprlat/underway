// Textos de la interfaz que buscan las pruebas y las capturas, tomados del catálogo del idioma elegido con
// `--idioma` (spec 014, T025). Así `capturas.ts` y `login.ts` encuentran el campo «Email address» en inglés
// con el mismo código que encuentra «Correo electrónico» en español, y un texto que cambie en el catálogo
// no las rompe en silencio.
import { AsyncLocalStorage } from 'node:async_hooks';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
	getServerAsyncLocalStorage,
	overwriteServerAsyncLocalStorage
} from '../src/lib/paraglide/runtime.js';
import { DEMO_LANG } from './demo-language.js';

const catalog = JSON.parse(
	readFileSync(fileURLToPath(new URL(`../messages/${DEMO_LANG}.json`, import.meta.url)), 'utf8')
) as Record<string, unknown>;

/** El texto del catálogo en el idioma de la corrida (solo claves de texto sin plural). */
export function label(key: string): string {
	const text = catalog[key];
	if (typeof text !== 'string')
		throw new Error(`labels: «${key}» no es un texto simple del catálogo.`);
	return text;
}

/**
 * Corre `fn` con el idioma de la corrida como idioma de Paraglide (`getLocale()` y los `m.*()`), para armar
 * correos de muestra fuera del servidor. Es lo mismo que hace `withLocale` en el portal, sin leer el Worker.
 */
export function inDemoLanguage<T>(fn: () => T): T {
	let storage = getServerAsyncLocalStorage();
	if (!storage) {
		storage = new AsyncLocalStorage();
		overwriteServerAsyncLocalStorage(storage);
	}
	return storage.run({ ...storage.getStore(), locale: DEMO_LANG }, fn) as T;
}
