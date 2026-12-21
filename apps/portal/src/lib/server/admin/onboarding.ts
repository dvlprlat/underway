// Alta guiada (spec 012, contracts/direccion.md, T173 y T174): cliente y proyecto juntos. Los
// servicios de 005, que usa `/api/admin`, no cambian.
//
// Sin JavaScript, un doble clic manda dos altas iguales. Por eso la escritura va en un solo `batch`
// (o quedan las dos filas o ninguna) y cada `INSERT` lleva en su propio `WHERE` que lo leído siga
// igual: comprobar antes no basta.
import {
	clientSlugSchema,
	displayNameSchema,
	newId,
	projectSlugSchema,
	slugCandidates,
	slugFromName
} from '@avances/core';
import { and, eq, inArray, sql, type SQL } from 'drizzle-orm';
import type { Db } from '#lib/server/db/index.js';
import { clients, projectNotifications, projects } from '#lib/server/db/schema.js';
import { isUniqueViolation } from '#lib/server/db/unique.js';
import type { AdminDeps } from './deps.js';
import { AdminError } from './errors.js';

/** Vueltas extra tras un choque con otra alta. */
const MAX_RETRIES = 3;
/** Identificador de un cliente cuyo nombre no deja nada utilizable (research R3). */
const FALLBACK_CLIENT_SLUG = 'cliente';

/**
 * "Sin estrenar" (data-model.md): sin avance, personas, repo, llaves (ni revocadas) ni envíos. Con los
 * nombres de tabla escritos: en un `select` de una sola tabla Drizzle no los antepone y la subconsulta
 * compararía sus propias columnas.
 */
export const UNTOUCHED: SQL = sql`(projects.config_json IS NULL
	AND NOT EXISTS (SELECT 1 FROM project_members WHERE project_members.project_id = projects.id)
	AND NOT EXISTS (SELECT 1 FROM github_connections WHERE github_connections.project_id = projects.id)
	AND NOT EXISTS (SELECT 1 FROM ingest_tokens WHERE ingest_tokens.project_id = projects.id)
	AND NOT EXISTS (SELECT 1 FROM snapshots WHERE snapshots.project_id = projects.id))`;

export interface CreateProjectWithClientInput {
	/** Un cliente que ya existe o el nombre de uno nuevo. */
	client: { slug: string } | { newName: string };
	name: string;
	/** Dirección escrita a mano; vacía o ausente, sale del nombre. */
	slug?: string | undefined;
	/** Administrador que dio de alta el proyecto (para `project_notifications.changed_by`). */
	changedBy?: string | null | undefined;
}

export interface CreateProjectWithClientResult {
	/**
	 * `resumed`: ya existía ese proyecto, sin estrenar y sin terminar, y no se escribió nada; quien
	 * llama avisa que se continúa uno que ya estaba.
	 */
	kind: 'created' | 'resumed';
	slug: string;
	/** Solo con `resumed`: la dirección escrita a mano que no se usó, por ser distinta de la que tiene. */
	ignoredSlug?: string;
}

interface ClientRow {
	id: string;
	slug: string;
	name: string;
}

interface Snapshot {
	clients: ClientRow[];
	projects: { id: string; clientId: string; slug: string; name: string; status: string }[];
}

interface Insert {
	/** Cliente por crear; `null` si ya existe. */
	newClient: ClientRow | null;
	clientId: string;
	slug: string;
	/** Cuántos proyectos tenía el cliente al leer. */
	siblings: number;
}

/**
 * Cómo se comparan dos nombres (contracts/direccion.md): el nombre completo, sin acentos, sin
 * distinguir mayúsculas y con los espacios repetidos como uno. Los símbolos y los otros alfabetos
 * cuentan: solo se quitan las marcas de las letras latinas, porque en otros (が, й) cambian la letra.
 */
export function nameKey(name: string): string {
	return name
		.normalize('NFD')
		.replace(/(\p{Script=Latin})\p{M}+/gu, '$1')
		.normalize('NFC')
		.toLocaleLowerCase('es')
		.replace(/\s+/gu, ' ')
		.trim();
}

function parseName(raw: string): string {
	const parsed = displayNameSchema.safeParse(raw);
	if (!parsed.success) throw new AdminError('invalid_body');
	return parsed.data;
}

function freeClientSlug(name: string, rows: ClientRow[]): string {
	const taken = new Set(rows.map((row) => row.slug));
	const base = slugFromName(name) ?? FALLBACK_CLIENT_SLUG;
	let slug = base;
	for (let n = 2; taken.has(slug); n += 1) slug = `${base}-${n}`;
	return slug;
}

/** La dirección del proyecto nuevo: la escrita, si está libre, o la primera libre que sale del nombre. */
function chooseSlug(
	snapshot: Snapshot,
	clientSlug: string,
	name: string,
	written: string | null
): string {
	const taken = new Set(snapshot.projects.map((row) => row.slug));
	if (written !== null) {
		if (!taken.has(written)) return written;
		const suggestion = slugCandidates(written, clientSlug).find((slug) => !taken.has(slug));
		throw new AdminError('project_exists', { suggestion });
	}
	const base = slugFromName(name);
	const free = base && slugCandidates(base, clientSlug).find((slug) => !taken.has(slug));
	if (!free) throw new AdminError('slug_unusable');
	return free;
}

/**
 * De esos proyectos, uno sin estrenar. Se pregunta solo por ellos: mirar si hay envíos recorre
 * `snapshots`, que no tiene índice por proyecto.
 */
async function findUnused(db: Db, ids: string[]): Promise<string | undefined> {
	if (ids.length === 0) return undefined;
	const [row] = await db
		.select({ slug: projects.slug })
		.from(projects)
		.where(and(inArray(projects.id, ids), UNTOUCHED))
		.orderBy(projects.createdAt)
		.limit(1);
	return row?.slug;
}

/** Decide qué hacer con lo leído: continuar un alta, insertar o rechazar. */
async function plan(
	db: Db,
	snapshot: Snapshot,
	choice: CreateProjectWithClientInput['client'],
	name: string,
	written: string | null
): Promise<{ resumed: string } | Insert> {
	const isNew = 'newName' in choice;
	const existing = isNew
		? snapshot.clients.find((row) => nameKey(row.name) === nameKey(choice.newName))
		: snapshot.clients.find((row) => row.slug === choice.slug);
	if (!isNew && !existing) throw new AdminError('client_not_found');

	if (existing) {
		const siblings = snapshot.projects.filter((row) => row.clientId === existing.id);
		const same = siblings.filter((row) => nameKey(row.name) === nameKey(name));
		// Un proyecto terminado no se retoma.
		const unused = await findUnused(
			db,
			same.filter((row) => row.status !== 'finished').map((row) => row.id)
		);
		if (unused) return { resumed: unused };
		if (isNew) throw new AdminError('client_name_exists', { name: existing.name });
		const [used] = same;
		if (used) {
			throw new AdminError('project_name_exists', {
				clientName: existing.name,
				name: used.name,
				projectSlug: used.slug
			});
		}
		const slug = chooseSlug(snapshot, existing.slug, name, written);
		return { newClient: null, clientId: existing.id, slug, siblings: siblings.length };
	}

	// Aquí el cliente es nuevo: con uno que ya existe se salió arriba.
	const clientName = isNew ? choice.newName : '';
	const newClient = {
		id: newId(),
		slug: freeClientSlug(clientName, snapshot.clients),
		name: clientName
	};
	const slug = chooseSlug(snapshot, newClient.slug, name, written);
	return { newClient, clientId: newClient.id, slug, siblings: 0 };
}

async function readSnapshot(db: Db): Promise<Snapshot> {
	// En un solo `batch`: las dos lecturas ven el mismo momento.
	const [clientRows, projectRows] = await db.batch([
		db.select({ id: clients.id, slug: clients.slug, name: clients.name }).from(clients),
		db
			.select({
				id: projects.id,
				clientId: projects.clientId,
				slug: projects.slug,
				name: projects.name,
				status: projects.status
			})
			.from(projects)
	]);
	return { clients: clientRows, projects: projectRows };
}

/**
 * Inserta las filas que faltan en un solo `batch`, sin `ON CONFLICT`: si la dirección choca, tampoco
 * queda el cliente. `false` si otra alta entró entre la lectura y la escritura: entonces no se
 * insertó nada.
 */
async function insert(
	db: Db,
	{ newClient, clientId, slug, siblings }: Insert,
	name: string,
	clientCount: number,
	createdAt: Date,
	changedBy: string | null
): Promise<boolean> {
	const at = createdAt.getTime();
	const projectId = newId();
	// El proyecto sale de la fila de su cliente: sin ella (cliente no insertado) no entra.
	const insertProject = db
		.insert(projects)
		.select(
			db
				.select({
					id: sql<string>`${projectId}`.as('id'),
					clientId: clients.id,
					slug: sql<string>`${slug}`.as('slug'),
					name: sql<string>`${name}`.as('name'),
					status: sql<'active'>`'active'`.as('status'),
					closedAt: sql<null>`NULL`.as('closed_at'),
					configJson: sql<null>`NULL`.as('config_json'),
					configReceivedAt: sql<null>`NULL`.as('config_received_at'),
					createdAt: sql<Date>`${at}`.as('created_at'),
					historyBackfilledAt: sql<null>`NULL`.as('history_backfilled_at')
				})
				.from(clients)
				.where(
					sql`${clients.id} = ${clientId}
						AND (SELECT count(*) FROM projects p WHERE p.client_id = ${clientId}) = ${siblings}`
				)
		)
		.returning({ slug: projects.slug });

	// Alta guiada (spec 013, T022): correos de avance encendidos con línea base vacía, solo si entró el proyecto.
	const insertNotifications = db.insert(projectNotifications).select(
		db
			.select({
				projectId: projects.id,
				enabled: sql<boolean>`1`.as('enabled'),
				changedAt: sql<Date>`${at}`.as('changed_at'),
				changedBy: sql<string | null>`${changedBy}`.as('changed_by'),
				baselineJson: sql<null>`NULL`.as('baseline_json'),
				baselineStatus: sql<null>`NULL`.as('baseline_status'),
				baselineDay: sql<null>`NULL`.as('baseline_day'),
				baselineSkipJson: sql<null>`NULL`.as('baseline_skip_json'),
				baselineAt: sql<null>`NULL`.as('baseline_at')
			})
			.from(projects)
			.where(eq(projects.id, projectId))
	);

	if (!newClient) {
		const [created] = await db.batch([insertProject, insertNotifications]);
		return created.length > 0;
	}

	// El cliente nuevo solo entra si nadie creó otro desde la lectura (podría llamarse igual).
	const insertClient = db
		.insert(clients)
		.select(
			db
				.select({
					id: sql<string>`${newClient.id}`.as('id'),
					slug: sql<string>`${newClient.slug}`.as('slug'),
					name: sql<string>`${newClient.name}`.as('name'),
					createdAt: sql<Date>`${at}`.as('created_at')
				})
				.from(sql`(SELECT 1) AS one`)
				.where(sql`(SELECT count(*) FROM clients) = ${clientCount}`)
		)
		.returning({ slug: clients.slug });

	const [, created] = await db.batch([insertClient, insertProject, insertNotifications]);
	return created.length > 0;
}

/**
 * Crea el proyecto y, si es nuevo, su cliente. Repetir un alta que aún no se usa la continúa sin
 * escribir (`resumed`).
 */
export async function createProjectWithClient(
	{ db, now }: Pick<AdminDeps, 'db' | 'now'>,
	input: CreateProjectWithClientInput
): Promise<CreateProjectWithClientResult> {
	const name = parseName(input.name);
	const choice =
		'newName' in input.client ? { newName: parseName(input.client.newName) } : input.client;
	const written = input.slug ? input.slug : null;
	if (written !== null && !projectSlugSchema.safeParse(written).success) {
		// Sin corregirla en silencio: se propone.
		throw new AdminError('slug_unusable', { suggestion: slugFromName(written) ?? undefined });
	}

	let lost = new AdminError('project_exists');
	for (let attempt = 0; attempt <= MAX_RETRIES; attempt += 1) {
		const snapshot = await readSnapshot(db);
		const step = await plan(db, snapshot, choice, name, written);
		if ('resumed' in step) {
			const ignored = written !== null && written !== step.resumed ? { ignoredSlug: written } : {};
			return { kind: 'resumed', slug: step.resumed, ...ignored };
		}
		const clientError = new AdminError('client_name_exists', { name: step.newClient?.name ?? '' });
		try {
			if (await insert(db, step, name, snapshot.clients.length, now(), input.changedBy ?? null)) {
				return { kind: 'created', slug: step.slug };
			}
			lost = step.newClient ? clientError : new AdminError('project_exists');
		} catch (error) {
			if (!isUniqueViolation(error)) throw error;
			lost = isUniqueViolation(error, 'clients.slug')
				? clientError
				: new AdminError('project_exists');
		}
	}
	// Otras altas ganaron todas las veces: el error del campo que chocó.
	throw lost;
}

export interface ChangeProjectSlugInput {
	/** La dirección nueva, escrita a mano. */
	slug: string;
	/** Nombre nuevo, si se corrige a la vez. */
	name?: string | undefined;
	/** Identificador interno del proyecto, para distinguir un doble clic de otro proyecto (m1). */
	projectId?: string | undefined;
}

export interface ChangeProjectSlugResult {
	slug: string;
	/** `false` si la dirección ya era esa. */
	changed: boolean;
}

/**
 * Corrige la dirección de un proyecto que nadie usa (T174, ajusta T63). Comprobar y escribir es un
 * solo `UPDATE`: una llave o un repo que lleguen al mismo tiempo la dejan fija. Con la misma dirección
 * solo cambia el nombre, que se puede renombrar siempre.
 */
export async function changeProjectSlug(
	{ db }: Pick<AdminDeps, 'db'>,
	currentSlug: string,
	input: ChangeProjectSlugInput
): Promise<ChangeProjectSlugResult> {
	if (!projectSlugSchema.safeParse(currentSlug).success) {
		throw new AdminError('project_not_found');
	}
	const name = input.name === undefined ? undefined : parseName(input.name);
	const { slug } = input;
	if (!projectSlugSchema.safeParse(slug).success) {
		throw new AdminError('slug_unusable', { suggestion: slugFromName(slug) ?? undefined });
	}

	const current = eq(projects.slug, currentSlug);
	const exists = async () => {
		const [row] = await db.select({ id: projects.id }).from(projects).where(current).limit(1);
		return row !== undefined;
	};

	if (slug === currentSlug) {
		if (name !== undefined) await db.update(projects).set({ name }).where(current);
		if (!(await exists())) throw new AdminError('project_not_found');
		return { slug, changed: false };
	}

	try {
		const updated = await db
			.update(projects)
			.set(name === undefined ? { slug } : { slug, name })
			.where(sql`${current} AND ${UNTOUCHED}`)
			.returning({ slug: projects.slug });
		if (updated.length > 0) return { slug, changed: true };
	} catch (error) {
		if (!isUniqueViolation(error)) throw error;
		const taken = new Set(
			(await db.select({ slug: projects.slug }).from(projects)).map((row) => row.slug)
		);
		const suggestion = slugCandidates(slug).find((candidate) => !taken.has(candidate));
		throw new AdminError('project_exists', { suggestion });
	}
	if (await exists()) throw new AdminError('slug_locked');
	// Doble clic (m1): solo redirige si el mismo proyecto (mismo id interno) ya quedó con esa dirección y nombre.
	const targetId = input.projectId?.trim();
	if (targetId) {
		const conditions = [eq(projects.id, targetId), eq(projects.slug, slug), UNTOUCHED];
		if (name !== undefined) conditions.push(eq(projects.name, name));
		const [sameProject] = await db
			.select({ slug: projects.slug })
			.from(projects)
			.where(and(...conditions))
			.limit(1);
		if (sameProject) return { slug: sameProject.slug, changed: true };
	}
	throw new AdminError('project_not_found');
}

export interface CreateUniqueClientInput {
	name: string;
	slug?: string | undefined;
}

/**
 * Crea un cliente desde `/admin/clientes` sin duplicar nombres (spec 012, I2): compara con la
 * misma regla `nameKey` del alta y condiciona el `INSERT` al conteo de clientes para evitar que un
 * doble clic cree dos filas con el mismo nombre.
 */
export async function createUniqueClient(
	{ db, now }: Pick<AdminDeps, 'db' | 'now'>,
	input: CreateUniqueClientInput
): Promise<{ slug: string; name: string; createdAt: Date }> {
	const name = parseName(input.name);
	const manualSlug = input.slug ? input.slug : null;
	if (manualSlug !== null && !clientSlugSchema.safeParse(manualSlug).success) {
		throw new AdminError('slug_unusable', { suggestion: slugFromName(manualSlug) ?? undefined });
	}
	const autoBase = manualSlug === null ? slugFromName(name) : null;
	if (manualSlug === null && !autoBase) {
		throw new AdminError('slug_unusable');
	}

	let lost = new AdminError('client_name_exists', { name });
	for (let attempt = 0; attempt <= MAX_RETRIES; attempt += 1) {
		const rows = await db
			.select({ id: clients.id, slug: clients.slug, name: clients.name })
			.from(clients);
		const sameName = rows.find((row) => nameKey(row.name) === nameKey(name));
		if (sameName) {
			throw new AdminError('client_name_exists', { name: sameName.name });
		}

		const taken = new Set(rows.map((row) => row.slug));
		let targetSlug: string;
		if (manualSlug !== null) {
			if (taken.has(manualSlug)) throw new AdminError('client_exists');
			targetSlug = manualSlug;
		} else {
			const candidate = slugCandidates(autoBase ?? '').find((slug) => !taken.has(slug));
			if (!candidate) throw new AdminError('slug_unusable');
			targetSlug = candidate;
		}

		try {
			const inserted = await db
				.insert(clients)
				.select(
					db
						.select({
							id: sql<string>`${newId()}`.as('id'),
							slug: sql<string>`${targetSlug}`.as('slug'),
							name: sql<string>`${name}`.as('name'),
							createdAt: sql<Date>`${now().getTime()}`.as('created_at')
						})
						.from(sql`(SELECT 1) AS one`)
						.where(sql`(SELECT count(*) FROM clients) = ${rows.length}`)
				)
				.returning({ slug: clients.slug, name: clients.name, createdAt: clients.createdAt });
			if (inserted[0]) return inserted[0];
			lost = new AdminError('client_name_exists', { name });
		} catch (error) {
			if (!isUniqueViolation(error)) throw error;
			lost =
				manualSlug !== null
					? new AdminError('client_exists')
					: new AdminError('client_name_exists', { name });
		}
	}
	throw lost;
}
