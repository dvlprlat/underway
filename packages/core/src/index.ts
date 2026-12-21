// Lógica de dominio compartida entre el portal y el CLI (AGENTS.md: única fuente).
// API pública: specs/003-ingesta/contracts/core-api.md. Solo APIs web en `src/` (sin `node:*`
// fuera de las pruebas): corre en Node y en el Worker del portal, que no tiene nodejs_compat.
export { newId } from './id.ts';
export { EMAIL_MAX_LENGTH, emailSchema, normalizeEmail } from './email.ts';
export {
	avancesConfigSchema,
	PROJECT_SLUG_PATTERN,
	projectSlugSchema,
	SPEC_ID_PATTERN,
	specIdSchema,
	type AvancesConfig,
	type AvancesConfigInput,
	type Etapa,
	type Pendiente,
	type SpecEntry
} from './config.ts';
export { slugCandidates, slugFromName } from './slug.ts';
export { CONFIG_FILE, declaredIdsOf, parseAvancesYaml, type ConfigParse } from './yaml.ts';
export { formatIssues, formatPath, issuesToLines, type FormattedIssue } from './issues.ts';
export { checkCoverage, specEntries, type Coverage, type SpecEntryWithStage } from './coverage.ts';
export { parseTasks, type TaskItem } from './tasks.ts';
export { cleanPhase, cleanTaskText, EMPTY_TASK_TEXT, MAX_PHASE, MAX_TASK_TEXT } from './clean.ts';
export {
	deriveSpecStatus,
	SPEC_STATUSES,
	type DerivedSpecStatus,
	type SpecFiles,
	type SpecStatus
} from './status.ts';
export { readSpec, type SpecReading, type SpecSources } from './spec-reading.ts';
export {
	ingestPayloadSchema,
	isSchemaVersionIssue,
	MAX_SPECS,
	MAX_TASKS,
	SCHEMA_VERSION,
	SCHEMA_VERSION_MESSAGE,
	type IngestPayload,
	type PayloadSpec,
	type PayloadTaskItem
} from './payload.ts';
export { toPayloadSpec } from './payload-spec.ts';
export {
	percentOf,
	projectProgress,
	specProgress,
	stageProgress,
	sumStates,
	type GroupProgress,
	type SpecProgress,
	type SpecStateLike,
	type StatesById
} from './progress.ts';
export {
	addDays,
	buildWeeks,
	compareStates,
	createSnapshotReplayer,
	dayPartSchema,
	dayStageSchema,
	dayState,
	dayStateSchema,
	dropCauses,
	parseDayState,
	recentChanges,
	replaySnapshots,
	stageFinishedAt,
	stateProgress,
	weekOf,
	type BuildWeeksInput,
	type DayEntry,
	type DayPart,
	type DayStage,
	type DayState,
	type DropCauses,
	type RecentChangesInput,
	type RecentChangesResult,
	type ScopeIncreaseSource,
	type SnapshotReplayRow,
	type SnapshotReplayer,
	type StateChange,
	type StateChanges,
	type StatusEvent,
	type Week
} from './history.ts';
export {
	DIGEST_HEADLINES,
	finishedStageDigestSchema,
	movedDateDigestSchema,
	parseProgressDigest,
	partRefSchema,
	progressDigest,
	progressDigestSchema,
	removedPartDigestSchema,
	reopenedPartDigestSchema,
	type DigestHeadline,
	type DigestInput,
	type DigestProjectStatus,
	type DigestSide,
	type FinishedStageDigest,
	type MovedDateDigest,
	type PartRef,
	type ProgressDigest,
	type RemovedPartDigest,
	type ReopenedPartDigest
} from './digest.ts';
export {
	diffSpec,
	diffStageDates,
	EVENT_TYPES,
	projectStatusChange,
	type EventDraft,
	type EventType,
	type SpecSnapshot
} from './events.ts';
export {
	parseStoredItems,
	specTaskNotices,
	stageDateNotice,
	type SpecTaskNotices,
	type StageDateNotice,
	type StoredEvent,
	type TaskChangeNotice,
	type VisibleTask
} from './notices.ts';
export {
	createIngestToken,
	hashIngestToken,
	INGEST_TOKEN_PATTERN,
	INGEST_TOKEN_PREFIX_LENGTH,
	toBase64Url,
	type IngestToken
} from './token.ts';
export {
	ADMIN_ERROR_CODES,
	clientSlugSchema,
	createClientBodySchema,
	createProjectBodySchema,
	DISPLAY_NAME_MAX_LENGTH,
	displayNameSchema,
	emptyBodySchema,
	memberBodySchema,
	PROJECT_STATUS_VALUES,
	projectStatusValueSchema,
	renameBodySchema,
	updateProjectBodySchema,
	type AdminClient,
	type AdminErrorBody,
	type AdminErrorCode,
	type AdminMember,
	type AdminProject,
	type AdminProjectSummary,
	type AdminToken,
	type AdminUser,
	type CreateClientBody,
	type CreateProjectBody,
	type EmptyBody,
	type MemberBody,
	type ProjectStatusValue,
	type RenameBody,
	type UpdateProjectBody
} from './admin.ts';
