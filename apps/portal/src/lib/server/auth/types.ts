// Tipos de la sesión que ven las rutas (contracts/interfaces.md · App.Locals).

/** Persona con sesión, tal como la usan los guards, 004 y 005. */
export interface AuthUser {
	id: string;
	email: string;
	isAdmin: boolean;
}

export interface AuthSession {
	id: string;
	expiresAt: Date;
}
