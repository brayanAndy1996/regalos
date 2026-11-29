import aislamientoDb from './reglas/aislamiento-db.mjs';
import dineroSinFlotantes from './reglas/dinero-sin-flotantes.mjs';
import sinProcessEnv from './reglas/sin-process-env.mjs';
import whatsappEnvoltorio from './reglas/whatsapp-envoltorio.mjs';
import zonaHoraria from './reglas/zona-horaria.mjs';

/** Plugin propio: una regla por convención de ADR 0016 que ESLint puede comprobar. */
export default {
  meta: { name: 'eslint-plugin-regalos', version: '0.0.0' },
  rules: {
    'dinero-sin-flotantes': dineroSinFlotantes,
    'aislamiento-db': aislamientoDb,
    'whatsapp-envoltorio': whatsappEnvoltorio,
    'sin-process-env': sinProcessEnv,
    'zona-horaria': zonaHoraria,
  },
};
