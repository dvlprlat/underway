// Idioma del contenido de ejemplo (spec 014, T017). `--idioma en` en `demo-data.ts`, `capturas.ts` y
// `correos-muestra.ts` carga el proyecto de ejemplo con etapas, partes, tareas y pendientes en inglés, para
// ver el portal en inglés sin español del repo de ejemplo. Sin la opción, todo sigue en español.
//
// Es contenido de ejemplo, no textos del portal: el portal solo muestra lo que el repo de un cliente le
// manda. Los slugs y los correos de ejemplo no cambian.

export type DemoLanguage = 'es' | 'en';

function readLanguage(argv: readonly string[]): DemoLanguage {
	const at = argv.indexOf('--idioma');
	if (at === -1) return 'es';
	const value = argv[at + 1];
	if (value === 'es' || value === 'en') return value;
	throw new Error(`--idioma admite "es" o "en", no "${value ?? ''}".`);
}

export const DEMO_LANG: DemoLanguage = readLanguage(process.argv);

/** Español → inglés del contenido de ejemplo que arma el código (el del repo está en `fixtures/demo-repo-en`). */
const EN: Record<string, string> = {
	// Proyecto `demo` (el mismo contenido que fixtures/demo-repo-en/.avances.yml)
	'Base del sitio': 'Site foundation',
	'Venta en línea': 'Online store',
	'Después del lanzamiento': 'After launch',
	'Preparar el servidor y la base de datos': 'Set up the server and database',
	'Catálogo de productos': 'Product catalog',
	'Carrito de compras': 'Shopping cart',
	'Pagos con tarjeta': 'Card payments',
	'Envíos a domicilio': 'Home delivery',
	'Reportes de ventas': 'Sales reports',
	'Aplicación para el teléfono': 'Phone app',
	'Logotipo en alta resolución': 'High-resolution logo',
	'Fotos de los productos del catálogo': 'Photos of the catalog products',
	// Lo que siembra `scripts/seed-local.ts` (compartido con las pruebas, que lo esperan en español)
	'Admin de ejemplo': 'Example admin',
	'Cliente de ejemplo': 'Example client',
	'Proyecto demo': 'Demo project',
	// Proyectos de muestra de /admin
	'Funcionalidad principal': 'Main feature',
	'Primera etapa': 'First stage',
	'Clínica Norte': 'North Clinic',
	'Estudio Río': 'River Studio',
	'Logística Sur': 'South Logistics',
	'Café Tres Ríos': 'Three Rivers Café',
	'Refacciones Sur': 'South Auto Parts',
	'Hotel del Río': 'River Hotel',
	'Portal de citas': 'Appointments portal',
	'Sitio corporativo': 'Corporate website',
	'App de entregas': 'Deliveries app',
	'Catálogo mayorista': 'Wholesale catalog',
	'Panel interno': 'Internal dashboard',
	'Tienda en línea': 'Online store',
	Inventario: 'Inventory',
	'Sitio anterior': 'Previous website',
	// Proyecto `demo-largo`
	'Plataforma de citas y expedientes': 'Appointments and records platform',
	'Persona con varios proyectos': 'Person with several projects',
	'Cédulas profesionales de los médicos': "Doctors' professional licenses",
	'Certificado para facturar': 'Certificate for invoicing',
	Arranque: 'Kickoff',
	Agenda: 'Scheduling',
	'Citas en línea': 'Online appointments',
	Pacientes: 'Patients',
	'Expediente clínico': 'Medical records',
	'Cobros y facturas': 'Billing and invoices',
	Reportes: 'Reports',
	'Portal del paciente': 'Patient portal',
	'Segunda sucursal': 'Second location',
	'Servidor y base de datos': 'Server and database',
	'Entrada segura para el personal': 'Secure sign-in for staff',
	'Sucursales y consultorios': 'Locations and offices',
	'Calendario por médico': 'Calendar by doctor',
	'Crear y mover citas': 'Create and move appointments',
	'Horarios y días festivos': 'Schedules and holidays',
	'Lista de espera': 'Waiting list',
	'Página para reservar': 'Booking page',
	'Confirmación por correo': 'Email confirmation',
	'Cancelar y reprogramar': 'Cancel and reschedule',
	'Recordatorios por WhatsApp': 'WhatsApp reminders',
	'Registro de pacientes': 'Patient registration',
	'Importar los datos anteriores': 'Import the previous data',
	'Buscar y unir duplicados': 'Find and merge duplicates',
	'Notas de consulta': 'Visit notes',
	'Historia clínica': 'Medical history',
	'Recetas con firma': 'Signed prescriptions',
	'Estudios y archivos': 'Tests and files',
	'Permisos por especialidad': 'Permissions by specialty',
	'Cobro en recepción': 'Front-desk payments',
	'Pago en línea': 'Online payments',
	'Facturación electrónica': 'Electronic invoicing',
	'Cortes de caja': 'Cash register closings',
	'Ocupación por médico': 'Occupancy by doctor',
	'Ingresos por sucursal': 'Revenue by location',
	'Pacientes que no llegaron': 'No-show patients',
	'Entrada del paciente': 'Patient sign-in',
	'Consultar citas y recetas': 'View appointments and prescriptions',
	'Descargar estudios': 'Download test results',
	'Actualizar sus datos': 'Update their details',
	'Alta de la sucursal': 'Location setup',
	'Capacitación del personal': 'Staff training',
	'Traslado de agendas': 'Moving the schedules'
};

/** Texto de ejemplo en el idioma elegido. En inglés, un texto sin traducción es un error: no se cuela español. */
export function d(text: string): string {
	if (DEMO_LANG === 'es') return text;
	const found = EN[text];
	if (found === undefined) throw new Error(`demo-language: falta la traducción de "${text}"`);
	return found;
}
