// Esquema completo de la base (docs/contexto/especificacion-tecnica.md §6 y data-model.md).
// Ids de texto (UUID v7 con newId() de @avances/core), fechas en epoch ms, booleanos como enteros.
// Los valores permitidos de `status` y `type` son enums de TypeScript, sin CHECK en SQL (T20).
import { index, integer, primaryKey, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import { user } from './auth-schema';

export * from './auth-schema';

export const PROJECT_STATUSES = ['active', 'finished'] as const;
export const SPEC_STATUSES = ['not_started', 'defining', 'planned', 'in_progress', 'done'] as const;
export const EVENT_TYPES = [
	'tasks_added',
	'tasks_removed',
	'status_changed',
	'date_changed'
] as const;
/** Origen de un envío guardado (spec 009, R1): token de ingesta o App de GitHub. */
export const SNAPSHOT_SOURCES = ['token', 'github'] as const;
export const GITHUB_INSTALLATION_STATUSES = ['active', 'suspended', 'deleted'] as const;
export const GITHUB_ACCOUNT_TYPES = ['User', 'Organization'] as const;
export const GITHUB_CONNECTION_STATUSES = ['active', 'no_access'] as const;
export const NOTIFICATION_OPTOUT_SOURCES = ['link', 'one_click', 'portal'] as const;
export const NOTIFICATION_GLOBAL_OPTOUT_SOURCES = ['link', 'portal'] as const;
export const NOTIFICATION_DELIVERY_STATUSES = [
	'pending',
	'sending',
	'sent',
	'failed',
	'skipped'
] as const;

export const clients = sqliteTable('clients', {
	id: text('id').primaryKey(),
	slug: text('slug').notNull().unique(),
	name: text('name').notNull(),
	createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull()
});

export const projects = sqliteTable('projects', {
	id: text('id').primaryKey(),
	clientId: text('client_id')
		.notNull()
		.references(() => clients.id),
	slug: text('slug').notNull().unique(),
	name: text('name').notNull(),
	status: text('status', { enum: PROJECT_STATUSES }).notNull().default('active'),
	closedAt: integer('closed_at', { mode: 'timestamp_ms' }),
	configJson: text('config_json'),
	configReceivedAt: integer('config_received_at', { mode: 'timestamp_ms' }),
	createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
	/** Cuándo se rellenó el historial anterior a 011; NULL = pendiente (T155). */
	historyBackfilledAt: integer('history_backfilled_at', { mode: 'timestamp_ms' })
});

export const projectMembers = sqliteTable(
	'project_members',
	{
		projectId: text('project_id')
			.notNull()
			.references(() => projects.id, { onDelete: 'cascade' }),
		userId: text('user_id')
			.notNull()
			.references(() => user.id, { onDelete: 'cascade' }),
		createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull()
	},
	(table) => [
		primaryKey({ columns: [table.projectId, table.userId] }),
		index('project_members_user_id_idx').on(table.userId)
	]
);

export const ingestTokens = sqliteTable('ingest_tokens', {
	id: text('id').primaryKey(),
	projectId: text('project_id')
		.notNull()
		.references(() => projects.id, { onDelete: 'cascade' }),
	/** SHA-256 del token en hex; el token en claro nunca se guarda (§11). */
	tokenHash: text('token_hash').notNull().unique(),
	/** Primeros 6 caracteres del token, para identificarlo. */
	prefix: text('prefix').notNull(),
	createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
	lastUsedAt: integer('last_used_at', { mode: 'timestamp_ms' }),
	revokedAt: integer('revoked_at', { mode: 'timestamp_ms' })
});

export const snapshots = sqliteTable('snapshots', {
	id: text('id').primaryKey(),
	projectId: text('project_id')
		.notNull()
		.references(() => projects.id, { onDelete: 'cascade' }),
	branch: text('branch').notNull(),
	commit: text('commit').notNull(),
	baseCommit: text('base_commit'),
	receivedAt: integer('received_at', { mode: 'timestamp_ms' }).notNull(),
	payloadJson: text('payload_json').notNull(),
	/** Camino por el que llegó (spec 009). Las filas anteriores a 009 son `token`. */
	source: text('source', { enum: SNAPSHOT_SOURCES }).notNull().default('token')
});

export const specStates = sqliteTable(
	'spec_states',
	{
		projectId: text('project_id')
			.notNull()
			.references(() => projects.id, { onDelete: 'cascade' }),
		specId: text('spec_id').notNull(),
		status: text('status', { enum: SPEC_STATUSES }).notNull(),
		tasksTotal: integer('tasks_total').notNull().default(0),
		tasksDone: integer('tasks_done').notNull().default(0),
		/** Texto de tareas; NULL en specs técnicos o con `detalle: false`. */
		itemsJson: text('items_json'),
		hasSpec: integer('has_spec', { mode: 'boolean' }).notNull().default(false),
		hasPlan: integer('has_plan', { mode: 'boolean' }).notNull().default(false),
		hasTasks: integer('has_tasks', { mode: 'boolean' }).notNull().default(false),
		branch: text('branch'),
		commit: text('commit'),
		snapshotId: text('snapshot_id').references(() => snapshots.id),
		updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).notNull()
	},
	(table) => [primaryKey({ columns: [table.projectId, table.specId] })]
);

export const events = sqliteTable(
	'events',
	{
		id: text('id').primaryKey(),
		projectId: text('project_id')
			.notNull()
			.references(() => projects.id, { onDelete: 'cascade' }),
		specId: text('spec_id'),
		stageName: text('stage_name'),
		type: text('type', { enum: EVENT_TYPES }).notNull(),
		detailJson: text('detail_json').notNull(),
		snapshotId: text('snapshot_id').references(() => snapshots.id),
		createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull()
	},
	(table) => [index('events_project_id_created_at_idx').on(table.projectId, table.createdAt)]
);

/**
 * Estado del proyecto al cierre de cada día con actividad (spec 011, T154, data-model.md).
 * `stages_json` guarda `DayState`: etapas, fechas y, por parte, id, título, estado y conteos.
 * Nunca guarda texto de tareas.
 */
export const projectDays = sqliteTable(
	'project_days',
	{
		projectId: text('project_id')
			.notNull()
			.references(() => projects.id, { onDelete: 'cascade' }),
		/** `AAAA-MM-DD` en `America/Mexico_City`, el día en que se recibió el estado. */
		day: text('day').notNull(),
		/** JSON de `DayState` (nunca texto de tareas). */
		stagesJson: text('stages_json').notNull(),
		/** Momento en ms tomado antes de leer el estado; un valor menor no pisa a uno mayor. */
		recordedAt: integer('recorded_at', { mode: 'timestamp_ms' }).notNull()
	},
	(table) => [primaryKey({ columns: [table.projectId, table.day] })]
);

// ---- App de GitHub (spec 009, data-model.md) ----
// Los ids de instalación y de repo son los enteros que asigna GitHub. Ninguna tabla guarda tokens,
// llaves ni contenido de archivos.

export const githubInstallations = sqliteTable('github_installations', {
	/** Id de la instalación en GitHub. */
	id: integer('id').primaryKey(),
	/** Cuenta u organización (solo para mostrar). */
	accountLogin: text('account_login').notNull(),
	/** Id de la cuenta dueña de sus repos (T123). */
	accountId: integer('account_id').notNull(),
	accountType: text('account_type', { enum: GITHUB_ACCOUNT_TYPES }).notNull(),
	status: text('status', { enum: GITHUB_INSTALLATION_STATUSES }).notNull(),
	createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
	updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).notNull()
});

export const githubRepositories = sqliteTable(
	'github_repositories',
	{
		/** Id numérico del repo en GitHub (estable ante renombres y transferencias). */
		id: integer('id').primaryKey(),
		installationId: integer('installation_id')
			.notNull()
			.references(() => githubInstallations.id),
		/** `cuenta/repo` vigente: solo para mostrar y armar rutas de la API. */
		fullName: text('full_name').notNull(),
		/** false si la instalación lo quitó, se borró o se suspendió. */
		available: integer('available', { mode: 'boolean' }).notNull(),
		updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).notNull()
	},
	(table) => [index('github_repositories_installation_id_idx').on(table.installationId)]
);

export const githubConnections = sqliteTable('github_connections', {
	id: text('id').primaryKey(),
	/** Un repo por proyecto (FR-004). */
	projectId: text('project_id')
		.notNull()
		.unique()
		.references(() => projects.id, { onDelete: 'cascade' }),
	/** Un proyecto por repo (FR-004). Sin FK: la conexión sobrevive si el repo deja de estar disponible. */
	repoId: integer('repo_id').notNull().unique(),
	/** `account_id` de la cuenta dueña al conectar; no se actualiza (T123). */
	ownerId: integer('owner_id').notNull(),
	/** Se actualiza si el repo vuelve por otra instalación (R10). */
	installationId: integer('installation_id').notNull(),
	repoFullName: text('repo_full_name').notNull(),
	defaultBranch: text('default_branch'),
	status: text('status', { enum: GITHUB_CONNECTION_STATUSES }).notNull(),
	/** La siguiente lectura es completa (T104, T120, R10, R11). */
	needsFullRead: integer('needs_full_read', { mode: 'boolean' }).notNull().default(false),
	/** Inicio de la lectura en curso; NULL al terminar. Con más de 45 s cuenta como `timeout` (T120). */
	readStartedAt: integer('read_started_at', { mode: 'timestamp_ms' }),
	connectedBy: text('connected_by').references(() => user.id, { onDelete: 'set null' }),
	connectedAt: integer('connected_at', { mode: 'timestamp_ms' }).notNull(),
	lastAttemptAt: integer('last_attempt_at', { mode: 'timestamp_ms' }),
	lastReadAt: integer('last_read_at', { mode: 'timestamp_ms' }),
	lastReadBranch: text('last_read_branch'),
	lastReadCommit: text('last_read_commit'),
	/** Código de R11 o NULL. */
	lastErrorCode: text('last_error_code'),
	/** JSON corto (≤ 2 KB), sin contenido de archivos. */
	lastErrorDetail: text('last_error_detail'),
	lastErrorAt: integer('last_error_at', { mode: 'timestamp_ms' })
});

export const githubDeliveries = sqliteTable(
	'github_deliveries',
	{
		/** `X-GitHub-Delivery` (igual en un reenvío manual). */
		deliveryId: text('delivery_id').primaryKey(),
		event: text('event').notNull(),
		receivedAt: integer('received_at', { mode: 'timestamp_ms' }).notNull()
	},
	(table) => [index('github_deliveries_received_at_idx').on(table.receivedAt)]
);

// ---- Correos de avance (spec 013, data-model.md) ----
// Ninguna tabla guarda texto de tareas, correos en claro (fuera de `user`), tokens ni secretos.

export const projectNotifications = sqliteTable('project_notifications', {
	projectId: text('project_id')
		.primaryKey()
		.references(() => projects.id, { onDelete: 'cascade' }),
	enabled: integer('enabled', { mode: 'boolean' }).notNull(),
	changedAt: integer('changed_at', { mode: 'timestamp_ms' }).notNull(),
	changedBy: text('changed_by').references(() => user.id, { onDelete: 'set null' }),
	/** `DayState` (core) de la línea base; NULL = vacía (R4). */
	baselineJson: text('baseline_json'),
	baselineStatus: text('baseline_status', { enum: PROJECT_STATUSES }),
	/** Día `AAAA-MM-DD` (México) al que corresponde la línea base. */
	baselineDay: text('baseline_day'),
	/** JSON `{ id, day }[]`: partes cuyo avance se borró y el día de México del borrado (P1-2). */
	baselineSkipJson: text('baseline_skip_json'),
	baselineAt: integer('baseline_at', { mode: 'timestamp_ms' })
});

export const notificationOptouts = sqliteTable(
	'notification_optouts',
	{
		userId: text('user_id')
			.notNull()
			.references(() => user.id, { onDelete: 'cascade' }),
		projectId: text('project_id')
			.notNull()
			.references(() => projects.id, { onDelete: 'cascade' }),
		source: text('source', { enum: NOTIFICATION_OPTOUT_SOURCES }).notNull(),
		createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull()
	},
	(table) => [primaryKey({ columns: [table.userId, table.projectId] })]
);

export const notificationGlobalOptouts = sqliteTable('notification_global_optouts', {
	userId: text('user_id')
		.primaryKey()
		.references(() => user.id, { onDelete: 'cascade' }),
	source: text('source', { enum: NOTIFICATION_GLOBAL_OPTOUT_SOURCES }).notNull(),
	createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull()
});

export const notificationRuns = sqliteTable(
	'notification_runs',
	{
		projectId: text('project_id')
			.notNull()
			.references(() => projects.id, { onDelete: 'cascade' }),
		/** Día de la corrida (`today`, `AAAA-MM-DD` en México). */
		day: text('day').notNull(),
		/** Aleatorio; ata las demás escrituras del `batch` (R5). */
		runId: text('run_id').notNull(),
		comparedDay: text('compared_day'),
		baselineDay: text('baseline_day'),
		/** `ProgressDigest` (core); NULL = sin correo ese día. */
		digestJson: text('digest_json'),
		createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull()
	},
	(table) => [primaryKey({ columns: [table.projectId, table.day] })]
);

export const notificationDeliveries = sqliteTable(
	'notification_deliveries',
	{
		projectId: text('project_id')
			.notNull()
			.references(() => projects.id, { onDelete: 'cascade' }),
		day: text('day').notNull(),
		userId: text('user_id')
			.notNull()
			.references(() => user.id, { onDelete: 'cascade' }),
		status: text('status', { enum: NOTIFICATION_DELIVERY_STATUSES }).notNull(),
		attempts: integer('attempts').notNull().default(0),
		lastErrorCode: text('last_error_code'),
		updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).notNull(),
		sentAt: integer('sent_at', { mode: 'timestamp_ms' })
	},
	(table) => [
		primaryKey({ columns: [table.projectId, table.day, table.userId] }),
		index('notification_deliveries_day_status_idx').on(table.day, table.status)
	]
);
