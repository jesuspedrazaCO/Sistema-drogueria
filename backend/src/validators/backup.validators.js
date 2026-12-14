import { z } from 'zod';

const CONFIRM = 'RESTAURAR';

// Restaurar reemplaza TODOS los datos: se exige escribir la palabra de confirmación
const confirmQuery = z.strictObject({
  confirm: z.literal(CONFIRM, `Escribe ${CONFIRM} para confirmar`),
});

export const restoreUploadSchema = { query: confirmQuery };

export const restoreLocalSchema = {
  params: z.strictObject({ name: z.string().max(120) }),
  query: confirmQuery,
};

export const fileParamSchema = {
  params: z.strictObject({ name: z.string().max(120) }),
};
