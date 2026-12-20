// Solo para el CLI de Better Auth (`auth generate`), que necesita una instancia exportada como `auth`.
// El adaptador no se conecta a ninguna base: el CLI solo lee el esquema que piden las opciones.
// No se importa desde el portal.
import { betterAuth } from 'better-auth';
import { authOptions } from './options';

export const auth = betterAuth(authOptions({ db: {} }));
