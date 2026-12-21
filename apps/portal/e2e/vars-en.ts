// `.dev.vars.e2e-en`: las variables de las pruebas de navegador (`.dev.vars.e2e`) más `PORTAL_LANG=en`
// (spec 014, T025). Con `AVANCES_ENV_FILE=.dev.vars.e2e-en` el portal local habla inglés, que es como se
// toman las capturas y las muestras en inglés (`pnpm capturas:en`) y como se mide su accesibilidad.
// Lo genera `e2e/setup.ts`; a mano: `pnpm --filter @avances/portal tsx e2e/vars-en.ts`. Va ignorado por
// `.gitignore` (`.dev.vars.*`) y nunca lleva secretos nuevos: copia los del archivo de pruebas.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PORTAL_DIR = fileURLToPath(new URL('..', import.meta.url));
export const E2E_VARS_FILE = path.join(PORTAL_DIR, '.dev.vars.e2e');
export const E2E_VARS_FILE_EN = path.join(PORTAL_DIR, '.dev.vars.e2e-en');

/** Escribe `.dev.vars.e2e-en` desde `.dev.vars.e2e`. Devuelve su ruta. */
export function writeEnglishVars(): string {
	if (!existsSync(E2E_VARS_FILE)) {
		throw new Error('Falta .dev.vars.e2e: créalo como lo hace .github/workflows/ci.yml.');
	}
	const lines = readFileSync(E2E_VARS_FILE, 'utf8')
		.split(/\r?\n/)
		.filter((line) => !/^\s*PORTAL_LANG\s*=/.test(line));
	while (lines.at(-1) === '') lines.pop();
	writeFileSync(E2E_VARS_FILE_EN, `${lines.join('\n')}\nPORTAL_LANG=en\n`, 'utf8');
	return E2E_VARS_FILE_EN;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
	console.log(`Escrito ${writeEnglishVars()}`);
}
